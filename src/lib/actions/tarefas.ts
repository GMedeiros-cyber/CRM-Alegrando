"use server";

import { z } from "zod";
import { getAgenda } from "@/lib/actions/agenda";
import { requireAuth } from "@/lib/auth";
import { CANAL_ATIVO } from "@/lib/canal";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import type { EtapaDoQuadro } from "@/lib/quadro";
import { DO_ROTEIRO, lerPassos, paraPasso, semRoteiro, sincronizarRoteiro, soltarSumidos, temTarefas } from "@/lib/roteiro";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ehSituacao, ordemDosPassos, prazoDoPasso, SITUACOES, type EscolaDaTarefa, type Lista, type Origem, type Passeio, type Passo, type Pessoa, type Situacao, type Tarefa } from "@/lib/tarefas";

// =============================================
// PESSOAS
// =============================================

/**
 * Leitura leve da tabela users (sem chamar o Clerk). Quem sincroniza com ele é
 * o layout do app: aqui só se mostram nomes e fotos.
 */
export async function getUsersList(): Promise<{ id: string; name: string; avatarUrl: string | null }[]> {
    await requireAuth();
    const { data, error } = await createServerSupabaseClient().from("users").select("id, name, avatar_url").order("name", { ascending: true });
    if (error) { console.error("[tarefas] pessoas:", error.message); return []; }
    return data.map((l) => ({ id: l.id as string, name: (l.name as string) || "Sem nome", avatarUrl: (l.avatar_url as string) || null }));
}

// =============================================
// LER
// =============================================

type Falha = { ok: false; error: string };
type Feito = { ok: true } | Falha;
function falhou(onde: string, e: unknown, error: string): Falha {
    console.error(`[tarefas] ${onde}:`, e instanceof Error ? e.message : e);
    return { ok: false, error };
}
const NAO_SALVOU = "Não deu para salvar. Nada mudou. Tente de novo.";
const uuid = z.string().uuid(), DIA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** As feitas há mais tempo continuam no banco, só não vêm para a tela. */
const FEITAS_DIAS = 60;

type LinhaDeEscola = { id: string; telefone: string | number; text: string; done: boolean; prazo?: string | null; created_at: string; updated_at: string | null; quem?: string[] | null; observacao?: string | null; fazendo?: boolean | null; feita_em?: string | null; passo_id?: string | null; evento_id?: string | null };
type LinhaDaEquipe = { id: string; list_id: string; title: string; description: string | null; position: number | null; assigned_user_id: string | null; assigned_user_ids: string[] | null; created_at: string | null; updated_at: string | null; prazo?: string | null; feita_em?: string | null };

