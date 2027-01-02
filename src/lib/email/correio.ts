import { diaDaSemana, DIAS_LONGOS, feriadoEm, mesDe, numeroDoDia } from "@/lib/agenda";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { semAcento, somarDias } from "@/lib/quadro";
import type { EmailAttachment, EmailConversation, EmailSendStatus, EmailThreadMessage } from "@/lib/types/email";
import { isValidEmail } from "./format";
import type { Conteudo } from "./montar";

/** As regras da tela de E-mails, sem banco e sem tela. */

// ------------------------------------------------------------ quem escreveu
/** Aviso de que não chegou, e não alguém escrevendo de volta. */
export function ehDevolucao(de: string, assunto: string | null): boolean {
    const quem = de.toLowerCase();
    return quem.startsWith("mailer-daemon@") || quem.startsWith("postmaster@") || /delivery status notification|undeliverable|returned mail/i.test(assunto || "");
}
/** "Estou de férias" não é resposta: ninguém leu. */
export const ehAutomatica = (assunto: string | null) => /^(resposta autom[aá]tica|automatic reply|auto(matic)?[- ]?(reply|resposta)|out of office|fora do escrit[oó]rio|aus[eê]ncia)/i.test((assunto || "").trim());

// ------------------------------------------------------------ caixa
export const GRUPOS = [["responder", "Para responder"], ["escola", "Esperando a escola"], ["programado", "Programados"], ["voltou", "Não chegaram"]] as const;
export type Grupo = (typeof GRUPOS)[number][0];
export type Conversa = {
    id: string; grupo: Grupo; leadId: string | null; telefone: string | null;
    /** A escola ou, sem ficha, o endereço. */ nome: string;
    /** Quem escreveu de lá. */ pessoa: string | null;
    email: string; assunto: string; em: string; naoLidas: string[]; mensagens: EmailThreadMessage[];
    /** A última que a escola mandou: é a ela que se responde. */ respostaId: string | null; resumo: string | null;
    etapaId: string | null; envioId: string | null;
    /** O último que saiu daqui: é ele que se manda de novo, ou que se para. */ ultimoEnvio: string; programadoPara: string | null; erro: string | null;
    /** Não chegou: outro endereço desta escola, e onde estava. */ sugestao: { email: string; de: string } | null;
};
/** Conversa parada pela equipe não aparece na caixa. */
export function grupoDaConversa(c: Pick<EmailConversation, "messages" | "status">): Grupo | null {
    const ultima = c.messages.at(-1), viva = c.messages.filter((m) => !m.devolucao && !(m.direcao === "recebido" && m.automatica)).at(-1);
    if (!ultima || !viva) return null;
    if (c.status === "canceled") return c.messages.length > 1 ? "escola" : null;
    if (c.status === "scheduled") return "programado";
    if (c.status === "failed" || ultima.devolucao) return "voltou";
    return viva.direcao === "recebido" ? "responder" : "escola";
}

// ------------------------------------------------------------ envios
/** Cada bolinha de um envio é uma pessoa. */
export type Situacao = "respondeu" | "chegou" | "nao" | "fila" | "parado";
export type Ponto = { id: string; s: Situacao; nome: string; email: string; leadId: string | null; erro: string | null };
export type Envio = {
    id: string; titulo: string; publico: string; criadoEm: string; conteudo: Conteudo; modeloId: string | null; lembraId: string | null; anexos: EmailAttachment[];
    pontos: Ponto[]; /** O primeiro que ainda vai sair. */ proximo: string | null; /** Já entregue ao n8n, um a um. */ saindo: boolean; /** Quando o último saiu. */ ultimo: string | null;
};
export function situacaoDoEnvio(status: EmailSendStatus, respostas: { from_email: string; subject: string | null }[]): Situacao {
    if (respostas.some((r) => !ehDevolucao(r.from_email, r.subject) && !ehAutomatica(r.subject))) return "respondeu";
    if (status === "failed" || respostas.some((r) => ehDevolucao(r.from_email, r.subject))) return "nao";
    return status === "sent" ? "chegou" : status === "canceled" ? "parado" : "fila";
}
export const contar = (pontos: Ponto[], s: Situacao) => pontos.reduce((n, p) => n + (p.s === s ? 1 : 0), 0);

