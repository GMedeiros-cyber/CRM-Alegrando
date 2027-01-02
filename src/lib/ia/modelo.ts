import { modeloDoAssistente, urlDaOpenAi } from "@/lib/openai";
import { decididasEm, paraOModelo, usar } from "./executar";
import type { EventoDaIa, FalaDaConversa, Secao } from "./eventos";
import type { Rascunho } from "./kanban-ler";
import { contexto, PROMPT } from "./prompt";
import { quemPergunta } from "./tipos";

/**
 * A conversa com o modelo: manda a pergunta, roda as funções que ele pede e
 * repete até ele responder. Fala a Responses API da OpenAI, em streaming.
 *
 * `store: false`: a OpenAI não guarda a conversa. Por isso os itens de
 * raciocínio voltam cifrados e são reenviados a cada volta.
 */

/** Quantas vezes ele pode pedir funções antes de ter de responder. */
const MAXIMO_DE_VOLTAS = 8;
const MAXIMO_POR_RESPOSTA = 8000;
/** ~30 mil tokens. Acima disso o modelo se perde e a conta sobe: melhor filtrar. */
const MAXIMO_POR_FUNCAO = 110_000;

const PASSOS: Record<string, string> = {
    ver_resumo: "Olhando o quadro", ver_numeros: "Olhando os números", ver_quadro: "Olhando os leads", ver_lead: "Lendo a ficha", ver_conversa: "Lendo as conversas", ver_encerrados: "Olhando os encerrados",
    ver_tags: "Olhando as tags", ver_equipe: "Vendo a equipe", ver_agenda: "Olhando a agenda", ver_dias_livres: "Procurando dias livres", ver_tarefas: "Olhando as tarefas", ver_roteiros: "Olhando os roteiros", rascunhar_resposta: "Escrevendo o texto", ver_emails: "Lendo os e-mails", ver_envios: "Olhando os envios", ver_quem_tem_email: "Contando os contatos", preparar_envio: "Escrevendo o e-mail",
    ver_mensagens_automaticas: "Lendo as mensagens automáticas", ver_respostas_prontas: "Lendo as respostas prontas", ver_ficha_do_passeio: "Lendo a ficha do passeio", ver_conexoes: "Conferindo as conexões",
    consultar_conhecimento: "Consultando o que eu sei", ver_passeios: "Olhando o catálogo", ver_como_a_equipe_responde: "Vendo como a equipe responde",
};

type Item = Record<string, unknown> & { type?: string };
type Pedido = { call_id: string; name: string; arguments: string };
class FalhaDaIa extends Error {}

/** O texto que a pessoa lê. O detalhe técnico vai para o log do servidor. */
function motivo(status: number, corpo: string): string {
    if (status === 401 || status === 403) return "A chave da OpenAI não foi aceita. Confira a configuração do servidor.";
    if (/insufficient_quota|billing/i.test(corpo)) return "O saldo da OpenAI acabou. O resto do CRM continua funcionando.";
    if (status === 429) return "Muitos pedidos ao mesmo tempo. Espere um minuto e tente de novo.";
    if (status === 404) return "O modelo configurado não existe mais na OpenAI.";
    return "O assistente não respondeu agora. Tente de novo.";
}

async function* linhas(corpo: ReadableStream<Uint8Array>): AsyncGenerator<Item> {
    const leitor = corpo.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader();
    let resto = "";
    try {
        for (;;) {
            const { done, value } = await leitor.read();
            resto += value ?? "";
            const partes = resto.split("\n");
            resto = done ? "" : partes.pop()!;
            for (const l of partes) if (l.startsWith("data:") && !l.includes("[DONE]")) yield JSON.parse(l.slice(5)) as Item;
            if (done) return;
        }
    } finally { await leitor.cancel().catch(() => {}); }
}

/** Uma ida ao modelo. Devolve os itens que precisam voltar na próxima. */
async function* perguntar(input: Item[], ferramentas: Item[], ultima: boolean, sinal: AbortSignal): AsyncGenerator<string, Item[]> {
    const chave = process.env.OPENAI_API_KEY;
    if (!chave) throw new FalhaDaIa("Falta a chave da OpenAI no servidor (OPENAI_API_KEY).");
    const r = await fetch(urlDaOpenAi("responses"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
        signal: sinal,
        body: JSON.stringify({
            model: modeloDoAssistente(), store: false, stream: true, include: ["reasoning.encrypted_content"], reasoning: { effort: "low" }, max_output_tokens: MAXIMO_POR_RESPOSTA,
            instructions: PROMPT, input, tools: ferramentas, tool_choice: ultima ? "none" : "auto", parallel_tool_calls: true,
        }),
    });
    if (!r.ok || !r.body) {
        const corpo = await r.text().catch(() => "");
        console.error(`[ia] OpenAI ${r.status}:`, corpo.slice(0, 400));
        throw new FalhaDaIa(motivo(r.status, corpo));
    }
    const itens: Item[] = [];
    let acabou = false;
    for await (const e of linhas(r.body)) {
        if (e.type === "response.output_text.delta" || e.type === "response.refusal.delta") yield String(e.delta ?? "");
        else if (e.type === "response.output_item.done") itens.push(e.item as Item);
        else if (e.type === "response.completed" || e.type === "response.incomplete") {
            acabou = true;
            const uso = (e.response as { usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } } } | undefined)?.usage;
            // Só números: dá para conferir o gasto sem guardar o que foi dito.
            if (uso) console.info(`[ia] tokens: ${uso.input_tokens} lidos (${uso.input_tokens_details?.cached_tokens ?? 0} com desconto), ${uso.output_tokens} escritos`);
            if (e.type === "response.incomplete" && !itens.length) throw new FalhaDaIa("A resposta ficou grande demais. Peça uma parte de cada vez.");
        } else if (e.type === "response.failed" || e.type === "error") {
            const erro = JSON.stringify((e.response as { error?: unknown } | undefined)?.error ?? e);
            console.error("[ia] OpenAI falhou:", erro.slice(0, 400));
            throw new FalhaDaIa(motivo(500, erro));
        }
    }
    if (!acabou) throw new FalhaDaIa("A resposta foi cortada no meio. Tente de novo.");
    return itens;
}

