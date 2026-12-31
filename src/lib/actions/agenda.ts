"use server";

import type { calendar_v3 } from "googleapis";
import { z } from "zod";
import { eventoDoGoogle, nomeDoPasseio, outroMes, type ContratoComData, type EventoDaAgenda, type LeadDoEvento } from "@/lib/agenda";
import { requireAuth } from "@/lib/auth";
import { CANAL_ATIVO } from "@/lib/canal";
import { lerEtapas, semMigration } from "@/lib/etapas";
import { contratoEmDestaque } from "@/lib/ficha";
import { getCalendarClient } from "@/lib/google/calendar";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { somarDias, type EtapaDoQuadro } from "@/lib/quadro";
import { acompanharEvento } from "@/lib/roteiro";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// =============================================
// TYPES
// =============================================
export type AgendamentoEvent = {
    id: string;
    title: string;
    start: string;
    end: string;
    backgroundColor: string;
    borderColor: string;
    textColor: string;
    extendedProps: {
        leadId: string;
        nomeEscola: string;
        destino: string | null;
        quantidadeAlunos: number | null;
        status: string;
        /** Só nos eventos criados pela Agenda nova. */
        tipo?: string;
        googleEventId: string;
        description: string;
    };
};

// Mapa de colorId do Google → cor hex
const GOOGLE_COLOR_MAP: Record<string, string> = {
    "1": "#7986cb", // Lavanda
    "2": "#33b679", // Salvia
    "3": "#8e24aa", // Uva
    "4": "#e67c73", // Flamingo
    "5": "#f6bf26", // Banana
    "6": "#f4511e", // Tangerina
    "7": "#039be5", // Pavão
    "8": "#616161", // Grafite
    "9": "#3f51b5", // Mirtilo
    "10": "#0b8043", // Manjericão
    "11": "#d50000", // Tomate
};

const DEFAULT_COLOR = "#ef5544";

function eventToAgendamento(event: {
    id?: string | null;
    summary?: string | null;
    description?: string | null;
    start?: { dateTime?: string | null; date?: string | null } | null;
    end?: { dateTime?: string | null; date?: string | null } | null;
    colorId?: string | null;
    extendedProperties?: {
        private?: Record<string, string> | null;
    } | null;
}): AgendamentoEvent {
    const color = event.colorId
        ? GOOGLE_COLOR_MAP[event.colorId] || DEFAULT_COLOR
        : DEFAULT_COLOR;

    const priv = event.extendedProperties?.private || {};

    return {
        id: event.id || "",
        title: event.summary || "Sem título",
        start: event.start?.dateTime || event.start?.date || "",
        end: event.end?.dateTime || event.end?.date || "",
        backgroundColor: color,
        borderColor: color,
        textColor: "#ffffff",
        extendedProps: {
            leadId: priv.leadId || "",
            nomeEscola: priv.nomeEscola || event.summary || "",
            destino: priv.destino || null,
            quantidadeAlunos: priv.quantidadeAlunos
                ? parseInt(priv.quantidadeAlunos, 10)
                : null,
            status: priv.status || "confirmado",
            ...(priv.tipo && { tipo: priv.tipo }),
            googleEventId: event.id || "",
            description: event.description || "",
        },
    };
}

// =============================================
// SERVER ACTIONS
// =============================================

/**
 * Eventos dos próximos 540 dias (~18 meses), dizendo quando o Google falhou:
 * o assistente não pode afirmar "não há nada na agenda" com a agenda fora do ar.
 */
