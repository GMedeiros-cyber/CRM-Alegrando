import { z } from "zod";
import { apagarEvento, criarEvento, devolverEvento, mudarEvento, type DadosDoEvento } from "@/lib/actions/agenda";
import { diasEntre, feriadoEm, horario, maiuscula, nomeDoEvento, noDia, porExtenso, quandoE, type EventoDaAgenda } from "@/lib/agenda";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { somarDias } from "@/lib/quadro";
import { lerAgenda } from "./agenda-ler";
import { acharLead, dia, leadId, mudanca, recusar, type Json } from "./tipos";

/** O que o assistente pode mudar na Agenda. As mesmas actions da tela, sempre com o clique da pessoa e com volta. */

const eventoId = z.string().min(1).max(300).describe("id do evento, como veio de ver_agenda");
const relogio = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "Use a hora no formato HH:MM.");
const emMinutos = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };

async function acharEvento(id: string): Promise<EventoDaAgenda | null> { return (await lerAgenda()).eventos.find((e) => e.id === id) ?? null; }
const dadosDe = (e: EventoDaAgenda): DadosDoEvento => ({ tipo: e.tipo, titulo: e.titulo, dia: e.dia, ate: e.ate, sai: e.sai, volta: e.volta, alunos: e.alunos, observacao: e.observacao, telefone: e.vinculo, convidar: !!e.convidado });
const salvo = (r: { ok: true; id: string } | { ok: false; error: string }) => (r.ok ? r.id : recusar(r.error));
const quando = (d: Pick<DadosDoEvento, "dia" | "ate" | "sai" | "volta">) => `${quandoE(d)}, ${horario(d).toLocaleLowerCase("pt-BR")}`;
/** O que a pessoa gostaria de saber antes de confirmar o dia. */
async function avisoDoDia(d: Pick<DadosDoEvento, "tipo" | "dia">, menos?: string): Promise<string | undefined> {
    const f = feriadoEm(d.dia), outros = d.tipo === "passeio" ? noDia((await lerAgenda()).eventos, d.dia).filter((e) => e.tipo === "passeio" && e.id !== menos) : [];
    return [f && `${maiuscula(porExtenso(d.dia))}, é feriado: ${f}.`, outros.length && `Já tem ${outros.length === 1 ? "um passeio" : `${outros.length} passeios`} neste dia: ${outros.map((e) => e.titulo).join(", ")}.`].filter(Boolean).join(" ") || undefined;
}
const passou = (d: string) => { if (d < diaEmSaoPaulo(new Date())) recusar("Este dia já passou."); };

