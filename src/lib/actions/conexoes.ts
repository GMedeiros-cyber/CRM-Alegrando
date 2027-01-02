"use server";

import { getDrivePickerToken } from "@/lib/actions/emails";
import { requireAuth } from "@/lib/auth";
import { CANAL_ATIVO } from "@/lib/canal";
import type { Conexao, IdDaConexao } from "@/lib/conexoes";
import { getCalendarClient } from "@/lib/google/calendar";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { modeloDoAssistente, urlDaOpenAi } from "@/lib/openai";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { estadoDoWhatsApp } from "@/lib/whatsapp/sender";

/**
 * Confere de verdade cada ligação. Nenhuma conferência manda mensagem, gasta
 * saldo da IA ou muda algo. Quem falha aparece como "Precisa de você", com o que
 * fazer, e não derruba as outras.
 */
const banco = createServerSupabaseClient;
const QUEM_CUIDA = "Avise quem cuida do sistema e mostre esta tela.";
const SEM_LER = "Não deu para conferir agora";

async function ultimaDe(tabela: "messages" | "email_replies", coluna: string): Promise<string | null> {
    let q = banco().from(tabela).select(coluna).order(coluna, { ascending: false }).limit(1);
    if (tabela === "messages") q = q.eq("canal", CANAL_ATIVO).eq("sender_type", "cliente");
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data as unknown as Record<string, string>[])[0]?.[coluna] ?? null;
}
type Conferida = Omit<Conexao, "id">;

