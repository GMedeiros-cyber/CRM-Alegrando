import type { LeadLabel } from "@/lib/types/labels";
import { dataCurta, type TaskItem } from "@/lib/ficha";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { estaAguardando, textoDaPrevia, type UltimaMensagem } from "@/lib/previa-conversa";

/**
 * Regras do quadro Kanban que não dependem de tela: em que fase cada etapa
 * está, quem é urgente, quem está esfriando e o que o cartão mostra.
 */

export const FASES = [
    { id: "vender", nome: "Vender", cor: "#FF6B2C" },
    { id: "organizar", nome: "Organizar", cor: "#8FA8EE" },
    { id: "fechar", nome: "Fechar", cor: "#E9C46A" },
    { id: "acompanhar", nome: "Acompanhar", cor: "#9AD4B4" },
] as const;
export type FaseId = (typeof FASES)[number]["id"];
export const ehFase = (v: unknown): v is FaseId => FASES.some((f) => f.id === v);
export const corDaFase = (id: FaseId) => FASES.find((f) => f.id === id)!.cor;

export const DIAS_LIMITE_PADRAO = 14;
/** Sem conversa há mais que isto, o lead da primeira etapa fica atrás de um botão. */
export const DIAS_PARADO = 90;

/** Por que um lead saiu do funil. O código é o que vai para o banco. */
export const MOTIVOS = {
    concluido: "Passeio concluído",
    preco: "Preço",
    data: "Data não deu certo",
    sumiu: "Parou de responder",
    outra: "Fechou com outra empresa",
} as const;
export type Motivo = keyof typeof MOTIVOS;
export const ehMotivo = (v: unknown): v is Motivo => typeof v === "string" && Object.hasOwn(MOTIVOS, v);

export type EtapaDoQuadro = { id: string; nome: string; posicao: number; fase: FaseId; diasLimite: number };
export type PasseioDoCartao = { destino: string | null; data: string | null; alunos: number | null; valor: number | null };
export type LeadDoQuadro = {
    id: string;
    telefone: string;
    nome: string | null;
    fotoUrl: string | null;
    iaAtiva: boolean;
    criadoEm: string | null;
    etapaId: string;
    etapaDesde: string | null;
    atendenteId: string | null;
    ultima: (UltimaMensagem & { em: string }) | null;
    esperandoDesde: string | null;
    labels: LeadLabel[];
    passeio: PasseioDoCartao | null;
    tarefas: TaskItem[];
    fora: { em: string; motivo: string | null } | null;
};

/** Etapa sem fase cadastrada herda a da vizinha da esquerda; a primeira, "vender". */
export function comFases<T extends { posicao: number; fase: FaseId | null }>(etapas: T[]): (T & { fase: FaseId })[] {
    let atual: FaseId = "vender";
    return [...etapas].sort((a, b) => a.posicao - b.posicao).map((e) => ({ ...e, fase: (atual = e.fase ?? atual) }));
}

const DIA = 86_400_000;
const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);

/** A última vez que algo aconteceu: mensagem, troca de etapa ou o próprio cadastro. */
export const ultimaNovidade = (l: Pick<LeadDoQuadro, "ultima" | "etapaDesde" | "criadoEm">) => Math.max(ms(l.ultima?.em), ms(l.etapaDesde), ms(l.criadoEm));

/** Mesma regra da aba "Aguardando" de Conversas: os dois números têm de bater. */
export const esperaResposta = (l: Pick<LeadDoQuadro, "esperandoDesde" | "ultima">, agora: number) =>
    estaAguardando({ esperandoDesde: l.esperandoDesde ? new Date(l.esperandoDesde) : null, lastMessageAt: l.ultima ? new Date(l.ultima.em) : null }, false, agora);

export const estaEsfriando = (l: LeadDoQuadro, diasLimite: number, agora: number) => !esperaResposta(l, agora) && agora - ultimaNovidade(l) > diasLimite * DIA;

/** Só a conversa conta: arrastar um lead antigo não o torna ativo. Tarefa aberta, sim: alguém contava com ele. */
export const estaParado = (l: Pick<LeadDoQuadro, "ultima" | "criadoEm" | "tarefas">, agora: number) =>
    agora - Math.max(ms(l.ultima?.em), l.ultima ? 0 : ms(l.criadoEm)) > DIAS_PARADO * DIA && !l.tarefas.some((t) => !t.done);

