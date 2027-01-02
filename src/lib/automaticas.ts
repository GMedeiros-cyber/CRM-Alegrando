import { FOLLOWUP_TOLERANCIA_DIAS } from "./followup-regra";
import { diaEmSaoPaulo, minutosEmSaoPaulo } from "./hora-sao-paulo";
import { applyPlaceholders } from "./settings_helper";
import { catalogoDaMensagem, partesDaMensagem, type ChaveMensagem } from "./mensagem-placeholders";

/**
 * As mensagens que saem sozinhas depois do passeio: quando, se saem e para quem.
 * Puro: o cron, a tela de Modelos, a ficha e o Dashboard perguntam aqui, para
 * nenhum deles prometer um envio que o outro não faz.
 *
 * As regras gerais moram em `crm_settings.automaticas`. Sem a linha, valem as de
 * fábrica, que são o que o CRM sempre fez.
 */
export type TipoAutomatico = "avaliacao" | "followup";
export type Regra = { ligada: boolean; dias: number; hora: string };
export type Automaticas = Record<TipoAutomatico, Regra>;
export const TIPOS: TipoAutomatico[] = ["avaliacao", "followup"];
export const CHAVE_AUTOMATICAS = "automaticas";
export const CHAVE_PULADAS = "automaticas_puladas";
export const CHAVE_DO_TEXTO: Record<TipoAutomatico, ChaveMensagem> = { avaliacao: "avaliacao_mensagem", followup: "followup_mensagem" };

/** As horas em que o agendador do banco roda. Fora delas a mensagem ficaria esperando uma rodada que não vem. */
export const HORAS_DO_ENVIO = ["08:00", "09:00", "10:00", "12:00", "14:00", "16:00", "18:00"] as const;
export const DIAS_PARA_ESCOLHER: Record<TipoAutomatico, number[]> = { avaliacao: [1, 2, 3], followup: [30, 45, 60, 90] };
export const DE_FABRICA: Automaticas = { avaliacao: { ligada: true, dias: 1, hora: "09:00" }, followup: { ligada: true, dias: 45, hora: "09:00" } };

/** O menor e o maior prazo de cada uma. Avaliação pedida semanas depois não faz sentido. */
export const LIMITE_DE_DIAS: Record<TipoAutomatico, [number, number]> = { avaliacao: [1, 7], followup: [2, 365] };
/** Confere peça por peça. Sem zod de propósito: este arquivo também vai para o navegador. */
export function regraCerta(tipo: TipoAutomatico, r: unknown): Regra {
    const { ligada, dias, hora } = (r ?? {}) as Partial<Regra>, [menor, maior] = LIMITE_DE_DIAS[tipo];
    if (typeof ligada !== "boolean" || !Number.isInteger(dias) || dias! < menor || dias! > maior || !(HORAS_DO_ENVIO as readonly string[]).includes(hora ?? "")) throw new Error(`regra inválida: ${tipo}`);
    return { ligada, dias: dias!, hora: hora! };
}
/**
 * Lança com texto estragado: cair na regra de fábrica religaria em silêncio uma
 * mensagem que a equipe desligou.
 */
export function lerRegras(valor: string | null | undefined): Automaticas {
    if (!valor) return DE_FABRICA;
    const cru = JSON.parse(valor) as Partial<Record<TipoAutomatico, unknown>>;
    return {
        avaliacao: cru.avaliacao === undefined ? DE_FABRICA.avaliacao : regraCerta("avaliacao", cru.avaliacao),
        followup: cru.followup === undefined ? DE_FABRICA.followup : regraCerta("followup", cru.followup),
    };
}

// ---------------------------------------------------------------- por escola
export type LeadAutomatico = { id: string; ultimo_passeio: string; followup_dias: number | null; followup_hora: string | null; followup_enviado: boolean | null };
/**
 * O prazo desta escola. 45 dias e "09:00" são o que o banco põe em todo lead
 * novo: aí vale a regra geral. Quem escolhe 9h na ficha fica gravado "09:00:00".
 */
export const horaEscolhida = (h: string) => (h === DE_FABRICA.followup.hora ? `${h}:00` : h);
export function prazoDoLead(l: Pick<LeadAutomatico, "followup_dias" | "followup_hora">, regras: Automaticas) {
    const propriaHora = l.followup_hora && l.followup_hora !== DE_FABRICA.followup.hora ? l.followup_hora.slice(0, 5) : null;
    const dias = l.followup_dias && l.followup_dias !== DE_FABRICA.followup.dias ? l.followup_dias : regras.followup.dias;
    return { dias, hora: propriaHora ?? regras.followup.hora, horaDaAvaliacao: propriaHora ?? regras.avaliacao.hora };
}
/** Um envio pulado vale para aquele passeio: no próximo, a escola volta para a fila. */
export const chaveDoEnvio = (tipo: TipoAutomatico, leadId: string, passeio: string) => `${tipo}|${leadId}|${passeio.slice(0, 10)}`;
const CHAVE = /^(avaliacao|followup)\|[0-9a-f-]{36}\|\d{4}-\d{2}-\d{2}$/;
export const chaveValida = (c: string) => CHAVE.test(c);
export function lerPuladas(valor: string | null | undefined): Set<string> {
    const cru: unknown = valor ? JSON.parse(valor) : [];
    if (!Array.isArray(cru)) throw new Error("lista de envios pulados inválida");
    return new Set(cru.filter((c): c is string => typeof c === "string" && chaveValida(c)));
}

