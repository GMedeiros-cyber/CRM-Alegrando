import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CANAL_ATIVO } from "@/lib/canal";
import { urlDaOpenAi } from "@/lib/openai";
import { requireAuth } from "@/lib/auth";
import { lerPasseio } from "@/lib/passeio";
import { FICHAS } from "./fichas";
import { banco, leitura, lido, mudanca, recusar, uuid } from "./tipos";

/**
 * O que o assistente sabe da Alegrando: passeios, respostas rápidas, materiais
 * enviados, método de vendas e as regras que a equipe ensinou. Ele não leva nada
 * disso no prompt: procura só o trecho que a pergunta pede.
 *
 * A busca junta palavra e significado. Se a OpenAI falhar no significado, a de
 * palavra continua respondendo.
 */

/** Trocar o modelo exige refazer os significados: `update ia_conhecimento set embedding = null`. */
const MODELO_DE_BUSCA = "text-embedding-3-small";
const POR_LOTE = 25;
/** Catálogo muda poucas vezes por semana: conferir a cada pergunta seria trabalho à toa. */
const CONFERIR_A_CADA_MS = 5 * 60_000;
const TIPOS = ["passeio", "resposta", "material", "metodo", "aprendido"] as const;
export type TipoDeConhecimento = (typeof TIPOS)[number];
const DE_ONDE: Record<TipoDeConhecimento, string> = { passeio: "catálogo de passeios", resposta: "resposta rápida", material: "material da Alegrando", metodo: "método de vendas e marketing", aprendido: "regra da equipe" };

async function significados(textos: string[]): Promise<number[][] | null> {
    const chave = process.env.OPENAI_API_KEY;
    if (!chave) return null;
    try {
        const r = await fetch(urlDaOpenAi("embeddings"), {
            method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(15_000),
            body: JSON.stringify({ model: MODELO_DE_BUSCA, input: textos.map((t) => t.slice(0, 20_000)) }),
        });
        if (!r.ok) { console.error(`[ia] significados ${r.status}:`, (await r.text()).slice(0, 300)); return null; }
        const { data } = (await r.json()) as { data: { index: number; embedding: number[] }[] };
        return data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
    } catch (e) { console.error("[ia] significados:", e instanceof Error ? e.message : e); return null; }
}

let conferidoEm = 0;
/** Depois de ensinar ou apagar algo, a próxima pergunta precisa ver. */
export const conferirDeNovo = () => { conferidoEm = 0; };

/** Deixa o índice em dia. Falha aqui não impede a busca: ela só fica com a versão anterior. */
async function porEmDia(): Promise<void> {
    if (Date.now() - conferidoEm < CONFERIR_A_CADA_MS) return;
    const { data: faltam, error } = await banco().rpc("ia_conhecimento_sincronizar", { p_metodos: FICHAS });
    if (error) { console.error("[ia] sincronizar conhecimento:", error.message); return; }
    if (Number(faltam) > 0) {
        const { data, error: e } = await banco().from("ia_conhecimento").select("id, marca, titulo, conteudo").is("embedding", null).limit(400);
        if (e) { console.error("[ia] ler o que falta indexar:", e.message); return; }
        const linhas = data as { id: string; marca: string; titulo: string; conteudo: string }[];
        for (let i = 0; i < linhas.length; i += POR_LOTE) {
            const lote = linhas.slice(i, i + POR_LOTE), v = await significados(lote.map((l) => `${l.titulo}\n${l.conteudo}`));
            // Sem marcar como conferido: a próxima pergunta tenta de novo.
            if (!v) return;
            const { error: g } = await banco().rpc("ia_conhecimento_indexar", { p_itens: lote.map((l, n) => ({ id: l.id, marca: l.marca, embedding: v[n] })) });
            if (g) { console.error("[ia] indexar:", g.message); return; }
        }
    }
    conferidoEm = Date.now();
}

export type Trecho = { id: string; tipo: TipoDeConhecimento; titulo: string; conteudo: string; criado_por_nome: string | null };
/** Com `folga`, os melhores de qualquer tipo entram junto, depois dos tipos pedidos. */
export async function buscarConhecimento(texto: string, tipos?: TipoDeConhecimento[], quantos = 5, folga = 0): Promise<Trecho[]> {
    const [v] = await Promise.all([significados([texto]), porEmDia()]);
    const procurar = async (p_tipos: TipoDeConhecimento[] | null, p_quantos: number) =>
        lido(await banco().rpc("ia_buscar_conhecimento", { p_texto: texto, p_embedding: v ? JSON.stringify(v[0]) : null, p_tipos, p_quantos }), "o que eu sei da Alegrando") as Trecho[];
    if (!tipos?.length) return procurar(null, quantos);
    const [pedidos, gerais] = await Promise.all([procurar(tipos, quantos), folga ? procurar(null, folga) : []]);
    return [...pedidos, ...gerais.filter((g) => !pedidos.some((p) => p.id === g.id))];
}

/** Telefone, documento e e-mail de outro cliente não ajudam em nada no exemplo. */
const semContato = (t: string) => t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[e-mail]").replace(/(?:\+?\d[\s().-]*){8,}/g, "[número] ");

