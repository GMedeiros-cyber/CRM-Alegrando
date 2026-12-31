"use server";

import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth";
import { CANAL_ATIVO, canalDaConsulta } from "@/lib/canal";
import { contratoEmDestaque, type TaskItem } from "@/lib/ficha";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { perfilDoLead } from "@/lib/lead-profiles";
import type { LeadLabel } from "@/lib/types/labels";
import { comFases, DIAS_LIMITE_PADRAO, ehFase, ehMotivo, esperaResposta, estaParado, type EtapaDoQuadro, type FaseId, type LeadDoQuadro, type Motivo } from "@/lib/quadro";

// =============================================
// TYPES
// =============================================

export type KanbanColumn = {
    id: string;
    name: string;
    slug: string | null;
    position: number;
    color: string | null;
};

type Feito = { ok: true } | { ok: false; error: string };
export type Quadro = {
    ok: true;
    etapas: EtapaDoQuadro[];
    leads: LeadDoQuadro[];
    /** Leads da primeira etapa sem conversa há mais de 90 dias, que não vieram. */
    parados: number;
    /** Transportadores e parceiros: não são venda, ficam só em Conversas. */
    outros: number;
    /** Destes, quantos esperam resposta. */
    outrosEsperando: number;
    /** `false` enquanto a migration 20261231090000 não rodou: o quadro abre sem os recursos novos. */
    completo: boolean;
};

const uuid = z.string().uuid();
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();
const nomeDeEtapa = z.string().trim().min(1, "Dê um nome para a etapa.").max(60, "Use até 60 letras no nome.");

/** O motivo técnico, em inglês, fica no log do servidor. */
function falhou(onde: string, motivo: string, error: string): { ok: false; error: string } {
    console.error(`[${onde}]`, motivo);
    return { ok: false, error };
}
/** Coluna ou função que a migration ainda não criou. */
const semMigration = (code: string | undefined) => code === "42703" || code === "PGRST204" || code === "PGRST202";

// =============================================
// QUERIES
// =============================================

async function lerEtapas(canal: string): Promise<{ etapas: EtapaDoQuadro[]; completo: boolean } | null> {
    const supabase = createServerSupabaseClient();
    const ler = (colunas: string) => supabase.from("kanban_columns").select(colunas).eq("canal", canal).order("position", { ascending: true });
    let r = await ler("id, name, position, fase, dias_limite");
    const completo = !semMigration(r.error?.code);
    if (!completo) r = await ler("id, name, position");
    if (r.error) {
        console.error("[lerEtapas]", r.error.message);
        return null;
    }
    const linhas = (r.data ?? []) as unknown as { id: string; name: string; position: number | null; fase?: string | null; dias_limite?: number | null }[];
    return {
        completo,
        etapas: comFases(linhas.map((e) => ({ id: e.id, nome: e.name, posicao: e.position ?? 0, fase: ehFase(e.fase) ? e.fase : null, diasLimite: e.dias_limite ?? DIAS_LIMITE_PADRAO }))),
    };
}

type LinhaDoQuadro = {
    id: string; telefone: string; nome: string | null; foto_url: string | null; ia_ativa: boolean | null; created_at: string | null;
    kanban_column_id: string | null; etapa_desde?: string | null; atendente_id?: string | null; fora_em?: string | null; fora_motivo?: string | null;
    ultima?: { texto: string | null; tipo: string | null; remetente: string; remetente_nome: string | null; em: string } | null;
    esperando_desde?: string | null; labels?: LeadLabel[];
    contratos?: { destino: string | null; data_passeio: string | null; qtd_alunos: number | null; valor_total: number | string | null }[];
    tarefas?: TaskItem[];
};

async function lerLeads(canal: string, fora: boolean): Promise<LinhaDoQuadro[] | null> {
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase.rpc("quadro_kanban", { p_canal: canal, p_fora: fora });
    if (!error) return (data ?? []) as LinhaDoQuadro[];
    if (!semMigration(error.code)) {
        console.error("[lerLeads]", error.message);
        return null;
    }
    // Sem a migration: nome e etapa bastam para trabalhar.
    if (fora) return [];
    const basico = await supabase.from("Clientes _WhatsApp").select("id, telefone, nome, foto_url, ia_ativa, created_at, kanban_column_id").eq("canal", canal).not("telefone", "like", "%-group");
    if (basico.error) {
        console.error("[lerLeads] básico", basico.error.message);
        return null;
    }
    return basico.data as LinhaDoQuadro[];
}

