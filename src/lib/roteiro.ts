import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCalendarClient } from "@/lib/google/calendar";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { ordemDosPassos, planejarRoteiro, type EscolaDaTarefa, type LinhaDoRoteiro, type Passo } from "@/lib/tarefas";

/**
 * As tarefas que nascem quando um passeio entra na agenda. Só no servidor.
 *
 * Quem chama é a Agenda, ao marcar, mudar e apagar, e a tela de Tarefas, ao
 * abrir: assim o passeio marcado direto no Google também ganha as dele. Uma
 * falha aqui não desfaz o que a pessoa fez na agenda; a próxima abertura completa.
 */
const banco = () => createServerSupabaseClient();
/** Quem criou, em `created_by`. As que a equipe digitou nunca são apagadas por aqui. */
export const DO_ROTEIRO = "roteiro";
/** Tabela ou coluna que a migration 20261231220000 ainda não criou. */
export const semRoteiro = (code: string | undefined) => code === "42P01" || code === "42703" || code === "PGRST204" || code === "PGRST205";

type LinhaDoPasso = { id: string; nome: string; dias_antes: number; quem: string[] | null };
export const paraPasso = (l: LinhaDoPasso): Passo => ({ id: l.id, nome: l.nome, diasAntes: l.dias_antes, quem: l.quem ?? [] });
/** `null` sem a migration. Outra falha vira exceção. */
export async function lerPassos(): Promise<Passo[] | null> {
    const { data, error } = await banco().from("roteiro_passos").select("id, nome, dias_antes, quem").is("tirado_em", null);
    if (semRoteiro(error?.code)) return null;
    if (error) throw new Error(error.message);
    return (data as LinhaDoPasso[]).map(paraPasso).sort(ordemDosPassos);
}

const COLUNAS = "id, telefone, text, done, prazo, created_at, updated_at, passo_id, evento_id, evento_dia";
export const temTarefas = (telefone: string) => /^\d+$/.test(telefone);
type PasseioMarcado = { eventoId: string; dia: string; escola: EscolaDaTarefa };

/** Cria, liga e ajusta o que faltar. Devolve se mudou algo. */
export async function sincronizarRoteiro(passeios: PasseioMarcado[], passos: Passo[], hoje = diaEmSaoPaulo(new Date())): Promise<boolean> {
    // Grupo de WhatsApp não tem ficha de tarefas: `lead_tasks.telefone` só aceita número, e um só derrubaria a consulta de todos.
    const vem = passeios.filter((p) => p.dia >= hoje && temTarefas(p.escola.telefone));
    if (!vem.length || !passos.length) return false;
    const telefones = [...new Set(vem.map((p) => p.escola.telefone))], ids = vem.map((p) => p.eventoId);
    const [daEscola, doEvento, dispensas] = await Promise.all([
        banco().from("lead_tasks").select(COLUNAS).in("telefone", telefones),
        banco().from("lead_tasks").select(COLUNAS).in("evento_id", ids),
        banco().from("roteiro_dispensas").select("evento_id, passo_id").in("evento_id", ids),
    ]);
    const falha = daEscola.error ?? doEvento.error ?? dispensas.error;
    if (falha) throw new Error(falha.message);
    const linhas = [...new Map([...daEscola.data!, ...doEvento.data!].map((l) => [l.id as string, { ...l, telefone: String(l.telefone) } as unknown as LinhaDoRoteiro])).values()];

    // A escola do evento foi trocada: o que nasceu para a antiga sai, e a nova ganha as dela.
    const dono = new Map(vem.map((p) => [p.eventoId, p.escola.telefone])), deOutra = linhas.filter((l) => l.evento_id && dono.has(l.evento_id) && dono.get(l.evento_id) !== l.telefone);
    for (const id of new Set(deOutra.map((l) => l.evento_id!))) await soltarRoteiro(id, dono.get(id));
    const valem = linhas.filter((l) => !deOutra.includes(l));

    const plano = planejarRoteiro({ passeios: vem, passos, linhas: valem, dispensas: new Set(dispensas.data!.map((d) => `${d.evento_id}|${d.passo_id}`)), hoje });
    const feitos = await Promise.all([
        // Outra pessoa abriu a tela no mesmo instante: a tarefa dela vale, e a nossa é ignorada.
        ...(plano.criar.length ? [banco().from("lead_tasks").upsert(plano.criar.map((c) => ({ ...c, created_by: DO_ROTEIRO })), { onConflict: "evento_id,passo_id", ignoreDuplicates: true })] : []),
        ...plano.mudar.map((m) => banco().from("lead_tasks").update(m.valores).eq("id", m.id)),
    ]);
    const erro = feitos.find((r) => r.error && r.error.code !== "23505")?.error;
    if (erro) throw new Error(erro.message);
    return feitos.length > 0 || deOutra.length > 0;
}