function daEscola(l: LinhaDeEscola, escola: EscolaDaTarefa | null): Tarefa {
    return {
        id: l.id, origem: "escola", texto: l.text, observacao: l.observacao ?? "", prazo: l.prazo ?? null, situacao: l.done ? "feito" : l.fazendo ? "fazendo" : "fazer", quem: l.quem ?? [],
        // Feita antes de o banco marcar a hora: vale a última mudança.
        feitaEm: l.done ? (l.feita_em ?? l.updated_at) : null, criadaEm: l.created_at, listaId: null, posicao: 0, escola, passoId: l.passo_id ?? null, eventoId: l.evento_id ?? null,
    };
}
function daEquipe(l: LinhaDaEquipe, situacao: Situacao): Tarefa {
    const quem = l.assigned_user_ids?.filter(Boolean) ?? [];
    return {
        id: l.id, origem: "equipe", texto: l.title, observacao: l.description ?? "", prazo: l.prazo ?? null, situacao, quem: quem.length ? quem : l.assigned_user_id ? [l.assigned_user_id] : [],
        feitaEm: situacao === "feito" ? (l.feita_em ?? l.updated_at) : null, criadaEm: l.created_at, listaId: l.list_id, posicao: l.position ?? 0, escola: null, passoId: null, eventoId: null,
    };
}
/** Sem a migration, a última lista de um quadro com mais de uma é a de feitas. */
const situacaoDaLista = (l: { situacao?: string | null }, i: number, total: number): Situacao => (ehSituacao(l.situacao) ? l.situacao : total > 1 && i === total - 1 ? "feito" : i === 0 ? "fazer" : "fazendo");
async function lerListas(): Promise<Lista[]> {
    const { data, error } = await createServerSupabaseClient().from("task_lists").select("*").order("position", { ascending: true });
    if (error) throw new Error(error.message);
    return data.map((l, i) => ({ id: l.id as string, nome: l.name as string, situacao: situacaoDaLista(l, i, data.length), posicao: (l.position as number) ?? i }));
}
/** Em lotes: a lista vai no endereço da consulta, que tem tamanho máximo. Só escola do canal ativo e que não saiu do funil. */
async function escolasPor(telefones: string[], comEncerradas = false): Promise<Map<string, EscolaDaTarefa>> {
    const unicos = [...new Set(telefones)], lotes = Array.from({ length: Math.ceil(unicos.length / 60) }, (_, i) => unicos.slice(i * 60, (i + 1) * 60)), mapa = new Map<string, EscolaDaTarefa>();
    await Promise.all(lotes.map(async (lote) => {
        const ler = (colunas: string) => createServerSupabaseClient().from("Clientes _WhatsApp").select(colunas).eq("canal", CANAL_ATIVO).in("telefone", lote);
        let r = await ler("id, telefone, nome, fora_do_funil_em");
        if (semRoteiro(r.error?.code)) r = await ler("id, telefone, nome");
        if (r.error) throw new Error(r.error.message);
        for (const l of r.data as unknown as { id: string; telefone: string | number; nome: string | null; fora_do_funil_em?: string | null }[]) if (comEncerradas || !l.fora_do_funil_em) mapa.set(String(l.telefone), { leadId: l.id, telefone: String(l.telefone), nome: l.nome?.trim() || String(l.telefone) });
    }));
    return mapa;
}

export type DadosDeTarefas = {
    tarefas: Tarefa[]; listas: Lista[]; pessoas: Pessoa[]; passos: Passo[]; etapas: EtapaDoQuadro[];
    /** De hoje em diante, com escola. `null` se o Google não respondeu. */ passeios: Passeio[] | null;
    /** `false` enquanto a migration 20261231220000 não rodou: abre sem roteiro, prazo da equipe e quem faz. */ completo: boolean;
};

/** Tudo que há para fazer. Antes de ler, os passeios novos da agenda ganham as tarefas deles. */
export async function getTarefas(): Promise<({ ok: true } & DadosDeTarefas) | Falha> {
    await requireAuth();
    const banco = createServerSupabaseClient(), hoje = diaEmSaoPaulo(new Date()), desde = new Date(Date.now() - FEITAS_DIAS * 86_400_000).toISOString();
    try {
        const [agenda, passos, listas, pessoas] = await Promise.all([getAgenda(), lerPassos(), lerListas(), getUsersList()]);
        const passeios = agenda.ok ? agenda.eventos.flatMap((e): Passeio[] => (e.tipo === "passeio" && e.lead && !e.lead.saiu && e.dia >= hoje && temTarefas(e.lead.telefone) ? [{ eventoId: e.id, escola: { leadId: e.lead.id, telefone: e.lead.telefone, nome: e.lead.nome }, titulo: e.titulo, dia: e.dia, alunos: e.alunos, etapaId: e.lead.etapaId }] : [])) : null;
        if (passos && passeios && agenda.ok) {
            // Se falhar, a tela abre com o que há, e a próxima abertura tenta de novo.
            try { await soltarSumidos(new Set(agenda.eventos.map((e) => e.id)), hoje); await sincronizarRoteiro(passeios, passos, hoje); } catch (e) { console.error("[tarefas] roteiro:", e instanceof Error ? e.message : e); }
        }
        const [abertas, feitas, cartoes] = await Promise.all([
            banco.from("lead_tasks").select("*").eq("done", false).order("created_at", { ascending: true }).limit(1000),
            // A feita de um passeio que ainda vai acontecer vem sempre: a grade precisa dela.
            banco.from("lead_tasks").select("*").eq("done", true).or(passos ? `updated_at.gte.${desde},evento_dia.gte.${hoje}` : `updated_at.gte.${desde}`).order("updated_at", { ascending: false }).limit(1000),
            banco.from("task_cards").select("*").order("position", { ascending: true }).limit(1000),
        ]);
        const erro = abertas.error ?? feitas.error ?? cartoes.error;
        if (erro) throw new Error(erro.message);
        const linhas = [...abertas.data!, ...feitas.data!] as LinhaDeEscola[], escolas = await escolasPor(linhas.map((l) => String(l.telefone))), lista = new Map(listas.map((l) => [l.id, l]));
        // O banco muda a ordem das empatadas a cada gravação, e a lista dançaria na tela. As do mesmo passeio seguem o roteiro.
        const vez = new Map((passos ?? []).map((p, i) => [p.id, i])), naOrdem = (a: Tarefa, b: Tarefa) => (vez.get(a.passoId ?? "") ?? 99) - (vez.get(b.passoId ?? "") ?? 99) || a.id.localeCompare(b.id);
        return {
            ok: true, listas, passos: passos ?? [], passeios, etapas: agenda.ok ? agenda.etapas : [], completo: passos !== null,
            pessoas: pessoas.map((p) => ({ id: p.id, nome: p.name, foto: p.avatarUrl })),
            tarefas: [
                // Tarefa de escola que saiu do funil, ou de outro canal, não é trabalho de ninguém agora.
                ...linhas.flatMap((l) => { const e = escolas.get(String(l.telefone)); return e ? [daEscola(l, e)] : []; }),
                ...(cartoes.data as LinhaDaEquipe[]).flatMap((c) => { const l = lista.get(c.list_id); return l ? [daEquipe(c, l.situacao)] : []; }),
            ].sort(naOrdem),
        };
    } catch (e) { return falhou("ler", e, "Não deu para carregar as tarefas."); }
}