function paraLead(l: LinhaDoQuadro, etapas: EtapaDoQuadro[], hoje: string): LeadDoQuadro {
    const contratos = (l.contratos ?? []).map((c, i) => ({ id: String(i), dataPasseio: c.data_passeio, destino: c.destino, qtdAlunos: c.qtd_alunos, valorTotal: c.valor_total == null ? null : Number(c.valor_total) }));
    const passeio = contratoEmDestaque(contratos, hoje);
    return {
        id: l.id,
        telefone: String(l.telefone),
        nome: l.nome,
        fotoUrl: l.foto_url,
        iaAtiva: l.ia_ativa ?? true,
        criadoEm: l.created_at,
        // Lead sem etapa (ou com etapa de outro canal) aparece na primeira, para ninguém sumir.
        etapaId: etapas.some((e) => e.id === l.kanban_column_id) ? l.kanban_column_id! : (etapas[0]?.id ?? ""),
        etapaDesde: l.etapa_desde ?? null,
        atendenteId: l.atendente_id ?? null,
        ultima: l.ultima ? { texto: l.ultima.texto ?? "", tipo: l.ultima.tipo, remetente: l.ultima.remetente, remetenteNome: l.ultima.remetente_nome, em: l.ultima.em } : null,
        esperandoDesde: l.esperando_desde ?? null,
        labels: l.labels ?? [],
        passeio: passeio ? { destino: passeio.destino, data: passeio.dataPasseio, alunos: passeio.qtdAlunos, valor: passeio.valorTotal } : null,
        tarefas: l.tarefas ?? [],
        fora: l.fora_em ? { em: l.fora_em, motivo: l.fora_motivo ?? null } : null,
    };
}

/** Tudo do quadro numa ida. Falhou, diz que falhou: quadro vazio parecia "sem leads". */
export async function getQuadro({ canal, comParados = false }: { canal?: string; comParados?: boolean } = {}): Promise<Quadro | { ok: false; error: string }> {
    await requireAuth();
    const c = canalDaConsulta(canal);
    const [colunas, linhas] = await Promise.all([lerEtapas(c), lerLeads(c, false)]);
    if (!colunas || !linhas) return { ok: false, error: "Não deu para carregar o quadro." };

    const agora = Date.now(), hoje = diaEmSaoPaulo(new Date(agora));
    const todos = linhas.map((l) => paraLead(l, colunas.etapas, hoje)), vendas = todos.filter((l) => perfilDoLead(l.labels) === "escola");
    const primeira = colunas.etapas[0]?.id;
    // Sem a data da conversa (migration pendente) não dá para dizer quem parou.
    const parado = (l: LeadDoQuadro) => colunas.completo && l.etapaId === primeira && estaParado(l, agora);
    const parados = vendas.filter(parado).length;
    return {
        ok: true,
        etapas: colunas.etapas,
        leads: comParados ? vendas : vendas.filter((l) => !parado(l)),
        parados,
        outros: linhas.length - vendas.length,
        outrosEsperando: todos.filter((l) => perfilDoLead(l.labels) !== "escola" && esperaResposta(l, agora)).length,
        completo: colunas.completo,
    };
}

/** Quem saiu do funil, do mais recente para o mais antigo. */
export async function getEncerrados(canal?: string): Promise<{ ok: true; leads: LeadDoQuadro[] } | { ok: false; error: string }> {
    await requireAuth();
    const linhas = await lerLeads(canalDaConsulta(canal), true);
    if (!linhas) return { ok: false, error: "Não deu para carregar os encerrados." };
    const hoje = diaEmSaoPaulo(new Date());
    return { ok: true, leads: linhas.map((l) => paraLead(l, [], hoje)).sort((a, b) => (b.fora?.em ?? "").localeCompare(a.fora?.em ?? "")) };
}

/**
 * Retorna as colunas kanban ordenadas por posição.
 */
export async function getKanbanColumns(canal: string = CANAL_ATIVO): Promise<KanbanColumn[]> {
    await requireAuth();
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
        .from("kanban_columns")
        .select("id, name, slug, position, color")
        .eq("canal", canal)
        .order("position", { ascending: true });

    if (error) {
        console.error("[getKanbanColumns]", error.message);
        return [];
    }
    return data.map((row) => ({ id: row.id, name: row.name, slug: row.slug || null, position: row.position || 0, color: row.color || "#6366f1" }));
}

// =============================================
// LEAD NO FUNIL
// =============================================

