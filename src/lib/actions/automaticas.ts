"use server";

import { requireAuth } from "@/lib/auth";
import { TIPOS, type Automaticas, type Regra, type TipoAutomatico } from "@/lib/automaticas";
import { guardarRegra, lerAutomaticas, lerFilas, pularOuMandar, type Fila } from "@/lib/automaticas-dados";
import { CANAL_ATIVO } from "@/lib/canal";
import { acharRepetidas, reescreverMensagem, type Repetida, type Troca } from "@/lib/ia/modelos-escrever";
import { Recusa } from "@/lib/ia/tipos";
import { CHAVES_MENSAGEM, LINK_GOOGLE_PADRAO, validarSetting, type ChaveMensagem } from "@/lib/mensagem-placeholders";
import { SETTING_DEFAULTS } from "@/lib/settings_helper";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/** A tela de Modelos: as mensagens automáticas e as respostas que voltam sempre. */
type Falha = { ok: false; error: string };
const banco = createServerSupabaseClient;
function falhou(onde: string, e: unknown, error: string): Falha {
    if (e instanceof Recusa) return { ok: false, error: e.message };
    console.error(`[modelos] ${onde}:`, e instanceof Error ? e.message : ((e as { message?: string })?.message ?? e));
    return { ok: false, error };
}
const NAO_SALVOU = "Não deu para salvar. Nada mudou. Tente de novo.";
const ehChave = (c: string): c is ChaveMensagem => (CHAVES_MENSAGEM as readonly string[]).includes(c);

export type DadosDasAutomaticas = { regras: Automaticas; textos: Record<ChaveMensagem, string>; linkGoogle: string; /** Nulo: não deu para contar agora. */ filas: Record<TipoAutomatico, Fila> | null };
export async function getAutomaticas(): Promise<({ ok: true } & DadosDasAutomaticas) | Falha> {
    await requireAuth();
    try {
        const [{ data, error }, situacao] = await Promise.all([banco().from("crm_settings").select("chave, valor").in("chave", [...CHAVES_MENSAGEM]), lerAutomaticas()]);
        if (error) throw new Error(error.message);
        const guardados = new Map((data as { chave: string; valor: string }[]).map((l) => [l.chave, l.valor]));
        const filas = await lerFilas(situacao, new Date()).catch((e) => { falhou("filas", e, ""); return null; });
        return { ok: true, regras: situacao.regras, textos: Object.fromEntries(CHAVES_MENSAGEM.map((c) => [c, guardados.get(c) ?? SETTING_DEFAULTS[c] ?? ""])) as Record<ChaveMensagem, string>, linkGoogle: process.env.GOOGLE_REVIEW_LINK || LINK_GOOGLE_PADRAO, filas };
    } catch (e) { return falhou("automáticas", e, "Não deu para carregar as mensagens."); }
}

/** Texto vazio ou com campo desconhecido é recusado aqui também: o envio mandaria `{nmoe}` para a escola. */
export async function guardarTexto(chave: ChaveMensagem, texto: string): Promise<{ ok: true } | Falha> {
    await requireAuth();
    if (!ehChave(chave)) return { ok: false, error: "Mensagem desconhecida." };
    const recusa = validarSetting(chave, texto) ?? (texto.length > 4000 ? "A mensagem passa de 4.000 letras." : null);
    if (recusa) return { ok: false, error: recusa };
    const { error } = await banco().from("crm_settings").upsert({ chave, valor: texto, updated_at: new Date().toISOString() }, { onConflict: "chave" });
    return error ? falhou("guardar texto", error, NAO_SALVOU) : { ok: true };
}

/** Ligar, desligar, mudar o dia ou a hora. Devolve as filas refeitas: a data de todo mundo muda junto. */
export async function mudarAutomatica(tipo: TipoAutomatico, parte: Partial<Regra>): Promise<{ ok: true; regra: Regra; filas: DadosDasAutomaticas["filas"] } | Falha> {
    await requireAuth();
    if (!TIPOS.includes(tipo)) return { ok: false, error: "Mensagem desconhecida." };
    try {
        const regra = await guardarRegra(tipo, { ...(parte.ligada !== undefined && { ligada: parte.ligada }), ...(parte.dias !== undefined && { dias: parte.dias }), ...(parte.hora !== undefined && { hora: parte.hora }) });
        const filas = await lerAutomaticas().then((s) => lerFilas(s, new Date())).catch((e) => { falhou("filas", e, ""); return null; });
        return { ok: true, regra, filas };
    } catch (e) { return falhou("mudar automática", e, NAO_SALVOU); }
}
export async function pularEnvio(chave: string, pular: boolean): Promise<{ ok: true } | Falha> {
    await requireAuth();
    try { await pularOuMandar(chave, pular); return { ok: true }; } catch (e) { return falhou("pular envio", e, NAO_SALVOU); }
}
export async function pedirMensagem(chave: ChaveMensagem, texto: string, pedido: string): Promise<{ ok: true; texto: string } | Falha> {
    await requireAuth();
    if (!ehChave(chave)) return { ok: false, error: "Mensagem desconhecida." };
    if (pedido.trim().length < 3) return { ok: false, error: "Diga o que mudar." };
    try { return { ok: true, texto: await reescreverMensagem(chave, texto, pedido.trim()) }; } catch (e) { return falhou("pedir mensagem", e, "O assistente não respondeu agora. Tente de novo."); }
}

