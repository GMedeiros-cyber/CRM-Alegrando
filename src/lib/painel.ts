import type { AgendamentoEvent } from "@/lib/actions/agenda";
import { dataCurta, situacaoFollowup, type TaskItem } from "@/lib/ficha";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { esperaResposta, semAcento, situacaoDoPrazo, type LeadDoQuadro } from "@/lib/quadro";

/** Regras do Dashboard que não dependem de tela. */

// ------------------------------------------------------------ números
export const PERIODOS = [3, 6, 12] as const;
export type Periodo = (typeof PERIODOS)[number];
export type Resposta = { n: number; ate1h: number; sem: number; mediana: number | null };
/** O que a função `dashboard_numeros` devolve. */
export type NumerosDoBanco = {
    contatos: { mes: string; n: number }[];
    antes: Record<string, number | null>;
    resposta: Record<string, Resposta>;
    mapa: Record<string, [number, number, number][]>;
};
export type Mes = { chave: string; curto: string; nome: string; n: number };

const nomeDoMes = (chave: string, month: "long" | "short") => new Date(`${chave}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month, timeZone: "UTC" }).replace(".", "");

/** Os meses do período, do mais antigo ao atual. Mês sem contato vale zero; antes do primeiro contato, não aparece. */
export function mesesDoPeriodo(contatos: NumerosDoBanco["contatos"], periodo: Periodo, hoje: string): Mes[] {
    const [ano, mes] = hoje.split("-").map(Number), por = new Map(contatos.map((c) => [c.mes, c.n]));
    const primeiro = contatos.map((c) => c.mes).sort()[0];
    return Array.from({ length: periodo }, (_, i) => new Date(Date.UTC(ano, mes - 1 - (periodo - 1 - i), 15)).toISOString().slice(0, 7))
        .filter((chave, i) => i === periodo - 1 || (primeiro && chave >= primeiro))
        .map((chave) => ({ chave, curto: nomeDoMes(chave, "short"), nome: nomeDoMes(chave, "long"), n: por.get(chave) ?? 0 }));
}
/** A frase embaixo do total: comparação só quando os dois lados existem. */
export function legendaDosContatos(meses: Mes[], periodo: Periodo, antes: number | null): string {
    const total = meses.reduce((s, m) => s + m.n, 0);
    if (antes !== null) {
        const d = total - antes, qual = `nos ${periodo} meses anteriores`;
        return d === 0 ? `O mesmo que ${qual}` : `${Math.abs(d).toLocaleString("pt-BR")} a ${d > 0 ? "mais" : "menos"} que ${qual}`;
    }
    if (!total) return "Nenhum contato neste período";
    if (meses.length < periodo) return `Desde ${meses[0].nome}, quando o CRM começou`;
    const melhor = meses.reduce((a, b) => (b.n > a.n ? b : a));
    return `O melhor mês foi ${melhor.nome}, com ${melhor.n.toLocaleString("pt-BR")}`;
}

export const DIAS_DO_MAPA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DIA_POR_EXTENSO = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export const PRIMEIRA_HORA = 7, HORAS_DO_MAPA = 13, NIVEIS_DO_MAPA = 7;
export type Mapa = { linhas: { dia: string; celulas: { n: number; nivel: number; dica: string }[] }[]; pico: { dia: number; hora: number; texto: string } | null };
/** Segunda a sábado, 7h às 19h. O nível cresce pela raiz: sem ela um pico só deixaria o resto igual. */
export function mapaDosHorarios(celulas: [number, number, number][]): Mapa {
    const grade = Array.from({ length: 6 }, () => Array<number>(HORAS_DO_MAPA).fill(0));
    for (const [d, h, n] of celulas) if (grade[d - 1]?.[h - PRIMEIRA_HORA] !== undefined) grade[d - 1][h - PRIMEIRA_HORA] = n;
    const maior = Math.max(...grade.flat());
    let pico: Mapa["pico"] = null;
    const linhas = grade.map((l, d) => ({
        dia: DIAS_DO_MAPA[d],
        celulas: l.map((n, h) => {
            if (maior > 0 && n === maior && !pico) pico = { dia: d, hora: h, texto: `${DIA_POR_EXTENSO[d]}, às ${h + PRIMEIRA_HORA}h` };
            return { n, nivel: n === 0 ? 0 : Math.max(1, Math.round(Math.sqrt(n / maior) * (NIVEIS_DO_MAPA - 1))), dica: `${DIA_POR_EXTENSO[d]}, às ${h + PRIMEIRA_HORA}h` };
        }),
    }));
    return { linhas, pico };
}

/** 17 → "17 min"; 80 → "1h20". */
export function emMinutos(min: number): string {
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60), m = min % 60;
    return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

// ------------------------------------------------------------ o que pede atenção
export const saudacao = (hora: number) => (hora >= 5 && hora < 12 ? "Bom dia" : hora >= 12 && hora < 18 ? "Boa tarde" : "Boa noite");

/** Quem espera resposta, o que espera há mais tempo primeiro. A mesma conta do Kanban. */
export const quemEspera = (leads: LeadDoQuadro[], agora: number) =>
    leads.filter((l) => esperaResposta(l, agora)).sort((a, b) => (a.esperandoDesde ?? "").localeCompare(b.esperandoDesde ?? ""));

export type TarefaDoDia = { lead: LeadDoQuadro; tarefa: TaskItem };
/** Vencidas e de hoje, a mais antiga primeiro, e quantas ficaram sem data. */
export function tarefasDoDia(leads: LeadDoQuadro[], hoje: string): { lista: TarefaDoDia[]; semData: number } {
    const abertas = leads.flatMap((lead) => lead.tarefas.filter((t) => !t.done).map((tarefa) => ({ lead, tarefa })));
    return {
        lista: abertas.filter(({ tarefa }) => ["atrasada", "hoje"].includes(situacaoDoPrazo(tarefa.prazo, hoje))).sort((a, b) => a.tarefa.prazo!.localeCompare(b.tarefa.prazo!)),
        semData: abertas.filter(({ tarefa }) => !tarefa.prazo).length,
    };
}

// ------------------------------------------------------------ agenda
export type Passeio = { id: string; dia: string; titulo: string; escola: string | null; alunos: number | null; faltam: number; lead: LeadDoQuadro | null };
const igual = (s: string | null | undefined) => semAcento(s ?? "").trim();
/** Evento de dia inteiro vem só com a data; com hora, vem no fuso de quem criou. */
const diaDoEvento = (inicio: string) => (inicio.length === 10 ? inicio : diaEmSaoPaulo(new Date(inicio)));

/** Eventos de hoje em diante, com o lead dono: pelo vínculo do evento ou, sem ele, pelo nome da escola. */
export function proximosPasseios(eventos: AgendamentoEvent[], leads: LeadDoQuadro[], hoje: string): Passeio[] {
    const porNome = new Map(leads.filter((l) => l.nome).map((l) => [igual(l.nome), l]));
    return eventos.filter((e) => e.extendedProps.tipo !== "compromisso").map((e) => {
        const x = e.extendedProps, dia = diaDoEvento(e.start), titulo = x.destino || e.title, escola = x.nomeEscola && igual(x.nomeEscola) !== igual(titulo) ? x.nomeEscola : null;
        return {
            id: x.googleEventId || e.id, dia, titulo, escola, alunos: x.quantidadeAlunos || null,
            faltam: Math.round((Date.parse(`${dia}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86_400_000),
            lead: leads.find((l) => x.leadId && (l.id === x.leadId || l.telefone === x.leadId)) ?? porNome.get(igual(x.nomeEscola)) ?? null,
        };
    }).filter((p) => p.dia >= hoje).sort((a, b) => a.dia.localeCompare(b.dia));
}
export const emQuantosDias = (n: number) => (n <= 0 ? "hoje" : n === 1 ? "amanhã" : `em ${n} dias`);