// ------------------------------------------------------------ quando sai
/** O Gmail comum para em 500 por dia. A folga é para a conversa do dia a dia. */
export const MAXIMO_POR_DIA = 400;
export const AOS_POUCOS = 20;
const util = (dia: string) => ![0, 6].includes(diaDaSemana(dia)) && !feriadoEm(dia);
export function proximoDiaUtil(dia: string): string { let d = somarDias(dia, 1); while (!util(d)) d = somarDias(d, 1); return d; }
/** São Paulo não tem horário de verão. */
export const emSaoPaulo = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);
export const proximaManha = (agora: Date) => emSaoPaulo(proximoDiaUtil(diaEmSaoPaulo(agora)), "08:30");
/**
 * Um horário por e-mail. Sem `quando`, os primeiros saem já (`null`). Passou do
 * tanto por dia, o resto vai para os dias úteis seguintes, na mesma hora.
 */
export function horarios(n: number, quando: Date | null, porDia: number): (Date | null)[] {
    const hora = quando ? quando.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }) : "08:30";
    let dia = diaEmSaoPaulo(quando ?? new Date()), vez: Date | null = quando;
    return Array.from({ length: n }, (_, i) => {
        if (i && i % porDia === 0) vez = emSaoPaulo((dia = proximoDiaUtil(dia)), hora);
        return vez;
    });
}
export function quandoSai(iso: string, agora: Date): string {
    const d = new Date(iso), dia = diaEmSaoPaulo(d), hoje = diaEmSaoPaulo(agora), [h, m] = d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).split(":"), hora = `${Number(h)}h${m === "00" ? "" : m}`;
    const nome = dia === hoje ? "hoje" : dia === somarDias(hoje, 1) ? "amanhã" : dia > hoje && dia <= somarDias(hoje, 6) ? DIAS_LONGOS[diaDaSemana(dia)] : `${numeroDoDia(dia)} de ${mesDe(dia)}`;
    return `${nome}, ${hora}`;
}