// =============================================
// RESPOSTAS QUE VOLTAM SEMPRE
// =============================================

const CHAVE_REPETIDAS = "respostas_repetidas", VALE_POR_DIAS = 7, DIAS_LIDOS = 45, MAXIMO_DE_TROCAS = 90;
type Guardadas = { em: string; lista: Repetida[]; dispensadas: string[] };
async function lerRepetidas(): Promise<Guardadas | null> {
    const { data, error } = await banco().from("crm_settings").select("valor").eq("chave", CHAVE_REPETIDAS).maybeSingle();
    if (error) throw new Error(error.message);
    try { const g = JSON.parse((data as { valor: string } | null)?.valor ?? "null") as Guardadas | null; return g && Array.isArray(g.lista) && Array.isArray(g.dispensadas) ? g : null; } catch { return null; }
}
async function gravarRepetidas(g: Guardadas) {
    const { error } = await banco().from("crm_settings").upsert({ chave: CHAVE_REPETIDAS, valor: JSON.stringify(g), updated_at: new Date().toISOString() }, { onConflict: "chave" });
    if (error) throw new Error(error.message);
}
/** Cada pergunta de escola com a resposta que a equipe deu logo depois. Uma por conversa e por dia, das mais novas. */
async function trocasRecentes(): Promise<Troca[]> {
    const desde = new Date(Date.now() - DIAS_LIDOS * 86_400_000).toISOString();
    const { data, error } = await banco().from("messages").select("telefone, sender_type, content, created_at").eq("canal", CANAL_ATIVO).gte("created_at", desde).not("content", "is", null).order("created_at", { ascending: false }).limit(1500);
    if (error) throw new Error(error.message);
    const por = new Map<string, { quem: string; texto: string }[]>();
    for (const m of (data as { telefone: string | number; sender_type: string; content: string; created_at: string }[]).reverse()) { const k = `${m.telefone}|${m.created_at.slice(0, 10)}`; por.set(k, [...(por.get(k) ?? []), { quem: m.sender_type, texto: m.content.trim() }]); }
    const limpo = (t: string) => t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[e-mail]").replace(/(?:\+?\d[\s().-]*){8,}/g, "[número] ").slice(0, 400);
    const trocas: Omit<Troca, "n">[] = [];
    for (const falas of [...por.values()].reverse()) {
        const i = falas.findIndex((f, k) => f.quem === "cliente" && f.texto.includes("?") && falas.slice(k + 1).some((g) => g.quem !== "cliente"));
        if (i < 0) continue;
        const r = falas.findIndex((f, k) => k > i && f.quem !== "cliente");
        trocas.push({ cliente: limpo(falas.slice(Math.max(0, i - 1), r).filter((f) => f.quem === "cliente").map((f) => f.texto).join("\n")), equipe: limpo(falas.slice(r, r + 3).filter((f) => f.quem !== "cliente").map((f) => f.texto).join("\n")) });
        if (trocas.length >= MAXIMO_DE_TROCAS) break;
    }
    return trocas.map((t, k) => ({ n: k + 1, ...t }));
}
/** A IA lê as conversas uma vez por semana, quando alguém abre Respostas. Entre uma leitura e outra, vale o que ela achou. */
export async function getRepetidas(): Promise<{ ok: true; lista: Repetida[] } | Falha> {
    await requireAuth();
    try {
        const [g, r] = await Promise.all([lerRepetidas(), banco().from("respostas_rapidas").select("atalho, titulo, conteudo").limit(300)]);
        if (r.error) throw new Error(r.error.message);
        const jaTem = (r.data as { atalho: string; titulo: string; conteudo: string }[]).map((x) => ({ atalho: x.atalho, titulo: x.titulo, texto: x.conteudo })), usados = new Set(jaTem.map((j) => j.atalho.replace(/^\//, "")));
        const vale = (l: Repetida[], fora: string[]) => l.filter((x) => !usados.has(x.atalho) && !fora.includes(x.atalho));
        if (g && Date.now() - Date.parse(g.em) < VALE_POR_DIAS * 86_400_000) return { ok: true, lista: vale(g.lista, g.dispensadas) };
        const dispensadas = g?.dispensadas ?? [], lista = await acharRepetidas(await trocasRecentes(), [...jaTem, ...dispensadas.map((a) => ({ atalho: a, titulo: a, texto: "a equipe não quis esta" }))]);
        await gravarRepetidas({ em: new Date().toISOString(), lista, dispensadas });
        return { ok: true, lista: vale(lista, dispensadas) };
    } catch (e) { return falhou("repetidas", e, "Não deu para ler as conversas agora."); }
}
export async function dispensarRepetida(atalho: string, dispensar: boolean): Promise<{ ok: true } | Falha> {
    await requireAuth();
    try {
        const g = await lerRepetidas();
        if (g) await gravarRepetidas({ ...g, dispensadas: dispensar ? [...new Set([...g.dispensadas, atalho])].slice(-60) : g.dispensadas.filter((a) => a !== atalho) });
        return { ok: true };
    } catch (e) { return falhou("dispensar", e, NAO_SALVOU); }
}