export async function getAgendamentosOuErro(): Promise<{ ok: true; eventos: AgendamentoEvent[] } | { ok: false }> {
    await requireAuth();
    try {
        const calendar = getCalendarClient();
        const calendarId = process.env.GOOGLE_CALENDAR_ID || "primary";

        // Do começo do dia: o passeio de hoje cedo continua aparecendo à tarde.
        const now = new Date(`${diaEmSaoPaulo(new Date())}T00:00:00-03:00`);
        const future = new Date();
        future.setDate(future.getDate() + 540);

        const response = await calendar.events.list({
            calendarId,
            timeMin: now.toISOString(),
            timeMax: future.toISOString(),
            singleEvents: true,
            orderBy: "startTime",
            maxResults: 250,
            fields: "items(id,summary,description,start,end,colorId,extendedProperties)",
        });

        const events = response.data.items || [];
        return { ok: true, eventos: events.map(eventToAgendamento) };
    } catch (err) {
        console.error("[agenda] Erro ao buscar eventos:", err);
        return { ok: false };
    }
}

/** A mesma leitura para as telas, que tratam falha como agenda vazia. */
export async function getAgendamentos(): Promise<AgendamentoEvent[]> {
    const r = await getAgendamentosOuErro();
    return r.ok ? r.eventos : [];
}

/**
 * Exclui um evento do Google Calendar.
 */
export async function deleteAgendamento(googleEventId: string) {
    await requireAuth();
    try {
        const calendar = getCalendarClient();
        const calendarId = process.env.GOOGLE_CALENDAR_ID || "primary";

        await calendar.events.delete({
            calendarId,
            eventId: googleEventId,
        });
        await acompanharEvento({ eventoId: googleEventId, dia: "", tipo: "apagado", escola: null });

        return { success: true };
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`Erro ao excluir agendamento: ${msg}`);
    }
}

// =============================================
// A TELA DA AGENDA
// =============================================

const FUSO = "America/Sao_Paulo";
const MESES_ATRAS = 12, MESES_ADIANTE = 18;
const SEM_GOOGLE = "Não deu para ler a agenda do Google.";
const NAO_SALVOU = "Não deu para salvar na agenda do Google. Nada mudou. Tente de novo.";
const agendaId = () => process.env.GOOGLE_CALENDAR_ID || "primary";
type Falha = { ok: false; error: string };
function falhou(onde: string, e: unknown, error: string): Falha {
    console.error(`[agenda] ${onde}:`, e instanceof Error ? e.message : e);
    return { ok: false, error };
}

export type DadosDaAgenda = { eventos: EventoDaAgenda[]; etapas: EtapaDoQuadro[]; contratos: ContratoComData[]; /** Nomes do catálogo, para completar ao escrever. */ passeios: string[]; de: string; ate: string };

async function lerEventos(de: string, ate: string): Promise<EventoDaAgenda[]> {
    const agenda = getCalendarClient(), eventos: EventoDaAgenda[] = [];
    let pagina: string | undefined;
    do {
        const { data } = await agenda.events.list({
            calendarId: agendaId(), timeMin: `${de}T00:00:00-03:00`, timeMax: `${ate}T00:00:00-03:00`, singleEvents: true, orderBy: "startTime", maxResults: 2500, pageToken: pagina,
            fields: "nextPageToken,items(id,summary,description,start,end,extendedProperties,attendees(email,displayName))",
        });
        for (const g of data.items ?? []) { const e = eventoDoGoogle(g); if (e) eventos.push(e); }
        pagina = data.nextPageToken ?? undefined;
    } while (pagina);
    return eventos;
}

type LinhaDoLead = { id: string; telefone: string | number; nome: string | null; email: string | null; kanban_column_id: string | null; fora_do_funil_em?: string | null; fora_do_funil_motivo?: string | null };
/** Em lotes: a lista vai no endereço da consulta, que tem tamanho máximo. */
async function lerLeadsPor(coluna: "telefone" | "id" | "nome", valores: string[]): Promise<LinhaDoLead[]> {
    const unicos = [...new Set(valores)], lotes = Array.from({ length: Math.ceil(unicos.length / 60) }, (_, i) => unicos.slice(i * 60, (i + 1) * 60));
    const ler = (lote: string[], colunas: string) => createServerSupabaseClient().from("Clientes _WhatsApp").select(colunas).eq("canal", CANAL_ATIVO).in(coluna, lote);
    return (await Promise.all(lotes.map(async (lote) => {
        let r = await ler(lote, "id, telefone, nome, email, kanban_column_id, fora_do_funil_em, fora_do_funil_motivo");
        if (semMigration(r.error?.code)) r = await ler(lote, "id, telefone, nome, email, kanban_column_id");
        if (r.error) throw new Error(r.error.message);
        return r.data as unknown as LinhaDoLead[];
    }))).flat();
}
const paraLead = (l: LinhaDoLead): LeadDoEvento => ({ id: l.id, telefone: String(l.telefone), nome: l.nome?.trim() || String(l.telefone), email: l.email?.trim() || null, etapaId: l.kanban_column_id, saiu: l.fora_do_funil_em ? (l.fora_do_funil_motivo ?? "outro") : null });
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;

