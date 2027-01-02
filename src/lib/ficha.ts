import type { Contrato } from "@/lib/actions/contratos";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { FOLLOWUP_TOLERANCIA_DIAS } from "@/lib/followup-regra";

/**
 * Regras da ficha do lead que não dependem de tela: o que mudou, o que
 * preservar quando o servidor responde e o que mostrar em "Passeio".
 */

/** `prazo` é um dia (AAAA-MM-DD), sem hora. */
export type TaskItem = { id: string; text: string; done: boolean; prazo: string | null };

export type FormState = {
    nome: string;
    email: string;
    cpf: string;
    cnpj: string;
    linkedin: string;
    facebook: string;
    instagram: string;
    endereco: string;
    responsavel: string;
    aniversariante: string;
    instituicaoEmail: string;
    diretoraNome: string;
    diretoraNumero: string;
    diretoraEmail: string;
    diretoraCpf: string;
    coordenadoraNome: string;
    coordenadoraNumero: string;
    coordenadoraEmail: string;
    coordenadoraCpf: string;
    kanbanColumnId: string;
    ultimoPasseio: string;
    followupDias: number;
    followupHora: string;
    followupAtivo: boolean;
    followupEnviado: boolean;
    followupEnviadoEm: string;
    /** De Modelos › Automáticas: se a mensagem está ligada para todo mundo, e o prazo geral. */
    followupGeral: boolean;
    followupGeralDias: number;
    /** Data do passeio cujo envio alguém pulou. */
    followupPulado: string;
    /** Até quantos dias depois do passeio o envio manual é o pedido de avaliação. */
    avaliacaoDias: number;
    posPasseioEnviado: boolean;
    posPasseioEnviadoEm: string;
};

export const FORM_VAZIO: FormState = {
    nome: "", email: "", cpf: "", cnpj: "", linkedin: "", facebook: "", instagram: "", endereco: "", responsavel: "", aniversariante: "",
    instituicaoEmail: "", diretoraNome: "", diretoraNumero: "", diretoraEmail: "", diretoraCpf: "",
    coordenadoraNome: "", coordenadoraNumero: "", coordenadoraEmail: "", coordenadoraCpf: "",
    kanbanColumnId: "", ultimoPasseio: "", followupDias: 45, followupHora: "09:00", followupAtivo: false,
    followupEnviado: false, followupEnviadoEm: "", followupGeral: true, followupGeralDias: 45, followupPulado: "", avaliacaoDias: 1, posPasseioEnviado: false, posPasseioEnviadoEm: "",
};

/** Campos que a pessoa edita. O resto (enviado, último passeio) quem muda é o servidor. */
const EDITAVEIS = [
    "nome", "email", "cpf", "cnpj", "linkedin", "facebook", "instagram", "endereco", "responsavel", "aniversariante", "instituicaoEmail",
    "diretoraNome", "diretoraNumero", "diretoraEmail", "diretoraCpf", "coordenadoraNome", "coordenadoraNumero", "coordenadoraEmail", "coordenadoraCpf",
    "kanbanColumnId", "followupDias", "followupHora", "followupAtivo",
] as const satisfies ReadonlyArray<keyof FormState>;
export type CampoEditavel = (typeof EDITAVEIS)[number];

/** Linha do cliente, como a action devolve → formulário. */
export function formDe(c: { [K in keyof FormState]?: FormState[K] | null }): FormState {
    return Object.fromEntries((Object.keys(FORM_VAZIO) as (keyof FormState)[]).map((k) => [k, c[k] ?? FORM_VAZIO[k]])) as FormState;
}

/**
 * Só o que a pessoa mudou. A ficha gravava todos os campos a cada saída de
 * campo: corrigir um telefone devolvia a etapa, o e-mail e o resto ao que eram
 * quando a tela abriu, por cima do que outra pessoa tivesse mudado.
 */
export function camposMudados(form: FormState, salvo: FormState): CampoEditavel[] {
    return EDITAVEIS.filter((k) => form[k] !== salvo[k]);
}

