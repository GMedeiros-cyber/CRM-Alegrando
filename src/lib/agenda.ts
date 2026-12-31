import { diaEmSaoPaulo, minutosEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { nomeDaEtapa } from "@/lib/previa-conversa";
import { corDaFase, somarDias, type EtapaDoQuadro, type FaseId } from "@/lib/quadro";

/** Regras da Agenda que não dependem de tela. Dia é sempre 'AAAA-MM-DD' e hora, minutos desde a meia-noite, em São Paulo. */

// ------------------------------------------------------------ eventos
export type TipoDeEvento = "passeio" | "compromisso";
export type LeadDoEvento = { id: string; telefone: string; nome: string; email: string | null; etapaId: string | null; /** Motivo de ter saído do funil. */ saiu: string | null };
export type EventoDaAgenda = {
    id: string; tipo: TipoDeEvento; titulo: string; escola: string | null; alunos: number | null; observacao: string;
    dia: string; /** Último dia, contando ele. */ ate: string; /** `null` = dia inteiro. */ sai: number | null; volta: number | null;
    /** Telefone gravado no evento, mesmo que o lead não exista mais. */ vinculo: string | null; lead: LeadDoEvento | null;
    /** E-mail da escola que também vê o evento na agenda dela. */ convidado: string | null;
};
/** Só o que se usa do evento do Google. */
export type EventoDoGoogle = {
    id?: string | null; summary?: string | null; description?: string | null;
    start?: { dateTime?: string | null; date?: string | null } | null; end?: { dateTime?: string | null; date?: string | null } | null;
    extendedProperties?: { private?: Record<string, string> | null } | null; attendees?: { email?: string | null; displayName?: string | null }[] | null;
};
export function eventoDoGoogle(g: EventoDoGoogle): EventoDaAgenda | null {
    const p = g.extendedProperties?.private ?? {}, titulo = g.summary?.trim() || "Sem título";
    let dia: string, ate: string, sai: number | null = null, volta: number | null = null;
    if (g.start?.date) {
        dia = g.start.date;
        // O fim do dia inteiro, no Google, é o dia seguinte. Evento antigo do CRM foi gravado com o próprio dia.
        const fim = g.end?.date ? somarDias(g.end.date, -1) : dia;
        ate = fim > dia ? fim : dia;
    } else if (g.start?.dateTime) {
        const i = new Date(g.start.dateTime), f = new Date(g.end?.dateTime ?? g.start.dateTime);
        dia = diaEmSaoPaulo(i); ate = diaEmSaoPaulo(f); sai = minutosEmSaoPaulo(i); volta = minutosEmSaoPaulo(f);
        if (volta === 0 && ate > dia) { ate = somarDias(ate, -1); volta = 1440; }
    } else return null;
    const destino = p.destino?.trim() || null, escola = p.nomeEscola?.trim() || null, alunos = Number.parseInt(p.quantidadeAlunos ?? "", 10);
    return {
        id: g.id ?? "", tipo: p.tipo === "compromisso" ? "compromisso" : "passeio", titulo: destino ?? titulo,
        // Sem escola, o CRM antigo gravava o próprio título no lugar do nome.
        escola: escola && escola !== titulo && escola !== destino ? escola : null,
        alunos: alunos > 0 ? alunos : null, observacao: g.description ?? "", dia, ate, sai, volta, vinculo: p.leadId?.trim() || null, lead: null,
        convidado: p.emailConvidado && g.attendees?.some((a) => a.email === p.emailConvidado) ? p.emailConvidado : null,
    };
}

export const ordemNoDia = (a: EventoDaAgenda, b: EventoDaAgenda) => a.dia.localeCompare(b.dia) || (a.sai ?? -1) - (b.sai ?? -1) || a.titulo.localeCompare(b.titulo);
export const noDia = (eventos: EventoDaAgenda[], dia: string) => eventos.filter((e) => e.dia <= dia && dia <= e.ate).sort((a, b) => (a.sai ?? -1) - (b.sai ?? -1) || a.titulo.localeCompare(b.titulo));
export const nomeDoEvento = (e: Pick<EventoDaAgenda, "lead" | "escola">) => e.lead?.nome ?? e.escola;
export const alunosDe = (eventos: EventoDaAgenda[]) => eventos.reduce((s, e) => s + (e.alunos ?? 0), 0);

/** Do catálogo: "Neo Geo — Escolas Públicas" → "Neo Geo". A ficha muda por público, o passeio é o mesmo. */
export const nomeDoPasseio = (titulo: string) => titulo.split(/\s+[—–-]\s+/)[0].trim();

// ------------------------------------------------------------ em que pé está
/** Etapa de remarcar não é um passo do caminho: é um aviso. */
const REMARCAR = /reagend|remarc/i;
export type Andamento = { fase: FaseId; passos: { nome: string; feito: boolean }[]; pronto: boolean; texto: string };

/**
 * O que falta para o passeio, pela etapa do lead no quadro: cada etapa de
 * Organizar e Fechar é um passo, e as que ficaram para trás estão feitas.
 */
export function andamento(lead: LeadDoEvento | null, etapas: EtapaDoQuadro[]): Andamento | null {
    if (!lead) return null;
    const caminho = etapas.filter((e) => (e.fase === "organizar" || e.fase === "fechar") && !REMARCAR.test(e.nome)), nome = (e: EtapaDoQuadro) => nomeDaEtapa(e.nome);
    if (lead.saiu) return lead.saiu === "concluido" ? { fase: "acompanhar", passos: caminho.map((e) => ({ nome: nome(e), feito: true })), pronto: true, texto: "Passeio concluído" } : null;
    // Lead sem etapa aparece na primeira, como no quadro.
    const etapa = etapas.find((e) => e.id === lead.etapaId) ?? etapas[0];
    if (!etapa) return null;
    const remarcar = REMARCAR.test(etapa.nome), pronto = etapa.fase === "acompanhar" && !remarcar;
    const passos = caminho.map((e) => ({ nome: nome(e), feito: pronto || (etapa.fase !== "vender" && e.posicao < etapa.posicao) }));
    const falta = passos.find((p) => !p.feito)?.nome.toLocaleLowerCase("pt-BR");
    return { fase: etapa.fase, passos, pronto, texto: remarcar ? "Precisa de nova data" : pronto ? "Tudo pronto" : etapa.fase === "vender" || !falta ? `Ainda em ${nome(etapa)}` : `Falta ${falta}` };
}

export type Grupo = FaseId | "compromisso" | "sem-escola";
export const GRUPOS: { id: Grupo; nome: string }[] = [{ id: "vender", nome: "Vender" }, { id: "organizar", nome: "Organizar" }, { id: "fechar", nome: "Fechar" }, { id: "acompanhar", nome: "Prontos" }, { id: "compromisso", nome: "Compromissos" }, { id: "sem-escola", nome: "Sem escola" }];
export const grupoDe = (e: EventoDaAgenda, etapas: EtapaDoQuadro[]): Grupo => (e.tipo === "compromisso" ? "compromisso" : (andamento(e.lead, etapas)?.fase ?? "sem-escola"));
/** `null` = cor neutra. */
export const corDoGrupo = (g: Grupo): string | null => (g === "compromisso" || g === "sem-escola" ? null : corDaFase(g));

// ------------------------------------------------------------ calendário
export const DIAS_CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const DIAS_LONGOS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const utc = (dia: string) => new Date(`${dia.slice(0, 10)}T12:00:00Z`);
export const diaDaSemana = (dia: string) => utc(dia).getUTCDay();
export const numeroDoDia = (dia: string) => Number(dia.slice(8, 10));
export const mesDe = (dia: string) => MESES[Number(dia.slice(5, 7)) - 1];
export const maiuscula = (s: string) => s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1);
/** "quinta, 22 de abril" */
export const porExtenso = (dia: string) => `${DIAS_LONGOS[diaDaSemana(dia)]}, ${numeroDoDia(dia)} de ${mesDe(dia)}`;
export const diasEntre = (de: string, ate: string) => Math.round((utc(ate).getTime() - utc(de).getTime()) / 86_400_000);
export const faltam = (dia: string, hoje: string) => { const n = diasEntre(hoje, dia); return n < 0 ? "já foi" : n === 0 ? "hoje" : n === 1 ? "amanhã" : `em ${n} dias`; };
export const sequencia = (de: string, n: number) => Array.from({ length: n }, (_, i) => somarDias(de, i));
/** De domingo a sábado, com as pontas dos meses vizinhos. */
export function diasDoMes(dia: string): string[] {
    const primeiro = `${dia.slice(0, 7)}-01`, antes = diaDaSemana(primeiro), dias = new Date(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)), 0)).getUTCDate();
    return sequencia(somarDias(primeiro, -antes), Math.ceil((antes + dias) / 7) * 7);
}
export const semanaDe = (dia: string) => sequencia(somarDias(dia, -diaDaSemana(dia)), 7);
/** O primeiro dia do mês que está `n` meses adiante. */
export const outroMes = (dia: string, n: number) => new Date(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 10);

