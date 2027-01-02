import { z } from "zod";
import { modeloDoAssistente, urlDaOpenAi } from "@/lib/openai";
import { Recusa } from "./tipos";

/** Um PDF ou uma foto, como `data:` em base64. */
export type Folheto = { nome: string; tipo: string; dados: string };
const comoEntrada = (f: Folheto) => (f.tipo === "application/pdf" ? { type: "input_file", filename: f.nome, file_data: f.dados } : { type: "input_image", image_url: f.dados });

/**
 * Uma pergunta, uma resposta, no formato pedido. Para os botões que escrevem um
 * texto na tela, sem conversa e sem funções: o modelo não alcança nada do CRM.
 *
 * O que veio de fora vai em `dados`, separado das instruções.
 */
export async function pensar<E extends z.ZodObject>({ instrucoes, dados, esquema, maximo = 3000, folheto }: { instrucoes: string; dados: unknown; esquema: E; maximo?: number; folheto?: Folheto | null }): Promise<z.infer<E>> {
    const chave = process.env.OPENAI_API_KEY;
    if (!chave) throw new Recusa("Falta a chave da OpenAI no servidor.");
    const r = await fetch(urlDaOpenAi("responses"), {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(50_000),
        body: JSON.stringify({
            model: modeloDoAssistente(), store: false, max_output_tokens: maximo, reasoning: { effort: "low" }, instructions: instrucoes, input: [{ role: "user", content: folheto ? [comoEntrada(folheto), { type: "input_text", text: JSON.stringify(dados) }] : JSON.stringify(dados) }],
            text: { format: { type: "json_schema", name: "resposta", strict: true, schema: z.toJSONSchema(esquema.strict()) } },
        }),
    });
    if (!r.ok) {
        const corpo = (await r.text()).slice(0, 300);
        console.error(`[ia] uma vez ${r.status}:`, corpo);
        throw new Recusa(/insufficient_quota|billing/i.test(corpo) ? "O saldo da OpenAI acabou. Dá para escrever sem ela." : "O assistente não respondeu agora. Tente de novo.");
    }
    const j = (await r.json()) as { output?: { content?: { type: string; text?: string }[] }[]; usage?: { input_tokens?: number; output_tokens?: number } };
    if (j.usage) console.info(`[ia] tokens: ${j.usage.input_tokens} lidos, ${j.usage.output_tokens} escritos`);
    const texto = (j.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text ?? "").join("");
    let cru: unknown = null;
    try { cru = JSON.parse(texto); } catch { /* cai na recusa abaixo */ }
    const lido = esquema.safeParse(cru);
    if (!lido.success) { console.error("[ia] uma vez: veio fora do formato"); throw new Recusa("O assistente se atrapalhou. Tente de novo."); }
    return lido.data;
}
