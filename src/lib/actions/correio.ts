"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getAgenda } from "@/lib/actions/agenda";
import { requireAuth } from "@/lib/auth";
import { CANAL_ATIVO } from "@/lib/canal";
import { emailNoTexto, grupoDaConversa, horarios, MAXIMO_POR_DIA, proximaManha, publicoDaEtiqueta, PUBLICOS, situacaoDoEnvio, type Contato, type Conversa, type Envio, type Ponto } from "@/lib/email/correio";
import { lerEnviosComRespostas, montarConversas, semEstrutura } from "@/lib/email/conversas";
import { conferirAnexos, entregarAoN8n, quemSaiu } from "@/lib/email/despacho";
import { extractEmails, isValidEmail } from "@/lib/email/format";
import { comNome, faltaNoEmail, montarEmail, type Bloco, type Conteudo } from "@/lib/email/montar";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { escreverEnvio, escreverResposta, resumirResposta, type EnvioEscrito } from "@/lib/ia/emails-escrever";
import { Recusa } from "@/lib/ia/tipos";
import type { EtapaDoQuadro } from "@/lib/quadro";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { EMAIL_FIELD_ORDER, EMAIL_FIELD_PRIORITY, type EmailAttachment, type EmailFieldKey, type EmailSendStatus } from "@/lib/types/email";

/** A tela de E-mails: caixa, envios, contatos e modelos. */

type Falha = { ok: false; error: string };
type Feito = { ok: true } | Falha;
function falhou(onde: string, e: unknown, error: string): Falha {
    console.error(`[correio] ${onde}:`, e instanceof Error ? e.message : e);
    return { ok: false, error };
}
const NAO_SALVOU = "Não deu para salvar. Nada mudou. Tente de novo.", FALTA_BANCO = "Falta atualizar o banco de dados para usar esta parte.", SUMIU = "Este e-mail não existe mais.";
const uuid = z.string().uuid(), banco = createServerSupabaseClient;
const lotes = <T,>(l: T[], n: number): T[][] => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n));
/** O endereço do CRM dentro do e-mail: imagens e o "Sair da lista". */
const casa = () => (process.env.CRM_URL || (process.env.VERCEL ? "https://crm.alegrando.cloud" : "http://localhost:3000")).replace(/\/+$/, "");

type Ficha = Record<EmailFieldKey, string | null> & { id: string; nome: string | null; telefone: string | number; kanban_column_id: string | null };
const COLUNAS_DA_FICHA = "id, nome, telefone, canal, kanban_column_id, email, instituicao_email, coordenadora_email, diretora_email";
async function fichasPor(ids: string[]): Promise<Map<string, Ficha>> {
    const m = new Map<string, Ficha>();
    for (const lote of lotes([...new Set(ids)], 100)) {
        const { data, error } = await banco().from("Clientes _WhatsApp").select(COLUNAS_DA_FICHA).in("id", lote);
        if (error) throw new Error(error.message);
        for (const l of data as unknown as Ficha[]) m.set(l.id, l);
    }
    return m;
}
const nomeDa = (f: Ficha) => f.nome?.trim() || String(f.telefone);
const primeiroEmail = (f: Ficha) => { const e = extractEmails(f); return EMAIL_FIELD_PRIORITY.map((k) => e[k]).find(Boolean)?.toLowerCase() ?? null; };

/** E-mails que os clientes escreveram no WhatsApp, do mais novo para o mais antigo. */
async function escritosNoWhatsapp(telefones?: string[]): Promise<Map<string, { email: string; em: string }[]>> {
    let q = banco().from("messages").select("telefone, content, created_at").eq("canal", CANAL_ATIVO).eq("sender_type", "cliente").ilike("content", "%@%").order("created_at", { ascending: false }).limit(1000);
    if (telefones) q = q.in("telefone", telefones);
    const { data, error } = await q, m = new Map<string, { email: string; em: string }[]>();
    if (error) throw new Error(error.message);
    for (const l of data as { telefone: string | number; content: string | null; created_at: string }[]) { const email = emailNoTexto(l.content ?? ""), t = String(l.telefone); if (email) m.set(t, [...(m.get(t) ?? []), { email, em: l.created_at }]); }
    return m;
}

// =============================================
// CAIXA
// =============================================

const MAXIMO_DE_CONVERSAS = 120;
export type DadosDaCaixa = { conversas: Conversa[]; etapas: EtapaDoQuadro[]; /** O próximo passeio de cada escola. Vazio se o Google não respondeu. */ passeios: { leadId: string; titulo: string; dia: string }[] };