/** Liga cada evento à escola: pelo vínculo gravado ou, nos antigos e nos criados no Google, pelo nome igual. */
async function comLeads(eventos: EventoDaAgenda[]): Promise<EventoDaAgenda[]> {
    const vinculos = eventos.flatMap((e) => (e.vinculo ? [e.vinculo] : [])), soltos = eventos.filter((e) => !e.vinculo).map((e) => e.escola ?? e.titulo);
    const [porTelefone, porId, porNome] = await Promise.all([lerLeadsPor("telefone", vinculos.filter((v) => /^\d{8,20}$/.test(v))), lerLeadsPor("id", vinculos.filter((v) => UUID.test(v))), lerLeadsPor("nome", soltos)]);
    const vinculado = new Map([...porTelefone.map((l) => [String(l.telefone), l] as const), ...porId.map((l) => [l.id, l] as const)]), nomeado = new Map(porNome.map((l) => [l.nome, l]));
    return eventos.map((e) => {
        const l = e.vinculo ? vinculado.get(e.vinculo) : nomeado.get(e.escola ?? e.titulo);
        return l ? { ...e, lead: paraLead(l) } : e;
    });
}

type LinhaDoContrato = { id: string; lead_id: string; data_passeio: string | null; destino: string | null; qtd_alunos: number | null };
const lerContratos = () => createServerSupabaseClient().from("contratos").select("id, lead_id, data_passeio, destino, qtd_alunos");

/** De um ano atrás a um ano e meio à frente, numa ida só: trocar de mês não espera o Google. */
export async function getAgenda(): Promise<({ ok: true } & DadosDaAgenda) | Falha> {
    await requireAuth();
    const hoje = diaEmSaoPaulo(new Date()), de = outroMes(hoje, -MESES_ATRAS), ate = outroMes(hoje, MESES_ADIANTE);
    try {
        const [crus, etapas, contratos, catalogo] = await Promise.all([
            lerEventos(de, ate).catch((e) => falhou("ler eventos", e, SEM_GOOGLE)), lerEtapas(CANAL_ATIVO),
            lerContratos().gte("data_passeio", hoje).order("data_passeio", { ascending: true }), createServerSupabaseClient().from("documents").select("tipo_passeio").order("tipo_passeio", { ascending: true }),
        ]);
        if (!Array.isArray(crus)) return crus;
        if (!etapas || contratos.error) return falhou("etapas e contratos", contratos.error?.message ?? "sem etapas", "Não deu para carregar a Agenda.");
        // Sem o catálogo só some a sugestão de nomes.
        if (catalogo.error) console.error("[agenda] catálogo:", catalogo.error.message);
        const linhas = contratos.data as unknown as LinhaDoContrato[], [eventos, donos] = await Promise.all([comLeads(crus), lerLeadsPor("id", linhas.map((c) => c.lead_id))]), dono = new Map(donos.map((l) => [l.id, paraLead(l)]));
        return {
            ok: true, eventos, etapas: etapas.etapas, de, ate,
            // Escola que saiu do funil não tem passeio a marcar.
            contratos: linhas.flatMap((c) => { const l = dono.get(c.lead_id); return l && !l.saiu ? [{ id: c.id, leadId: l.id, telefone: l.telefone, escola: l.nome, destino: c.destino, dia: c.data_passeio!.slice(0, 10), alunos: c.qtd_alunos }] : []; }),
            passeios: [...new Set(((catalogo.data ?? []) as { tipo_passeio: string | null }[]).flatMap((d) => (d.tipo_passeio ? [nomeDoPasseio(d.tipo_passeio)] : [])))],
        };
    } catch (e) { return falhou("carregar", e, "Não deu para carregar a Agenda."); }
}

