import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { conversar } from "@/lib/ia/modelo";
import { SECOES, type EventoDaIa } from "@/lib/ia/eventos";
import { novoPedido } from "@/lib/ia/executar";
import { guardarPergunta, guardarResposta } from "@/lib/ia/historico";
import { acharLead, acharLeadPorTelefone, Recusa } from "@/lib/ia/tipos";

/**
 * A pergunta da pessoa e a resposta do assistente, em pedaços.
 *
 * Fora da lista pública do `src/proxy.ts`: o Clerk protege, e a conferência
 * abaixo é o segundo cadeado. O histórico vem da tela e não vale como ordem de
 * nada: as mudanças propostas são lidas do banco.
 */
export const maxDuration = 120;

const corpo = z.object({
    falas: z.array(z.object({ de: z.enum(["pessoa", "assistente"]), texto: z.string().trim().min(1).max(8000) })).min(1).max(40),
    leadId: z.string().uuid().nullable().optional(),
    /** Em Conversas a tela só tem o telefone do lead. */
    telefone: z.string().regex(/^\d{6,20}$/).nullable().optional(),
    /** Conversa que está sendo continuada. Sem ela, começa uma nova. */
    conversaId: z.string().uuid().nullable().optional(),
    secao: z.enum(SECOES).optional(),
    pedidos: z.array(z.string().uuid()).max(40).optional(),
}).refine((c) => c.falas.at(-1)!.de === "pessoa", "A última fala precisa ser da pessoa.");

const recusa = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(req: Request) {
    const { userId } = await auth();
    if (!userId) return recusa("Entre de novo no CRM para continuar.", 401);
    const lido = corpo.safeParse(await req.json().catch(() => null));
    if (!lido.success) return recusa("A pergunta não chegou inteira. Tente de novo.", 400);

    let lead: { id: string; nome: string } | undefined;
    if (lido.data.leadId || lido.data.telefone) {
        try { const l = await (lido.data.leadId ? acharLead(lido.data.leadId) : acharLeadPorTelefone(lido.data.telefone!)); lead = { id: l.id, nome: l.apelido }; } catch (e) {
            return recusa(e instanceof Recusa ? e.message : "Não deu para abrir este lead agora.", 400);
        }
    }

    const pedidoId = novoPedido(), texto = new TextEncoder(), parou = new AbortController();
    req.signal.addEventListener("abort", () => parou.abort());
    const { falas, secao, conversaId } = lido.data;
    const guardada = await guardarPergunta({ conversaId, texto: falas.at(-1)!.texto, secao, leadId: lead?.id });
    const eventos = conversar({ falas, lead, secao, pedidoId, pedidosAntigos: lido.data.pedidos ?? [], sinal: parou.signal });

    /** O que vai para o histórico é o que a tela recebeu, mesmo que a pessoa pare no meio. */
    const resposta = { texto: "", pedidoId: null as string | null, rascunhos: [] as unknown[], erro: null as string | null };
    let salva = false;
    const anotar = (e: EventoDaIa) => {
        if (e.tipo === "texto") resposta.texto += e.texto;
        else if (e.tipo === "acao") resposta.pedidoId = pedidoId;
        else if (e.tipo === "rascunho") resposta.rascunhos.push({ leadId: e.leadId, telefone: e.telefone, nome: e.nome, texto: e.texto });
        else if (e.tipo === "erro") resposta.erro = e.texto;
    };
    const salvar = async () => {
        if (salva || !guardada) return;
        salva = true;
        await guardarResposta(guardada, resposta);
    };
    const linha = (e: EventoDaIa) => texto.encode(`${JSON.stringify(e)}\n`);
    return new Response(new ReadableStream({
        start(c) { c.enqueue(linha({ tipo: "conversa", id: guardada })); },
        async pull(c) {
            const { done, value } = await eventos.next();
            if (done) { await salvar(); return c.close(); }
            anotar(value);
            c.enqueue(linha(value));
        },
        // Fechou o painel ou a aba: para de gastar na OpenAI.
        async cancel() { parou.abort(); await salvar(); },
    }), { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