/** Estas tarefas, estejam onde estiverem. As que não existem mais ficam de fora da resposta. */
export async function getTarefasPor(ids: string[]): Promise<{ ok: true; tarefas: Tarefa[] } | Falha> {
    await requireAuth();
    const lidos = z.array(uuid).max(100).safeParse(ids);
    if (!lidos.success) return { ok: false, error: SUMIU };
    const banco = createServerSupabaseClient();
    try {
        const [deEscola, daEquipeToda] = await Promise.all([banco.from("lead_tasks").select("*").in("id", lidos.data), banco.from("task_cards").select("*").in("id", lidos.data)]), erro = deEscola.error ?? daEquipeToda.error;
        if (erro) throw new Error(erro.message);
        const linhas = deEscola.data as LinhaDeEscola[], escolas = linhas.length ? await escolasPor(linhas.map((l) => String(l.telefone)), true) : null, listas = daEquipeToda.data!.length ? await lerListas() : [];
        const achadas = new Map([...linhas.map((l) => daEscola(l, escolas!.get(String(l.telefone)) ?? null)), ...(daEquipeToda.data as LinhaDaEquipe[]).map((c) => daEquipe(c, listas.find((l) => l.id === c.list_id)?.situacao ?? "fazer"))].map((t) => [t.id, t]));
        return { ok: true, tarefas: lidos.data.flatMap((id) => achadas.get(id) ?? []) };
    } catch (e) { return falhou("ler algumas", e, "Não deu para ler a tarefa agora."); }
}

// =============================================
// MUDAR UMA TAREFA
// =============================================

const TEXTO = z.string().trim().min(1, "Escreva o que precisa ser feito.").max(500, "Use até 500 letras.");
const NOVA = z.object({ texto: TEXTO, prazo: DIA.nullable(), quem: z.array(uuid).max(20), observacao: z.string().max(4000).optional(), /** Com escola, a tarefa também aparece na ficha dela. */ telefone: z.string().regex(/^\d{6,20}$/).nullable(), /** Coluna do quadro, só para as da equipe. */ listaId: uuid.nullable().optional() });
export type NovaTarefa = z.infer<typeof NOVA>;