// ------------------------------------------------------------ endereços colados
export type Endereco = { email: string; nome: string | null };
export type Colados = { bons: Endereco[]; errados: { texto: string; certo: string | null }[] };
const ACHA = /[^\s,;<>()"'[\]|:]+@[^\s,;<>()"'[\]|:]+/g;
const TROCAS: [RegExp, string][] = [
    [/^(gmial|gmai|gamil|gmal|gnail|gmil|gmaill|gemail)\.com(\.br)?$/, "gmail.com"], [/^gmail\.(com\.br|con|co|cm|comm|om|br)$/, "gmail.com"], [/^(hotmal|hotmial|hotmai|hotmil|hormail|hotmaill)\.com(\.br)?$/, "hotmail.com"],
    [/^hotmail\.(con|co|cm|comm|om)$/, "hotmail.com"], [/^(outlok|outloook|outlock|outllook)\.com(\.br)?$/, "outlook.com"], [/^(yaho|yhaoo|yahooo)\.com(\.br)?$/, "yahoo.com$2"], [/^(.+)\.combr$/, "$1.com.br"], [/^(.+)\.con(\.br)?$/, "$1.com$2"], [/^(.+)\.com\.b$/, "$1.com.br"],
];
/** O endereço que a pessoa quis escrever, quando o erro é conhecido. */
export function enderecoCerto(email: string): string | null {
    const [quem, dominio = ""] = email.toLowerCase().split("@"), sem = dominio.replace(/\.{2,}/g, ".").replace(/^\.|\.$/g, ""), troca = TROCAS.find(([r]) => r.test(sem));
    const novo = `${quem}@${troca ? sem.replace(troca[0], troca[1]) : sem}`;
    return novo !== email.toLowerCase() && isValidEmail(novo) ? novo : null;
}
const limparNome = (t: string) => { const n = t.replace(/[<>;,|\t"()[\]]+/g, " ").replace(/\b(e-?mail|contato)\b\s*:?/gi, " ").replace(/^[\s\-–—:.]+|[\s\-–—:.]+$/g, "").replace(/\s{2,}/g, " "); return /\p{L}{2,}/u.test(n) && n.length <= 80 ? n : null; };
/** Aceita do jeito que vier: planilha, lista do Outlook, um por linha. O nome, quando vem junto, é aproveitado. */
export function lerEnderecos(texto: string): Colados {
    const bons = new Map<string, Endereco>(), errados = new Map<string, string | null>();
    const guardar = (pedaco: string, cru: string) => {
        const email = cru.toLowerCase().replace(/^[.\-]+|[.\-]+$/g, ""), certo = enderecoCerto(email);
        if (certo || !isValidEmail(email) || !/^[\w.+%&'*/=?^`{|}~!#$-]+@[a-z0-9.-]+$/i.test(email)) { errados.set(cru, certo); return; }
        if (!bons.has(email) || !bons.get(email)!.nome) bons.set(email, { email, nome: limparNome(pedaco.replace(cru, " ")) });
    };
    for (const linha of texto.split(/\n+/)) {
        const achados = linha.match(ACHA) ?? [];
        if (achados.length === 1) guardar(linha, achados[0]);
        else for (const pedaco of linha.split(/[,;]+/)) { const a = pedaco.match(ACHA) ?? []; for (const cru of a) guardar(a.length === 1 ? pedaco : cru, cru); }
    }
    return { bons: [...bons.values()], errados: [...errados].map(([t, certo]) => ({ texto: t, certo })) };
}

// ------------------------------------------------------------ contatos
export type Contato = {
    id: string; nome: string; telefone: string; /** O primeiro que existe: principal, coordenadora, diretora, escola. */ email: string | null; etiquetas: string[]; etapaId: string | null; passeou: boolean;
    /** Sem e-mail na ficha, mas escreveu um no WhatsApp. */ achado: { email: string; em: string } | null; /** Pediu para sair da lista. */ saiu: boolean;
};
/** As etiquetas de público da equipe, como "GUARULHOS - PARTICULAR", viram quatro grupos. */
export const PUBLICOS = [["particular", "Escola particular", /particular/], ["publica", "Escola pública", /publica/], ["transportador", "Transportador", /transportador/], ["agencia", "Agência", /agencia/]] as const;
export type Publico = (typeof PUBLICOS)[number][0];
export const publicoDaEtiqueta = (nome: string): Publico | null => PUBLICOS.find(([, , r]) => r.test(semAcento(nome)))?.[0] ?? null;

/** O e-mail que a pessoa escreveu na conversa. Os da casa não servem. */
export function emailNoTexto(texto: string): string | null {
    for (const cru of texto.match(ACHA) ?? []) { const e = cru.toLowerCase().replace(/^[.\-*_~]+|[.\-*_~]+$/g, ""), certo = enderecoCerto(e) ?? e; if (isValidEmail(certo) && !/@(.*\.)?alegrando|@example\./.test(certo)) return certo; }
    return null;
}

// ------------------------------------------------------------ para quem
/** Quem entra num envio. Várias escolhas somam. */
export type PublicoDoEnvio = { publicos: Publico[]; passearam: boolean; etiquetas: string[]; leads: string[]; lembra: string | null };
export type EnvioPronto = { conteudo: Conteudo; assuntos: string[]; para: PublicoDoEnvio; /** Como a equipe lê, com a conta. */ rotulo: string; quantos: number };
export function escolher(contatos: Contato[], etiquetas: { id: string; nome: string }[], p: PublicoDoEnvio): Contato[] {
    const doPublico = new Map(etiquetas.map((e) => [e.id, publicoDaEtiqueta(e.nome)])), ids = new Set(p.leads), marcadas = new Set(p.etiquetas);
    return contatos.filter((c) => ids.has(c.id) || (p.passearam && c.passeou) || c.etiquetas.some((e) => marcadas.has(e) || p.publicos.includes(doPublico.get(e) as Publico)));
}
