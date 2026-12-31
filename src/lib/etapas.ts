import { createServerSupabaseClient } from "@/lib/supabase/server";
import { comFases, DIAS_LIMITE_PADRAO, ehFase, type EtapaDoQuadro } from "@/lib/quadro";

/** Leitura das etapas do quadro, para as actions que precisam delas. Só no servidor. */

/** Coluna ou função que a migration ainda não criou. */
export const semMigration = (code: string | undefined) => code === "42703" || code === "PGRST204" || code === "PGRST202";

export async function lerEtapas(canal: string): Promise<{ etapas: EtapaDoQuadro[]; completo: boolean } | null> {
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