async function escolaDe(telefone: string | number): Promise<EscolaDaTarefa | null> { return (await escolasPor([String(telefone)])).get(String(telefone)) ?? null; }
/** A primeira coluna que quer dizer isso. Sem nenhuma, cria as três de sempre. */
async function listaPara(situacao: Situacao): Promise<Lista> {
    const listas = await lerListas(), achada = listas.find((l) => l.situacao === situacao);
    if (achada) return achada;
    const fim = Math.max(-1, ...listas.map((l) => l.posicao)) + 1, novas = SITUACOES.filter((s) => !listas.some((l) => l.situacao === s.id) && (!listas.length || s.id === situacao)).map((s, i) => ({ name: s.nome, situacao: s.id, position: fim + i }));
    const { data, error } = await createServerSupabaseClient().from("task_lists").insert(novas).select("id, name, position, situacao");
    if (error) throw new Error(error.message);
    const l = data.find((x) => x.situacao === situacao)!;
    return { id: l.id as string, nome: l.name as string, situacao, posicao: l.position as number };
}

export async function criarTarefa(nova: NovaTarefa): Promise<{ ok: true; tarefa: Tarefa } | Falha> {
    const userId = await requireAuth(), lida = NOVA.safeParse(nova);
    if (!lida.success) return { ok: false, error: lida.error.issues[0].message };
    const n = lida.data, banco = createServerSupabaseClient();
    try {
        if (n.telefone) {
            const escola = await escolaDe(n.telefone);
            if (!escola) return { ok: false, error: "Esta escola não está mais no funil." };
            const { data, error } = await banco.from("lead_tasks").insert({ telefone: n.telefone, text: n.texto, created_by: userId, ...(n.prazo && { prazo: n.prazo }), ...(n.quem.length && { quem: n.quem }), ...(n.observacao && { observacao: n.observacao }) }).select("*").single();
            if (error) throw new Error(error.message);
            return { ok: true, tarefa: daEscola(data as LinhaDeEscola, escola) };
        }
        const lista = (n.listaId && (await lerListas()).find((l) => l.id === n.listaId)) || (await listaPara("fazer"));
        const ultima = await banco.from("task_cards").select("position").eq("list_id", lista.id).order("position", { ascending: false }).limit(1);
        if (ultima.error) throw new Error(ultima.error.message);
        const { data, error } = await banco.from("task_cards").insert({ list_id: lista.id, title: n.texto, position: ((ultima.data[0]?.position as number) ?? -1) + 1, created_by: userId, assigned_user_ids: n.quem, assigned_user_id: n.quem[0] ?? null, ...(n.prazo && { prazo: n.prazo }), ...(n.observacao && { description: n.observacao }) }).select("*").single();
        if (error) throw new Error(error.message);
        return { ok: true, tarefa: daEquipe(data as LinhaDaEquipe, lista.situacao) };
    } catch (e) { return falhou("criar", e, "A tarefa não foi criada. Tente de novo."); }
}

const MUDANCA = z.object({ texto: TEXTO, prazo: DIA.nullable(), quem: z.array(uuid).max(20), observacao: z.string().max(4000) }).partial();
export type MudancaDaTarefa = z.infer<typeof MUDANCA>;
const TABELA: Record<Origem, "lead_tasks" | "task_cards"> = { escola: "lead_tasks", equipe: "task_cards" };
const existe = (o: unknown): o is Origem => o === "escola" || o === "equipe";
const SUMIU = "Esta tarefa não existe mais. Atualize a tela.";

/** Muda só o que veio. */
export async function mudarTarefa(id: string, origem: Origem, mudanca: MudancaDaTarefa): Promise<Feito> {
    const userId = await requireAuth(), lida = MUDANCA.safeParse(mudanca);
    if (!uuid.safeParse(id).success || !existe(origem)) return { ok: false, error: SUMIU };
    if (!lida.success) return { ok: false, error: lida.error.issues[0].message };
    const { texto, prazo, quem, observacao } = lida.data;
    const valores = origem === "escola"
        ? { ...(texto !== undefined && { text: texto }), ...(prazo !== undefined && { prazo }), ...(quem && { quem }), ...(observacao !== undefined && { observacao: observacao || null }) }
        : { ...(texto !== undefined && { title: texto }), ...(prazo !== undefined && { prazo }), ...(quem && { assigned_user_ids: quem, assigned_user_id: quem[0] ?? null }), ...(observacao !== undefined && { description: observacao || null }), updated_by: userId };
    const { data, error } = await createServerSupabaseClient().from(TABELA[origem]).update(valores).eq("id", id).select("id");
    if (error) return falhou("mudar", error.message, NAO_SALVOU);
    return data.length ? { ok: true } : { ok: false, error: SUMIU };
}

