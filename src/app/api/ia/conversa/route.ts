import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { conversar } from "@/lib/ia/modelo";
import { novoPedido } from "@/lib/ia/executar";
import { acharLead, Recusa } from "@/lib/ia/tipos";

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
    pedidos: z.array(z.string().uuid()).max(40).optional(),
}).refine((c) => c.falas.at(-1)!.de === "pessoa", "A última fala precisa ser da pessoa.");

const recusa = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(req: Request) {
    const { userId } = await auth();
    if (!userId) return recusa("Entre de novo no CRM para continuar.", 401);
    const lido = corpo.safeParse(await req.json().catch(() => null));
    if (!lido.success) return recusa("A pergunta não chegou inteira. Tente de novo.", 400);

    let lead: { id: string; nome: string } | undefined;
    if (lido.data.leadId) {
        try { const l = await acharLead(lido.data.leadId); lead = { id: l.id, nome: l.apelido }; } catch (e) {
            return recusa(e instanceof Recusa ? e.message : "Não deu para abrir este lead agora.", 400);
        }
    }

    const pedidoId = novoPedido(), texto = new TextEncoder(), parou = new AbortController();
    req.signal.addEventListener("abort", () => parou.abort());
    const eventos = conversar({ falas: lido.data.falas, lead, pedidoId, pedidosAntigos: lido.data.pedidos ?? [], sinal: parou.signal });
    return new Response(new ReadableStream({
        async pull(c) {
            const { done, value } = await eventos.next();
            if (done) c.close(); else c.enqueue(texto.encode(`${JSON.stringify(value)}\n`));
        },
        // Fechou o painel ou a aba: para de gastar na OpenAI.
        cancel() { parou.abort(); },
    }), { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