/** As conversas, com a resposta de envio em massa no meio. O que foi em massa e ninguém respondeu fica só em Envios. */
export async function getCaixa(): Promise<({ ok: true } & DadosDaCaixa) | Falha> {
    await requireAuth();
    try {
        const ler = (filtro: "avulsos" | string[]) => lerEnviosComRespostas((colunas, comRespostas) => {
            let q = banco().from("email_sends").select(colunas).order("created_at", { ascending: false }).limit(200);
            q = filtro === "avulsos" ? q.not("origem", "in", "(massa,teste)") : q.in("id", filtro);
            return comRespostas ? q.order("received_at", { referencedTable: "email_replies", ascending: true }) : q;
        });
        const [avulsos, respondidos, agenda] = await Promise.all([ler("avulsos"), banco().from("email_replies").select("email_send_id").not("email_send_id", "is", null).order("received_at", { ascending: false }).limit(300), getAgenda()]);
        if (respondidos.error && !semEstrutura(respondidos.error.code)) throw new Error(respondidos.error.message);
        const ja = new Set(avulsos.map((a) => a.id)), faltam = [...new Set((respondidos.data ?? []).map((r) => String(r.email_send_id)))].filter((id) => !ja.has(id));
        const linhas = [...avulsos, ...(await Promise.all(lotes(faltam, 60).map(ler))).flat()], todas = montarConversas(linhas), fichas = await fichasPor(todas.flatMap((c) => c.leadId ?? []));
        // Mandar de novo para outro endereço abre outra conversa. A que não chegou já foi resolvida.
        const resolvida = (c: (typeof todas)[number]) => todas.some((o) => o !== c && o.leadId === c.leadId && o.subject === c.subject && o.messages[0].at > c.messages[0].at && (c.leadId || o.recipientEmail === c.recipientEmail));
        const conversas = todas.flatMap((c): Conversa[] => {
            const grupo = grupoDaConversa(c), f = c.leadId ? fichas.get(c.leadId) : undefined;
            if (!grupo || (grupo === "voltou" && resolvida(c))) return [];
            const dela = c.messages.filter((m) => m.direcao === "recebido" && !m.devolucao).at(-1);
            return [{
                id: c.id, grupo, leadId: f?.id ?? null, telefone: f ? String(f.telefone) : null, nome: f ? nomeDa(f) : (c.nome ?? c.recipientEmail), pessoa: dela && !dela.autor.includes("@") ? dela.autor : null, email: c.recipientEmail, assunto: c.subject, em: c.lastActivityAt,
                naoLidas: c.messages.filter((m) => m.direcao === "recebido" && !m.readAt).map((m) => m.id), mensagens: c.messages, respostaId: c.replyTargetId, resumo: c.resumoIa, etapaId: f?.kanban_column_id ?? null, envioId: c.envioId, ultimoEnvio: c.ultimoEnvioId, programadoPara: c.status === "scheduled" ? c.scheduledFor : null, erro: c.error, sugestao: null,
            }];
        }).slice(0, MAXIMO_DE_CONVERSAS);
        // O horário do programado é no futuro: no alto, ele esconderia quem está esperando resposta.
        conversas.sort((a, b) => Number(a.grupo === "programado") - Number(b.grupo === "programado") || (a.grupo === "programado" ? a.em.localeCompare(b.em) : b.em.localeCompare(a.em)));

        const voltaram = conversas.filter((c) => c.grupo === "voltou" && c.leadId);
        if (voltaram.length) {
            const escritos = await escritosNoWhatsapp(voltaram.map((c) => c.telefone!));
            for (const c of voltaram) {
                const ruins = new Set(c.email.toLowerCase().split(/[,\s]+/)), outro = Object.values(extractEmails(fichas.get(c.leadId!)!)).find((e) => !ruins.has(e.toLowerCase())), doWhats = escritos.get(c.telefone!)?.find((e) => !ruins.has(e.email));
                c.sugestao = doWhats ? { email: doWhats.email, de: "no WhatsApp" } : outro ? { email: outro.toLowerCase(), de: "na ficha" } : null;
            }
        }
        const hoje = diaEmSaoPaulo(new Date()), passeios = new Map<string, DadosDaCaixa["passeios"][number]>();
        if (agenda.ok) for (const e of [...agenda.eventos].sort((a, b) => a.dia.localeCompare(b.dia))) if (e.tipo === "passeio" && e.lead && e.dia >= hoje && !passeios.has(e.lead.id)) passeios.set(e.lead.id, { leadId: e.lead.id, titulo: e.titulo, dia: e.dia });
        return { ok: true, conversas, etapas: agenda.ok ? agenda.etapas : [], passeios: [...passeios.values()] };
    } catch (e) { return falhou("caixa", e, "Não deu para carregar os e-mails."); }
}

// =============================================
// ENVIOS
// =============================================

type LinhaDoPonto = { id: string; envio_id: string; status: EmailSendStatus; error: string | null; nome: string | null; lead_id: string | null; recipient_email: string; scheduled_for: string | null; sent_at: string | null; attachments: EmailAttachment[] | null; email_replies: { from_email: string; subject: string | null }[] };
const PAGINA = 1000;
const conteudoDe = (l: { assunto: string; texto: string | null; fim: string | null; bloco: Bloco | null }): Conteudo => ({ assunto: l.assunto, texto: l.texto ?? "", fim: l.fim ?? "", bloco: l.bloco });