export async function* conversar({ falas, lead, secao, mes, pedidoId, pedidosAntigos, sinal }: {
    falas: FalaDaConversa[];
    lead?: { id: string; nome: string };
    secao?: Secao;
    mes?: string;
    pedidoId: string;
    pedidosAntigos: string[];
    sinal: AbortSignal;
}): AsyncGenerator<EventoDaIa> {
    const ferramentas: Item[] = paraOModelo().map((f) => ({ type: "function", name: f.nome, description: f.descricao, parameters: f.parametros, strict: false }));
    const [pessoa, decididas] = await Promise.all([quemPergunta(), decididasEm(pedidosAntigos)]);
    const input: Item[] = [
        ...falas.map((f) => ({ role: f.de === "pessoa" ? "user" : "assistant", content: f.texto })),
        { role: "developer", content: contexto({ agora: new Date(), pessoa, lead, secao, mes, decididas }) },
    ];
    // A última fala é a pergunta: o contexto entra antes dela.
    input.push(input.splice(-2, 1)[0]);

    const ditos = falas.filter((f) => f.de === "pessoa").map((f) => f.texto).join("\n");
    let falou = false;
    try {
        for (let volta = 1; volta <= MAXIMO_DE_VOLTAS; volta++) {
            const passada = perguntar(input, ferramentas, volta === MAXIMO_DE_VOLTAS, sinal);
            let novoTrecho = falou, r = await passada.next();
            for (; !r.done; r = await passada.next()) {
                if (!r.value) continue;
                yield { tipo: "texto", texto: novoTrecho ? `\n\n${r.value}` : r.value };
                novoTrecho = false;
                falou = true;
            }
            const itens = r.value, pedidos = itens.filter((i) => i.type === "function_call") as unknown as Pedido[];
            input.push(...itens);
            if (!pedidos.length) {
                if (!falou) yield { tipo: "erro", texto: "O assistente não soube responder. Tente perguntar de outro jeito." };
                yield { tipo: "fim" };
                return;
            }
            for (const passo of new Set(pedidos.map((p) => PASSOS[p.name] ?? "Preparando as mudanças"))) yield { tipo: "passo", texto: passo };
            // Leituras juntas. Mudanças também: criar pedido não mexe no quadro.
            const respostas = await Promise.all(pedidos.map(async (p) => {
                let args: unknown;
                try { args = JSON.parse(p.arguments || "{}"); } catch { return { p, r: { ok: false as const, error: "Os dados do pedido vieram quebrados." } }; }
                return { p, r: await usar(p.name, args, pedidoId, ditos) };
            }));
            for (const { p, r } of respostas) {
                let saida: unknown = r;
                if (r.ok && "acao" in r) {
                    yield { tipo: "acao", acao: r.acao };
                    saida = { ok: true, situacao: "esperando a pessoa confirmar na tela", alvo: r.acao.alvo, resumo: r.acao.resumo };
                } else if (r.ok && (p.name === "rascunhar_resposta" || p.name === "preparar_envio")) {
                    yield { tipo: "rascunho", ...(r.dados as Rascunho).rascunho };
                    saida = { ok: true, situacao: "o texto já está na tela para a pessoa revisar", ...("vao_receber" in (r.dados as object) && { vao_receber: (r.dados as { vao_receber: number }).vao_receber }) };
                }
                // A tela da Agenda marca no calendário os mesmos dias que ele leu.
                if (r.ok && "dados" in r && p.name === "ver_dias_livres") yield { tipo: "dias", dias: (r.dados as { dias: string[] }).dias };
                if (r.ok && "dados" in r && p.name === "ver_roteiros") yield { tipo: "roteiro", passos: (r.dados as { marcar_na_grade: string[] }).marcar_na_grade };
                const texto = JSON.stringify(saida);
                input.push({ type: "function_call_output", call_id: p.call_id, output: texto.length > MAXIMO_POR_FUNCAO ? JSON.stringify({ ok: false, error: "Veio coisa demais. Use os filtros ou um limite menor." }) : texto });
            }
        }
    } catch (e) {
        if (sinal.aborted) return;
        if (!(e instanceof FalhaDaIa)) console.error("[ia] conversar:", e instanceof Error ? e.message : e);
        yield { tipo: "erro", texto: e instanceof FalhaDaIa ? e.message : "O assistente não respondeu agora. Tente de novo." };
    }
}