async function whatsapp(): Promise<Conferida> {
    const [e, ultima] = await Promise.all([estadoDoWhatsApp(), ultimaDe("messages", "created_at")]);
    if (!e) return { estado: "teste", texto: "Modo de teste: nada sai para a escola", ultima };
    if (e.ligado) return { estado: "bem", texto: ultima ? "Última mensagem recebida" : "Ligado, sem mensagens ainda", ultima };
    if (e.motivo) console.error("[conexoes] whatsapp:", e.motivo);
    return { estado: "ruim", texto: "O celular saiu do WhatsApp do CRM", ultima, resolver: ["Confira se o celular da Alegrando está ligado e com internet.", "No WhatsApp do celular, abra Aparelhos conectados e veja se a Z-API aparece na lista.", "Se não aparecer, entre no painel da Z-API e leia o código com o celular.", QUEM_CUIDA] };
}
async function emails(): Promise<Conferida> {
    const [ultima, { data, error }] = await Promise.all([ultimaDe("email_replies", "received_at"), banco().from("email_sends").select("status").in("status", ["sent", "failed"]).order("created_at", { ascending: false }).limit(3)]);
    if (error) throw new Error(error.message);
    const s = (data as { status: string }[]).map((x) => x.status);
    if (!process.env.N8N_EMAIL_WEBHOOK_URL) return { estado: "ruim", texto: "O envio de e-mail não está ligado", ultima, resolver: ["Falta o endereço do envio de e-mails no servidor.", QUEM_CUIDA] };
    if (s.length === 3 && s.every((x) => x === "failed")) return { estado: "ruim", texto: "Os últimos 3 e-mails não saíram", ultima, resolver: ["Em E-mails, abra um dos que falharam e toque em Tentar de novo.", "Falhou de novo? O Gmail da Alegrando pode ter pedido para entrar outra vez.", QUEM_CUIDA] };
    return { estado: "bem", texto: ultima ? "Última resposta" : "Ligado, sem respostas ainda", ultima };
}
const GOOGLE_PEDIU = (qual: string) => ["Não precisa mudar nada no Google: a autorização que o CRM usa venceu ou foi retirada.", `Quem cuida do sistema gera uma nova para ${qual} e troca no servidor. Leva uns 5 minutos.`, "Até lá, o resto do CRM continua funcionando."];
async function agenda(): Promise<Conferida> {
    const hoje = `${diaEmSaoPaulo(new Date())}T00:00:00-03:00`;
    try {
        const r = await getCalendarClient().events.list({ calendarId: process.env.GOOGLE_CALENDAR_ID || "primary", timeMin: hoje, singleEvents: true, orderBy: "startTime", maxResults: 50, fields: "items(id)" }), n = r.data.items?.length ?? 0;
        return { estado: "bem", texto: n ? `${n === 50 ? "Mais de 50" : n} ${n === 1 ? "evento lido" : "eventos lidos"} agora há pouco` : "Ligada, sem eventos pela frente" };
    } catch (e) {
        console.error("[conexoes] agenda:", e instanceof Error ? e.message : e);
        return { estado: "ruim", texto: /invalid_grant|unauthorized|401/i.test(String(e)) ? "O Google pediu para entrar de novo" : "O Google Agenda não respondeu", resolver: GOOGLE_PEDIU("a Agenda") };
    }
}
async function drive(): Promise<Conferida> {
    const r = await getDrivePickerToken();
    if (r.ok) return { estado: "bem", texto: "Pronto para escolher arquivos" };
    const falta = /não configurada/.test(r.error);
    return { estado: "ruim", texto: falta ? "Ainda não foi ligado" : "O Google pediu para entrar de novo", resolver: falta ? ["O botão do Drive, nas conversas e nos e-mails, só funciona depois de ligar.", "Quem cuida do sistema autoriza a conta da Alegrando e põe a chave no servidor."] : GOOGLE_PEDIU("o Drive") };
}
async function assistente(): Promise<Conferida> {
    const chave = process.env.OPENAI_API_KEY, hoje = `${diaEmSaoPaulo(new Date())}T00:00:00-03:00`;
    if (!chave) return { estado: "ruim", texto: "Falta a chave da OpenAI", resolver: ["Sem a chave, o Assistente e os botões de IA não respondem.", QUEM_CUIDA] };
    // Só pergunta se o modelo existe: não gasta nada.
    const [r, { count, error }] = await Promise.all([fetch(urlDaOpenAi(`models/${modeloDoAssistente()}`), { headers: { Authorization: `Bearer ${chave}` }, cache: "no-store", signal: AbortSignal.timeout(10_000) }), banco().from("ia_mensagens").select("id", { count: "exact", head: true }).eq("de", "pessoa").gte("created_at", hoje)]);
    if (!r.ok) { console.error("[conexoes] assistente:", r.status); return { estado: "ruim", texto: r.status === 401 ? "A chave da OpenAI não foi aceita" : "A OpenAI não respondeu", resolver: ["Espere um minuto e confira de novo.", "Continua assim? A chave pode ter sido trocada, ou o saldo acabou.", QUEM_CUIDA] }; }
    if (error) console.error("[conexoes] perguntas de hoje:", error.message);
    return { estado: "bem", texto: !count ? "Nenhuma pergunta hoje" : `${count} ${count === 1 ? "pergunta" : "perguntas"} hoje` };
}
async function jade(): Promise<Conferida> {
    const { count, error } = await banco().from("Clientes _WhatsApp").select("id", { count: "exact", head: true }).eq("canal", CANAL_ATIVO).eq("ia_ativa", true);
    if (error) throw new Error(error.message);
    if (!process.env.N8N_ZAPI_WEBHOOK_URL) return { estado: "ruim", texto: "As mensagens não estão chegando nela", resolver: ["Falta o endereço do atendimento automático no servidor.", QUEM_CUIDA] };
    return { estado: "bem", texto: count ? `Ligada em ${count} ${count === 1 ? "conversa" : "conversas"}` : "Desligada em todas as conversas" };
}

const CONFERIR: Record<IdDaConexao, () => Promise<Conferida>> = { whatsapp, emails, agenda, drive, assistente, jade };
export async function getConexoes(): Promise<Conexao[]> {
    await requireAuth();
    return Promise.all((Object.keys(CONFERIR) as IdDaConexao[]).map((id) => CONFERIR[id]().then((c): Conexao => ({ id, ...c }), (e): Conexao => {
        console.error(`[conexoes] ${id}:`, e instanceof Error ? e.message : e);
        return { id, estado: "ruim", texto: SEM_LER, resolver: ["Confira a internet e toque em Conferir de novo.", QUEM_CUIDA] };
    })));
}
