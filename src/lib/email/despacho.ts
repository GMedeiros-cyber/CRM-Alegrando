import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchWithTimeout } from "@/lib/fetch-utils";
import { simulacaoLigada } from "@/lib/whatsapp/simulacao";
import { MAX_TOTAL_BYTES } from "./attachments";
import { semEstrutura } from "./conversas";
import { cleanEditorHtml, isEditorEmpty, wrapEmailHtml } from "./editor";
import { htmlParaTexto, plainTextToHtml } from "./format";
import type { EmailAttachment, SendEmailResult } from "@/lib/types/email";

/** A saída de e-mail, para as actions. Não é `"use server"`: nada daqui vira endereço público. */

/**
 * O webhook do n8n responde ASSIM QUE RECEBE o lote (responseMode
 * onReceived) — o envio em si continua em segundo plano, atualizando o status
 * de cada linha no Supabase. Então este timeout cobre só a entrega do payload,
 * e um estouro aqui é rede ruim, não lote grande.
 *
 * Antes o n8n respondia no fim do loop, com 2s de espera por e-mail: um envio
 * único levava ~2,8s. Medido depois da mudança: ~80ms.
 */
const N8N_TIMEOUT_MS = 30_000;

/** O que o workflow "Envio de E-mail - Alegrando" lê de cada item. */
export type ItemDoN8n = { sendId: string; to: string; subject: string; body: string; attachments: EmailAttachment[]; /** Presente, o n8n usa `reply` em vez de `send`. */ replyTo?: string };

/**
 * No computador de quem testa, nada sai de verdade: a mesma trava do WhatsApp
 * (`simulacaoLigada`) só aceita um n8n da própria máquina, que é o dos testes
 * automáticos. Um endereço de produção esquecido no `.env` é ignorado.
 */
function enderecoDoN8n(): string | null {
    const url = process.env.N8N_EMAIL_WEBHOOK_URL || null;
    if (!simulacaoLigada()) return url;
    return url && /^http:\/\/127\.0\.0\.1:\d+\//.test(url) ? url : "simulado";
}
/** Faz o papel do n8n: marca um por um, para a tela ver os e-mails saindo. */
async function simular(ids: string[]): Promise<void> {
    console.log(`[email] SIMULADO, nada foi enviado: ${ids.length}`);
    for (const id of ids) {
        await new Promise((ok) => setTimeout(ok, 400));
        const { error } = await createServerSupabaseClient().from("email_sends").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", id).eq("status", "pending");
        if (error) console.error("[email] simulado:", error.message);
    }
}

/** Quem pediu para sair da lista, em minúsculas. Sem a migration, ninguém. */
export async function quemSaiu(): Promise<Set<string>> {
    const { data, error } = await createServerSupabaseClient().from("email_saidas").select("email").limit(5000);
    if (error && !semEstrutura(error.code)) throw new Error(error.message);
    return new Set((data ?? []).map((l) => String(l.email)));
}

export async function markFailed(ids: string[], message: string): Promise<void> {
    if (ids.length === 0) return;
    const supabase = createServerSupabaseClient();
    const { error } = await supabase
        .from("email_sends")
        .update({ status: "failed", error: message.slice(0, 500) })
        .in("id", ids);
    if (error) console.error("[markFailed]", error.message);
}

/**
 * Converte o que veio do editor no HTML que vai pro Gmail.
 *
 * Texto puro (sem tag nenhuma) ainda passa pela conversão, pra manter as
 * quebras de linha de quem colar texto de outro lugar.
 */
export function prepararCorpo(raw: string): { ok: true; html: string } | { ok: false; error: string } {
    const corpo = raw.trim();
    if (!corpo || isEditorEmpty(corpo)) {
        return { ok: false, error: "Escreva o corpo do e-mail." };
    }
    const html = /<[a-z][\s\S]*>/i.test(corpo)
        ? wrapEmailHtml(cleanEditorHtml(corpo))
        : wrapEmailHtml(plainTextToHtml(corpo));
    return { ok: true, html };
}

/** Anexos cabem no teto do Gmail? A soma vale pra mensagem inteira. */
export function conferirAnexos(attachments: EmailAttachment[]): string | null {
    const total = attachments.reduce((sum, a) => sum + (a.size || 0), 0);
    if (total <= MAX_TOTAL_BYTES) return null;
    return `Anexos somam ${(total / 1024 / 1024).toFixed(1)}MB — o Gmail aceita até 25MB por mensagem.`;
}

/**
 * Entrega o lote ao webhook do n8n e traduz o resultado.
 *
 * Um `sendId` já gravado é o combinado: se o n8n aceitar, ele mesmo atualiza
 * cada linha pra sent/failed. Daqui pra frente o CRM só observa.
 */
