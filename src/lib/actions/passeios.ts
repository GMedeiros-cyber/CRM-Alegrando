"use server";

import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { ehIlustracao } from "@/lib/email/montar";
import { conferirDeNovo } from "@/lib/ia/conhecimento";
import { lerFolheto, responderPelaFicha, type PasseioEscrito } from "@/lib/ia/modelos-escrever";
import { Recusa } from "@/lib/ia/tipos";
import { urlDaOpenAi } from "@/lib/openai";
import { textoDasPartes, type Parte } from "@/lib/passeio";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * O catálogo de passeios (`documents`). É dele que a Jade e o assistente tiram o
 * que dizem: por isso cada ficha é um texto só, que também serve para a busca.
 */
type Falha = { ok: false; error: string };
const banco = createServerSupabaseClient;
function falhou(onde: string, e: unknown, error: string): Falha {
    if (e instanceof Recusa) return { ok: false, error: e.message };
    console.error(`[passeios] ${onde}:`, e instanceof Error ? e.message : ((e as { message?: string })?.message ?? e));
    return { ok: false, error };
}
const NAO_SALVOU = "Não deu para salvar. Nada mudou. Tente de novo.";

export type LinhaDoPasseio = { id: number; nome: string; categoria: string | null; conteudo: string; desenho: string | null };
export type Tipo = { slug: string; nome: string; icone: string };
const TIPOS_PADRAO: Tipo[] = [
    { slug: "tematicos", nome: "Parques", icone: "🎢" }, { slug: "fauna_e_flora", nome: "Animais e natureza", icone: "🦁" }, { slug: "historia_e_cultura", nome: "História e cultura", icone: "🏛️" },
    { slug: "day_camps_e_fazendinhas", nome: "Fazendinhas", icone: "🌻" }, { slug: "teatros", nome: "Teatro", icone: "🎭" }, { slug: "museus", nome: "Museus", icone: "🖼️" }, { slug: "estudos_do_meio", nome: "Estudo do meio", icone: "🌿" },
];
const CHAVE_DOS_TIPOS = "categorias_passeio";
/** Sem tipo que exista mais: aparece em "Sem tipo", e não some da tela. */
const SEM_TIPO = "outro";

async function lerTipos(): Promise<Tipo[]> {
    const { data, error } = await banco().from("crm_settings").select("valor").eq("chave", CHAVE_DOS_TIPOS).maybeSingle();
    if (error) throw new Error(error.message);
    try { const t = JSON.parse((data as { valor: string } | null)?.valor ?? "null") as Tipo[] | null; return Array.isArray(t) && t.length ? t : TIPOS_PADRAO; } catch { return TIPOS_PADRAO; }
}
async function gravarTipos(tipos: Tipo[]) {
    const { error } = await banco().from("crm_settings").upsert({ chave: CHAVE_DOS_TIPOS, valor: JSON.stringify(tipos), updated_at: new Date().toISOString() }, { onConflict: "chave" });
    if (error) throw new Error(error.message);
}