/** A fazer, fazendo ou feito. `listaId`: a coluna exata em que a pessoa soltou uma da equipe. */
export async function situarTarefa(id: string, origem: Origem, situacao: Situacao, listaId?: string | null): Promise<{ ok: true; listaId: string | null } | Falha> {
    await requireAuth();
    if (!uuid.safeParse(id).success || !existe(origem) || !ehSituacao(situacao)) return { ok: false, error: SUMIU };
    try {
        let lista: Lista | null = null, valores: Record<string, unknown>;
        if (origem === "escola") {
            valores = { done: situacao === "feito", fazendo: situacao === "fazendo" };
            // Antes da migration não há "fazendo": marcar e desmarcar continuam funcionando.
            const r = await createServerSupabaseClient().from("lead_tasks").update(valores).eq("id", id).select("id");
            if (!semRoteiro(r.error?.code)) { if (r.error) throw new Error(r.error.message); return r.data!.length ? { ok: true, listaId: null } : { ok: false, error: SUMIU }; }
            valores = { done: situacao === "feito" };
        } else {
            lista = (listaId && (await lerListas()).find((l) => l.id === listaId && l.situacao === situacao)) || (await listaPara(situacao));
            valores = { list_id: lista.id };
        }
        const { data, error } = await createServerSupabaseClient().from(TABELA[origem]).update(valores).eq("id", id).select("id");
        if (error) throw new Error(error.message);
        return data.length ? { ok: true, listaId: lista?.id ?? null } : { ok: false, error: SUMIU };
    } catch (e) { return falhou("situar", e, NAO_SALVOU); }
}
/** Várias de escola numa vez: "os passos até hoje já foram feitos". */
export async function marcarDaEscola(ids: string[], feitas: boolean): Promise<Feito> {
    await requireAuth();
    const lidos = z.array(uuid).min(1).max(100).safeParse(ids);
    if (!lidos.success) return { ok: false, error: SUMIU };
    const { error } = await createServerSupabaseClient().from("lead_tasks").update({ done: feitas }).in("id", lidos.data);
    return error ? falhou("marcar várias", error.message, NAO_SALVOU) : { ok: true };
}

/** A linha inteira, para o Desfazer devolver igual. O passo do roteiro apagado fica dispensado: senão nasceria de novo. */
export type TarefaApagada = { origem: Origem; linha: Record<string, unknown> };
export async function apagarTarefa(id: string, origem: Origem): Promise<{ ok: true; apagada: TarefaApagada } | Falha> {
    await requireAuth();
    if (!uuid.safeParse(id).success || !existe(origem)) return { ok: false, error: SUMIU };
    const banco = createServerSupabaseClient(), { data, error } = await banco.from(TABELA[origem]).select("*").eq("id", id).maybeSingle();
    if (error) return falhou("apagar", error.message, NAO_SALVOU);
    if (!data) return { ok: false, error: SUMIU };
    if (data.evento_id && data.passo_id) {
        const d = await banco.from("roteiro_dispensas").upsert({ evento_id: data.evento_id, passo_id: data.passo_id }, { onConflict: "evento_id,passo_id", ignoreDuplicates: true });
        if (d.error) return falhou("dispensar o passo", d.error.message, NAO_SALVOU);
    }
    const r = await banco.from(TABELA[origem]).delete().eq("id", id);
    return r.error ? falhou("apagar", r.error.message, "A tarefa não foi apagada. Tente de novo.") : { ok: true, apagada: { origem, linha: data } };
}
export async function devolverTarefa({ origem, linha }: TarefaApagada): Promise<Feito> {
    await requireAuth();
    if (!existe(origem) || !uuid.safeParse(linha?.id).success) return { ok: false, error: NAO_SALVOU };
    // Só as colunas que a tarefa tem: a linha volta do navegador.
    const COLUNAS = origem === "escola" ? ["id", "telefone", "text", "done", "prazo", "created_at", "created_by", "quem", "observacao", "fazendo", "feita_em", "passo_id", "evento_id", "evento_dia"] : ["id", "list_id", "title", "description", "position", "assigned_user_id", "assigned_user_ids", "created_at", "created_by", "prazo", "feita_em"];
    const banco = createServerSupabaseClient(), { error } = await banco.from(TABELA[origem]).insert(Object.fromEntries(COLUNAS.filter((c) => c in linha).map((c) => [c, linha[c]])));
    if (error) return falhou("devolver", error.message, "Não deu para desfazer. Tente de novo.");
    if (linha.evento_id && linha.passo_id) await banco.from("roteiro_dispensas").delete().eq("evento_id", linha.evento_id as string).eq("passo_id", linha.passo_id as string);
    return { ok: true };
}