// ------------------------------------------------------------ follow-ups
export type FollowupLigado = { telefone: string; nome: string; ultimoPasseio: string | null; followupDias: number; followupHora: string; followupEnviado: boolean; followupGeral?: boolean; followupPulado?: string };
/** O que vai acontecer com cada um, pela mesma regra da ficha e do cron. `ordem`: o que sai antes vem primeiro. */
export function resumoDoFollowup(f: FollowupLigado, agora: Date): { texto: string; ordem: string } {
    const hoje = diaEmSaoPaulo(agora), s = situacaoFollowup({ ...f, ultimoPasseio: f.ultimoPasseio ?? "", followupEnviadoEm: "" }, agora);
    if (s.tipo === "desligado-geral") return { texto: "Não sai: a mensagem está desligada em Modelos", ordem: "3" };
    if (s.tipo === "sem-passeio") return { texto: "Sem data de passeio: não envia", ordem: "2" };
    const passeio = f.ultimoPasseio ? `Passeio em ${dataCurta(f.ultimoPasseio, hoje)}` : "Sem data de passeio";
    if (s.tipo === "enviado") return { texto: `${passeio}, já enviado`, ordem: "4" };
    if (s.tipo === "perdido") return { texto: `${passeio}, passou do prazo`, ordem: "3" };
    if (s.tipo === "pulado") return { texto: `${passeio}, este envio foi pulado`, ordem: "3" };
    const hora = f.followupHora.slice(0, 5).replace(/^0/, "").replace(/:00$/, "h").replace(":", "h");
    return { texto: `${passeio}, envia ${s.dia <= hoje ? "na próxima rodada" : `em ${dataCurta(s.dia, s.dia)}`}, às ${hora}`, ordem: `1${s.dia}` };
}