export type Prazo = "atrasada" | "hoje" | "futura" | "sem-data";
const emDias = (iso: string, hoje: string) => Math.round((Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / DIA);
export function situacaoDoPrazo(prazo: string | null, hoje: string): Prazo {
    if (!prazo) return "sem-data";
    const d = emDias(prazo, hoje);
    return d < 0 ? "atrasada" : d === 0 ? "hoje" : "futura";
}
/** "venceu ontem", "hoje", "amanhã", "sexta", "13 mar". */
export function rotuloDoPrazo(prazo: string | null, hoje: string): string {
    if (!prazo) return "";
    const d = emDias(prazo, hoje);
    if (d === -1) return "venceu ontem";
    if (d < 0) return `venceu há ${-d} dias`;
    if (d === 0) return "hoje";
    if (d === 1) return "amanhã";
    if (d < 7) return new Date(`${prazo.slice(0, 10)}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" }).split("-")[0];
    return dataCurta(prazo, hoje);
}
export function somarDias(hoje: string, dias: number): string {
    return new Date(Date.parse(`${hoje}T12:00:00Z`) + dias * DIA).toISOString().slice(0, 10);
}

/** A tarefa aberta que vence antes; sem prazo nenhum, a mais antiga. */
export function proximoPasso(tarefas: TaskItem[]): TaskItem | null {
    const abertas = tarefas.filter((t) => !t.done);
    return abertas.filter((t) => t.prazo).sort((a, b) => a.prazo!.localeCompare(b.prazo!))[0] ?? abertas[0] ?? null;
}

export type FiltroDoQuadro = "espera" | "esfriando" | "sem-passo" | "atrasada";
export function passaNoFiltro(l: LeadDoQuadro, f: FiltroDoQuadro, diasLimite: number, agora: number): boolean {
    if (f === "espera") return esperaResposta(l, agora);
    if (f === "esfriando") return estaEsfriando(l, diasLimite, agora);
    const passo = proximoPasso(l.tarefas);
    return f === "sem-passo" ? !passo : !!passo && situacaoDoPrazo(passo.prazo, diaEmSaoPaulo(new Date(agora))) === "atrasada";
}

/**
 * Ordem do cartão na etapa: quem espera resposta (o que espera há mais tempo
 * primeiro), tarefa atrasada, tarefa de hoje e, no resto, a conversa mais recente.
 */
export function ordemDoQuadro(agora: number) {
    const hoje = diaEmSaoPaulo(new Date(agora));
    const urgencia = (l: LeadDoQuadro) => {
        if (esperaResposta(l, agora)) return 0;
        const p = situacaoDoPrazo(proximoPasso(l.tarefas)?.prazo ?? null, hoje);
        return p === "atrasada" ? 1 : p === "hoje" ? 2 : 3;
    };
    return (a: LeadDoQuadro, b: LeadDoQuadro) => {
        const u = urgencia(a) - urgencia(b);
        if (u) return u;
        if (urgencia(a) === 0) return ms(a.esperandoDesde) - ms(b.esperandoDesde);
        return ultimaNovidade(b) - ultimaNovidade(a) || a.id.localeCompare(b.id);
    };
}

export const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function buscaNoQuadro(l: Pick<LeadDoQuadro, "nome" | "telefone">, termo: string): boolean {
    const t = semAcento(termo.trim());
    if (!t) return true;
    const digitos = t.replace(/\D/g, "");
    // "(11) 90000" acha pelo telefone; "9º ano" não pode achar todo número com 9.
    return semAcento(l.nome ?? "").includes(t) || (digitos.length >= 3 && /^[\d\s()+-]+$/.test(t) && l.telefone.includes(digitos));
}

export const previaDoCartao = (l: Pick<LeadDoQuadro, "ultima">) => (l.ultima ? textoDaPrevia(l.ultima) : "Nenhuma mensagem ainda");
export const somaDosPasseios = (leads: Pick<LeadDoQuadro, "passeio">[]) => leads.reduce((s, l) => s + (l.passeio?.valor ?? 0), 0);
/** "R$ 7.380": no quadro os centavos só atrapalham. */
export const reais = (n: number) => `R$ ${Math.round(n).toLocaleString("pt-BR")}`;

/** Nova ordem depois de pôr `id` logo depois de `depoisDe` (`null` = no começo). */
export function reordenar(ids: string[], id: string, depoisDe: string | null): string[] {
    const resto = ids.filter((x) => x !== id);
    const i = depoisDe === null ? 0 : resto.indexOf(depoisDe) + 1;
    return [...resto.slice(0, i), id, ...resto.slice(i)];
}