// =============================================
// COLUNAS DO QUADRO
// =============================================

const NOME_DA_LISTA = z.string().trim().min(1, "Dê um nome para a coluna.").max(60, "Use até 60 letras.");
export async function salvarLista(id: string | null, nome: string, situacao: Situacao): Promise<{ ok: true; id: string } | Falha> {
    const userId = await requireAuth(), lido = NOME_DA_LISTA.safeParse(nome);
    if (!lido.success) return { ok: false, error: lido.error.issues[0].message };
    if (!ehSituacao(situacao) || (id && !uuid.safeParse(id).success)) return { ok: false, error: NAO_SALVOU };
    const banco = createServerSupabaseClient(), recusado = "A coluna não foi salva. Tente de novo.";
    if (id) {
        const { data, error } = await banco.from("task_lists").update({ name: lido.data, situacao }).eq("id", id).select("id");
        if (error) return falhou("salvarLista", error.message, recusado);
        return data.length ? { ok: true, id } : { ok: false, error: "Esta coluna não existe mais. Atualize a tela." };
    }
    try {
        const listas = await lerListas(), { data, error } = await banco.from("task_lists").insert({ name: lido.data, situacao, position: Math.max(-1, ...listas.map((l) => l.posicao)) + 1, created_by: userId }).select("id").single();
        if (error) throw new Error(error.message);
        return { ok: true, id: data.id as string };
    } catch (e) { return falhou("salvarLista", e, recusado); }
}
export async function ordenarListas(ids: string[]): Promise<Feito> {
    await requireAuth();
    if (!z.array(uuid).min(1).safeParse(ids).success) return { ok: false, error: NAO_SALVOU };
    const { error } = await createServerSupabaseClient().rpc("reorder_task_lists", { list_ids: ids, new_positions: ids.map((_, i) => i) });
    return error ? falhou("ordenarListas", error.message, "A ordem não foi salva. Tente de novo.") : { ok: true };
}
/** As tarefas vão para `destinoId` ANTES: apagar a coluna apagaria todas junto. */
export async function apagarLista(id: string, destinoId: string): Promise<Feito> {
    await requireAuth();
    if (id === destinoId || !uuid.safeParse(id).success || !uuid.safeParse(destinoId).success) return { ok: false, error: "Escolha para onde vão as tarefas." };
    const banco = createServerSupabaseClient(), destino = await banco.from("task_lists").select("id").eq("id", destinoId).maybeSingle();
    if (destino.error || !destino.data) return falhou("apagarLista", destino.error?.message ?? "sem destino", "A coluna não foi apagada. Tente de novo.");
    const foram = await banco.from("task_cards").update({ list_id: destinoId }).eq("list_id", id);
    if (foram.error) return falhou("apagarLista", foram.error.message, "A coluna não foi apagada. Tente de novo.");
    const { error } = await banco.from("task_lists").delete().eq("id", id);
    return error ? falhou("apagarLista", error.message, "As tarefas mudaram de coluna, mas ela não foi apagada. Tente de novo.") : { ok: true };
}

// =============================================
// ROTEIRO
// =============================================