export type EscolaAchada = { id: string; telefone: string; nome: string; email: string | null; contrato: { destino: string | null; dia: string | null; alunos: number | null } | null };
/** Escolas pelo nome ou telefone, com o contrato que preenche o resto do formulário. */
export async function buscarEscolas(termo: string): Promise<{ ok: true; escolas: EscolaAchada[] } | Falha> {
    await requireAuth();
    const t = termo.trim().slice(0, 80), digitos = t.replace(/\D/g, "");
    if (t.length < 2) return { ok: true, escolas: [] };
    const banco = createServerSupabaseClient(), porTelefone = digitos.length >= 4 && /^[\d\s()+-]+$/.test(t);
    // `%` e `_` no que a pessoa escreveu são letra comum, não curinga.
    const { data, error } = await banco.from("Clientes _WhatsApp").select("id, telefone, nome, email, kanban_column_id").eq("canal", CANAL_ATIVO).not("telefone", "like", "%-group")
        .ilike(porTelefone ? "telefone" : "nome", `%${(porTelefone ? digitos : t).replace(/[\\%_]/g, "\\$&")}%`).order("nome", { ascending: true }).limit(6);
    if (error) return falhou("buscar escolas", error.message, "Não deu para buscar as escolas.");
    const leads = (data as unknown as LinhaDoLead[]).map(paraLead);
    if (!leads.length) return { ok: true, escolas: [] };
    const c = await lerContratos().in("lead_id", leads.map((l) => l.id)), hoje = diaEmSaoPaulo(new Date());
    if (c.error) return falhou("contratos das escolas", c.error.message, "Não deu para buscar as escolas.");
    return {
        ok: true,
        escolas: leads.map((l) => {
            const k = contratoEmDestaque((c.data as unknown as LinhaDoContrato[]).filter((x) => x.lead_id === l.id).map((x) => ({ ...x, dataPasseio: x.data_passeio })), hoje);
            return { id: l.id, telefone: l.telefone, nome: l.nome, email: l.email, contrato: k && { destino: k.destino, dia: k.data_passeio && k.data_passeio.slice(0, 10) >= hoje ? k.data_passeio.slice(0, 10) : null, alunos: k.qtd_alunos } };
        }),
    };
}

const DIA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d, "Este dia não existe.");
const MINUTO = z.number().int().min(0).max(1440).nullable();
const DADOS = z.object({
    tipo: z.enum(["passeio", "compromisso"]), titulo: z.string().trim().min(1, "Diga o que é.").max(200), dia: DIA, ate: DIA, /** `null` = dia inteiro. */ sai: MINUTO, volta: MINUTO,
    alunos: z.number().int().min(1).max(9999).nullable(), observacao: z.string().max(4000), /** Telefone do lead ligado. */ telefone: z.string().max(40).nullable(),
    /** A escola também vê o evento, na agenda dela. */ convidar: z.boolean(),
});
export type DadosDoEvento = z.infer<typeof DADOS>;
function conferir(d: DadosDoEvento): string | null {
    if (d.ate < d.dia) return "O último dia não pode ser antes do primeiro.";
    if (d.sai !== null && (d.volta === null || (d.dia === d.ate && d.volta <= d.sai))) return "O horário de volta precisa ser depois da saída.";
    return null;
}
const doisDigitos = (n: number) => String(n).padStart(2, "0");
const instante = (dia: string, min: number) => ({ dateTime: `${min === 1440 ? somarDias(dia, 1) : dia}T${doisDigitos(Math.floor((min % 1440) / 60))}:${doisDigitos(min % 60)}:00`, timeZone: FUSO, date: null });
/** `null` no campo que não vale: sem isso o Google mantém o horário antigo ao virar dia inteiro. */
const quando = (d: DadosDoEvento) => (d.sai === null
    ? { start: { date: d.dia, dateTime: null, timeZone: null }, end: { date: somarDias(d.ate, 1), dateTime: null, timeZone: null } }
    : { start: instante(d.dia, d.sai), end: instante(d.ate, d.volta!) });
