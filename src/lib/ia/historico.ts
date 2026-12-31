import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import type { Acao, FalaGuardada, Secao } from "./eventos";
import { acoesDosPedidos } from "./executar";
import { banco } from "./tipos";

/**
 * As conversas com o assistente, guardadas para a pessoa reabrir. Cada uma só
 * vê as suas: o filtro é o `usuario` da sessão, nunca algo que a tela mande.
 *
 * Guardar é secundário: se falhar, a resposta sai do mesmo jeito.
 */
export type ConversaGuardada = { id: string; titulo: string; em: string; previa: string | null };
const uuid = z.string().uuid();
const falhou = (onde: string, e: { message: string }) => { console.error(`[ia] histórico, ${onde}:`, e.message); return null; };

async function minha(id: string, usuario: string): Promise<boolean> {
    const { data, error } = await banco().from("ia_conversas").select("id").eq("id", id).eq("usuario", usuario).maybeSingle();
    if (error) falhou("conferir dona", error);
    return !!data;
}
const tituloDe = (t: string) => { const l = t.replace(/\s+/g, " ").trim(); return l.length > 80 ? `${l.slice(0, 79).trimEnd()}…` : l; };

/** Guarda a pergunta e devolve o id da conversa, criando uma se for a primeira. `null` = não deu para guardar. */
export async function guardarPergunta(p: { conversaId?: string | null; texto: string; secao?: Secao; leadId?: string }): Promise<string | null> {
    const usuario = await requireAuth();
    let id = p.conversaId && (await minha(p.conversaId, usuario)) ? p.conversaId : null;
    if (!id) {
        const { data, error } = await banco().from("ia_conversas").insert({ usuario, titulo: tituloDe(p.texto) }).select("id").single();
        if (error) return falhou("criar conversa", error);
        id = (data as { id: string }).id;
    }
    const { error } = await banco().from("ia_mensagens").insert({ conversa_id: id, de: "pessoa", texto: p.texto, secao: p.secao ?? null, lead_id: p.leadId ?? null });
    return error ? falhou("pergunta", error) : id;
}
export async function guardarResposta(conversaId: string, r: { texto: string; pedidoId: string | null; rascunhos: unknown[]; erro: string | null }): Promise<void> {
    const { error } = await banco().from("ia_mensagens").insert({ conversa_id: conversaId, de: "assistente", texto: r.texto, pedido_id: r.pedidoId, rascunhos: r.rascunhos, erro: r.erro });
    if (error) return void falhou("resposta", error);
    const { error: e } = await banco().from("ia_conversas").update({ updated_at: new Date().toISOString() }).eq("id", conversaId);
    if (e) falhou("data", e);
}

type Falha = { ok: false; error: string };
export async function listarConversas(busca?: string): Promise<{ ok: true; conversas: ConversaGuardada[] } | Falha> {
    const usuario = await requireAuth();
    const { data, error } = await banco().rpc("ia_conversas_da_pessoa", { p_usuario: usuario, p_busca: busca?.trim().slice(0, 100) || null });
    if (error) { falhou("listar", error); return { ok: false, error: "Não deu para carregar o histórico." }; }
    return { ok: true, conversas: (data as { id: string; titulo: string; updated_at: string; previa: string | null }[]).map((c) => ({ id: c.id, titulo: c.titulo, em: c.updated_at, previa: c.previa })) };
}

export async function abrirConversa(id: string): Promise<{ ok: true; falas: FalaGuardada[] } | Falha> {
    const usuario = await requireAuth(), sumiu: Falha = { ok: false, error: "Esta conversa não existe mais." };
    if (!uuid.safeParse(id).success || !(await minha(id, usuario))) return sumiu;
    const { data, error } = await banco().from("ia_mensagens").select("de, texto, pedido_id, rascunhos, erro").eq("conversa_id", id).order("created_at", { ascending: true }).limit(400);
    if (error) { falhou("abrir", error); return { ok: false, error: "Não deu para abrir a conversa agora." }; }
    const linhas = data as { de: "pessoa" | "assistente"; texto: string; pedido_id: string | null; rascunhos: FalaGuardada["rascunhos"] | null; erro: string | null }[];
    const acoes = await acoesDosPedidos(linhas.flatMap((l) => (l.pedido_id ? [l.pedido_id] : [])));
    if (!acoes) return { ok: false, error: "Não deu para abrir a conversa agora." };
    const de = (pedido: string | null): Acao[] => (pedido ? acoes.filter((a) => a.pedidoId === pedido) : []);
    return { ok: true, falas: linhas.map((l) => ({ de: l.de, texto: l.texto, rascunhos: l.rascunhos ?? [], erro: l.erro, acoes: de(l.pedido_id) })) };
}

export async function apagarConversa(id: string): Promise<{ ok: true } | Falha> {
    const usuario = await requireAuth();
    if (!uuid.safeParse(id).success) return { ok: false, error: "Esta conversa não existe mais." };
    const { error } = await banco().from("ia_conversas").delete().eq("id", id).eq("usuario", usuario);
    if (error) { falhou("apagar", error); return { ok: false, error: "Não deu para apagar a conversa." }; }
    return { ok: true };
}

/** Só as da pessoa. As mudanças que ela confirmou no CRM continuam registradas em `ia_acoes`. */
export async function apagarTodasAsConversas(): Promise<{ ok: true } | Falha> {
    const usuario = await requireAuth();
    const { error } = await banco().from("ia_conversas").delete().eq("usuario", usuario);
    if (error) { falhou("apagar todas", error); return { ok: false, error: "Não deu para apagar o histórico." }; }
    return { ok: true };
}

/** O que a equipe mais pergunta nesta tela. Vazio até o costume aparecer. */
export async function perguntasDaSecao(secao: Secao): Promise<string[]> {
    await requireAuth();
    const { data, error } = await banco().rpc("ia_perguntas_frequentes", { p_secao: secao });
    if (error) { falhou("perguntas frequentes", error); return []; }
    return (data as { texto: string }[]).map((l) => l.texto);
}