/** 450 → "7h30"; 480 → "8h". */
export const hora = (min: number) => `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`;
/** O que a pessoa digita: "7", "7h30", "730" ou "07:30". `null` = não é uma hora. */
export function lerHora(texto: string): number | null {
    const m = /^(\d{1,2})(?:[h:.\s]*(\d{2}))?\s*h?$/i.exec(texto.trim()), h = Number(m?.[1]), min = Number(m?.[2] ?? 0);
    return m && h < 24 && min < 60 ? h * 60 + min : null;
}
export const horario = (e: Pick<EventoDaAgenda, "sai" | "volta">) => (e.sai === null ? "Dia inteiro" : e.volta === null || e.volta === e.sai ? hora(e.sai) : `${hora(e.sai)} às ${hora(e.volta)}`);
/** "Quinta, 22 de abril" ou "22 a 24 de abril". */
export function quandoE(e: Pick<EventoDaAgenda, "dia" | "ate">): string {
    if (e.dia === e.ate) return maiuscula(porExtenso(e.dia));
    return e.dia.slice(0, 7) === e.ate.slice(0, 7) ? `${numeroDoDia(e.dia)} a ${numeroDoDia(e.ate)} de ${mesDe(e.ate)}` : `${numeroDoDia(e.dia)} de ${mesDe(e.dia)} a ${numeroDoDia(e.ate)} de ${mesDe(e.ate)}`;
}