async function escolaPor(telefone: string | null): Promise<LeadDoEvento | null> {
    // Evento antigo pode guardar o id no lugar do telefone.
    const [l] = telefone ? await lerLeadsPor(UUID.test(telefone) ? "id" : "telefone", [telefone]) : [];
    return l ? paraLead(l) : null;
}
const nomeNaAgenda = (d: DadosDoEvento, escola: string | null) => (escola && d.tipo === "passeio" ? `${d.titulo}, ${escola}` : d.titulo);
const guardados = (d: DadosDoEvento, escola: LeadDoEvento | null, convidado: string | null) => ({
    tipo: d.tipo, leadId: escola?.telefone ?? "", nomeEscola: escola?.nome ?? "", destino: d.tipo === "passeio" ? d.titulo : "", quantidadeAlunos: String(d.alunos ?? 0), status: "confirmado", emailConvidado: convidado ?? "",
});

type Salvo = { ok: true; id: string } | Falha;
export async function criarEvento(dados: DadosDoEvento): Promise<Salvo> {
    await requireAuth();
    const lido = DADOS.safeParse(dados), errado = lido.success ? conferir(lido.data) : lido.error.issues[0].message;
    if (!lido.success || errado) return { ok: false, error: errado! };
    if (lido.data.dia < diaEmSaoPaulo(new Date())) return { ok: false, error: "Este dia já passou." };
    return gravarNovo(lido.data);
}
async function gravarNovo(d: DadosDoEvento): Promise<Salvo> {
    try {
        const escola = await escolaPor(d.telefone), convidado = d.convidar ? (escola?.email ?? null) : null;
        const { data } = await getCalendarClient().events.insert({
            // A escola vê o evento na agenda dela, e o Google não manda e-mail nenhum.
            calendarId: agendaId(), sendUpdates: "none",
            requestBody: { summary: nomeNaAgenda(d, escola?.nome ?? null), description: d.observacao, ...quando(d), ...(convidado && { attendees: [{ email: convidado, displayName: escola!.nome }] }), extendedProperties: { private: guardados(d, escola, convidado) } },
        });
        if (!data.id) return falhou("criar", "sem id", NAO_SALVOU);
        await acompanharEvento({ eventoId: data.id, dia: d.dia, tipo: d.tipo, escola });
        return { ok: true, id: data.id };
    } catch (e) { return falhou("criar", e, NAO_SALVOU); }
}