/** Chamada pela Agenda depois de gravar. Nunca derruba o que a pessoa fez lá: a tela de Tarefas completa ao abrir. */
export async function acompanharEvento(e: { eventoId: string; dia: string; tipo: string; escola: { id: string; telefone: string; nome: string; saiu: string | null } | null }): Promise<void> {
    try {
        const { escola } = e, passos = escola && !escola.saiu && e.tipo === "passeio" ? await lerPassos() : [];
        if (passos === null) return;
        if (escola && passos.length) await sincronizarRoteiro([{ eventoId: e.eventoId, dia: e.dia, escola: { leadId: escola.id, telefone: escola.telefone, nome: escola.nome } }], passos);
        else await soltarRoteiro(e.eventoId);
    } catch (erro) { console.error("[roteiro] evento da agenda:", erro instanceof Error ? erro.message : erro); }
}

/**
 * O passeio saiu da agenda, ou mudou de escola. O que nasceu com ele e ninguém
 * fez sai junto; o resto só se solta, e volta a se ligar se o passeio voltar.
 */
export async function soltarRoteiro(eventoId: string, menosDe?: string): Promise<void> {
    const { data, error } = await banco().from("lead_tasks").select("id, telefone, created_by, done").eq("evento_id", eventoId);
    if (semRoteiro(error?.code)) return;
    if (error) throw new Error(error.message);
    const dele = data.filter((l) => String(l.telefone) !== menosDe), some = dele.filter((l) => l.created_by === DO_ROTEIRO && !l.done).map((l) => l.id as string), fica = dele.map((l) => l.id as string).filter((id) => !some.includes(id));
    const feitos = await Promise.all([
        ...(some.length ? [banco().from("lead_tasks").delete().in("id", some)] : []),
        ...(fica.length ? [banco().from("lead_tasks").update({ evento_id: null, passo_id: null, evento_dia: null }).in("id", fica)] : []),
    ]);
    const erro = feitos.find((r) => r.error)?.error;
    if (erro) throw new Error(erro.message);
}

/** Passeio apagado direto no Google. Antes de soltar, pergunta ao Google por ele: uma lista incompleta não pode apagar tarefa. */
export async function soltarSumidos(vivos: ReadonlySet<string>, hoje: string): Promise<boolean> {
    const { data, error } = await banco().from("lead_tasks").select("evento_id").not("evento_id", "is", null).eq("done", false).gte("evento_dia", hoje);
    if (error) throw new Error(error.message);
    const sumidos = [...new Set(data.map((l) => l.evento_id as string))].filter((id) => !vivos.has(id)).slice(0, 10);
    const saiu = await Promise.all(sumidos.map(async (eventId) => {
        try { return (await getCalendarClient().events.get({ calendarId: process.env.GOOGLE_CALENDAR_ID || "primary", eventId })).data.status === "cancelled"; } catch (e) { return ["404", "410"].includes(String((e as { code?: unknown }).code)); }
    }));
    for (const [i, id] of sumidos.entries()) if (saiu[i]) await soltarRoteiro(id);
    return saiu.some(Boolean);
}