type Crua = { id: number; tipo_passeio: string | null; categoria: string | null; content: string | null; metadata: Record<string, unknown> | null };
const COLUNAS = "id, tipo_passeio, categoria, content, metadata";
const arrumar = (l: Crua): LinhaDoPasseio => ({ id: l.id, nome: l.tipo_passeio?.trim() || /^#\s+(.+)$/m.exec(l.content ?? "")?.[1]?.trim() || "Sem nome", categoria: l.categoria, conteudo: l.content ?? "", desenho: typeof l.metadata?.desenho === "string" && ehIlustracao(l.metadata.desenho) ? l.metadata.desenho : null });

export async function getPasseios(): Promise<{ ok: true; passeios: LinhaDoPasseio[]; tipos: Tipo[] } | Falha> {
    await requireAuth();
    try {
        const [{ data, error }, tipos] = await Promise.all([banco().from("documents").select(COLUNAS).order("tipo_passeio", { ascending: true }).limit(1000), lerTipos()]);
        if (error) throw new Error(error.message);
        return { ok: true, passeios: (data as Crua[]).map(arrumar), tipos };
    } catch (e) { return falhou("ler", e, "Não deu para carregar os passeios."); }
}

/** O número que a Jade usa para achar a ficha. Tem de ser este modelo: a busca dela foi feita com ele. */
async function paraABusca(texto: string): Promise<number[] | null> {
    const chave = process.env.OPENAI_API_KEY;
    if (!chave) return null;
    try {
        const r = await fetch(urlDaOpenAi("embeddings"), { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(20_000), body: JSON.stringify({ model: "text-embedding-ada-002", input: texto.slice(0, 20_000) }) });
        if (!r.ok) { console.error(`[passeios] busca ${r.status}:`, (await r.text()).slice(0, 300)); return null; }
        return ((await r.json()) as { data?: { embedding: number[] }[] }).data?.[0]?.embedding ?? null;
    } catch (e) { console.error("[passeios] busca:", e instanceof Error ? e.message : e); return null; }
}

const FICHA = z.object({
    nome: z.string().trim().min(2, "Dê um nome ao passeio.").max(160), categoria: z.string().trim().max(80).nullable(), desenho: z.string().nullable(),
    partes: z.array(z.object({ titulo: z.string().trim().max(120), texto: z.string().max(20_000) })).max(40),
});
export type NovaFicha = { nome: string; categoria: string | null; desenho: string | null; partes: Parte[] };
/** `naBusca: false`: guardou, mas a Jade só acha o texto novo quando alguém guardar de novo. */
export type PasseioGuardado = { ok: true; passeio: LinhaDoPasseio; naBusca: boolean } | Falha;

/** `antes`: o texto que a pessoa viu ao abrir. Se outra pessoa mudou no meio, avisa em vez de apagar o trabalho dela. */
export async function guardarPasseio(id: number | null, ficha: NovaFicha, antes?: string): Promise<PasseioGuardado> {
    await requireAuth();
    const f = FICHA.safeParse(ficha);
    if (!f.success) return { ok: false, error: f.error.issues[0]?.message ?? "Dados inválidos." };
    const { nome, desenho } = f.data, categoria = f.data.categoria || SEM_TIPO, content = textoDasPartes(nome, f.data.partes);
    if (!f.data.partes.some((p) => p.texto.trim())) return { ok: false, error: "Escreva pelo menos a descrição do passeio." };
    try {
        let meta: Record<string, unknown> = {};
        if (id !== null) {
            const { data, error } = await banco().from("documents").select("metadata, content").eq("id", id).maybeSingle();
            if (error) throw new Error(error.message);
            if (!data) return { ok: false, error: "Este passeio não existe mais." };
            const atual = data as { metadata: Record<string, unknown> | null; content: string | null };
            if (antes !== undefined && (atual.content ?? "") !== antes) return { ok: false, error: "Outra pessoa mudou esta ficha agora há pouco. Feche, abra de novo e refaça a sua mudança." };
            meta = atual.metadata ?? {};
        } else {
            const { data, error } = await banco().from("documents").select("id").ilike("tipo_passeio", nome.replace(/[\\%_]/g, "\\$&")).limit(1);
            if (error) throw new Error(error.message);
            if (data?.length) return { ok: false, error: "Já existe um passeio com este nome. Abra ele para mudar, ou ponha o que muda depois de um travessão, como “Neo Geo — Agências”." };
        }
        const embedding = await paraABusca(content);
        const linha = { content, tipo_passeio: nome, categoria, metadata: { ...meta, nome, categoria, ...(desenho && ehIlustracao(desenho) ? { desenho } : {}) }, ...(embedding ? { embedding } : {}) };
        const { data, error } = id === null ? await banco().from("documents").insert(linha).select(COLUNAS).single() : await banco().from("documents").update(linha).eq("id", id).select(COLUNAS).single();
        if (error) throw new Error(error.message);
        conferirDeNovo();
        return { ok: true, passeio: arrumar(data as Crua), naBusca: !!embedding };
    } catch (e) { return falhou("guardar", e, NAO_SALVOU); }
}

export type PasseioApagado = Crua & { destaque: boolean | null; embedding: unknown };
/** Devolve a linha inteira: é com ela que o Desfazer põe o passeio de volta, com o mesmo número. */
export async function apagarPasseio(id: number): Promise<{ ok: true; apagado: PasseioApagado } | Falha> {
    await requireAuth();
    try {
        const { data, error } = await banco().from("documents").delete().eq("id", z.number().int().parse(id)).select(`${COLUNAS}, destaque, embedding`);
        if (error) throw new Error(error.message);
        if (!data?.length) return { ok: false, error: "Este passeio não existe mais." };
        conferirDeNovo();
        return { ok: true, apagado: (data as unknown as PasseioApagado[])[0] };
    } catch (e) { return falhou("apagar", e, "O passeio não foi apagado. Tente de novo."); }
}
export async function voltarPasseio(linha: PasseioApagado): Promise<{ ok: true } | Falha> {
    await requireAuth();
    try {
        const l = z.object({ id: z.number().int(), tipo_passeio: z.string().nullable(), categoria: z.string().nullable(), content: z.string(), metadata: z.record(z.string(), z.unknown()).nullable(), destaque: z.boolean().nullable(), embedding: z.union([z.string(), z.array(z.number())]).nullable() }).parse(linha);
        const { error } = await banco().from("documents").insert(l);
        if (error) throw new Error(error.message);
        conferirDeNovo();
        return { ok: true };
    } catch (e) { return falhou("voltar", e, "Não deu para trazer o passeio de volta."); }
}

// =============================================
// TIPOS DE PASSEIO
// =============================================

const slug = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
/** Mudar o nome não muda o código do tipo: a Jade e os passeios continuam ligados a ele. */
export async function guardarTipo(nome: string, qual: string | null): Promise<{ ok: true; tipos: Tipo[] } | Falha> {
    await requireAuth();
    const n = nome.trim().slice(0, 40), s = slug(n);
    if (!s) return { ok: false, error: "Dê um nome ao tipo." };
    try {
        const tipos = await lerTipos();
        if (tipos.some((t) => t.slug !== qual && slug(t.nome) === s)) return { ok: false, error: "Já existe um tipo com este nome." };
        if (qual !== null && !tipos.some((t) => t.slug === qual)) return { ok: false, error: "Este tipo não existe mais." };
        const novos = qual !== null ? tipos.map((t) => (t.slug === qual ? { ...t, nome: n } : t)) : [...tipos, { slug: tipos.some((t) => t.slug === s) ? `${s}_2` : s, nome: n, icone: "📍" }];
        await gravarTipos(novos);
        return { ok: true, tipos: novos };
    } catch (e) { return falhou("tipo", e, NAO_SALVOU); }
}
/** Só sai tipo vazio. Antes, excluir um tipo cheio jogava os passeios dele em "Outro" sem volta. */
export async function tirarTipo(qual: string): Promise<{ ok: true; tipos: Tipo[] } | Falha> {
    await requireAuth();
    try {
        const { data, error } = await banco().from("documents").select("id").eq("categoria", qual).limit(1);
        if (error) throw new Error(error.message);
        if (data?.length) return { ok: false, error: "Ainda há passeios deste tipo. Mude o tipo deles antes." };
        const novos = (await lerTipos()).filter((t) => t.slug !== qual);
        if (!novos.length) return { ok: false, error: "Deixe pelo menos um tipo." };
        await gravarTipos(novos);
        return { ok: true, tipos: novos };
    } catch (e) { return falhou("tirar tipo", e, NAO_SALVOU); }
}

// =============================================
// IA
// =============================================

/** A Vercel recusa pedido acima de 4,5 MB, e em base64 o arquivo cresce um terço. */
const MAXIMO_EM_BASE64 = 4_200_000;
const TIPOS_DE_FOLHETO = /^(application\/pdf|image\/(jpeg|png|webp|gif))$/;
export async function lerMaterialDoPasseio(material: { texto?: string; folheto?: { nome: string; tipo: string; dados: string } | null }): Promise<({ ok: true } & PasseioEscrito) | Falha> {
    await requireAuth();
    const texto = material.texto?.trim() ?? "", folheto = material.folheto ?? null;
    if (folheto && !TIPOS_DE_FOLHETO.test(folheto.tipo)) return { ok: false, error: "Use um PDF ou uma foto (JPG ou PNG)." };
    if (folheto && (folheto.dados.length > MAXIMO_EM_BASE64 || !folheto.dados.startsWith(`data:${folheto.tipo};base64,`))) return { ok: false, error: "O arquivo é grande demais. O limite é 3 MB." };
    if (!folheto && texto.length < 30) return { ok: false, error: "Cole o texto do parque, com pelo menos uma frase." };
    try { return { ok: true, ...(await lerFolheto({ texto, folheto, categorias: await lerTipos() })) }; } catch (e) { return falhou("ler material", e, "Não deu para ler o material agora. Tente de novo."); }
}

export async function testarResposta(id: number, pergunta: string): Promise<{ ok: true; resposta: string; sabe: boolean } | Falha> {
    await requireAuth();
    if (pergunta.trim().length < 3) return { ok: false, error: "Escreva a pergunta." };
    try {
        const { data, error } = await banco().from("documents").select("tipo_passeio, content").eq("id", id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) return { ok: false, error: "Este passeio não existe mais." };
        const l = data as { tipo_passeio: string | null; content: string | null };
        return { ok: true, ...(await responderPelaFicha(l.tipo_passeio ?? "", l.content ?? "", pergunta.trim())) };
    } catch (e) { return falhou("testar", e, "O assistente não respondeu agora. Tente de novo."); }
}