/** Muda só o que veio. O resto, e o que alguém pôs direto no Google (convidados, local, cor), fica como está. */
export async function mudarEvento(id: string, mudancas: Partial<DadosDoEvento>, desfazendo = false): Promise<Salvo> {
    await requireAuth();
    if (typeof id !== "string" || !id || id.length > 300) return { ok: false, error: "Este evento não existe mais." };
    try {
        const agenda = getCalendarClient(), { data: cru } = await agenda.events.get({ calendarId: agendaId(), eventId: id }), atual = cru.status === "cancelled" ? null : eventoDoGoogle(cru);
        if (!atual) return { ok: false, error: "Este evento não está mais na agenda." };
        // Só o que mudou é conferido: evento feito no Google pode ter texto maior ou horário que aqui não se cria.
        const antes = dadosDe(atual), lido = DADOS.partial().safeParse(mudancas);
        if (!lido.success) return { ok: false, error: lido.error.issues[0].message };
        const d: DadosDoEvento = { ...antes, ...lido.data }, mexeu = (...c: (keyof DadosDoEvento)[]) => c.some((k) => d[k] !== antes[k]);
        const errado = mexeu("sai", "volta") || d.ate < d.dia ? conferir(d) : null;
        if (errado) return { ok: false, error: errado };
        if (mexeu("dia") && !desfazendo && d.dia < diaEmSaoPaulo(new Date())) return { ok: false, error: "Este dia já passou." };
        const requestBody: calendar_v3.Schema$Event = {}, escola = await escolaPor(d.telefone), convidado = d.convidar ? (escola?.email ?? null) : null;
        if (mexeu("dia", "ate", "sai", "volta")) Object.assign(requestBody, quando(d));
        // Escola que saiu do CRM continua no nome, a não ser que a pessoa troque.
        const nome = mexeu("telefone") ? (escola?.nome ?? null) : (escola?.nome ?? atual.escola);
        if (mexeu("titulo", "telefone", "tipo")) requestBody.summary = nomeNaAgenda(d, nome);
        if (mexeu("observacao")) requestBody.description = d.observacao;
        if (mexeu("convidar", "telefone")) requestBody.attendees = [...(cru.attendees ?? []).filter((a) => a.email !== atual.convidado), ...(convidado ? [{ email: convidado, displayName: escola!.nome }] : [])];
        requestBody.extendedProperties = { private: { ...guardados(d, escola, mexeu("convidar", "telefone") ? convidado : atual.convidado), ...(!mexeu("telefone") && { leadId: atual.vinculo ?? "", nomeEscola: nome ?? "" }) } };
        await agenda.events.patch({ calendarId: agendaId(), eventId: id, sendUpdates: "none", requestBody });
        // Evento antigo, ligado só pelo nome: a tela de Tarefas acerta os prazos dele ao abrir.
        if (mexeu("tipo", "telefone") || (escola && mexeu("dia"))) await acompanharEvento({ eventoId: id, dia: d.dia, tipo: d.tipo, escola });
        return { ok: true, id };
    } catch (e) { return falhou("mudar", e, NAO_SALVOU); }
}
const dadosDe = (e: EventoDaAgenda): DadosDoEvento => ({ tipo: e.tipo, titulo: e.titulo, dia: e.dia, ate: e.ate, sai: e.sai, volta: e.volta, alunos: e.alunos, observacao: e.observacao, telefone: e.vinculo, convidar: !!e.convidado });

export async function apagarEvento(id: string): Promise<{ ok: true } | Falha> {
    await requireAuth();
    try {
        await getCalendarClient().events.delete({ calendarId: agendaId(), eventId: id, sendUpdates: "none" });
        await acompanharEvento({ eventoId: id, dia: "", tipo: "apagado", escola: null });
        return { ok: true };
    } catch (e) { return falhou("apagar", e, "Não deu para apagar da agenda do Google. Tente de novo."); }
}
/** Desfaz o apagar. O Google guarda o apagado por um tempo: tenta trazer o mesmo; se não vier, cria outro igual. */
export async function devolverEvento(id: string, dados: DadosDoEvento): Promise<Salvo> {
    await requireAuth();
    const lido = DADOS.safeParse(dados);
    if (!lido.success) return { ok: false, error: NAO_SALVOU };
    try {
        const { data } = await getCalendarClient().events.patch({ calendarId: agendaId(), eventId: id, sendUpdates: "none", requestBody: { status: "confirmed" } });
        if (data.status === "confirmed" && data.id) {
            await acompanharEvento({ eventoId: data.id, dia: lido.data.dia, tipo: lido.data.tipo, escola: await escolaPor(lido.data.telefone) });
            return { ok: true, id: data.id };
        }
    } catch (e) { console.warn("[agenda] o apagado não voltou, criando outro:", e instanceof Error ? e.message : e); }
    return gravarNovo(lido.data);
}