async function gravarLead(onde: string, leadId: string, valores: Record<string, unknown>, falha: string): Promise<Feito> {
    const userId = await requireAuth();
    if (!uuid.safeParse(leadId).success) return { ok: false, error: "Lead inválido." };
    const { data, error } = await createServerSupabaseClient().from("Clientes _WhatsApp").update({ ...valores, updated_by: userId }).eq("id", leadId).select("id");
    if (error) return falhou(onde, error.message, falha);
    // Zero linhas não é erro para o banco: o lead foi excluído por outra pessoa.
    if (!data?.length) return { ok: false, error: "Este lead não existe mais." };
    return { ok: true };
}

/**
 * Põe o lead numa etapa. A data de entrada quem marca é o banco; `etapaDesde`
 * só vem no "Desfazer", para devolver a de antes. Também traz de volta quem
 * tinha saído do funil.
 */
export async function moverLead(leadId: string, etapaId: string, etapaDesde?: string | null): Promise<Feito> {
    if (!uuid.safeParse(etapaId).success) return { ok: false, error: "Etapa inválida." };
    if (typeof etapaDesde === "string" && Number.isNaN(Date.parse(etapaDesde))) return { ok: false, error: "Data inválida." };
    // `null` também é data de antes: lead antigo, de quando ninguém anotava.
    const desde = etapaDesde === undefined ? {} : { etapa_desde: etapaDesde };
    return gravarLead("moverLead", leadId, { kanban_column_id: etapaId, ...desde }, "A mudança de etapa não foi salva.");
}

export async function tirarDoFunil(leadId: string, motivo: Motivo): Promise<Feito> {
    if (!ehMotivo(motivo)) return { ok: false, error: "Motivo inválido." };
    // Sem etapa: a ficha mostra "Sem etapa", e escolher uma traz o lead de volta.
    return gravarLead("tirarDoFunil", leadId, { kanban_column_id: null, fora_do_funil_em: new Date().toISOString(), fora_do_funil_motivo: motivo }, "O lead continua no quadro: não deu para salvar.");
}

export async function definirAtendente(leadId: string, atendenteId: string | null): Promise<Feito> {
    if (atendenteId !== null && !uuid.safeParse(atendenteId).success) return { ok: false, error: "Pessoa inválida." };
    return gravarLead("definirAtendente", leadId, { atendente_id: atendenteId }, "Não deu para salvar quem atende.");
}

// =============================================
// ETAPAS
// =============================================

export type CamposDaEtapa = { nome: string; fase: FaseId; diasLimite: number };
const camposDaEtapa = z.object({ nome: nomeDeEtapa, fase: z.string().refine(ehFase, "Escolha a fase."), diasLimite: z.number().int().min(1, "O prazo vai de 1 a 365 dias.").max(365, "O prazo vai de 1 a 365 dias.") });

/** A ordem inteira, da esquerda para a direita. */
export async function reordenarEtapas(ids: string[]): Promise<Feito> {
    await requireAuth();
    if (!z.array(uuid).min(1).max(100).safeParse(ids).success) return { ok: false, error: "Ordem inválida." };
    const { error } = await createServerSupabaseClient().rpc("reorder_kanban_columns", { column_ids: ids, new_positions: ids.map((_, i) => i) });
    return error ? falhou("reordenarEtapas", error.message, "A ordem das etapas não foi salva.") : { ok: true };
}

/** Cria (`id` nulo) ou muda uma etapa. */
export async function salvarEtapa(id: string | null, campos: CamposDaEtapa, canal?: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
    const userId = await requireAuth();
    const lido = camposDaEtapa.safeParse(campos);
    if (!lido.success) return { ok: false, error: lido.error.issues[0].message };
    if (id !== null && !uuid.safeParse(id).success) return { ok: false, error: "Etapa inválida." };
    const supabase = createServerSupabaseClient();
    const valores = { name: lido.data.nome, fase: lido.data.fase, dias_limite: lido.data.diasLimite };
    const recusado = "A etapa não foi salva. Tente de novo.";

    if (id) {
        const { data, error } = await supabase.from("kanban_columns").update(valores).eq("id", id).select("id");
        if (error) return falhou("salvarEtapa", error.message, recusado);
        return data?.length ? { ok: true, id } : { ok: false, error: "Esta etapa não existe mais." };
    }
    const c = canalDaConsulta(canal);
    const ultima = await supabase.from("kanban_columns").select("position").eq("canal", c).order("position", { ascending: false }).limit(1).maybeSingle();
    if (ultima.error) return falhou("salvarEtapa", ultima.error.message, recusado);
    const { data, error } = await supabase.from("kanban_columns").insert({ ...valores, canal: c, created_by: userId, position: (ultima.data?.position ?? -1) + 1 }).select("id").single();
    if (error) return falhou("salvarEtapa", error.message, recusado);
    return { ok: true, id: data.id as string };
}