export const MUDANCAS_DA_AGENDA = [
    mudanca({
        nome: "agendar",
        descricao: "Põe um passeio ou compromisso na agenda do Google. Passeio precisa da escola (lead_id) sempre que ela existir no CRM. Sem horário, fica o dia inteiro. Não avisa a escola.",
        esquema: z.object({
            tipo: z.enum(["passeio", "compromisso"]).describe("passeio = levar uma escola; compromisso = reunião, visita, ligação"),
            lead_id: leadId.optional(), titulo: z.string().trim().min(1).max(200).describe("no passeio, o destino, como 'Zoo Safari'; no compromisso, o que é"),
            dia, ate: dia.optional().describe("último dia, só se durar mais de um"), sai: relogio.optional().describe("saída, HH:MM"), volta: relogio.optional().describe("volta ou término, HH:MM; sem ela, passeio dura 8 horas e compromisso, 1"),
            alunos: z.number().int().min(1).max(9999).optional(), observacao: z.string().trim().max(1000).optional(),
        }),
        ver: async (a, criado?: string) => {
            const l = a.lead_id ? await acharLead(a.lead_id) : null, e = criado ? await acharEvento(criado) : null;
            return { alvo: l?.apelido ?? a.titulo, estado: (e ? dadosDe(e) : null) as Json };
        },
        propor: async (a) => {
            const d = montar(a, null);
            passou(d.dia);
            if (d.ate < d.dia) recusar("O último dia veio antes do primeiro.");
            if (d.sai !== null && d.dia === d.ate && d.volta! <= d.sai) recusar("A volta precisa ser depois da saída.");
            const aviso = await avisoDoDia(d);
            return { resumo: `Agendar ${d.titulo}: ${quando(d)}${d.alunos ? `, ${d.alunos} alunos` : ""}`, ...(aviso && { aviso }) };
        },
        fazer: async (a) => salvo(await criarEvento(montar(a, a.lead_id ? (await acharLead(a.lead_id)).telefone : null))),
        desfazer: async (_a, _antes, criado) => { const r = await apagarEvento(criado); if (!r.ok) recusar(r.error); },
    }),
    mudanca({
        nome: "mudar_agendamento",
        descricao: "Muda um evento da agenda: dia, horário, título, alunos, observação ou a escola ligada. Mande só o que muda. Mudar só o dia mantém o horário e a duração.",
        esquema: z.object({
            evento_id: eventoId, dia: dia.optional(), sai: relogio.optional(), volta: relogio.optional(), dia_inteiro: z.literal(true).optional().describe("tira o horário"),
            titulo: z.string().trim().min(1).max(200).optional(), alunos: z.number().int().min(1).max(9999).optional(), observacao: z.string().trim().max(1000).optional(), lead_id: leadId.optional().describe("liga a esta escola"),
        }),
        ver: async (a) => { const e = await acharEvento(a.evento_id); return { alvo: e ? (nomeDoEvento(e) ?? e.titulo) : "", estado: (e ? dadosDe(e) : null) as Json }; },
        propor: async (a, v) => {
            const antes = v.estado as DadosDoEvento | null;
            if (!antes) return recusar("Este evento não está na agenda.");
            const m = await mudancasDe(a, antes), d = { ...antes, ...m };
            if (!Object.keys(m).length) return recusar("O evento já está assim.");
            if (m.dia) passou(m.dia);
            if (d.sai !== null && d.dia === d.ate && (d.volta === null || d.volta <= d.sai)) recusar("A volta precisa ser depois da saída.");
            const partes = [
                (m.dia || m.sai !== undefined || m.volta !== undefined) && `${quando(antes)} → ${quando(d)}`, m.titulo && `nome → ${m.titulo}`, m.alunos && `${m.alunos} alunos`, m.telefone && `escola → ${(await acharLead(a.lead_id!)).apelido}`, m.observacao !== undefined && `observação → ${m.observacao}`,
            ].filter(Boolean), aviso = m.dia ? await avisoDoDia({ tipo: d.tipo, dia: m.dia }, a.evento_id) : undefined;
            return { resumo: `${antes.titulo}: ${partes.join("; ")}`, ...((aviso || antes.convidar) && { aviso: [aviso, antes.convidar && "A escola também vê este evento na agenda dela."].filter(Boolean).join(" ") }) };
        },
        fazer: async (a, antes) => { salvo(await mudarEvento(a.evento_id, await mudancasDe(a, antes as DadosDoEvento))); },
        desfazer: async (a, antes) => { salvo(await mudarEvento(a.evento_id, antes as DadosDoEvento, true)); },
    }),
    mudanca({
        nome: "apagar_agendamento",
        descricao: "Apaga um evento da agenda do Google.",
        esquema: z.object({ evento_id: eventoId }),
        cuidado: true,
        ver: async (a, voltou?: string) => { const e = await acharEvento(voltou ?? a.evento_id); return { alvo: e ? (nomeDoEvento(e) ?? e.titulo) : "", estado: (e ? dadosDe(e) : null) as Json }; },
        propor: (_a, v) => { const e = v.estado as DadosDoEvento | null; return e ? { resumo: `Apagar da agenda: ${e.titulo}, ${quando(e)}` } : recusar("Este evento não está na agenda."); },
        fazer: async (a) => { const r = await apagarEvento(a.evento_id); if (!r.ok) recusar(r.error); },
        desfazer: async (a, antes) => { salvo(await devolverEvento(a.evento_id, antes as DadosDoEvento)); },
    }),
];

type Agendar = { tipo: "passeio" | "compromisso"; titulo: string; dia: string; ate?: string; sai?: string; volta?: string; alunos?: number; observacao?: string };
function montar(a: Agendar, telefone: string | null): DadosDoEvento {
    const sai = a.sai ? emMinutos(a.sai) : null, dura = a.tipo === "passeio" ? 480 : 60;
    return { tipo: a.tipo, titulo: a.titulo, dia: a.dia, ate: a.ate ?? a.dia, sai, volta: sai === null ? null : a.volta ? emMinutos(a.volta) : Math.min(1439, sai + dura), alunos: a.alunos ?? null, observacao: a.observacao ?? "", telefone, convidar: false };
}
/** Só o que fica diferente. Mudar a saída sem dizer a volta leva a volta junto. */
async function mudancasDe(a: { dia?: string; sai?: string; volta?: string; dia_inteiro?: true; titulo?: string; alunos?: number; observacao?: string; lead_id?: string }, antes: DadosDoEvento): Promise<Partial<DadosDoEvento>> {
    const sai = a.dia_inteiro ? null : a.sai ? emMinutos(a.sai) : antes.sai, dura = antes.sai !== null && antes.volta !== null ? antes.volta - antes.sai : 480;
    const volta = sai === null ? null : a.volta ? emMinutos(a.volta) : a.sai ? Math.min(1439, sai + dura) : antes.volta;
    const novo: Partial<DadosDoEvento> = {
        ...(a.dia && { dia: a.dia, ate: somarDias(a.dia, diasEntre(antes.dia, antes.ate)) }), sai, volta, ...(a.titulo && { titulo: a.titulo }), ...(a.alunos && { alunos: a.alunos }), ...(a.observacao !== undefined && { observacao: a.observacao }),
        ...(a.lead_id && { telefone: (await acharLead(a.lead_id)).telefone }),
    };
    return Object.fromEntries(Object.entries(novo).filter(([k, v]) => antes[k as keyof DadosDoEvento] !== v));
}
