import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { LEITURAS_DA_AGENDA } from "./agenda-ler";
import { MUDANCAS_DA_AGENDA } from "./agenda-mudar";
import { LEITURAS_DO_CONHECIMENTO, MUDANCAS_DO_CONHECIMENTO } from "./conhecimento";
import { LEITURAS_DO_DASHBOARD } from "./dashboard-ler";
import { LEITURAS_DE_EMAILS } from "./emails-ler";
import { MUDANCAS_DE_EMAILS } from "./emails-mudar";
import { LEITURAS_DO_KANBAN } from "./kanban-ler";
import { MUDANCAS_DO_KANBAN } from "./kanban-mudar";
import { LEITURAS_DE_MODELOS, MUDANCAS_DE_MODELOS } from "./modelos";
import { LEITURAS_DE_TAREFAS } from "./tarefas-ler";
import { MUDANCAS_DE_TAREFAS } from "./tarefas-mudar";
import { banco, Recusa, type Ferramenta, type Json, type Mudanca } from "./tipos";

/**
 * A porta única do assistente para o CRM.
 *
 * O modelo só alcança `usar`. Leitura responde na hora; mudança vira linha
 * 'pendente' em `ia_acoes` e volta para o modelo como "esperando a pessoa".
 * `confirmar` é chamada pelo clique (lib/actions/ia.ts), nunca pelo modelo: um
 * texto malicioso na conversa do cliente pode no máximo gerar um pedido.
 */

export const FERRAMENTAS: ReadonlyMap<string, Ferramenta> = new Map([...LEITURAS_DO_KANBAN, ...LEITURAS_DO_DASHBOARD, ...LEITURAS_DA_AGENDA, ...LEITURAS_DE_TAREFAS, ...LEITURAS_DE_EMAILS, ...LEITURAS_DE_MODELOS, ...MUDANCAS_DO_KANBAN, ...MUDANCAS_DE_TAREFAS, ...MUDANCAS_DE_EMAILS, ...MUDANCAS_DA_AGENDA, ...LEITURAS_DO_CONHECIMENTO, ...MUDANCAS_DO_CONHECIMENTO, ...MUDANCAS_DE_MODELOS].map((f) => [f.nome, f]));

/** Toda mudança leva o motivo, que a pessoa lê antes de confirmar. Fica guardado junto dos argumentos. */
const PORQUE = { porque: z.string().trim().max(200).optional().describe("o fato que justifica, em até 12 palavras") };
const esquemaDe = (f: Ferramenta) => (f.tipo === "mudar" ? f.esquema.extend(PORQUE) : f.esquema).strict();

/** Nome, descrição e JSON Schema de cada função: é o que qualquer modelo recebe. */
export const paraOModelo = () => [...FERRAMENTAS.values()].map((f) => ({ nome: f.nome, descricao: f.descricao, parametros: z.toJSONSchema(esquemaDe(f)) }));

/** Pedido parado por mais que isto não roda: a pessoa já não lembra do contexto. */
const VALIDADE_MS = 60 * 60_000;
const MAXIMO_DE_UMA_VEZ = 50;

export type Acao = {
    id: string; pedidoId: string; ferramenta: string; leadId: string | null; alvo: string; resumo: string; porque: string | null; aviso: string | null; cuidado: boolean;
    situacao: "pendente" | "executando" | "feita" | "recusada" | "falhou" | "desfeita"; erro: string | null; /** Existe volta para este tipo de mudança. */
    temVolta: boolean; podeDesfazer: boolean; em: string;
};
type Linha = {
    id: string; created_at: string; pedido_id: string; usuario: string; ferramenta: string; argumentos: Record<string, unknown>; alvo: string; resumo: string; aviso: string | null;
    cuidado: boolean; antes: Json; depois: Json; saida: Json; situacao: Acao["situacao"]; erro: string | null;
};
export type Decisao = { id: string; ok: true } | { id: string; ok: false; error: string };

const mudancaDe = (nome: string): Mudanca | null => { const f = FERRAMENTAS.get(nome); return f?.tipo === "mudar" ? f : null; };
const textoOuNada = (v: unknown) => (typeof v === "string" && v ? v : null);
export const paraAcao = (l: Linha): Acao => ({
    id: l.id, pedidoId: l.pedido_id, ferramenta: l.ferramenta, leadId: textoOuNada(l.argumentos.lead_id), alvo: l.alvo, resumo: l.resumo, porque: textoOuNada(l.argumentos.porque), aviso: l.aviso, cuidado: l.cuidado, situacao: l.situacao, erro: l.erro,
    temVolta: !!mudancaDe(l.ferramenta)?.desfazer,
    podeDesfazer: l.situacao === "feita" && !!mudancaDe(l.ferramenta)?.desfazer, em: l.created_at,
});