/** `completo: false` enquanto a migration 20270102150000 não rodou. */
export async function getEnvios(): Promise<{ ok: true; envios: Envio[]; /** Quem saiu da lista nos últimos 30 dias. */ sairam: number; completo: boolean } | Falha> {
    await requireAuth();
    try {
        const cab = await banco().from("email_envios").select("*").order("created_at", { ascending: false }).limit(30);
        if (semEstrutura(cab.error?.code)) return { ok: true, envios: [], sairam: 0, completo: false };
        if (cab.error) throw new Error(cab.error.message);
        const pontos = new Map<string, LinhaDoPonto[]>(), ids = cab.data.map((l) => l.id as string);
        // Em páginas: o banco devolve no máximo mil linhas por vez.
        for (let de = 0; ids.length; de += PAGINA) {
            const { data, error } = await banco().from("email_sends").select("id, envio_id, status, error, nome, lead_id, recipient_email, scheduled_for, sent_at, attachments, email_replies(from_email, subject)").in("envio_id", ids).order("created_at", { ascending: true }).order("id", { ascending: true }).range(de, de + PAGINA - 1);
            if (error) throw new Error(error.message);
            for (const l of data as unknown as LinhaDoPonto[]) pontos.set(l.envio_id, [...(pontos.get(l.envio_id) ?? []), l]);
            if (data.length < PAGINA) break;
        }
        const saidas = await banco().from("email_saidas").select("email", { count: "exact", head: true }).gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
        if (saidas.error) throw new Error(saidas.error.message);
        return {
            ok: true, completo: true, sairam: saidas.count ?? 0,
            envios: cab.data.flatMap((l): Envio[] => {
                const dele = pontos.get(l.id) ?? [], fila = dele.filter((p) => p.status === "scheduled" && p.scheduled_for).map((p) => p.scheduled_for!).sort();
                // Sem ninguém: foi desfeito no mesmo instante, ou os contatos foram apagados.
                return dele.length ? [{
                    id: l.id, titulo: l.titulo, publico: l.publico, criadoEm: l.created_at, conteudo: conteudoDe(l), modeloId: l.modelo_id, lembraId: l.lembra_id, anexos: dele[0].attachments ?? [], proximo: fila[0] ?? null, saindo: dele.some((p) => p.status === "pending"), ultimo: dele.map((p) => p.sent_at ?? "").sort().at(-1) || null,
                    pontos: dele.map((p): Ponto => ({ id: p.id, s: situacaoDoEnvio(p.status, p.email_replies ?? []), nome: p.nome?.trim() || p.recipient_email, email: p.recipient_email, leadId: p.lead_id, erro: p.error })),
                }] : [];
            }),
        };
    } catch (e) { return falhou("envios", e, "Não deu para carregar os envios."); }
}