const feriados = new Map<number, Record<string, string>>();
/** Nacionais e os que param a escola (Carnaval e Corpus Christi), contados a partir da Páscoa. */
export function feriadoEm(dia: string): string | null {
    const ano = Number(dia.slice(0, 4));
    if (!feriados.has(ano)) {
        // Páscoa no calendário gregoriano, pela conta de Meeus.
        const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
        const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114, pascoa = `${ano}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
        feriados.set(ano, {
            [`${ano}-01-01`]: "Ano novo", [somarDias(pascoa, -48)]: "Carnaval", [somarDias(pascoa, -47)]: "Carnaval", [somarDias(pascoa, -2)]: "Sexta santa", [pascoa]: "Páscoa", [`${ano}-04-21`]: "Tiradentes", [`${ano}-05-01`]: "Dia do Trabalho",
            [somarDias(pascoa, 60)]: "Corpus Christi", [`${ano}-09-07`]: "Independência", [`${ano}-10-12`]: "Dia das Crianças", [`${ano}-11-02`]: "Finados", [`${ano}-11-15`]: "República", [`${ano}-11-20`]: "Consciência Negra", [`${ano}-12-25`]: "Natal",
        });
    }
    return feriados.get(ano)![dia] ?? null;
}

/** De segunda a sexta, sem feriado e sem passeio. Compromisso não ocupa o dia: a equipe ainda pode levar uma escola. */
export function diasLivres(eventos: EventoDaAgenda[], de: string, ate: string, hoje: string): string[] {
    const inicio = de < hoje ? hoje : de;
    if (ate < inicio) return [];
    const passeios = eventos.filter((e) => e.tipo === "passeio");
    return sequencia(inicio, diasEntre(inicio, ate) + 1).filter((d) => diaDaSemana(d) % 6 !== 0 && !feriadoEm(d) && !passeios.some((e) => e.dia <= d && d <= e.ate));
}

/** Lado a lado quem se cruza no horário, para um não esconder o outro. */
export function lugares(eventos: EventoDaAgenda[]): Map<string, { coluna: number; de: number }> {
    const r = new Map<string, { coluna: number; de: number }>(), fim = (e: EventoDaAgenda) => Math.max(e.volta ?? 0, (e.sai ?? 0) + 45);
    let grupo: EventoDaAgenda[] = [], ate = -1;
    const fecha = () => {
        const livres: number[] = [];
        for (const e of grupo) { let c = livres.findIndex((f) => f <= e.sai!); if (c < 0) c = livres.length; livres[c] = fim(e); r.set(e.id, { coluna: c, de: 1 }); }
        for (const e of grupo) r.get(e.id)!.de = livres.length;
        grupo = [];
    };
    for (const e of eventos.filter((x) => x.sai !== null).sort((a, b) => a.sai! - b.sai!)) {
        if (grupo.length && e.sai! >= ate) { fecha(); ate = -1; }
        grupo.push(e);
        ate = Math.max(ate, fim(e));
    }
    fecha();
    return r;
}

// ------------------------------------------------------------ contratos
export type ContratoComData = { id: string; leadId: string; telefone: string; escola: string; destino: string | null; dia: string; alunos: number | null };
const doLead = (e: EventoDaAgenda, leadId: string, hoje: string) => e.tipo === "passeio" && e.lead?.id === leadId && e.ate >= hoje;
/** Contrato com data marcada e nenhum passeio da escola na agenda. */
export const contratosSemDia = (contratos: ContratoComData[], eventos: EventoDaAgenda[], hoje: string) =>
    contratos.filter((c) => c.dia >= hoje && !eventos.some((e) => doLead(e, c.leadId, hoje))).sort((a, b) => a.dia.localeCompare(b.dia));
/** O dia do contrato, quando ele não bate com nenhum passeio da escola na agenda. */
export function diaDoContrato(e: EventoDaAgenda, contratos: ContratoComData[], hoje: string): string | null {
    if (!e.lead || e.tipo !== "passeio" || e.ate < hoje) return null;
    const dele = contratos.filter((c) => c.leadId === e.lead!.id && c.dia >= hoje);
    return dele.length && !dele.some((c) => e.dia <= c.dia && c.dia <= e.ate) ? dele[0].dia : null;
}
