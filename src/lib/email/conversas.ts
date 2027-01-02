import { extrairLinksDoCorpo, htmlParaTexto, removerTitulosDeChip } from "./format";
import { anexoPendenteVencido } from "./attachments";
import { ehAutomatica, ehDevolucao } from "./correio";
import { miolo } from "./montar";
import type { EmailAttachment, EmailConversation, EmailReplyRecord, EmailSendStatus, EmailThreadMessage, LinkDoCorpo } from "@/lib/types/email";

/**
 * Das linhas do banco para conversas, do mesmo jeito na ficha do lead e na
 * caixa de E-mails. Só o servidor usa.
 */

const REPLY_COLUMNS_COMPLETO =
    "id, resumo_ia, from_email, from_name, subject, snippet, body_text, body_text_full, body_html, received_at, read_at, attachments, attachments_missing, attachments_pending, created_at";

/** Sem a migração de envios e modelos. */
const REPLY_COLUMNS_SEM_RESUMO = REPLY_COLUMNS_COMPLETO.replace("resumo_ia, ", "");

/** Sem a migração do anexo pendente (gravação em duas etapas). */
const REPLY_COLUMNS_SEM_PENDENTE =
    "id, from_email, from_name, subject, snippet, body_text, body_text_full, body_html, received_at, read_at, attachments, attachments_missing";

/** Sem a migração do contador de anexo faltando. */
const REPLY_COLUMNS =
    "id, from_email, from_name, subject, snippet, body_text, body_text_full, body_html, received_at, read_at, attachments";

/** Sem a migração de anexo/corpo completo ainda aplicada. */
const REPLY_COLUMNS_MINIMO =
    "id, from_email, from_name, subject, snippet, body_text, body_html, received_at, read_at";

function anexosDe(valor: unknown): EmailAttachment[] {
    return Array.isArray(valor) ? (valor as EmailAttachment[]) : [];
}

function mapReply(r: Record<string, unknown>): EmailReplyRecord {
    const pendentes = Number(r.attachments_pending) || 0;
    return {
        id: String(r.id),
        fromEmail: String(r.from_email ?? ""),
        fromName: (r.from_name as string) ?? null,
        subject: (r.subject as string) ?? null,
        snippet: (r.snippet as string) ?? null,
        bodyText: (r.body_text as string) ?? null,
        bodyTextFull: (r.body_text_full as string) ?? null,
        bodyHtml: (r.body_html as string) ?? null,
        receivedAt: String(r.received_at ?? ""),
        readAt: (r.read_at as string) ?? null,
        resumoIa: (r.resumo_ia as string) ?? null,
        attachments: anexosDe(r.attachments),
        attachmentsMissing: Number(r.attachments_missing) || 0,
        attachmentsPending: pendentes,
        // Calculado aqui, no servidor, e não no componente: o relógio de quem
        // abre a tela não pode decidir se um anexo ainda está a caminho.
        attachmentsPendingExpired: pendentes > 0 && anexoPendenteVencido(r.created_at),
    };
}

/**
 * Tira do texto os títulos que já vão aparecer como cartão de link.
 *
 * Só os de nuvem: o chip do Drive deixa o título como linha órfã no texto, e
 * sem isto ele apareceria duas vezes. Âncora comum não entra — o texto dela
 * ("segue o contrato") faz parte da frase e tem que continuar lá.
 */
function semTitulosDeChip(texto: string | null, links: LinkDoCorpo[]): string | null {
    if (texto === null) return null;
    const titulos = links.filter((l) => l.nuvem).map((l) => l.titulo);
    return removerTitulosDeChip(texto, titulos) || null;
}

const BASE_COLUMNS = "id, lead_id, recipient_email, subject, body, status, error, origem, created_at, sent_at, gmail_thread_id";
const COM_EXTRAS = `${BASE_COLUMNS}, scheduled_for, attachments`;
/** A primeira que o banco conhecer. Um degrau por migração: cair por causa de uma coluna não pode custar os anexos, que já funcionam. */
const DEGRAUS: [colunas: string, comRespostas: boolean][] = [
    [`${COM_EXTRAS}, envio_id, nome, email_replies(${REPLY_COLUMNS_COMPLETO})`, true],
    ...[REPLY_COLUMNS_SEM_RESUMO, REPLY_COLUMNS_SEM_PENDENTE, REPLY_COLUMNS, REPLY_COLUMNS_MINIMO].map((r): [string, boolean] => [`${COM_EXTRAS}, email_replies(${r})`, true]),
    [COM_EXTRAS, false],
    [BASE_COLUMNS, false],
];
/**
 * PGRST200 = relacionamento inexistente, PGRST205 e 42P01 = tabela, 42703 = coluna,
 * PGRST204 = coluna desconhecida. Só esses: descer de degrau por erro de rede
 * esconderia a falha como "esta escola não tem resposta".
 */
export const semEstrutura = (code?: string) => ["PGRST200", "PGRST204", "PGRST205", "42P01", "42703"].includes(code ?? "");

type Resposta = { data: unknown; error: { code?: string; message: string } | null };
/** Lança se não deu para ler: lista vazia diria que nunca houve e-mail. */
export async function lerEnviosComRespostas(consultar: (colunas: string, comRespostas: boolean) => PromiseLike<Resposta>): Promise<Record<string, unknown>[]> {
    let r: Resposta = { data: null, error: null };
    for (const [colunas, comRespostas] of DEGRAUS) { r = await consultar(colunas, comRespostas); if (!semEstrutura(r.error?.code)) break; }
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []) as Record<string, unknown>[];
}