/**
 * Apaga a etapa e leva os leads dela para `destinoId`. Os leads vão ANTES: se
 * algo falhar no meio, a etapa continua lá e ninguém some do quadro.
 */
export async function apagarEtapa(id: string, destinoId: string): Promise<Feito> {
    await requireAuth();
    if (id === destinoId || !uuid.safeParse(id).success || !uuid.safeParse(destinoId).success) return { ok: false, error: "Escolha para onde vão os leads." };
    const supabase = createServerSupabaseClient();
    const recusado = "A etapa não foi apagada. Tente de novo.";
    const destino = await supabase.from("kanban_columns").select("id").eq("id", destinoId).maybeSingle();
    if (destino.error) return falhou("apagarEtapa", destino.error.message, recusado);
    if (!destino.data) return { ok: false, error: "A etapa que receberia os leads não existe mais. Atualize o quadro." };

    const leads = await supabase.from("Clientes _WhatsApp").update({ kanban_column_id: destinoId }).eq("kanban_column_id", id);
    if (leads.error) return falhou("apagarEtapa", leads.error.message, recusado);
    const { error } = await supabase.from("kanban_columns").delete().eq("id", id);
    return error ? falhou("apagarEtapa", error.message, "Os leads mudaram de etapa, mas ela não foi apagada. Tente de novo.") : { ok: true };
}

/**
 * Cria as etapas padrão se o quadro nunca teve nenhuma.
 */
export async function criarEtapasPadrao(): Promise<Feito> {
    await requireAuth();
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase.from("kanban_columns").select("id").eq("canal", CANAL_ATIVO).limit(1);
    if (error) return falhou("criarEtapasPadrao", error.message, "Não deu para criar as etapas.");
    if (data.length > 0) return { ok: true };
    const criadas = await supabase.from("kanban_columns").insert(["Novo lead", "Negociação", "Excursão confirmada", "Passeio realizado"].map((name, position) => ({ name, position, canal: CANAL_ATIVO })));
    return criadas.error ? falhou("criarEtapasPadrao", criadas.error.message, "Não deu para criar as etapas.") : { ok: true };
}

// =============================================
// LEAD TASKS CRUD
// =============================================

const paraTarefa = (t: Record<string, unknown>): TaskItem => ({
    id: t.id as string,
    text: t.text as string,
    done: t.done as boolean,
    prazo: (t.prazo as string | null) ?? null,
});

export async function getLeadTasks(telefone: number): Promise<TaskItem[]> {
    await requireAuth();
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
        .from("lead_tasks")
        .select("*")
        .eq("telefone", telefone)
        .order("created_at", { ascending: true });

    if (error) {
        console.error("[getLeadTasks]", error.message);
        return [];
    }

    return (data || []).map(paraTarefa);
}

export async function addLeadTask(telefone: number, text: string, prazo: string | null = null): Promise<TaskItem | null> {
    const userId = await requireAuth();
    if (!dia.safeParse(prazo).success) return null;
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
        .from("lead_tasks")
        // Sem prazo a coluna nem vai: funciona antes da migration.
        .insert({ telefone, text, created_by: userId, ...(prazo ? { prazo } : {}) })
        .select("*")
        .single();

    if (error) {
        console.error("[addLeadTask]", error.message);
        return null;
    }
    return paraTarefa(data);
}

async function mudarTarefa(id: string, valores: Record<string, unknown>): Promise<{ success: boolean }> {
    await requireAuth();
    const { data, error } = await createServerSupabaseClient().from("lead_tasks").update(valores).eq("id", id).select("id");
    if (error) console.error("[mudarTarefa]", error.message);
    return { success: !error && !!data?.length };
}
export async function toggleLeadTask(id: string, done: boolean) {
    return mudarTarefa(id, { done });
}
export async function mudarPrazo(id: string, prazo: string | null) {
    if (!dia.safeParse(prazo).success) return { success: false };
    return mudarTarefa(id, { prazo });
}

export async function deleteLeadTask(id: string) {
    await requireAuth();
    const supabase = createServerSupabaseClient();
    const { error } = await supabase
        .from("lead_tasks")
        .delete()
        .eq("id", id);

    if (error) {
        console.error("[deleteLeadTask]", error.message);
        return { success: false };
    }
    return { success: true };
}