const mais = (dia: string, n: number) => { const d = new Date(`${dia.slice(0, 10)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const minutos = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + (b || 0); };

/** Dia e hora em que a mensagem sai, ou `null` se ela não sai mais. */
export function quandoSai(tipo: TipoAutomatico, l: LeadAutomatico, regras: Automaticas, agora: Date): { dia: string; hora: string } | null {
    const p = prazoDoLead(l, regras), hoje = diaEmSaoPaulo(agora), agoraMin = minutosEmSaoPaulo(agora);
    if (tipo === "avaliacao") {
        const dia = mais(l.ultimo_passeio, regras.avaliacao.dias), h = p.horaDaAvaliacao;
        return dia > hoje || (dia === hoje && agoraMin < minutos(h)) ? { dia, hora: h } : null;
    }
    if (l.followup_enviado) return null;
    const vence = mais(l.ultimo_passeio, p.dias), fim = mais(vence, FOLLOWUP_TOLERANCIA_DIAS);
    const proxima = agoraMin < minutos(p.hora) ? hoje : mais(hoje, 1), dia = vence > proxima ? vence : proxima;
    return dia <= fim ? { dia, hora: p.hora } : null;
}

// ------------------------------------------------------------------ o texto
/** O que está errado ou fraco num texto, e o que o botão ao lado faz. */
export type Problema = { texto: string; botao: string; como: "arrumar" | "encurtar"; grave: boolean };
/** O que a mensagem existe para levar. Sem isso, ela sai e não serve. */
const LINK_QUE_LEVA: Partial<Record<ChaveMensagem, { chave: string; falta: string; frase: string }>> = {
    avaliacao_mensagem: { chave: "link_google", falta: "O link do Google não está no texto. A escola não tem onde avaliar.", frase: "{link_google}" },
    pos_passeio_mensagem: { chave: "link", falta: "O link das fotos, que vocês colam na hora, não está no texto.", frase: "As fotos do passeio estão aqui: {link}" },
};
const ENDERECO_ENTRE_CHAVES = /\{\{?\s*(https?:\/\/[^{}\s]+)\s*\}?\}/g;
const temLink = (texto: string, chave: string) => new RegExp(`\\{\\{?\\s*(${chave === "link" ? "link|link_google" : "link_google|link"})\\s*\\}?\\}`, "i").test(texto);
const LONGO = 420;

export function problemaDaMensagem(chave: ChaveMensagem, texto: string): Problema | null {
    const leva = LINK_QUE_LEVA[chave], preso = new RegExp(ENDERECO_ENTRE_CHAVES.source).test(texto), falta = !!leva && !temLink(texto, leva.chave);
    if (preso) return { texto: `O link está entre chaves, e a escola recebe ele quebrado.${falta ? ` ${leva.falta}` : ""}`, botao: "Corrigir o texto", como: "arrumar", grave: true };
    if (falta && texto.trim()) return { texto: leva.falta, botao: "Pôr o link", como: "arrumar", grave: true };
    const paragrafos = texto.split(/\n\s*\n/).filter((p) => p.trim()).length;
    if (texto.length <= LONGO && paragrafos <= 5) return null;
    return { texto: `São ${paragrafos > 5 ? `${paragrafos} parágrafos` : `${texto.length} letras`} no WhatsApp.${chave === "followup_mensagem" && /avalia|opini/i.test(texto) ? " E o texto volta a pedir a opinião, que já foi pedida logo depois do passeio." : ""} Mensagem curta é mais respondida.`, botao: "Ver uma versão curta", como: "encurtar", grave: false };
}
/** Tira o endereço das chaves e põe o link que faltava. Não pede nada à IA: é sempre o mesmo conserto. */
export function arrumarMensagem(chave: ChaveMensagem, texto: string): string {
    const limpo = texto.replace(ENDERECO_ENTRE_CHAVES, "$1"), leva = LINK_QUE_LEVA[chave];
    return !leva || temLink(limpo, leva.chave) ? limpo : `${limpo.trimEnd()}\n\n${leva.frase}`;
}
export const desconhecidos = (chave: ChaveMensagem, texto: string) => [...new Set(partesDaMensagem(texto, catalogoDaMensagem(chave)).filter((p) => p.tipo === "desconhecido").map((p) => p.valor))];

/** O texto pronto para uma escola. Contato sem nome salvo recebe "Olá!", e não "Olá Olá!" nem "{nome}". */
export function textoParaEscola(modelo: string, nome: string | null | undefined, link: string): string {
    const n = nome?.trim();
    return applyPlaceholders(n ? modelo : modelo.replace(/,?[ \t]*\{\{?\s*nome\s*\}?\}/gi, ""), { nome: n, link_google: link });
}
/** O texto das fotos com o link dentro, mesmo que o modelo tenha esquecido dele. `null` sem nome. */
export function textoDasFotos(modelo: string, nome: string, link: string): string | null {
    return nome.trim() ? applyPlaceholders(arrumarMensagem("pos_passeio_mensagem", modelo), { nome, link }) : null;
}
