"use server";

import { z } from "zod";
import { semEstrutura } from "@/lib/email/conversas";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * "Sair da lista", a única ação do CRM sem login: quem clica é a escola.
 *
 * O id do e-mail é a chave. Ele é sorteado (122 bits) e só existe dentro do
 * e-mail que a pessoa recebeu. Por aqui só dá para pôr ou tirar os endereços
 * daquele e-mail da lista, e nada do CRM é mostrado.
 */
type Resposta = { ok: true; email: string } | { ok: false; error: string };
const INVALIDO = "Este link não vale mais. Responda o e-mail pedindo para sair, e a gente tira você da lista.";
const FORA_DO_AR = "Não deu certo agora. Tente de novo em alguns minutos.";

async function enderecos(id: string): Promise<string[] | null> {
    if (!z.string().uuid().safeParse(id).success) return null;
    const { data, error } = await createServerSupabaseClient().from("email_sends").select("recipient_email").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? String(data.recipient_email).toLowerCase().split(/[,\s]+/).filter(Boolean) : null;
}
/** Quem encaminhou o e-mail não precisa mostrar o endereço inteiro. */
const disfarcado = (e: string) => e.replace(/^(.{2})[^@]*/, "$1•••");

export async function sairDaLista(id: string): Promise<Resposta> {
    try {
        const quem = await enderecos(id);
        if (!quem?.length) return { ok: false, error: INVALIDO };
        const { error } = await createServerSupabaseClient().from("email_saidas").upsert(quem.map((email) => ({ email, email_send_id: id })), { onConflict: "email", ignoreDuplicates: true });
        if (error) { console.error("[sair] gravar:", error.message); return { ok: false, error: semEstrutura(error.code) ? INVALIDO : FORA_DO_AR }; }
        // O convite que já estava marcado para esta pessoa também não sai.
        const fila = await createServerSupabaseClient().from("email_sends").update({ status: "canceled" }).in("recipient_email", quem).eq("origem", "massa").eq("status", "scheduled");
        if (fila.error) { console.error("[sair] parar os marcados:", fila.error.message); return { ok: false, error: FORA_DO_AR }; }
        return { ok: true, email: disfarcado(quem[0]) };
    } catch (e) { console.error("[sair]", e instanceof Error ? e.message : e); return { ok: false, error: FORA_DO_AR }; }
}
export async function ficarNaLista(id: string): Promise<Resposta> {
    try {
        const quem = await enderecos(id);
        if (!quem?.length) return { ok: false, error: INVALIDO };
        const { error } = await createServerSupabaseClient().from("email_saidas").delete().in("email", quem);
        if (error) { console.error("[sair] voltar:", error.message); return { ok: false, error: FORA_DO_AR }; }
        return { ok: true, email: disfarcado(quem[0]) };
    } catch (e) { console.error("[sair]", e instanceof Error ? e.message : e); return { ok: false, error: FORA_DO_AR }; }
}
