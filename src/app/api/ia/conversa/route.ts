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
    /** O mês que o calendário da Agenda está mostrando. */
    mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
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
    const { falas, secao, mes, conversaId } = lido.data;
    const guardada = await guardarPergunta({ conversaId, texto: falas.at(-1)!.texto, secao, leadId: lead?.id });
    const eventos = conversar({ falas, lead, secao, mes, pedidoId, pedidosAntigos: lido.data.pedidos ?? [], sinal: parou.signal });

    /** O que vai para o histórico é o que a tela recebeu, mesmo que a pessoa pare no meio. */
    const resposta = { texto: "", pedidoId: null as string | null, rascunhos: [] as unknown[], erro: null as string | null };
    const anotar = (e: EventoDaIa) => {
        if (e.tipo === "texto") resposta.texto += e.texto;
        else if (e.tipo === "acao") resposta.pedidoId = pedidoId;
        else if (e.tipo === "rascunho") resposta.rascunhos.push({ leadId: e.leadId, telefone: e.telefone, nome: e.nome, texto: e.texto, aviso: e.aviso, envio: e.envio });
        else if (e.tipo === "erro") resposta.erro = e.texto;
    };
    const linha = (e: EventoDaIa) => texto.encode(`${JSON.stringify(e)}\n`);
    /**
     * Tudo roda no `start`, que nasce dentro do pedido. Com `pull`, quem continua a
     * conversa é a entrega da resposta, já fora do pedido, e lá o Clerk não acha a sessão.
     */
    let aberta = true, terminou: Promise<void> = Promise.resolve();
    const mandar = (c: ReadableStreamDefaultController<Uint8Array>, e: EventoDaIa) => { if (aberta) c.enqueue(linha(e)); };
    async function responder(c: ReadableStreamDefaultController<Uint8Array>) {
        mandar(c, { tipo: "conversa", id: guardada });
        try {
            for await (const e of eventos) { anotar(e); mandar(c, e); }
        } catch (e) {
            console.error("[ia] resposta:", e instanceof Error ? e.message : e);
            const erro: EventoDaIa = { tipo: "erro", texto: "O assistente não respondeu agora. Tente de novo." };
            anotar(erro);
            mandar(c, erro);
        }
        if (guardada) await guardarResposta(guardada, resposta).catch((e) => console.error("[ia] guardar resposta:", e instanceof Error ? e.message : e));
        if (aberta) c.close();
    }
    return new Response(new ReadableStream<Uint8Array>({
        start(c) { terminou = responder(c); },
        // Fechou o painel ou a aba: para de gastar na OpenAI e guarda o que já saiu.
        async cancel() { aberta = false; parou.abort(); await terminou; },
    }), { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