const PASSO = z.object({ nome: z.string().trim().min(1, "Dê um nome para o passo.").max(80, "Use até 80 letras."), diasAntes: z.number().int().min(0).max(365), quem: z.array(uuid).max(20) });
/** Mudar os dias ou a pessoa vale também para as abertas que ainda seguiam o roteiro. */
export async function salvarPasso(id: string | null, dados: { nome: string; diasAntes: number; quem: string[] }): Promise<{ ok: true; id: string } | Falha> {
    await requireAuth();
    const lido = PASSO.safeParse(dados);
    if (!lido.success) return { ok: false, error: lido.error.issues[0].message };
    if (id && !uuid.safeParse(id).success) return { ok: false, error: NAO_SALVOU };
    const banco = createServerSupabaseClient(), { nome, diasAntes, quem } = lido.data, linha = { nome, dias_antes: diasAntes, quem }, recusado = "O roteiro não foi salvo. Tente de novo.";
    try {
        if (!id) {
            const { data, error } = await banco.from("roteiro_passos").insert(linha).select("id").single();
            if (error) throw new Error(error.message);
            return { ok: true, id: data.id as string };
        }
        const antes = await banco.from("roteiro_passos").select("id, nome, dias_antes, quem").eq("id", id).maybeSingle();
        if (antes.error) throw new Error(antes.error.message);
        if (!antes.data) return { ok: false, error: "Este passo não existe mais. Atualize a tela." };
        const era = paraPasso(antes.data), { error } = await banco.from("roteiro_passos").update(linha).eq("id", id);
        if (error) throw new Error(error.message);
        const abertas = await banco.from("lead_tasks").select("id, text, prazo, quem, created_at, created_by, evento_dia").eq("passo_id", id).eq("done", false);
        if (abertas.error) throw new Error(abertas.error.message);
        const hoje = diaEmSaoPaulo(new Date()), mudou = await Promise.all(abertas.data.flatMap((t) => {
            const v = {
                ...(t.created_by === DO_ROTEIRO && t.text === era.nome && nome !== era.nome && { text: nome }),
                ...(diasAntes !== era.diasAntes && t.evento_dia && t.prazo === prazoDoPasso(t.evento_dia, era.diasAntes, diaEmSaoPaulo(new Date(t.created_at))) && { prazo: prazoDoPasso(t.evento_dia, diasAntes, hoje) }),
                ...(String(t.quem ?? []) === String(era.quem) && String(quem) !== String(era.quem) && { quem }),
            };
            return Object.keys(v).length ? [banco.from("lead_tasks").update(v).eq("id", t.id)] : [];
        })), ruim = mudou.find((r) => r.error)?.error;
        if (ruim) throw new Error(ruim.message);
        return { ok: true, id };
    } catch (e) { return falhou("salvarPasso", e, recusado); }
}
/** Tira do roteiro (ou devolve). As abertas que nasceram dele saem junto; as feitas ficam. */
export async function tirarPasso(id: string, tirar: boolean): Promise<Feito> {
    await requireAuth();
    if (!uuid.safeParse(id).success) return { ok: false, error: NAO_SALVOU };
    const banco = createServerSupabaseClient(), recusado = "O roteiro não foi salvo. Tente de novo.", { error } = await banco.from("roteiro_passos").update({ tirado_em: tirar ? new Date().toISOString() : null }).eq("id", id);
    if (error) return falhou("tirarPasso", error.message, recusado);
    // Na volta, a tela relê e as tarefas nascem de novo.
    if (!tirar) return { ok: true };
    const r = await banco.from("lead_tasks").delete().eq("passo_id", id).eq("done", false).eq("created_by", DO_ROTEIRO);
    return r.error ? falhou("tirarPasso", r.error.message, "O passo saiu do roteiro, mas as tarefas dele continuam na lista.") : { ok: true };
}
/** Passo dispensado num passeio volta a valer nele. */
export async function voltarPasso(eventoId: string, passoId: string): Promise<Feito> {
    await requireAuth();
    if (typeof eventoId !== "string" || !uuid.safeParse(passoId).success) return { ok: false, error: NAO_SALVOU };
    const { error } = await createServerSupabaseClient().from("roteiro_dispensas").delete().eq("evento_id", eventoId).eq("passo_id", passoId);
    return error ? falhou("voltarPasso", error.message, NAO_SALVOU) : { ok: true };
}
/** Os passos em ordem, para quem só precisa do roteiro. */
export async function getRoteiro(): Promise<{ ok: true; passos: Passo[] } | Falha> {
    await requireAuth();
    try { const p = await lerPassos(); return p ? { ok: true, passos: p.sort(ordemDosPassos) } : { ok: false, error: "O roteiro ainda não está no banco." }; } catch (e) { return falhou("roteiro", e, "Não deu para ler o roteiro."); }
}