/**
 * Agrupa por thread do Gmail: o e-mail que saiu, a resposta da escola e a nossa
 * réplica são UMA conversa. Envio que ainda não tem thread (na fila, programado,
 * falhou) vira uma conversa de uma mensagem só, chaveada pelo próprio id.
 */
export function montarConversas(cruas: Record<string, unknown>[]): EmailConversation[] {
    const linhas = cruas.map((r) => ({
        id: String(r.id),
        recipientEmail: String(r.recipient_email ?? ""),
        subject: String(r.subject ?? ""),
        // Reduzido a texto já aqui: o painel do lead mostra as duas pontas da
        // conversa do mesmo jeito, e mandar o HTML inteiro pro cliente só pra
        // descartá-lo na renderização seria peso à toa. Os links do HTML são
        // extraídos ANTES de reduzir (`extrairLinksDoCorpo`), porque é
        // justamente o `href` que a redução perde.
        body: r.body ? htmlParaTexto(miolo(String(r.body))) : null,
        bodyHtml: r.body ? miolo(String(r.body)) : null,
        leadId: (r.lead_id as string) ?? null,
        envioId: (r.envio_id as string) ?? null,
        nome: (r.nome as string) ?? null,
        status: (r.status || "pending") as EmailSendStatus,
        error: (r.error as string) ?? null,
        origem: (r.origem as string) ?? null,
        createdAt: String(r.created_at ?? ""),
        sentAt: (r.sent_at as string) ?? null,
        scheduledFor: (r.scheduled_for as string) ?? null,
        threadId: (r.gmail_thread_id as string) ?? null,
        attachments: anexosDe(r.attachments),
        replies: Array.isArray(r.email_replies)
            ? (r.email_replies as Record<string, unknown>[]).map(mapReply)
            : [],
    }));

    // Sem thread ainda, a chave é o próprio id: um envio na fila não pode ser
    // fundido com outro só porque os dois têm thread nula.
    const grupos = new Map<string, typeof linhas>();
    for (const linha of linhas) {
        const chave = linha.threadId || `send:${linha.id}`;
        const atual = grupos.get(chave) || [];
        atual.push(linha);
        grupos.set(chave, atual);
    }

    const conversas: EmailConversation[] = [];

    for (const grupo of grupos.values()) {
        // Do mais antigo pro mais novo: a raiz da conversa é o primeiro envio.
        grupo.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        const raiz = grupo[0];
        const ultimoEnvio = grupo[grupo.length - 1];

        const messages: EmailThreadMessage[] = [];

        for (const envio of grupo) {
            const linksEnvio = extrairLinksDoCorpo(envio.bodyHtml);

            messages.push({
                id: envio.id,
                direcao: "enviado",
                autor: "Alegrando",
                at: envio.sentAt || envio.scheduledFor || envio.createdAt,
                bodyHtml: null,
                bodyText: semTitulosDeChip(envio.body, linksEnvio),
                bodyTextFull: null,
                attachments: envio.attachments,
                links: linksEnvio,
                attachmentsMissing: 0,
                attachmentsPending: 0,
                attachmentsPendingExpired: false,
                status: envio.status,
                error: envio.error,
                readAt: null,
                devolucao: false,
                automatica: false,
            });

            for (const resposta of envio.replies) {
                const linksResposta = extrairLinksDoCorpo(resposta.bodyHtml);

                messages.push({
                    id: resposta.id,
                    direcao: "recebido",
                    autor: resposta.fromName || resposta.fromEmail,
                    at: resposta.receivedAt,
                    bodyHtml: null,
                    bodyText: semTitulosDeChip(
                        resposta.bodyText ?? resposta.snippet,
                        linksResposta,
                    ),
                    // O corpo completo passa pela MESMA limpeza: o componente
                    // acha a citação por diferença de tamanho entre os dois, e
                    // limpar só um desalinharia a conta.
                    bodyTextFull: semTitulosDeChip(resposta.bodyTextFull, linksResposta),
                    attachments: resposta.attachments,
                    links: linksResposta,
                    attachmentsMissing: resposta.attachmentsMissing,
                    attachmentsPending: resposta.attachmentsPending,
                    attachmentsPendingExpired: resposta.attachmentsPendingExpired,
                    status: null,
                    error: null,
                    readAt: resposta.readAt,
                    devolucao: ehDevolucao(resposta.fromEmail, resposta.subject),
                    automatica: ehAutomatica(resposta.subject),
                });
            }
        }

        messages.sort((a, b) => a.at.localeCompare(b.at));

        const recebidas = messages.filter((m) => m.direcao === "recebido");
        const ultimaRecebidaReal = [...recebidas].reverse().find((m) => !m.devolucao);

        conversas.push({
            id: raiz.id,
            subject: raiz.subject,
            recipientEmail: raiz.recipientEmail,
            lastActivityAt: messages[messages.length - 1]?.at || raiz.createdAt,
            unreadCount: recebidas.filter((m) => m.readAt === null).length,
            status: ultimoEnvio.status,
            error: ultimoEnvio.error,
            scheduledFor: ultimoEnvio.scheduledFor,
            messages,
            replyTargetId: ultimaRecebidaReal?.id ?? null,
            leadId: grupo.find((g) => g.leadId)?.leadId ?? null,
            envioId: raiz.envioId,
            nome: raiz.nome,
            ultimoEnvioId: ultimoEnvio.id,
            resumoIa: grupo.flatMap((g) => g.replies).find((r) => r.id === ultimaRecebidaReal?.id)?.resumoIa ?? null,
        });
    }

    // Resposta nova sobe a conversa.
    return conversas.sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
}
