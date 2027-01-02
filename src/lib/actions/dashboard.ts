"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth";
import { automaticasParaMostrar, regraDaFicha } from "@/lib/automaticas-dados";
import { CANAL_ATIVO } from "@/lib/canal";
import type { FollowupLigado, NumerosDoBanco } from "@/lib/painel";

type Falha = { ok: false };
/** O motivo técnico fica no log. A tela diz que falhou: zero no lugar do erro parecia "não há nada". */
function falhou(onde: string, motivo: string | undefined): Falha {
    console.error(`[dashboard] ${onde}:`, motivo ?? "sem dados");
    return { ok: false };
}

/** Quantos contatos existem, e quantos a Jade atende. */
export async function getQuemAtende(): Promise<{ ok: true; total: number; jade: number; equipe: number } | Falha> {
    await requireAuth();
    const { data, error } = await createServerSupabaseClient().rpc("get_dashboard_stats");
    if (error || !data) return falhou("quem atende", error?.message);
    const l = data as Record<string, number>;
    return { ok: true, total: l.leads_total ?? 0, jade: l.ia_ativa ?? 0, equipe: l.ia_manual ?? 0 };
}

/**
 * Contatos novos, primeira resposta e horários, dos três períodos de uma vez.
 * `completo: false` = a migration 20261231200000 ainda não rodou: só os contatos vêm.
 */
export async function getNumeros(): Promise<{ ok: true; completo: boolean; numeros: NumerosDoBanco } | Falha> {
    await requireAuth();
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase.rpc("dashboard_numeros", { p_canal: CANAL_ATIVO });
    if (!error && data) return { ok: true, completo: true, numeros: data as NumerosDoBanco };
    if (error?.code !== "PGRST202") return falhou("números", error?.message);

    const desde = new Date();
    desde.setUTCMonth(desde.getUTCMonth() - 11, 1);
    const basico = await supabase.from("Clientes _WhatsApp").select("created_at").eq("canal", CANAL_ATIVO).gte("created_at", desde.toISOString().slice(0, 10));
    if (basico.error) return falhou("contatos por mês", basico.error.message);
    const por = new Map<string, number>();
    for (const { created_at } of basico.data as { created_at: string | null }[]) {
        const mes = created_at && new Date(created_at).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 7);
        if (mes) por.set(mes, (por.get(mes) ?? 0) + 1);
    }
    return { ok: true, completo: false, numeros: { contatos: [...por].map(([mes, n]) => ({ mes, n })), antes: {}, resposta: {}, mapa: {} } };
}

/** Leads com o follow-up automático ligado. */
export async function getFollowupsLigados(): Promise<{ ok: true; lista: FollowupLigado[] } | Falha> {
    await requireAuth();
    const { data, error } = await createServerSupabaseClient().from("Clientes _WhatsApp")
        .select("id, telefone, nome, ultimo_passeio, followup_dias, followup_hora, followup_enviado")
        .eq("canal", CANAL_ATIVO).eq("followup_ativo", true);
    const situacao = await automaticasParaMostrar();
    if (error || !data) return falhou("follow-ups", error?.message);
    return {
        ok: true,
        lista: data.map((d) => ({
            telefone: String(d.telefone), nome: d.nome?.trim() || String(d.telefone), ultimoPasseio: d.ultimo_passeio || null,
            ...regraDaFicha(d, situacao), followupEnviado: d.followup_enviado ?? false,
        })),
    };
}