export async function entregarAoN8n(
    ids: string[],
    items: ItemDoN8n[],
): Promise<SendEmailResult> {
    const webhookUrl = enderecoDoN8n();
    if (webhookUrl === "simulado") {
        void simular(ids);
        return { ok: true, count: items.length, processing: false, scheduled: false };
    }
    if (!webhookUrl) {
        console.error("[entregarAoN8n] N8N_EMAIL_WEBHOOK_URL não configurada.");
        // Sem marcar, as linhas ficariam "na fila" para sempre.
        await markFailed(ids, "Envio de e-mail não configurado no servidor");
        return { ok: false, error: "O envio de e-mail não está configurado no servidor (N8N_EMAIL_WEBHOOK_URL)." };
    }

    try {
        const response = await fetchWithTimeout(
            webhookUrl,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ items }),
            },
            N8N_TIMEOUT_MS,
        );

        if (!response.ok) {
            const detail = `o serviço de e-mail respondeu com erro ${response.status}`;
            console.error(`[entregarAoN8n] n8n respondeu ${response.status}`);
            await markFailed(ids, detail);
            return { ok: false, error: `O e-mail não saiu: ${detail}.` };
        }

        return { ok: true, count: items.length, processing: false, scheduled: false };
    } catch (err) {
        const name = (err as { name?: string } | null)?.name;

        // Timeout não é motivo pra marcar failed: o n8n pode ter recebido o
        // lote e a resposta é que se perdeu. Deixar as linhas em `pending` —
        // se ele recebeu, atualiza cada uma pra sent/failed; se não recebeu,
        // ficam pendentes e visíveis no histórico, sem alarme falso.
        if (name === "TimeoutError" || name === "AbortError") {
            console.warn(`[entregarAoN8n] n8n não respondeu em ${N8N_TIMEOUT_MS}ms — lote segue processando.`);
            return { ok: true, count: items.length, processing: true, scheduled: false };
        }

        const detail = err instanceof Error ? err.message : String(err);
        console.error("[entregarAoN8n] n8n:", detail);
        await markFailed(ids, "o serviço de e-mail não respondeu");
        return { ok: false, error: "O e-mail não saiu: o serviço de e-mail não respondeu." };
    }
}

/**
 * Registra em `email_sends` e entrega o lote ao n8n.
 *
 * UMA linha (e um e-mail) por lead, mesmo quando vão vários endereços daquele
 * lead — são pessoas da mesma escola recebendo a mesma mensagem, então recebem
 * na mesma thread.
 */
export async function dispatchEmails(params: {
    recipients: { leadId: string; emails: string[] }[];
    subject: string;
    body: string;
    origem: "individual" | "massa";
    attachments?: EmailAttachment[];
    /** ISO. Com valor, grava agendado e NÃO chama o n8n agora. */
    scheduledFor?: string | null;
}): Promise<SendEmailResult> {
    const subject = params.subject.trim();
    if (!subject) return { ok: false, error: "Escreva o assunto do e-mail." };

    const corpo = prepararCorpo(params.body);
    if (!corpo.ok) return corpo;
    const html = corpo.html;

    let recipients = params.recipients.filter((r) => r.emails.length > 0);
    if (params.origem === "massa") {
        try {
            const fora = await quemSaiu();
            recipients = recipients.map((r) => ({ ...r, emails: r.emails.filter((e) => !fora.has(e.toLowerCase())) })).filter((r) => r.emails.length > 0);
        } catch (e) {
            console.error("[dispatchEmails] saídas:", e instanceof Error ? e.message : e);
            return { ok: false, error: "Não deu para conferir quem saiu da lista. Nada foi enviado." };
        }
    }
    if (recipients.length === 0) {
        return { ok: false, error: "Nenhum destinatário com e-mail válido." };
    }

    const attachments = params.attachments || [];
    const excesso = conferirAnexos(attachments);
    if (excesso) return { ok: false, error: excesso };

    // Agendado: grava e sai. Quem despacha na hora é o worker do n8n, que
    // varre email_sends de 5 em 5 minutos.
    const scheduledFor = params.scheduledFor?.trim() || null;
    if (scheduledFor && new Date(scheduledFor).getTime() <= Date.now()) {
        return { ok: false, error: "O horário do agendamento já passou." };
    }

    // scheduled_for/attachments só entram no insert quando são usados: assim um
    // envio comum continua funcionando mesmo antes da migração das colunas.
    const extras: Record<string, unknown> = {};
    if (scheduledFor) extras.scheduled_for = scheduledFor;
    if (attachments.length > 0) extras.attachments = attachments;

    const supabase = createServerSupabaseClient();
    if (params.origem === "massa") {
        // Para aparecer em Envios, com as bolinhas. Sem a migration, sai como sempre saiu.
        const { data, error } = await supabase.from("email_envios").insert({ titulo: subject, publico: `${recipients.length} ${recipients.length === 1 ? "contato" : "contatos"}`, assunto: subject, texto: htmlParaTexto(html) }).select("id").single();
        if (data) extras.envio_id = data.id;
        else if (!semEstrutura(error?.code)) console.error("[dispatchEmails] envio:", error?.message);
    }
    const { data: rows, error: insertError } = await supabase
        .from("email_sends")
        .insert(
            recipients.map((r) => ({
                lead_id: r.leadId,
                origem: params.origem,
                recipient_email: r.emails.join(", "),
                subject,
                body: html,
                status: scheduledFor ? "scheduled" : "pending",
                ...extras,
            })),
        )
        .select("id, recipient_email");

    if (insertError || !rows || rows.length === 0) {
        console.error("[dispatchEmails] insert:", insertError?.message);
        return { ok: false, error: "Erro ao registrar o envio no banco. Nada foi enviado." };
    }

    if (scheduledFor) {
        return { ok: true, count: rows.length, processing: false, scheduled: true };
    }

    // Monta o payload a partir das linhas gravadas (e não do input), pra que
    // sendId e destinatário venham sempre do mesmo registro.
    const items = rows.map((row) => ({
        sendId: row.id,
        to: row.recipient_email,
        subject,
        body: html,
        attachments,
    }));

    return entregarAoN8n(rows.map((r) => r.id), items);
}
