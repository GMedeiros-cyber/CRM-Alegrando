import { z } from "zod";
import { getAgenda } from "@/lib/actions/agenda";
import { andamento, contratosSemDia, diaDoContrato, diasEntre, diasLivres, faltam, feriadoEm, horario, MESES, nomeDoEvento, ordemNoDia, porExtenso, sequencia } from "@/lib/agenda";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { somarDias } from "@/lib/quadro";
import { acharLead, dia, leadId, leitura, recusar } from "./tipos";

/** O que o assistente lê da Agenda. Os dias já vão com o dia da semana: o modelo erra essa conta. */

export async function lerAgenda() {
    const r = await getAgenda();
    return r.ok ? r : recusar("Não deu para ler a agenda do Google agora.");
}
/** Os eventos de uma escola, ou `null` com o Google fora do ar: a ficha e o rascunho seguem sem eles. */
export async function eventosDoLead(id: string) {
    const r = await getAgenda().catch(() => null);
    return r?.ok ? r.eventos.filter((e) => e.lead?.id === id).sort(ordemNoDia) : null;
}
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export const LEITURAS_DA_AGENDA = [
    leitura({
        nome: "ver_agenda",
        descricao: "Passeios e compromissos da agenda do Google, com dia, horário, escola, alunos e o que falta para cada passeio (pela etapa do lead no quadro). Sem datas, mostra de hoje a 60 dias. Traz também os contratos que já têm data e ainda não estão na agenda. Use para 'o que falta para os próximos passeios', 'quais passeios são nesta semana' e para achar o id de um evento.",
        esquema: z.object({
            lead_id: leadId.optional().describe("só os eventos desta escola, em qualquer data"),
            de: dia.optional().describe("primeiro dia, AAAA-MM-DD"),
            ate: dia.optional().describe("último dia, AAAA-MM-DD"),
        }),
        ler: async (a) => {
            const r = await lerAgenda(), hoje = diaEmSaoPaulo(new Date()), lead = a.lead_id ? await acharLead(a.lead_id) : null;
            const de = a.de ?? (lead ? r.de : hoje), ate = a.ate ?? (lead || a.de ? r.ate : somarDias(hoje, 60));
            const achados = r.eventos.filter((e) => e.ate >= de && e.dia <= ate && (!lead || e.lead?.id === lead.id)).sort(ordemNoDia);
            const fora = contratosSemDia(r.contratos, r.eventos, hoje).filter((c) => !lead || c.leadId === lead.id);
            return {
                hoje, periodo: `${br(de)} a ${br(ate)}`, total: achados.length,
                eventos: achados.slice(0, 60).map((e) => {
                    const pe = e.tipo === "passeio" ? andamento(e.lead, r.etapas) : null, contrato = diaDoContrato(e, r.contratos, hoje);
                    return {
                        id: e.id, tipo: e.tipo, titulo: e.titulo, dia: e.dia, dia_da_semana: porExtenso(e.dia).split(",")[0], ...(e.ate !== e.dia && { ate: e.ate }), quando: faltam(e.dia, hoje), horario: horario(e),
                        escola: nomeDoEvento(e), lead_id: e.lead?.id ?? null, alunos: e.alunos,
                        ...(e.tipo === "passeio" && { falta: pe ? pe.texto : e.lead ? "A escola saiu do funil" : "Sem escola ligada", ...(pe && !pe.pronto && { passos_que_faltam: pe.passos.filter((p) => !p.feito).map((p) => p.nome) }) }),
                        ...(contrato && { atencao: `O contrato está com outro dia: ${br(contrato)}` }), ...(e.observacao && { observacao: e.observacao.slice(0, 300) }),
                    };
                }),
                ...(achados.length > 60 && { aviso: "Vieram só os 60 primeiros. Use um período menor." }),
                contratos_com_data_fora_da_agenda: fora.slice(0, 20).map((c) => ({ lead_id: c.leadId, escola: c.escola, destino: c.destino, dia: c.dia, alunos: c.alunos })),
            };
        },
    }),
    leitura({
        nome: "ver_dias_livres",
        descricao: "Dias de aula (segunda a sexta, sem feriado) que não têm passeio, já contados. Se a pessoa estiver na Agenda, eles ficam marcados no calendário. Use para 'que dias estão livres' e para sugerir data a uma escola.",
        esquema: z.object({ de: dia.describe("primeiro dia, AAAA-MM-DD"), ate: dia.describe("último dia, AAAA-MM-DD; até 3 meses depois do primeiro") }),
        ler: async (a) => {
            const r = await lerAgenda(), hoje = diaEmSaoPaulo(new Date());
            if (a.ate < a.de) return recusar("O último dia veio antes do primeiro.");
            if (diasEntre(a.de, a.ate) > 100) return recusar("Período longo demais. Peça até 3 meses.");
            if (a.ate < hoje) return recusar("Este período já passou.");
            if (a.ate >= r.ate) return recusar("A agenda só é lida até um ano e meio à frente.");
            const dias = diasLivres(r.eventos, a.de, a.ate, hoje), passeios = r.eventos.filter((e) => e.tipo === "passeio" && e.ate >= a.de && e.dia <= a.ate).sort(ordemNoDia);
            const porMes = new Map<string, string[]>();
            for (const d of dias) { const m = `${MESES[Number(d.slice(5, 7)) - 1]} de ${d.slice(0, 4)}`; porMes.set(m, [...(porMes.get(m) ?? []), `${Number(d.slice(8, 10))} (${porExtenso(d).split(",")[0]})`]); }
            return {
                dias, total: dias.length, por_mes: Object.fromEntries([...porMes].map(([m, l]) => [m, l.join(", ")])),
                feriados: sequencia(a.de, diasEntre(a.de, a.ate) + 1).flatMap((d) => (feriadoEm(d) ? [`${br(d)}: ${feriadoEm(d)}`] : [])),
                dias_com_passeio: passeios.map((e) => `${br(e.dia)}: ${e.titulo}`),
                na_tela: "Os dias livres ficam marcados no calendário se a pessoa estiver na Agenda. Não liste todos: diga o total e as melhores semanas.",
            };
        },
    }),
];
