import { z } from "zod";
import { getNumeros, getQuemAtende } from "@/lib/actions/dashboard";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { emMinutos, legendaDosContatos, mapaDosHorarios, mesesDoPeriodo, PERIODOS } from "@/lib/painel";
import { leitura, recusar } from "./tipos";

/** Os números do Dashboard, já calculados: o modelo não soma nem compara. */
export const LEITURAS_DO_DASHBOARD = [
    leitura({
        nome: "ver_numeros",
        descricao: "Como a Alegrando está indo: contatos novos por mês e a comparação com o período anterior, tempo da primeira resposta no WhatsApp, horário em que as escolas mais escrevem e quantos contatos a Jade e a equipe atendem. Use para perguntas como 'como foi o mês', 'estamos respondendo rápido?' e 'que horas ligar'.",
        esquema: z.object({ meses: z.union([z.literal(3), z.literal(6), z.literal(12)]).optional().describe("Período; 3 se a pessoa não disser") }),
        ler: async ({ meses = 3 }) => {
            const [r, quem] = await Promise.all([getNumeros(), getQuemAtende()]);
            if (!r.ok) return recusar("Não deu para ler os números agora.");
            const hoje = diaEmSaoPaulo(new Date()), lista = mesesDoPeriodo(r.numeros.contatos, meses, hoje), resposta = r.numeros.resposta[meses], pico = mapaDosHorarios(r.numeros.mapa[meses] ?? []).pico;
            return {
                periodo: `${meses} meses, contando o atual, que ainda não acabou (hoje é ${hoje})`,
                contatos_novos: { total: lista.reduce((s, m) => s + m.n, 0), por_mes: lista.map((m) => `${m.nome}: ${m.n}`), comparacao: legendaDosContatos(lista, meses, r.numeros.antes[meses] ?? null) },
                primeira_resposta: !r.completo ? "O banco ainda não recebeu a atualização que mede isto." : !resposta?.n ? "Nenhuma conversa começou neste período." : {
                    conta_so: "quem escreveu de segunda a sexta, das 9h às 18h",
                    conversas: resposta.n, respondidas_em_ate_1_hora: `${resposta.ate1h} (${Math.round((resposta.ate1h / resposta.n) * 100)}%)`,
                    metade_recebe_em_ate: resposta.mediana === null ? null : emMinutos(resposta.mediana), ficaram_sem_resposta: resposta.sem,
                },
                horario_com_mais_mensagens: pico?.texto ?? null,
                ...(quem.ok ? { contatos_no_crm: quem.total, atendidos_pela_jade: quem.jade, atendidos_pela_equipe: quem.equipe } : {}),
                periodos_que_existem: PERIODOS,
            };
        },
    }),
];