/** Todo mundo que pode receber, com e sem e-mail. */
export async function getContatos(): Promise<{ ok: true; contatos: Contato[]; etiquetas: { id: string; nome: string }[]; etapas: { id: string; nome: string }[] } | Falha> {
    await requireAuth();
    try {
        const fichas: (Ficha & { ultimo_passeio: string | null })[] = [];
        for (let de = 0; ; de += PAGINA) {
            const { data, error } = await banco().from("Clientes _WhatsApp").select(`${COLUNAS_DA_FICHA}, ultimo_passeio`).eq("canal", CANAL_ATIVO).order("id", { ascending: true }).range(de, de + PAGINA - 1);
            if (error) throw new Error(error.message);
            fichas.push(...(data as unknown as typeof fichas));
            if (data.length < PAGINA) break;
        }
        const [ligacoes, etiquetas, etapas, historico, escritos, fora] = await Promise.all([banco().from("lead_labels").select("lead_id, label_id").limit(5000), banco().from("labels").select("id, name").order("name", { ascending: true }), banco().from("kanban_columns").select("id, name").order("position", { ascending: true }), banco().from("passeios_historico").select("telefone").limit(5000), escritosNoWhatsapp(), quemSaiu()]);
        const erro = ligacoes.error ?? etiquetas.error ?? etapas.error ?? historico.error;
        if (erro) throw new Error(erro.message);
        const delas = new Map<string, string[]>(), passearam = new Set(historico.data!.map((h) => String(h.telefone)));
        for (const l of ligacoes.data!) delas.set(l.lead_id, [...(delas.get(l.lead_id) ?? []), l.label_id]);
        return {
            ok: true, etiquetas: etiquetas.data!.map((e) => ({ id: e.id, nome: String(e.name).trim() })), etapas: etapas.data!.map((e) => ({ id: e.id, nome: e.name })),
            // Grupo de WhatsApp tem ficha, mas não é uma escola.
            contatos: fichas.filter((f) => /^\d+$/.test(String(f.telefone))).map((f): Contato => {
                const email = primeiroEmail(f), telefone = String(f.telefone), achado = email ? null : (escritos.get(telefone)?.[0] ?? null);
                return { id: f.id, nome: nomeDa(f), telefone, email, etiquetas: delas.get(f.id) ?? [], etapaId: f.kanban_column_id, passeou: !!f.ultimo_passeio || passearam.has(telefone), achado, saiu: !!email && fora.has(email) };
            }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
        };
    } catch (e) { return falhou("contatos", e, "Não deu para carregar os contatos."); }
}

const TEXTO = (n: number) => z.string().max(n, "O texto ficou grande demais.");
const BLOCO = z.object({ titulo: TEXTO(120), itens: z.array(TEXTO(200)).max(8), imagem: TEXTO(600).nullable(), botao: z.object({ texto: TEXTO(60), link: TEXTO(600) }).nullable() });
const CONTEUDO = z.object({ assunto: TEXTO(200), texto: TEXTO(20_000), fim: TEXTO(4000), bloco: BLOCO.nullable() });
const ANEXOS = z.array(z.object({ url: z.string().url(), filename: z.string().max(300), size: z.number().nonnegative(), mimeType: z.string().max(200), source: z.enum(["upload", "drive"]), driveFileId: z.string().optional() })).max(20);
const NOVO = z.object({
    conteudo: CONTEUDO, anexos: ANEXOS, leads: z.array(uuid).max(2000), /** Colados de fora do CRM. */ avulsos: z.array(z.object({ email: z.string().max(254), nome: z.string().max(80).nullable() })).max(2000),
    /** Sem ele, sai agora. */ quando: z.string().datetime({ offset: true }).nullable(), porDia: z.number().int().min(1).max(MAXIMO_POR_DIA).nullable(), publico: z.string().max(200), modeloId: uuid.nullable(), lembraId: uuid.nullable(),
});
export type NovoEnvio = z.infer<typeof NOVO>;
export type EnvioCriado = { ok: true; /** Nulo: foi para uma pessoa só e virou conversa. */ envioId: string | null; ids: string[]; quantos: number; /** O primeiro horário. Nulo: está pronto para sair agora. */ quando: string | null; agora: string[] };

/**
 * "Agora" é gravado com esta folga. A tela espera o Desfazer e chama
 * `soltarEnvio`; se ela fechar antes, quem manda é o fluxo de programados do
 * n8n, que passa a cada 5 minutos. Assim o clique nunca se perde, e os dois
 * nunca mandam o mesmo e-mail.
 */
const FOLGA_MS = 90_000;

/** Grava um e-mail por pessoa, cada um com o seu horário. Nada sai daqui. */
export async function criarEnvio(novo: NovoEnvio): Promise<EnvioCriado | Falha> {
    const usuario = await requireAuth(), lido = NOVO.safeParse(novo);
    if (!lido.success) return { ok: false, error: lido.error.issues[0].message };
    const a = lido.data, falta = faltaNoEmail(a.conteudo) ?? conferirAnexos(a.anexos);
    if (falta) return { ok: false, error: falta };
    const quando = a.quando ? new Date(a.quando) : null;
    if (quando && quando.getTime() <= Date.now()) return { ok: false, error: "Este horário já passou. Escolha outro." };
    try {
        const fora = await quemSaiu(), fichas = await fichasPor(a.leads), vai = new Map<string, { email: string; nome: string | null; leadId: string | null }>();
        for (const id of new Set(a.leads)) { const f = fichas.get(id), email = f && primeiroEmail(f); if (email && !vai.has(email)) vai.set(email, { email, nome: f.nome?.trim() || null, leadId: id }); }
        const colados = a.avulsos.map((x) => ({ email: x.email.trim().toLowerCase(), nome: x.nome?.trim() || null })).filter((x) => isValidEmail(x.email) && !vai.has(x.email)), donos = colados.length ? await donosDosEmails() : new Map<string, { leadId: string; nome: string | null }>();
        // Endereço que já está no CRM entra com a ficha: a resposta cai na escola certa.
        for (const c of colados) { const d = donos.get(c.email); vai.set(c.email, { email: c.email, nome: c.nome ?? d?.nome ?? null, leadId: d?.leadId ?? null }); }
        // A conversa com uma pessoa só não é lista: quem saiu dela ainda pode receber.
        const uma = vai.size === 1, pessoas = [...vai.values()].filter((p) => uma || !fora.has(p.email));
        if (!pessoas.length) return { ok: false, error: vai.size ? "Todos estes contatos pediram para sair da lista." : "Nenhum destes contatos tem e-mail." };

        let envioId: string | null = null;
        if (!uma) {
            const { data, error } = await banco().from("email_envios").insert({ criado_por: usuario, titulo: comNome(a.conteudo.assunto, null), publico: a.publico, assunto: a.conteudo.assunto, texto: a.conteudo.texto, fim: a.conteudo.fim, bloco: a.conteudo.bloco, modelo_id: a.modeloId, lembra_id: a.lembraId }).select("id").single();
            if (semEstrutura(error?.code)) return { ok: false, error: FALTA_BANCO };
            if (error) throw new Error(error.message);
            envioId = data.id as string;
        }
        const horas = horarios(pessoas.length, quando, a.porDia ?? MAXIMO_POR_DIA), ja = new Date(Date.now() + FOLGA_MS).toISOString(), simples = uma && !a.conteudo.bloco, base = casa();
        const linhas = pessoas.map((p, i) => {
            const id = randomUUID();
            return {
                id, lead_id: p.leadId, origem: uma ? "individual" : "massa", recipient_email: p.email, subject: comNome(a.conteudo.assunto, p.nome), status: "scheduled", scheduled_for: horas[i]?.toISOString() ?? ja,
                body: montarEmail(a.conteudo, { nome: p.nome, base, sair: uma ? null : `${base}/sair/${id}`, simples }), ...(a.anexos.length && { attachments: a.anexos }), ...(envioId && { envio_id: envioId, nome: p.nome }),
            };
        });
        for (const lote of lotes(linhas, 100)) {
            const { error } = await banco().from("email_sends").insert(lote);
            if (!error) continue;
            // Metade gravada sairia sem ninguém saber: apaga tudo e avisa.
            for (const l of lotes(linhas.map((x) => x.id), 100)) await banco().from("email_sends").delete().in("id", l).eq("status", "scheduled");
            if (envioId) await banco().from("email_envios").delete().eq("id", envioId);
            throw new Error(error.message);
        }
        return { ok: true, envioId, ids: linhas.map((l) => l.id), quantos: linhas.length, quando: quando ? linhas[0].scheduled_for : null, agora: linhas.flatMap((l, i) => (horas[i] ? [] : [l.id])) };
    } catch (e) { return falhou("criar envio", e, "Não deu para guardar o envio. Nada foi enviado."); }
}
async function donosDosEmails(): Promise<Map<string, { leadId: string; nome: string | null }>> {
    const m = new Map<string, { leadId: string; nome: string | null }>();
    for (let de = 0; ; de += PAGINA) {
        const { data, error } = await banco().from("Clientes _WhatsApp").select(COLUNAS_DA_FICHA).eq("canal", CANAL_ATIVO).order("id", { ascending: true }).range(de, de + PAGINA - 1);
        if (error) throw new Error(error.message);
        for (const f of data as unknown as Ficha[]) for (const e of Object.values(extractEmails(f))) if (!m.has(e.toLowerCase())) m.set(e.toLowerCase(), { leadId: f.id, nome: f.nome?.trim() || null });
        if (data.length < PAGINA) return m;
    }
}

const IDS = z.array(uuid).min(1).max(2000);
/** O tempo do Desfazer passou: entrega ao n8n. Só pega o que o fluxo de programados ainda não pode pegar. */
export async function soltarEnvio(ids: string[]): Promise<Feito> {
    await requireAuth();
    const lido = IDS.safeParse(ids);
    if (!lido.success) return { ok: false, error: SUMIU };
    try {
        const linhas: { id: string; recipient_email: string; subject: string; body: string; attachments: EmailAttachment[] | null; origem: string; gmail_thread_id: string | null }[] = [];
        for (const lote of lotes(lido.data, 100)) {
            const { data, error } = await banco().from("email_sends").update({ status: "pending" }).in("id", lote).eq("status", "scheduled").gt("scheduled_for", new Date().toISOString()).select("id, recipient_email, subject, body, attachments, origem, gmail_thread_id");
            if (error) throw new Error(error.message);
            linhas.push(...(data as typeof linhas));
        }
        if (!linhas.length) return { ok: true };
        // Uma resposta que volta a sair continua na conversa dela no Gmail.
        const daConversa = new Map<string, string>();
        for (const l of linhas) if (l.origem === "resposta" && l.gmail_thread_id) {
            const { data } = await banco().from("email_replies").select("gmail_message_id").eq("gmail_thread_id", l.gmail_thread_id).order("received_at", { ascending: false }).limit(1).maybeSingle();
            if (data?.gmail_message_id) daConversa.set(l.id, data.gmail_message_id);
        }
        const r = await entregarAoN8n(linhas.map((l) => l.id), linhas.map((l) => ({ sendId: l.id, to: l.recipient_email, subject: l.subject, body: l.body, attachments: l.attachments ?? [], ...(daConversa.has(l.id) && { replyTo: daConversa.get(l.id) }) })));
        return r.ok ? { ok: true } : r;
    } catch (e) { return falhou("soltar", e, "O envio não saiu agora. Ele sai sozinho em até 5 minutos."); }
}

/** Desfazer de quem acabou de mandar: some tudo, como se não tivesse clicado. */
export async function desfazerEnvio(ids: string[], envioId: string | null): Promise<Feito> {
    await requireAuth();
    const lido = IDS.safeParse(ids);
    if (!lido.success) return { ok: false, error: SUMIU };
    try {
        let apagados = 0;
        for (const lote of lotes(lido.data, 100)) { const { data, error } = await banco().from("email_sends").delete().in("id", lote).eq("status", "scheduled").select("id"); if (error) throw new Error(error.message); apagados += data.length; }
        if (apagados < lido.data.length) return { ok: false, error: apagados ? "Parte dos e-mails já tinha saído." : "Os e-mails já tinham saído." };
        if (envioId && uuid.safeParse(envioId).success) { const { error } = await banco().from("email_envios").delete().eq("id", envioId); if (error) console.error("[correio] desfazer:", error.message); }
        return { ok: true };
    } catch (e) { return falhou("desfazer", e, "Não deu para desfazer. Confira em Envios."); }
}

/** Para o que ainda não saiu. Devolve quais, para o Desfazer. */
export async function pararEnvio(alvo: { envioId: string } | { id: string }): Promise<{ ok: true; ids: string[] } | Falha> {
    await requireAuth();
    const id = "envioId" in alvo ? alvo.envioId : alvo.id;
    if (!uuid.safeParse(id).success) return { ok: false, error: SUMIU };
    const { data, error } = await banco().from("email_sends").update({ status: "canceled" }).eq("envioId" in alvo ? "envio_id" : "id", id).eq("status", "scheduled").select("id");
    if (error) return falhou("parar", error.message, "Não deu para parar o envio. Ele continua marcado.");
    return data.length ? { ok: true, ids: data.map((l) => l.id as string) } : { ok: false, error: "Não há mais nada para parar: já saiu." };
}
/** Tira da conta os convites de quem saiu da lista enquanto o envio estava parado. */
async function semQuemSaiu(ids: string[]): Promise<string[]> {
    const fora = await quemSaiu(), ficam: string[] = [];
    if (!fora.size) return ids;
    for (const lote of lotes(ids, 100)) {
        const { data, error } = await banco().from("email_sends").select("id, origem, recipient_email").in("id", lote);
        if (error) throw new Error(error.message);
        for (const l of data) if (l.origem !== "massa" || !fora.has(String(l.recipient_email).toLowerCase())) ficam.push(l.id);
    }
    return ficam;
}
const SO_QUEM_SAIU = "Quem faltava pediu para sair da lista.";
/** Volta a programar os parados. Quem perdeu a hora vai para a próxima manhã útil. */
export async function voltarEnvio(ids: string[]): Promise<Feito> {
    await requireAuth();
    const lido = IDS.safeParse(ids);
    if (!lido.success) return { ok: false, error: SUMIU };
    try {
        const agora = new Date(), limite = new Date(agora.getTime() + FOLGA_MS).toISOString(), manha = proximaManha(agora).toISOString(), vao = await semQuemSaiu(lido.data);
        if (!vao.length) return { ok: false, error: SO_QUEM_SAIU };
        for (const lote of lotes(vao, 100)) {
            const noPrazo = await banco().from("email_sends").update({ status: "scheduled" }).in("id", lote).eq("status", "canceled").gt("scheduled_for", limite);
            const perdidos = await banco().from("email_sends").update({ status: "scheduled", scheduled_for: manha }).in("id", lote).eq("status", "canceled");
            const erro = noPrazo.error ?? perdidos.error;
            if (erro) throw new Error(erro.message);
        }
        return { ok: true };
    } catch (e) { return falhou("voltar", e, NAO_SALVOU); }
}

/**
 * Manda para outro endereço um que não chegou, e corrige a ficha. Ficha sem
 * e-mail nenhum ganha este.
 * É um e-mail novo: o antigo fica no histórico e sai da conta do envio.
 */
export async function mandarDeNovo(id: string, para: string): Promise<{ ok: true; id: string; /** O campo da ficha que mudou. */ campo: EmailFieldKey | null; /** O que estava nele. */ antes: string | null } | Falha> {
    await requireAuth();
    const email = para.trim().toLowerCase();
    if (!uuid.safeParse(id).success) return { ok: false, error: SUMIU };
    if (!isValidEmail(email)) return { ok: false, error: "Este endereço não parece certo." };
    try {
        const { data: l, error } = await banco().from("email_sends").select("*").eq("id", id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!l) return { ok: false, error: SUMIU };
        const novo = randomUUID(), { envio_id, nome, origem } = l as { envio_id?: string | null; nome?: string | null; origem: string };
        const { error: e } = await banco().from("email_sends").insert({ id: novo, lead_id: l.lead_id, origem: origem === "resposta" ? "individual" : origem, recipient_email: email, subject: l.subject, body: String(l.body).replaceAll(`/sair/${id}`, `/sair/${novo}`), status: "scheduled", scheduled_for: new Date(Date.now() + FOLGA_MS).toISOString(), ...(l.attachments && { attachments: l.attachments }), ...(envio_id && { envio_id, nome }) });
        if (e) throw new Error(e.message);
        if (envio_id) { const r = await banco().from("email_sends").update({ envio_id: null }).eq("id", id); if (r.error) console.error("[correio] tirar o antigo do envio:", r.error.message); }
        let campo: EmailFieldKey | null = null, antes: string | null = null;
        if (l.lead_id) {
            const f = (await fichasPor([l.lead_id])).get(l.lead_id), ruins = new Set(String(l.recipient_email).toLowerCase().split(/[,\s]+/));
            campo = f ? (EMAIL_FIELD_ORDER.find((k) => ruins.has(f[k]?.trim().toLowerCase() ?? "")) ?? (EMAIL_FIELD_ORDER.some((k) => f[k]?.trim()) ? null : "email")) : null;
            antes = (campo && f?.[campo]) || null;
            if (campo) { const r = await banco().from("Clientes _WhatsApp").update({ [campo]: email }).eq("id", l.lead_id); if (r.error) { console.error("[correio] corrigir a ficha:", r.error.message); campo = null; } }
        }
        return { ok: true, id: novo, campo, antes };
    } catch (e) { return falhou("mandar de novo", e, "Não deu para mandar de novo. Tente daqui a pouco."); }
}
/** Volta atrás enquanto não saiu: o antigo retoma o lugar dele no envio, e a ficha, o endereço de antes. */
export async function desfazerDeNovo(novo: string, antigo: string, campo: EmailFieldKey | null, antes: string | null): Promise<Feito> {
    await requireAuth();
    const ids = IDS.safeParse([novo, antigo]), c = z.enum(EMAIL_FIELD_ORDER).nullable().safeParse(campo);
    if (!ids.success || !c.success || (antes !== null && !isValidEmail(antes.trim()))) return { ok: false, error: SUMIU };
    try {
        const { data, error } = await banco().from("email_sends").select("*").in("id", ids.data);
        if (error) throw new Error(error.message);
        const n = data.find((l) => l.id === novo), a = data.find((l) => l.id === antigo);
        if (!n || !a) return { ok: false, error: SUMIU };
        const foi = await desfazerEnvio([novo], null);
        if (!foi.ok) return { ok: false, error: "O e-mail já tinha saído." };
        if (n.envio_id) { const r = await banco().from("email_sends").update({ envio_id: n.envio_id }).eq("id", antigo); if (r.error) throw new Error(r.error.message); }
        // Só se ninguém mexeu na ficha nesse meio tempo.
        if (c.data && a.lead_id) { const r = await banco().from("Clientes _WhatsApp").update({ [c.data]: antes }).eq("id", a.lead_id).eq(c.data, n.recipient_email); if (r.error) throw new Error(r.error.message); }
        return { ok: true };
    } catch (e) { return falhou("desfazer o de novo", e, "O e-mail não sai mais, mas a ficha ficou com o endereço novo. Confira."); }
}
/** O que falhou por problema nosso: um só, ou todos de um envio. Os de endereço errado ficam: mandar igual voltaria igual. */
export async function tentarFalhas(alvo: { envioId: string } | { id: string }): Promise<{ ok: true; ids: string[] } | Falha> {
    await requireAuth();
    const id = "envioId" in alvo ? alvo.envioId : alvo.id;
    if (!uuid.safeParse(id).success) return { ok: false, error: SUMIU };
    try {
        const { data: falhas, error } = await banco().from("email_sends").select("id").eq("envioId" in alvo ? "envio_id" : "id", id).eq("status", "failed");
        if (error) throw new Error(error.message);
        const vao = await semQuemSaiu(falhas.map((l) => l.id as string)), ids: string[] = [];
        if (!vao.length) return { ok: false, error: falhas.length ? SO_QUEM_SAIU : SUMIU };
        for (const lote of lotes(vao, 100)) {
            const r = await banco().from("email_sends").update({ status: "scheduled", error: null, scheduled_for: new Date(Date.now() + FOLGA_MS).toISOString() }).in("id", lote).eq("status", "failed").select("id");
            if (r.error) throw new Error(r.error.message);
            ids.push(...r.data.map((l) => l.id as string));
        }
        return { ok: true, ids };
    } catch (e) { return falhou("tentar de novo", e, NAO_SALVOU); }
}

/** Uma cópia para quem está usando o CRM, com o nome do primeiro da lista. */
export async function testarEmMim(conteudo: Conteudo, anexos: EmailAttachment[], nome: string | null, simples: boolean): Promise<{ ok: true; para: string } | Falha> {
    const usuario = await requireAuth(), c = CONTEUDO.safeParse(conteudo), x = ANEXOS.safeParse(anexos);
    if (!c.success || !x.success) return { ok: false, error: "Confira o texto e os anexos." };
    const falta = faltaNoEmail(c.data) ?? conferirAnexos(x.data);
    if (falta) return { ok: false, error: falta };
    try {
        const { data: eu, error } = await banco().from("users").select("email").eq("clerk_id", usuario).maybeSingle();
        if (error) throw new Error(error.message);
        if (!eu?.email) return { ok: false, error: "Não achei o seu e-mail na conta do CRM." };
        const body = montarEmail(c.data, { nome, base: casa(), sair: simples ? null : `${casa()}/sair/teste`, simples }), subject = `[Teste] ${comNome(c.data.assunto, nome)}`;
        const { data, error: e } = await banco().from("email_sends").insert({ lead_id: null, origem: "teste", recipient_email: eu.email, subject, body, status: "pending", ...(x.data.length && { attachments: x.data }) }).select("id").single();
        if (e) throw new Error(e.message);
        const r = await entregarAoN8n([data.id], [{ sendId: data.id, to: eu.email, subject, body, attachments: x.data }]);
        return r.ok ? { ok: true, para: eu.email } : r;
    } catch (e) { return falhou("teste", e, "O teste não saiu. Tente de novo."); }
}

// =============================================
// CONTATOS ACHADOS NO WHATSAPP
// =============================================

/** Grava na ficha só de quem continua sem e-mail. Devolve quem mudou. */
export async function guardarEmails(itens: { leadId: string; email: string }[]): Promise<{ ok: true; guardados: { leadId: string; email: string }[] } | Falha> {
    await requireAuth();
    const lido = z.array(z.object({ leadId: uuid, email: z.string().refine(isValidEmail) })).min(1).max(500).safeParse(itens);
    if (!lido.success) return { ok: false, error: "Um destes endereços não está certo." };
    try {
        const fichas = await fichasPor(lido.data.map((i) => i.leadId)), vai = lido.data.filter((i) => { const f = fichas.get(i.leadId); return f && !primeiroEmail(f); }), guardados: typeof vai = [];
        for (const lote of lotes(vai, 10)) for (const r of await Promise.all(lote.map(async (i) => ({ i, r: await banco().from("Clientes _WhatsApp").update({ email: i.email.toLowerCase() }).eq("id", i.leadId) })))) { if (r.r.error) console.error("[correio] guardar e-mail:", r.r.error.message); else guardados.push({ leadId: r.i.leadId, email: r.i.email.toLowerCase() }); }
        return vai.length && !guardados.length ? { ok: false, error: NAO_SALVOU } : { ok: true, guardados };
    } catch (e) { return falhou("guardar e-mails", e, NAO_SALVOU); }
}
/** Desfazer: tira só o que ainda está como foi guardado. */
export async function tirarEmails(itens: { leadId: string; email: string }[]): Promise<Feito> {
    await requireAuth();
    const lido = z.array(z.object({ leadId: uuid, email: z.string() })).max(500).safeParse(itens);
    if (!lido.success) return { ok: false, error: NAO_SALVOU };
    for (const lote of lotes(lido.data, 10)) for (const { error } of await Promise.all(lote.map((i) => banco().from("Clientes _WhatsApp").update({ email: null }).eq("id", i.leadId).eq("email", i.email)))) if (error) return falhou("tirar e-mails", error.message, "Nem todos voltaram. Confira as fichas.");
    return { ok: true };
}

// =============================================
// MODELOS
// =============================================

export type Modelo = { id: string; nome: string; conteudo: Conteudo };
export async function getModelos(): Promise<{ ok: true; modelos: Modelo[]; completo: boolean } | Falha> {
    await requireAuth();
    const { data, error } = await banco().from("email_modelos").select("*").is("tirado_em", null).order("created_at", { ascending: true }).order("nome", { ascending: true });
    if (semEstrutura(error?.code)) return { ok: true, modelos: [], completo: false };
    if (error) return falhou("modelos", error.message, "Não deu para carregar os modelos.");
    return { ok: true, completo: true, modelos: data.map((l) => ({ id: l.id, nome: l.nome, conteudo: conteudoDe(l) })) };
}
/** Sem id, cria. */
export async function salvarModelo(id: string | null, nome: string, conteudo: Conteudo): Promise<{ ok: true; modelo: Modelo } | Falha> {
    await requireAuth();
    const n = z.string().trim().min(1, "Dê um nome ao modelo.").max(80, "Use até 80 letras no nome.").safeParse(nome), c = CONTEUDO.safeParse(conteudo);
    if (!n.success) return { ok: false, error: n.error.issues[0].message };
    if (!c.success || (id && !uuid.safeParse(id).success)) return { ok: false, error: "Confira o texto do modelo." };
    const valores = { nome: n.data, assunto: c.data.assunto, texto: c.data.texto, fim: c.data.fim, bloco: c.data.bloco, updated_at: new Date().toISOString() };
    const { data, error } = await (id ? banco().from("email_modelos").update(valores).eq("id", id) : banco().from("email_modelos").insert(valores)).select("id").maybeSingle();
    if (semEstrutura(error?.code)) return { ok: false, error: FALTA_BANCO };
    if (error) return falhou("salvar modelo", error.message, NAO_SALVOU);
    return data ? { ok: true, modelo: { id: data.id, nome: n.data, conteudo: c.data } } : { ok: false, error: "Este modelo não existe mais." };
}
export async function tirarModelo(id: string, tirar: boolean): Promise<Feito> {
    await requireAuth();
    if (!uuid.safeParse(id).success) return { ok: false, error: "Este modelo não existe mais." };
    const { error } = await banco().from("email_modelos").update({ tirado_em: tirar ? new Date().toISOString() : null }).eq("id", id);
    return error ? falhou("tirar modelo", error.message, NAO_SALVOU) : { ok: true };
}

// =============================================
// O QUE A IA ESCREVE
// =============================================

const PEDIDO = z.string().trim().min(3, "Diga em poucas palavras o que o e-mail deve dizer.").max(1000, "Use até 1.000 letras no pedido.");
async function conversaDaResposta(respostaId: string): Promise<Conversa | null> {
    const { data, error } = await banco().from("email_replies").select("email_send_id, gmail_thread_id").eq("id", respostaId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const c = montarConversas(await lerEnviosComRespostas((colunas, comRespostas) => {
        const q = banco().from("email_sends").select(colunas).or(`id.eq.${data.email_send_id},gmail_thread_id.eq.${data.gmail_thread_id}`).limit(40);
        return comRespostas ? q.order("received_at", { referencedTable: "email_replies", ascending: true }) : q;
    }))[0];
    const f = c?.leadId ? (await fichasPor([c.leadId])).get(c.leadId) : undefined;
    return c ? { id: c.id, grupo: "responder", leadId: f?.id ?? null, telefone: f ? String(f.telefone) : null, nome: f ? nomeDa(f) : (c.nome ?? c.recipientEmail), pessoa: null, email: c.recipientEmail, assunto: c.subject, em: c.lastActivityAt, naoLidas: [], mensagens: c.messages, respostaId, resumo: c.resumoIa, etapaId: null, envioId: c.envioId, ultimoEnvio: c.ultimoEnvioId, programadoPara: null, erro: null, sugestao: null } : null;
}
const daIa = (onde: string, e: unknown): Falha => (e instanceof Recusa ? { ok: false, error: e.message } : falhou(onde, e, "O assistente não respondeu agora. Tente de novo."));

/** O que a escola quer, em duas frases. Cada resposta é lida uma vez: depois disso vem do banco. */
export async function resumirEmail(respostaId: string): Promise<{ ok: true; resumo: string } | Falha> {
    await requireAuth();
    if (!uuid.safeParse(respostaId).success) return { ok: false, error: SUMIU };
    try {
        const c = await conversaDaResposta(respostaId);
        if (!c) return { ok: false, error: SUMIU };
        if (c.resumo) return { ok: true, resumo: c.resumo };
        const resumo = await resumirResposta(c.nome, c.assunto, c.mensagens), { error } = await banco().from("email_replies").update({ resumo_ia: resumo }).eq("id", respostaId);
        if (error && !semEstrutura(error.code)) console.error("[correio] guardar resumo:", error.message);
        return { ok: true, resumo };
    } catch (e) { return daIa("resumir", e); }
}
/** Um texto para a pessoa conferir e mandar. */
export async function rascunharEmail(respostaId: string, pedido: string | null, passeio: string | null): Promise<{ ok: true; texto: string } | Falha> {
    const usuario = await requireAuth();
    if (!uuid.safeParse(respostaId).success) return { ok: false, error: SUMIU };
    try {
        const [c, eu] = await Promise.all([conversaDaResposta(respostaId), banco().from("users").select("name").eq("clerk_id", usuario).maybeSingle()]);
        if (!c) return { ok: false, error: SUMIU };
        const tags = c.leadId ? await banco().from("lead_labels").select("label_id").eq("lead_id", c.leadId) : null, nomes = tags?.data?.length ? await banco().from("labels").select("name").in("id", tags.data.map((t) => t.label_id)) : null;
        const publicos = [...new Set((nomes?.data ?? []).flatMap((l) => publicoDaEtiqueta(String(l.name)) ?? []))];
        return { ok: true, texto: await escreverResposta({ publico: publicos.length === 1 ? PUBLICOS.find(([id]) => id === publicos[0])![1] : null, escola: c.nome, assunto: c.assunto, mensagens: c.mensagens, quem: eu.data?.name ?? null, passeio: passeio?.slice(0, 200) ?? null, pedido: pedido?.trim().slice(0, 1000) || null }) };
    } catch (e) { return daIa("rascunhar", e); }
}
export async function escreverComIa(pedido: string, publico: string): Promise<({ ok: true } & EnvioEscrito) | Falha> {
    await requireAuth();
    const p = PEDIDO.safeParse(pedido);
    if (!p.success) return { ok: false, error: p.error.issues[0].message };
    try { return { ok: true, ...(await escreverEnvio(p.data, String(publico).slice(0, 200))) }; } catch (e) { return daIa("escrever envio", e); }
}