/** Um pedaço por assunto: título e poucos parágrafos, para a busca não trazer o arquivo inteiro. */
export function emPedacos(texto: string, tamanho = 1200): string[] {
    const blocos = texto.replace(/\r\n?/g, "\n").split(/\n(?=#{1,3} )|\n\s*\n/).map((b) => b.trim()).filter(Boolean)
        .flatMap((b) => (b.length <= tamanho ? [b] : (b.match(new RegExp(`[\\s\\S]{1,${tamanho}}(?=\\s|$)|[\\s\\S]{1,${tamanho}}`, "g")) ?? [])));
    const pedacos: string[] = [];
    for (const b of blocos) {
        const ultimo = pedacos.at(-1);
        if (ultimo && ultimo.length + b.length + 2 <= tamanho && !/^#{1,3} /.test(b)) pedacos[pedacos.length - 1] = `${ultimo}\n\n${b.trim()}`;
        else pedacos.push(b.trim());
    }
    return pedacos;
}

export async function nomeDeQuem(usuario: string): Promise<string | null> {
    const { data } = await banco().from("users").select("name").eq("clerk_id", usuario).maybeSingle();
    return (data as { name: string | null } | null)?.name?.trim() || null;
}

export const LEITURAS_DO_CONHECIMENTO = [
    leitura({
        nome: "consultar_conhecimento",
        descricao: "Procura no que você sabe da Alegrando: catálogo de passeios (roteiro, idade, mínimo de alunos, o que inclui, valores), respostas rápidas, materiais, regras que a equipe ensinou e o método de vendas e marketing. Use antes de afirmar qualquer coisa sobre passeio, regra ou prática da empresa.",
        esquema: z.object({
            pergunta: z.string().trim().min(3).max(300).describe("o assunto em palavras simples, como: passeio com animais para educação infantil"),
            onde: z.array(z.enum(TIPOS)).max(5).optional().describe("passeio = catálogo; resposta = respostas rápidas; material = arquivos enviados; metodo = vendas e marketing; aprendido = regras da equipe. Só dá prioridade: na dúvida, não mande"),
            quantos: z.number().int().min(1).max(12).optional().describe("padrão 5"),
        }),
        ler: async (a) => {
            // O modelo de verdade filtrou pelo tipo errado e respondeu "não sei" com a resposta no banco.
            const t = await buscarConhecimento(a.pergunta, a.onde, a.quantos, 3);
            return { achados: t.map((x) => ({ id: x.id, de_onde: DE_ONDE[x.tipo], titulo: x.titulo, texto: x.conteudo, ...(x.criado_por_nome ? { quem_ensinou: x.criado_por_nome } : {}) })), ...(t.some((x) => x.tipo === "passeio") ? { aviso: "Ficha de passeio só vale para quem vai naquele passeio. Se nem a ficha nem a conversa do lead dizem qual é o dele, não use estes dados com ele: pergunte." } : {}), ...(t.length ? {} : { aviso: "Nada com estas palavras. Tente uma vez com outras, sem o filtro. Se continuar vazio, diga que não sabe e pergunte à pessoa." }) };
        },
    }),
    leitura({
        nome: "ver_passeios",
        descricao: "A lista de todos os passeios do catálogo: id, nome, tipo, o menor valor e o que falta na ficha. Para o conteúdo de um, use consultar_conhecimento com o nome dele.",
        esquema: z.object({}),
        ler: async () => {
            const l = lido(await banco().from("documents").select("id, tipo_passeio, categoria, content").order("tipo_passeio", { ascending: true }), "os passeios") as { id: number; tipo_passeio: string | null; categoria: string | null; content: string | null }[];
            return { total: l.length, passeios: l.map((p) => { const f = lerPasseio(p.content ?? ""); return { id: p.id, nome: p.tipo_passeio, tipo: p.categoria, ...(f.deReais !== null && { a_partir_de: f.deReais }), ...(f.falta && { falta: f.falta }) }; }) };
        },
    }),
    leitura({
        nome: "ver_como_a_equipe_responde",
        descricao: "Exemplos reais de como a equipe já respondeu perguntas parecidas de clientes no WhatsApp. Use para copiar o jeito de falar e aprender a prática da casa. São conversas de OUTROS clientes: nunca repita nome, escola, valor ou data que apareça nelas.",
        esquema: z.object({ assunto: z.string().trim().min(3).max(200).describe("como o cliente perguntaria, por exemplo: tem seguro e monitor?") }),
        ler: async (a) => {
            const l = lido(await banco().rpc("ia_exemplos_da_equipe", { p_texto: a.assunto, p_canal: CANAL_ATIVO, p_quantos: 5 }), "os exemplos da equipe") as { em: string; pergunta: string; resposta: string }[];
            return { exemplos: l.map((x) => ({ em: x.em.slice(0, 10), cliente: semContato(x.pergunta), equipe: semContato(x.resposta) })) };
        },
    }),
];

// ----------------------------------------------------------- aprender
const regra = z.string().trim().min(10).max(400).describe("a regra em uma frase completa, que qualquer pessoa da equipe entenda sem ter lido esta conversa, sem nome de cliente");
type Aprendido = { id: string; conteudo: string } | null;
async function acharRegra(id: string): Promise<{ id: string; titulo: string; conteudo: string }> {
    return (lido(await banco().from("ia_conhecimento").select("id, titulo, conteudo").eq("id", id).eq("tipo", "aprendido").maybeSingle(), "a regra") as { id: string; titulo: string; conteudo: string } | null) ?? recusar("Esta regra não existe mais.");
}
const talvezRegra = async (id: string): Promise<Aprendido> => {
    const l = lido(await banco().from("ia_conhecimento").select("id, conteudo").eq("id", id).maybeSingle(), "a regra") as Aprendido;
    return l && { id: l.id, conteudo: l.conteudo };
};
export async function gravarRegra(id: string, titulo: string, conteudo: string) {
    const usuario = await requireAuth();
    const { error } = await banco().from("ia_conhecimento").insert({ id, tipo: "aprendido", origem_id: id, titulo, conteudo, criado_por: usuario, criado_por_nome: await nomeDeQuem(usuario) });
    if (error) { console.error("[ia] aprender:", error.message); recusar("A regra não foi guardada."); }
    conferirDeNovo();
}
export async function apagarRegra(id: string) {
    const { error } = await banco().from("ia_conhecimento").delete().eq("id", id).eq("tipo", "aprendido");
    if (error) { console.error("[ia] esquecer:", error.message); recusar("A regra não foi apagada."); }
}
export async function trocarRegra(id: string, conteudo: string) {
    const { data, error } = await banco().from("ia_conhecimento").update({ conteudo, embedding: null, updated_at: new Date().toISOString() }).eq("id", id).eq("tipo", "aprendido").select("id");
    if (error) { console.error("[ia] corrigir:", error.message); recusar("A regra não foi corrigida."); }
    if (!data?.length) recusar("Esta regra não existe mais.");
    conferirDeNovo();
}

export const MUDANCAS_DO_CONHECIMENTO = [
    mudanca({
        nome: "guardar_aprendizado",
        descricao: "Guarda uma regra ou prática da Alegrando para você usar com toda a equipe dali em diante. Chame quando a pessoa explicar como as coisas funcionam, corrigir você ou pedir para lembrar. Não serve para fato de um cliente só, que vai na ficha dele.",
        esquema: z.object({ assunto: z.string().trim().min(3).max(80).describe("de 2 a 5 palavras, como: reserva de ônibus"), regra }),
        ver: async (_a, saida?: string) => ({ alvo: "O que eu sei", estado: saida ? await talvezRegra(saida) : null as Aprendido }),
        propor: async (a) => {
            const iguais = lido(await banco().from("ia_conhecimento").select("id").eq("tipo", "aprendido").eq("conteudo", a.regra).limit(1), "as regras") as unknown[];
            if (iguais.length) recusar("Essa regra já está guardada.");
            return { resumo: `Guardar para toda a equipe: ${a.regra}` };
        },
        fazer: async (a) => { const id = randomUUID(); await gravarRegra(id, a.assunto, a.regra); return id; },
        desfazer: async (_a, _antes, id) => apagarRegra(id),
    }),
    mudanca({
        nome: "corrigir_aprendizado",
        descricao: "Troca o texto de uma regra que a equipe ensinou e que mudou ou estava errada. O id vem de consultar_conhecimento.",
        esquema: z.object({ regra_id: uuid, regra }),
        ver: async (a) => { const r = await acharRegra(a.regra_id); return { alvo: r.titulo, estado: { conteudo: r.conteudo } }; },
        propor: (a, v) => (v.estado.conteudo === a.regra ? recusar("A regra já está assim.") : { resumo: `Trocar "${v.estado.conteudo}" por "${a.regra}"` }),
        fazer: async (a) => trocarRegra(a.regra_id, a.regra),
        desfazer: async (a, antes) => trocarRegra(a.regra_id, antes.conteudo),
    }),
    mudanca({
        nome: "esquecer_aprendizado",
        descricao: "Apaga uma regra que a equipe ensinou e que não vale mais. O id vem de consultar_conhecimento.",
        esquema: z.object({ regra_id: uuid }),
        ver: async (a, saida?: { titulo: string }) => {
            if (saida) return { alvo: saida.titulo, estado: await talvezRegra(a.regra_id) };
            const r = await acharRegra(a.regra_id);
            return { alvo: r.titulo, estado: { id: r.id, conteudo: r.conteudo } as Aprendido };
        },
        propor: (_a, v) => ({ resumo: `Esquecer: ${v.estado?.conteudo ?? ""}` }),
        fazer: async (a) => { const r = await acharRegra(a.regra_id); await apagarRegra(a.regra_id); return { titulo: r.titulo }; },
        desfazer: async (a, antes, saida) => gravarRegra(a.regra_id, saida.titulo, antes?.conteudo ?? recusar("Não achei o texto da regra.")),
    }),
];