/** O jsonb devolve as chaves em outra ordem: comparar o texto cru acusaria mudança que não houve. */
const canonico = (v: unknown): string => JSON.stringify(v ?? null, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const igual = (a: unknown, b: unknown) => canonico(a) === canonico(b);

/** Texto de `Recusa` foi escrito para a pessoa; o resto fica no log. */
function motivo(e: unknown, onde: string): string {
    if (e instanceof Recusa) return e.message;
    console.error(`[ia] ${onde}:`, e instanceof Error ? e.message : e);
    return "Não deu certo agora. Tente de novo.";
}
const GUARDADO = "O pedido não foi guardado. Nada mudou.";

export const novoPedido = () => randomUUID();

/** Chamada pelo modelo. `pedidoId` junta o que saiu da mesma pergunta; `ditos` é o que a pessoa escreveu. */
export async function usar(nome: string, argumentos: unknown, pedidoId: string, ditos = ""): Promise<{ ok: true; dados: unknown } | { ok: true; acao: Acao } | { ok: false; error: string }> {
    const usuario = await requireAuth();
    const f = FERRAMENTAS.get(nome);
    if (!f) return { ok: false, error: "Esta função não existe." };
    const lidos = esquemaDe(f).safeParse(argumentos);
    if (!lidos.success) return { ok: false, error: lidos.error.issues.map((i) => `${i.path.join(".") || "pedido"}: ${i.message}`).join("; ") };
    try {
        if (f.tipo === "ler") return { ok: true, dados: await f.ler(lidos.data, ditos) };
        const visto = await f.ver(lidos.data);
        const p = await f.propor(lidos.data, visto);
        const { data, error } = await banco().from("ia_acoes").insert({
            pedido_id: pedidoId, usuario, ferramenta: nome, argumentos: lidos.data, alvo: visto.alvo, resumo: p.resumo, aviso: p.aviso ?? null, cuidado: f.cuidado, antes: visto.estado,
            situacao: "pendente",
        }).select("*").single();
        if (error) { console.error("[ia] guardar:", error.message); return { ok: false, error: GUARDADO }; }
        return { ok: true, acao: paraAcao(data as Linha) };
    } catch (e) { return { ok: false, error: motivo(e, nome) }; }
}

const mudarLinha = (id: string, valores: Record<string, unknown>) => banco().from("ia_acoes").update(valores).eq("id", id);
/** Passa de uma situação para outra só se ainda estiver nela: dois cliques, ou duas abas, rodam uma vez só. */
async function tomar(id: string, usuario: string, de: Acao["situacao"], para: Acao["situacao"]): Promise<Linha | null> {
    const { data, error } = await banco().from("ia_acoes").update({ situacao: para, decidida_em: new Date().toISOString() }).eq("id", id).eq("usuario", usuario).eq("situacao", de).select("*");
    if (error) throw new Error(error.message);
    return (data?.[0] as Linha | undefined) ?? null;
}

async function executarUma(id: string, usuario: string): Promise<Decisao> {
    let linha: Linha | null = null;
    try {
        linha = await tomar(id, usuario, "pendente", "executando");
        if (!linha) return { id, ok: false, error: "Este pedido já foi decidido." };
        const f = mudancaDe(linha.ferramenta);
        if (!f) throw new Recusa("Esta função não existe mais.");
        if (Date.now() - Date.parse(linha.created_at) > VALIDADE_MS) throw new Recusa("Este pedido é de mais de uma hora atrás. Peça de novo.");
        const args = esquemaDe(f).parse(linha.argumentos);
        const agora = await f.ver(args);
        if (!igual(agora.estado, linha.antes)) throw new Recusa(`${linha.alvo} mudou depois do pedido. Peça de novo para eu ver como está.`);
        const saida = (await f.fazer(args, linha.antes)) ?? null;
        // Daqui para a frente a mudança JÁ aconteceu: falha de registro não pode virar "não deu certo".
        const depois = await f.ver(args, saida ?? undefined).then((v) => v.estado, () => null);
        const { error } = await mudarLinha(id, { situacao: "feita", saida, depois });
        if (error) console.error("[ia] registrar:", error.message);
        return { id, ok: true };
    } catch (e) {
        const texto = motivo(e, `confirmar ${linha?.ferramenta ?? id}`);
        if (linha) { const { error } = await mudarLinha(id, { situacao: "falhou", erro: texto }); if (error) console.error("[ia] registrar falha:", error.message); }
        return { id, ok: false, error: texto };
    }
}

/** O clique da pessoa. Uma por vez, na ordem: a segunda ação pode depender da primeira. */
export async function confirmar(ids: string[]): Promise<Decisao[] | { ok: false; error: string }> {
    const usuario = await requireAuth();
    const unicos = [...new Set(ids)];
    if (!unicos.length || unicos.length > MAXIMO_DE_UMA_VEZ || unicos.some((i) => !z.string().uuid().safeParse(i).success)) return { ok: false, error: `Confirme de 1 a ${MAXIMO_DE_UMA_VEZ} ações por vez.` };
    if (unicos.length > 1) {
        const { data, error } = await banco().from("ia_acoes").select("id").in("id", unicos).eq("cuidado", true).limit(1);
        if (error) return { ok: false, error: "Não deu para conferir os pedidos agora." };
        if (data.length) return { ok: false, error: "Envio ao cliente e exclusão são confirmados um por vez." };
    }
    const r: Decisao[] = [];
    for (const id of unicos) r.push(await executarUma(id, usuario));
    return r;
}

export async function recusarAcoes(ids: string[]): Promise<{ ok: boolean }> {
    const usuario = await requireAuth();
    const { error } = await banco().from("ia_acoes").update({ situacao: "recusada", decidida_em: new Date().toISOString() }).in("id", ids.slice(0, MAXIMO_DE_UMA_VEZ)).eq("usuario", usuario).eq("situacao", "pendente");
    if (error) console.error("[ia] recusar:", error.message);
    return { ok: !error };
}

export async function desfazer(id: string): Promise<Decisao> {
    const usuario = await requireAuth();
    let linha: Linha | null = null;
    try {
        linha = await tomar(id, usuario, "feita", "executando");
        if (!linha) return { id, ok: false, error: "Esta ação não pode ser desfeita." };
        const f = mudancaDe(linha.ferramenta);
        if (!f?.desfazer) throw new Recusa("Esta ação não pode ser desfeita.");
        const args = esquemaDe(f).parse(linha.argumentos);
        const agora = await f.ver(args, linha.saida ?? undefined);
        if (!igual(agora.estado, linha.depois)) throw new Recusa(`${linha.alvo} mudou depois disso, então não desfiz.`);
        await f.desfazer(args, linha.antes, linha.saida);
        const { error } = await mudarLinha(id, { situacao: "desfeita" });
        if (error) console.error("[ia] registrar desfazer:", error.message);
        return { id, ok: true };
    } catch (e) {
        const texto = motivo(e, `desfazer ${linha?.ferramenta ?? id}`);
        // Continua feita: dá para tentar de novo.
        if (linha) { const { error } = await mudarLinha(id, { situacao: "feita" }); if (error) console.error("[ia] registrar:", error.message); }
        return { id, ok: false, error: texto };
    }
}

/** O que já foi proposto numa conversa, para o modelo saber o que a pessoa decidiu. */
export async function decididasEm(pedidos: string[]): Promise<{ alvo: string; resumo: string; situacao: string }[]> {
    const usuario = await requireAuth();
    if (!pedidos.length) return [];
    const { data, error } = await banco().from("ia_acoes").select("alvo, resumo, situacao").in("pedido_id", pedidos).eq("usuario", usuario).order("created_at", { ascending: true }).limit(60);
    if (error) { console.error("[ia] decididasEm:", error.message); return []; }
    return data as { alvo: string; resumo: string; situacao: string }[];
}

/** As mudanças propostas numa conversa reaberta. `null` = não deu para ler. */
export async function acoesDosPedidos(pedidos: string[]): Promise<Acao[] | null> {
    const usuario = await requireAuth();
    if (!pedidos.length) return [];
    const { data, error } = await banco().from("ia_acoes").select("*").in("pedido_id", pedidos).eq("usuario", usuario).order("created_at", { ascending: true }).limit(400);
    if (error) { console.error("[ia] acoesDosPedidos:", error.message); return null; }
    return (data as Linha[]).map(paraAcao);
}

/** O que ainda espera decisão e o que aconteceu, para a tela remontar ao recarregar. */
export async function ultimasAcoes(limite = 50): Promise<{ ok: true; acoes: Acao[] } | { ok: false; error: string }> {
    const usuario = await requireAuth();
    const { data, error } = await banco().from("ia_acoes").select("*").eq("usuario", usuario).order("created_at", { ascending: false }).limit(Math.min(Math.max(limite, 1), 200));
    if (error) { console.error("[ia] ultimasAcoes:", error.message); return { ok: false, error: "Não deu para carregar as ações." }; }
    return { ok: true, acoes: (data as Linha[]).map(paraAcao) };
}