/** Endereço completo a partir do que foi digitado: "instagram.com/x" vira https. */
export function linkCompleto(valor: string): string {
    const v = valor.trim();
    return !v || /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

/** Valor do formulário → valor do banco: texto vazio é null. */
type Obrigatorio = "followupDias" | "followupHora" | "followupAtivo";
export type CamposGravados = { [K in Exclude<CampoEditavel, Obrigatorio>]?: string | null } & Partial<Pick<FormState, Obrigatorio>>;
export function paraGravar(form: FormState, campos: CampoEditavel[]): CamposGravados {
    return Object.fromEntries(campos.map((k) => {
        const v = form[k];
        return [k, typeof v === "string" ? v.trim() || null : v];
    })) as CamposGravados;
}

/**
 * Resposta do servidor chegando com a ficha aberta. O campo que a pessoa mexeu
 * depois que a busca saiu, ou que ainda não foi gravado, fica como está na tela.
 */
export function juntarComServidor(tela: FormState, salvo: FormState, servidor: FormState, mexidoEm: Partial<Record<keyof FormState, number>>, buscaDesde: number): { form: FormState; salvo: FormState } {
    const form = { ...servidor }, base = { ...servidor };
    for (const k of EDITAVEIS) {
        const mexido = (mexidoEm[k] ?? 0) >= buscaDesde;
        if (!mexido && tela[k] === salvo[k]) continue;
        Object.assign(form, { [k]: tela[k] });
        // Mexido e já gravado: a resposta é de antes da gravação, então o salvo daqui é o certo.
        if (mexido) Object.assign(base, { [k]: salvo[k] });
    }
    return { form, salvo: base };
}

/** Passeio em destaque: o próximo a acontecer. Sem nenhum à frente, o mais recente; sem data, o primeiro. */
export function contratoEmDestaque<T extends Pick<Contrato, "dataPasseio">>(contratos: T[], hoje: string): T | null {
    const comData = contratos.filter((c) => c.dataPasseio).sort((a, b) => a.dataPasseio!.localeCompare(b.dataPasseio!));
    return comData.find((c) => c.dataPasseio! >= hoje) ?? comData.at(-1) ?? contratos[0] ?? null;
}

export const dataBr = (iso: string | null, opcoes?: Intl.DateTimeFormatOptions) =>
    iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", opcoes) : "Sem data";
/** "13 mar" no ano corrente, "13 mar 2028" fora dele. Sem o "de" e o ponto do pt-BR. */
export function dataCurta(iso: string | null, hoje: string): string {
    if (!iso) return "Sem data";
    const mesmoAno = iso.slice(0, 4) === hoje.slice(0, 4);
    return dataBr(iso, { day: "numeric", month: "short", ...(mesmoAno ? {} : { year: "numeric" }) }).replace(/ de /g, " ").replace(".", "");
}

export type SituacaoFollowup =
    | { tipo: "sem-passeio" }
    | { tipo: "enviado"; em: string }
    | { tipo: "programado"; dia: string }
    /** Não sai: desligado para todo mundo, ou só este envio foi pulado. Os dois em Modelos. */
    | { tipo: "desligado-geral" }
    | { tipo: "pulado" }
    /** Passou da tolerância: o envio automático não alcança mais (lib/followup-regra.ts). */
    | { tipo: "perdido"; dia: string };

/** O que o envio automático vai fazer com este lead, pela mesma regra do cron. */
export function situacaoFollowup(f: Pick<FormState, "ultimoPasseio" | "followupDias" | "followupEnviado" | "followupEnviadoEm"> & Partial<Pick<FormState, "followupGeral" | "followupPulado">>, agora: Date): SituacaoFollowup {
    if (f.followupEnviado) return { tipo: "enviado", em: f.followupEnviadoEm };
    if (f.followupGeral === false) return { tipo: "desligado-geral" };
    if (!f.ultimoPasseio) return { tipo: "sem-passeio" };
    const mais = (dias: number) => {
        const d = new Date(`${f.ultimoPasseio}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() + dias);
        return d.toISOString().slice(0, 10);
    };
    if (f.followupPulado && f.followupPulado === f.ultimoPasseio.slice(0, 10)) return { tipo: "pulado" };
    const dia = mais(f.followupDias);
    return { tipo: diaEmSaoPaulo(agora) > mais(f.followupDias + FOLLOWUP_TOLERANCIA_DIAS) ? "perdido" : "programado", dia };
}
