import { z } from "zod";
import { getTarefas } from "@/lib/actions/tarefas";
import { faltam, porExtenso, semanaDe } from "@/lib/agenda";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { semAcento } from "@/lib/quadro";
import { agrupar, diaEMes, ehOPasso, montarGrade, nomeDaSituacao, quando, type Tarefa } from "@/lib/tarefas";
import { acharLead, leadId, leitura, recusar } from "./tipos";

/** O que o assistente lê de Tarefas: as de escola, as da equipe e o roteiro de cada passeio. */
export async function lerTarefas() {
    const r = await getTarefas();
    return r.ok ? r : recusar("Não deu para ler as tarefas agora.");
}
const MAXIMO = 80;

export const LEITURAS_DE_TAREFAS = [
    leitura({
        nome: "ver_tarefas",
        descricao: "Tarefas da equipe e das escolas, já na ordem: atrasadas, hoje, esta semana, depois e sem dia. Diz quem faz, a situação e o passeio de cada uma. Traz também a equipe com o id de cada pessoa. Use para 'o que está atrasado', 'por onde eu começo', 'o que é da Ana' e para achar o id de uma tarefa.",
        esquema: z.object({
            quais: z.enum(["atrasadas", "ate_hoje", "ate_o_fim_da_semana", "sem_dia", "abertas", "feitas"]).optional().describe("abertas é o padrão; ate_hoje junta atrasadas e de hoje; feitas traz as dos últimos 60 dias"),
            pessoa_id: z.union([z.literal("ninguem"), z.string().uuid()]).optional().describe("só as desta pessoa, ou 'ninguem' para as que não têm ninguém"),
            lead_id: leadId.optional().describe("só as desta escola"),
            texto: z.string().trim().min(2).max(100).optional().describe("palavra que está na tarefa"),
        }),
        ler: async (a) => {
            const r = await lerTarefas(), hoje = diaEmSaoPaulo(new Date()), fim = semanaDe(hoje)[6], lead = a.lead_id ? await acharLead(a.lead_id) : null, quais = a.quais ?? "abertas", passeios = new Map((r.passeios ?? []).map((p) => [p.eventoId, p])), nome = new Map(r.pessoas.map((p) => [p.id, p.nome]));
            const serve = (t: Tarefa) => (!a.pessoa_id || (a.pessoa_id === "ninguem" ? !t.quem.length : t.quem.includes(a.pessoa_id))) && (!lead || t.escola?.leadId === lead.id) && (!a.texto || semAcento(t.texto).includes(semAcento(a.texto)))
                && (quais === "feitas" ? t.situacao === "feito" : t.situacao !== "feito" && (quais === "abertas" || (quais === "sem_dia" ? !t.prazo : !!t.prazo && t.prazo <= (quais === "ate_o_fim_da_semana" ? fim : hoje) && (quais !== "atrasadas" || t.prazo < hoje))));
            const achadas = r.tarefas.filter(serve), ordem = quais === "feitas" ? achadas.sort((x, y) => (y.feitaEm ?? "").localeCompare(x.feitaEm ?? "")) : agrupar(achadas, hoje, passeios).flatMap((g) => g.tarefas);
            return {
                hoje, total: ordem.length, atrasadas: ordem.filter((t) => t.situacao !== "feito" && t.prazo && t.prazo < hoje).length,
                tarefas: ordem.slice(0, MAXIMO).map((t) => {
                    const p = t.eventoId ? passeios.get(t.eventoId) : undefined;
                    return {
                        id: t.id, texto: t.texto, situacao: nomeDaSituacao(t.situacao), dia: t.prazo, ...(t.prazo && t.situacao !== "feito" && { quando: t.prazo < hoje ? `atrasada, era para ${diaEMes(t.prazo)}` : quando(t.prazo, hoje) }),
                        quem: t.quem.map((id) => nome.get(id) ?? "alguém que saiu da equipe"), escola: t.escola?.nome ?? null, lead_id: t.escola?.leadId ?? null, ...(t.passoId && { do_roteiro: true }), ...(p && { passeio: `${p.titulo}, ${faltam(p.dia, hoje)}` }), ...(t.observacao && { observacao: t.observacao.slice(0, 200) }),
                    };
                }),
                ...(ordem.length > MAXIMO && { aviso: `Vieram só as ${MAXIMO} primeiras. Use os filtros.` }),
                equipe: r.pessoas.map((p) => ({ id: p.id, nome: p.nome })),
            };
        },
    }),
    leitura({
        nome: "ver_roteiros",
        descricao: "O roteiro de cada passeio marcado: quais passos já foram feitos, quais estão atrasados e até quando vai cada um. Com 'passo', diz quais escolas ainda estão sem ele e marca na tela. Use para 'quais escolas estão sem o termo', 'o que falta para o passeio da escola X' e para ver ou mudar o roteiro.",
        esquema: z.object({ passo: z.string().trim().min(2).max(80).optional().describe("nome do passo, como 'termo' ou 'correios'"), lead_id: leadId.optional().describe("só os passeios desta escola") }),
        ler: async (a) => {
            const r = await lerTarefas(), hoje = diaEmSaoPaulo(new Date()), lead = a.lead_id ? await acharLead(a.lead_id) : null;
            if (!r.completo) return recusar("O roteiro do passeio ainda não foi ligado neste banco.");
            if (!r.passeios) return recusar("Não deu para ler a agenda do Google agora.");
            const acha = a.passo, pedidos = acha ? r.passos.filter((p) => ehOPasso(p.nome, acha) || semAcento(p.nome).includes(semAcento(acha))) : [], nome = new Map(r.pessoas.map((p) => [p.id, p.nome]));
            const roteiro = r.passos.map((p) => ({ passo_id: p.id, nome: p.nome, dias_antes: p.diasAntes, quem: p.quem.map((id) => nome.get(id)).filter(Boolean) }));
            if (acha && !pedidos.length) return { passo_nao_existe: `Nenhum passo do roteiro se chama "${acha}".`, roteiro, marcar_na_grade: [] };
            const grade = montarGrade(r.passeios.filter((p) => !lead || p.escola.leadId === lead.id), r.passos, r.tarefas), falta = (t: Tarefa) => (t.prazo ? (t.prazo < hoje ? `atrasado, era para ${diaEMes(t.prazo)}` : `até ${diaEMes(t.prazo)}`) : "sem dia");
            const passeio = ({ passeio: p }: (typeof grade)[number]) => ({ escola: p.escola.nome, lead_id: p.escola.leadId, passeio: p.titulo, dia: p.dia, dia_da_semana: porExtenso(p.dia).split(",")[0], quando: faltam(p.dia, hoje) });
            if (pedidos.length) {
                const sem = grade.flatMap((l) => l.casas.filter((c) => pedidos.some((p) => p.id === c.passo.id) && c.tarefa && c.tarefa.situacao !== "feito").map((c) => ({ ...passeio(l), passo: c.passo.nome, falta: falta(c.tarefa!), tarefa_id: c.tarefa!.id })));
                return { passo: pedidos.map((p) => p.nome).join(" e "), total_sem: sem.length, escolas_sem: sem.slice(0, MAXIMO), escolas_com: grade.length - new Set(sem.map((x) => `${x.lead_id}|${x.dia}`)).size, marcar_na_grade: pedidos.map((p) => p.id), na_tela: "Se a pessoa estiver em Tarefas, a coluna fica marcada na grade." };
            }
            return {
                total: grade.length, roteiro, marcar_na_grade: [],
                passeios: grade.slice(0, 40).map((l) => ({ ...passeio(l), feitos: `${l.feitas} de ${l.total}`, faltam: l.casas.filter((c) => c.tarefa && c.tarefa.situacao !== "feito").map((c) => ({ passo: c.passo.nome, quando: falta(c.tarefa!), tarefa_id: c.tarefa!.id })) })),
                ...(grade.length > 40 && { aviso: "Vieram só os 40 primeiros passeios." }),
            };
        },
    }),
];
