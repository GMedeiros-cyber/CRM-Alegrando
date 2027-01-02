"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth";
import { z } from "zod";
import { lerSetting } from "@/lib/settings-leitura";
import { listLeadsWithUnreadEmail } from "@/lib/actions/emails";
import { horaEscolhida, textoDasFotos, textoParaEscola } from "@/lib/automaticas";
import { automaticasParaMostrar, regraDaFicha } from "@/lib/automaticas-dados";
import { diasDesdeOPasseio } from "@/lib/hora-sao-paulo";
import { canalDaConsulta } from "@/lib/canal";
import type { LabelColor, LeadLabel } from "@/lib/types/labels";
import type { UltimaMensagem } from "@/lib/previa-conversa";

// =============================================
// VALIDATION SCHEMAS
// =============================================

const updateClienteSchema = z.object({
    nome: z.string().max(255).nullable().optional(),
    status: z.string().max(50).nullable().optional(),
    cpf: z.string().max(14).nullable().optional(),
    cnpj: z.string().max(20).nullable().optional(),
    email: z.string().max(255).nullable().optional(),
    statusAtendimento: z.string().max(100).nullable().optional(),
    linkedin: z.string().max(500).nullable().optional(),
    facebook: z.string().max(500).nullable().optional(),
    instagram: z.string().max(500).nullable().optional(),
    kanbanColumnId: z.string().uuid().nullable().optional(),
    kanbanPosition: z.number().int().min(0).optional(),
    ultimoPasseio: z.string().max(20).nullable().optional(),
    followupDias: z.number().int().min(1).max(365).optional(),
    followupHora: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    followupAtivo: z.boolean().optional(),
    followupEnviado: z.boolean().optional(),
    posPasseioAtivo: z.boolean().optional(),
    posPasseioEnviado: z.boolean().optional(),
    endereco: z.string().max(500).nullable().optional(),
    responsavel: z.string().max(200).nullable().optional(),
    segundoNumero: z.string().max(32).nullable().optional(),
    aniversariante: z.string().max(200).nullable().optional(),
    instituicao: z.string().max(255).nullable().optional(),
    instituicaoEndereco: z.string().max(255).nullable().optional(),
    instituicaoTelefone: z.string().max(255).nullable().optional(),
    instituicaoEmail: z.string().max(255).nullable().optional(),
    diretoraNome: z.string().max(255).nullable().optional(),
    diretoraNumero: z.string().max(255).nullable().optional(),
    diretoraEmail: z.string().max(255).nullable().optional(),
    diretoraCpf: z.string().max(255).nullable().optional(),
    coordenadoraNome: z.string().max(255).nullable().optional(),
    coordenadoraNumero: z.string().max(255).nullable().optional(),
    coordenadoraEmail: z.string().max(255).nullable().optional(),
    coordenadoraCpf: z.string().max(255).nullable().optional(),
    // `date` no banco: aceita só 'YYYY-MM-DD'. String vazia do input vira null
    // em quem chama, não aqui — o schema recusa formato inválido de propósito.
    coordenadoraAniversario: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    diretoraAniversario: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
}).strict();

const createClienteSchema = z.object({
    telefone: z.string().min(8).max(32),
    nome: z.string().max(200).nullable(),
    fotoUrl: z.string().url().nullable().optional(),
    canal: z.enum(["alegrando", "festas"]).optional(),
    responsavel: z.string().max(200).nullable().optional(),
    aniversariante: z.string().max(200).nullable().optional(),
});

/** Normaliza telefone BR: retorna sempre com prefixo 55, ou throw se
    fora do padrão. Aceita 10 ou 11 dígitos sem 55 (DDD+numero) e
    12 ou 13 dígitos com 55. */
function normalizeTelefoneBR(telefoneRaw: string): string {
    const digits = telefoneRaw.replace(/\D/g, "");
    let withPrefix: string;
    if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
        withPrefix = digits;
    } else if (!digits.startsWith("55") && (digits.length === 10 || digits.length === 11)) {
        withPrefix = `55${digits}`;
    } else {
        throw new Error(
            `Telefone inválido: "${telefoneRaw}". Use DDD + número (ex: 11987654321).`
        );
    }
    return withPrefix;
}

// =============================================
// TYPES
// =============================================

/** Item da lista lateral de conversas */
export type ClienteListItem = {
    telefone: string;
    nome: string | null;
    email: string | null;
    status: string | null;
    statusAtendimento: string | null;
    iaAtiva: boolean;
    unreadCount: number;
    lastMessageAt: Date | null;
    createdAt: Date | null;
    fotoUrl: string | null;
    canal: string;
    labels: LeadLabel[];
    /** Respostas de e-mail não lidas — badge separado do WhatsApp. */
    emailUnreadCount: number;
    /** Estrela na lista. Compartilhado entre usuários, igual a `last_seen_at`. */
    favorito: boolean;
    /**
     * Já trocou e-mail alguma vez, em qualquer direção. Vem da RPC.
     *
     * **NÃO é o que alimenta a aba "E-mails"** — essa usa resposta recebida e
     * não lida (`emailUnreadCount`). Confundir os dois foi o bug de origem: um
     * lead entrava na aba por e-mail que nós mandamos, e nunca mais saía.
     */
    temEmail: boolean;
    /** Última mensagem, para a prévia. Só vem com `previa: true`. */
    ultimaMensagem: UltimaMensagem | null;
    /** Primeira mensagem do cliente depois da nossa última. Nulo = nada a responder. */
    esperandoDesde: Date | null;
    /** Nome da coluna do funil. */
    etapa: string | null;
};

/** Abas da barra de listas em Conversas. */
export type ListaAba = "todas" | "aguardando" | "nao_lidas" | "favoritos" | "emails";

/**
 * Contagens da barra de abas.
 *
 * Saem da MESMA consulta que traz a lista (janela sobre a CTE `base` da RPC),
 * calculadas depois de canal/busca/tags e **antes** do filtro de aba — é o que
 * mantém os quatro números estáveis ao trocar de aba, sem uma consulta por aba.
 *
 * Elas não refletem os filtros de Grupos e IA, que rodam no cliente sobre as
 * páginas já carregadas. Dívida conhecida e aceita; ver §8.9 da skill.
 */
export type ContagensAbas = {
    todas: number;
    /** Nulo = não deu para contar (migration pendente): a aba some em vez de mentir "0". */
    aguardando: number | null;
    naoLidas: number;
    favoritos: number;
    emails: number;
};

const CONTAGENS_ZERADAS: ContagensAbas = {
    todas: 0,
    aguardando: null,
    naoLidas: 0,
    favoritos: 0,
    emails: 0,
};

/** Detalhe completo do cliente selecionado */
export type ClienteDetail = {
    /** uuid da linha. É a FK de lead_labels e de contratos. */
    id: string;
    telefone: string;
    nome: string | null;
    status: string | null;
    cpf: string | null;
    cnpj: string | null;
    email: string | null;
    statusAtendimento: string | null;
    linkedin: string | null;
    facebook: string | null;
    instagram: string | null;
    iaAtiva: boolean;
    kanbanColumnId: string | null;
    kanbanPosition: number | null;
    lastSeenAt: Date | null;
    createdAt: Date | null;
    ultimoPasseio: string | null;
    /** O prazo que vale: o da ficha ou, sem um próprio, o geral de Modelos. */
    followupDias: number;
    followupHora: string;
    followupGeral: boolean;
    followupGeralDias: number;
    followupPulado: string;
    avaliacaoDias: number;
    followupAtivo: boolean;
    followupEnviado: boolean;
    followupEnviadoEm: string | null;
    posPasseioAtivo: boolean;
    posPasseioEnviado: boolean;
    posPasseioEnviadoEm: string | null;
    fotoUrl: string | null;
    endereco: string | null;
    canal: string;
    responsavel: string | null;
    segundoNumero: string | null;
    aniversariante: string | null;
    instituicao: string | null;
    instituicaoEndereco: string | null;
    instituicaoTelefone: string | null;
    instituicaoEmail: string | null;
    diretoraNome: string | null;
    diretoraNumero: string | null;
    diretoraEmail: string | null;
    diretoraCpf: string | null;
    coordenadoraNome: string | null;
    coordenadoraNumero: string | null;
    coordenadoraEmail: string | null;
    coordenadoraCpf: string | null;
    /** Datas de nascimento. O `*_enviado_em` é controle do cron e não sobe para a UI. */
    coordenadoraAniversario: string | null;
    diretoraAniversario: string | null;
    labels: LeadLabel[];
};

/** Mensagem individual do chat */
export type LeadMessage = {
    id: string;
    senderType: string;
    senderName: string | null;
    content: string;
    mediaType: "text" | "audio" | "image" | "document" | "video"
             | "sticker" | "location" | "contact" | null;
    createdAt: Date | null;
    createdBy?: string | null;
    zapiMessageId?: string | null;
    reactions?: Record<string, string[]>;
    pinned?: boolean;
    replyTo?: { content: string; senderName: string | null } | null;
    /**
     * Duração do áudio em segundos vinda do header do WhatsApp (gravada no
     * metadata pelos webhooks Evolution/Z-API). Permite ao AudioPlayer exibir
     * a duração correta antes do `<audio>` decodificar o stream — crítico pra
     * OGG/Opus, que chega com `duration = Infinity` na maioria dos browsers.
     */
    audioSeconds?: number;
    /** ISO da última edição (metadata.editedAt) — mostra o selo "editada". */
    editedAt?: string | null;
    _optimistic?: boolean;
    /** Upload em andamento, de 0 a 1. */
    _progresso?: number;
    /** Envio falhou — balão fica marcado com ⚠️ e clique reenvia. */
    _failed?: boolean;
};

// =============================================
// QUERIES
// =============================================

/**
 * Lista clientes da tabela Clientes _WhatsApp com paginação.
 * Ordenado por data da última mensagem DESC (fallback: created_at do lead),
 * para que o lead com atividade mais recente fique no topo — mesmo que o
 * cadastro seja antigo. A ordenação e paginação acontecem no banco via RPC
 * list_clientes_by_last_msg para não carregar leads inteiros no Node.
 */
export async function listClientes(params?: ParametrosLista): Promise<PaginaDaLista> {
    await requireAuth();
    const pagina = await buscarPagina(params);
    if (!params?.previa) return pagina;
    return { ...pagina, data: await comPrevias(pagina.data, canalDaConsulta(params.canal)) };
}

type ParametrosLista = {
    search?: string;
    page?: number;
    limit?: number;
    canal?: string;
    labelIds?: string[];
    aba?: ListaAba;
    /**
     * Traz última mensagem, espera, etapa e a contagem de "Aguardando". Pedido
     * à parte porque a Agenda chama esta função com 1000 leads só pelos nomes.
     */
    previa?: boolean;
};
type PaginaDaLista = {
    data: ClienteListItem[];
    total: number;
    contagens: ContagensAbas;
    /** A consulta falhou: a tela avisa, em vez de dizer que não há leads. */
    erro?: true;
};

/** Completa os cards com o que a RPC da lista não devolve. Falhou, a lista abre sem prévia. */
async function comPrevias(leads: ClienteListItem[], canal: string): Promise<ClienteListItem[]> {
    if (leads.length === 0) return leads;
    const { data, error } = await createServerSupabaseClient().rpc("previas_das_conversas", {
        p_canal: canal,
        p_telefones: leads.map((l) => l.telefone),
    });
    if (error) {
        console.error("[comPrevias]", error.code, error.message);
        return leads;
    }
    const porTelefone = new Map(
        ((data || []) as Array<{
            telefone: string;
            texto: string | null;
            tipo: string | null;
            remetente: string | null;
            remetente_nome: string | null;
            esperando_desde: string | null;
            etapa: string | null;
        }>).map((p) => [String(p.telefone), p]),
    );
    return leads.map((l) => {
        const p = porTelefone.get(l.telefone);
        if (!p) return l;
        return {
            ...l,
            ultimaMensagem: p.remetente
                ? { texto: p.texto ?? "", tipo: p.tipo, remetente: p.remetente, remetenteNome: p.remetente_nome }
                : null,
            esperandoDesde: p.esperando_desde ? new Date(p.esperando_desde) : null,
            etapa: p.etapa,
        };
    });
}

async function contarAguardando(
    supabase: ReturnType<typeof createServerSupabaseClient>,
    filtro: { p_canal: string; p_search: string | null; p_label_ids: string[] | null },
): Promise<number | null> {
    const { data, error } = await supabase.rpc("contar_aguardando", filtro);
    if (error) {
        console.error("[contarAguardando]", error.code, error.message);
        return null;
    }
    return Number(data ?? 0);
}

async function buscarPagina(params?: ParametrosLista): Promise<PaginaDaLista> {
    const supabase = createServerSupabaseClient();
    const search = params?.search?.trim();
    const page = params?.page ?? 1;
    const limit = params?.limit ?? 50;
    const offset = (page - 1) * limit;
    // Nunca nulo: sem cláusula de canal a RPC devolve os 424 leads de festas
    // junto. Era exatamente isso que o filtro "Todos" fazia, e ele saiu da tela.
    const canal = canalDaConsulta(params?.canal);
    const labelIds = params?.labelIds && params.labelIds.length > 0 ? params.labelIds : null;
    const aba: ListaAba = params?.aba ?? "todas";

    const argsBase = {
        p_canal: canal,
        p_search: search || null,
        p_offset: offset,
        p_limit: limit,
        p_label_ids: labelIds,
    };

    // As duas consultas não dependem uma da outra: saem juntas.
    const [respostaLista, aguardando] = await Promise.all([
        supabase.rpc("list_clientes_by_last_msg", { ...argsBase, p_aba: aba }),
        params?.previa
            ? contarAguardando(supabase, { p_canal: canal, p_search: search || null, p_label_ids: labelIds })
            : null,
    ]);
    let { data, error } = respostaLista;

    // PGRST202 = a RPC ainda não tem `p_aba` (migration das abas não aplicada).
    // Cai pra assinatura antiga em vez de deixar a lista inteira vazia — é a
    // mesma cascata de tolerância que o resto do projeto usa entre um deploy e
    // a migration correspondente.
    if (error?.code === "PGRST202") {
        console.warn("[listClientes] RPC sem p_aba — migration das abas ainda não aplicada.");
        ({ data, error } = await supabase.rpc("list_clientes_by_last_msg", argsBase));
    }

    if (error) {
        console.error("[listClientes] Erro RPC:", error.message);
        return { data: [], total: 0, contagens: CONTAGENS_ZERADAS, erro: true };
    }

    const rows = (data || []) as Array<{
        telefone: string | number;
        nome: string | null;
        email: string | null;
        status: string | null;
        status_atendimento: string | null;
        ia_ativa: boolean | null;
        last_seen_at: string | null;
        created_at: string | null;
        foto_url: string | null;
        canal: string | null;
        last_message_at: string | null;
        unread_count: number | string | null;
        total_count: number | string | null;
        labels: Array<{ id: string; name: string; color: string }> | null;
        // Ausentes enquanto a migration das abas não estiver aplicada.
        favorito?: boolean | null;
        tem_email?: boolean | null;
        count_nao_lidas?: number | string | null;
        count_favoritos?: number | string | null;
        count_emails?: number | string | null;
    }>;

    let total = rows.length > 0 ? Number(rows[0].total_count || 0) : 0;

    // Vêm iguais em toda linha (janela sobre a base), então a primeira basta.
    let primeira = rows[0];

    // ABA VAZIA: as contagens viajam NAS LINHAS (window functions), então uma
    // aba sem resultado não devolve linha nenhuma — e os quatro números somem
    // justamente quando são mais necessários. Abrir "Favoritos" com zero
    // favoritos apagava também o "57" de Não lidas, ou seja, escondia a
    // informação que faria a pessoa sair de uma tela vazia.
    //
    // Os números descrevem a BASE (canal + busca + tags), não a aba — logo não
    // dependem do que a aba devolveu, e recontá-los é legítimo. Uma segunda
    // consulta com `p_aba => 'todas'` e limite 1 traz a linha que os carrega.
    //
    // Só neste caso, e só com uma linha: no caminho normal não há consulta
    // extra. Resolver no cliente (guardar o número anterior) foi descartado —
    // manteria na tela uma contagem velha depois de mudar a busca, que é
    // exatamente o defeito que o `carregando` da barra já evita.
    if (rows.length === 0 && aba !== "todas") {
        const { data: dadosBase, error: erroBase } = await supabase.rpc(
            "list_clientes_by_last_msg",
            { ...argsBase, p_offset: 0, p_limit: 1, p_aba: "todas" },
        );
        if (erroBase) {
            // Não derruba a lista: a aba vazia continua vazia, só sem os
            // números. Pior que contagem ausente seria a tela inteira falhar.
            console.error("[listClientes] recontagem da aba vazia falhou:", erroBase.message);
        } else {
            const linhasBase = (dadosBase || []) as typeof rows;
            primeira = linhasBase[0];
            total = linhasBase.length > 0 ? Number(linhasBase[0].total_count || 0) : 0;
        }
    }

    type LinhaRpc = (typeof rows)[number];

    const naoLidas = await naoLidasPorLead();
    const chave = (telefone: string, canal: string) => `${telefone}|${canal}`;

    /**
     * "E-mails" é CAIXA DE ENTRADA, não histórico.
     *
     * A primeira versão usava `tem_email` da RPC, que é "já trocou e-mail algum
     * dia, em qualquer direção" — então um lead entrava na aba por causa de uma
     * mensagem que NÓS mandamos, e ficava lá para sempre. Na tela isso lia como
     * "chegou e-mail deste lead", que é falso.
     *
     * Agora a aba é exatamente o conjunto de leads com **resposta recebida e não
     * lida**: aparece quando chega, sai quando é lida. Mesma regra do selo verde
     * no card e do "Não lidas" do WhatsApp ao lado — três lugares, uma definição.
     *
     * Vem de `naoLidasPorLead()` e não da RPC de propósito: a RPC não conhece
     * `email_replies.lida`, e ensiná-la exigiria migration nova para reproduzir
     * uma contagem que este processo já tem em mãos.
     */
    const comEmailChegando = [...naoLidas.keys()].filter(
        (k) => !canal || k.split("|")[1] === canal,
    );

    const contagens: ContagensAbas = {
        todas: total,
        aguardando,
        naoLidas: Number(primeira?.count_nao_lidas || 0),
        favoritos: Number(primeira?.count_favoritos || 0),
        emails: comEmailChegando.length,
    };

    const mapear = (r: LinhaRpc): ClienteListItem => {
        const telefone = String(r.telefone);
        const canalLead = r.canal || "alegrando";
        return {
            telefone,
            nome: r.nome,
            email: r.email,
            status: r.status,
            statusAtendimento: r.status_atendimento,
            iaAtiva: r.ia_ativa ?? true,
            unreadCount: Number(r.unread_count || 0),
            lastMessageAt: r.last_message_at ? new Date(r.last_message_at) : null,
            createdAt: r.created_at ? new Date(r.created_at) : null,
            fotoUrl: r.foto_url || null,
            canal: canalLead,
            labels: (r.labels || []).map(l => ({
                id: l.id,
                name: l.name,
                color: l.color as LabelColor,
            })),
            emailUnreadCount: naoLidas.get(chave(telefone, canalLead))?.count ?? 0,
            favorito: r.favorito === true,
            temEmail: r.tem_email === true,
            ultimaMensagem: null,
            esperandoDesde: null,
            etapa: null,
        };
    };

    // A aba E-mails não sai da RPC: ela É o conjunto acima, buscado inteiro de
    // uma vez. Cabe numa página porque é limitado pelo que ainda não foi lido —
    // hoje 1 lead, e por construção some conforme a equipe responde. Por isso
    // devolve `total` igual ao que trouxe: não há segunda página para pedir.
    if (aba === "emails") {
        const leads = await icarLeadsComEmail({
            supabase,
            naoLidas,
            canal,
            jaNaPagina: new Set<string>(),
            mapear,
            limite: comEmailChegando.length,
        });
        // Mais recente primeiro: a resposta que chegou agora é a que interessa.
        leads.sort((a, b) => {
            const ra = naoLidas.get(chave(a.telefone, a.canal))?.lastReplyAt ?? "";
            const rb = naoLidas.get(chave(b.telefone, b.canal))?.lastReplyAt ?? "";
            return rb.localeCompare(ra);
        });
        return { data: leads, total: leads.length, contagens };
    }

    const mapped = rows.map(mapear);

    // Sem resposta pendente, ou com o usuário filtrando de propósito, a lista
    // fica exatamente como sempre foi. Aba diferente de "todas" também conta
    // como filtro: içar um lead que a aba exclui contradiria a própria aba.
    const podeIcar =
        naoLidas.size > 0 && page === 1 && !search && !labelIds && aba === "todas";
    if (!podeIcar) return { data: mapped, total, contagens };

    const icados = await icarLeadsComEmail({
        supabase,
        naoLidas,
        canal,
        jaNaPagina: new Set(mapped.map((c) => chave(c.telefone, c.canal))),
        mapear,
    });

    if (icados.length === 0) return { data: mapped, total, contagens };

    // Quem respondeu por e-mail vai pro topo, do mais recente pro mais antigo.
    icados.sort((a, b) => {
        const ra = naoLidas.get(chave(a.telefone, a.canal))?.lastReplyAt ?? "";
        const rb = naoLidas.get(chave(b.telefone, b.canal))?.lastReplyAt ?? "";
        return rb.localeCompare(ra);
    });

    const içadosChaves = new Set(icados.map((c) => chave(c.telefone, c.canal)));
    return {
        data: [...icados, ...mapped.filter((c) => !içadosChaves.has(chave(c.telefone, c.canal)))],
        total,
        contagens,
    };
}

/**
 * Liga/desliga a estrela de um lead.
 *
 * Vai por telefone + canal porque a RPC da lista não devolve `id` — e a tela
 * inteira é chaveada assim. Devolve o estado gravado para o cliente reconciliar
 * caso o palpite otimista tenha errado.
 */
export async function toggleFavorito(
    telefone: string,
    canal: string,
    favorito: boolean,
): Promise<{ ok: true; favorito: boolean } | { ok: false; error: string }> {
    await requireAuth();
    const supabase = createServerSupabaseClient();

    const { data, error } = await supabase
        .from("Clientes _WhatsApp")
        .update({ favorito })
        .eq("telefone", telefone)
        .eq("canal", canal)
        .select("favorito");

    if (error) {
        console.error("[toggleFavorito]", error.message);
        return { ok: false, error: "Não foi possível salvar o favorito." };
    }
    if (!data || data.length === 0) {
        return { ok: false, error: "Lead não encontrado." };
    }
    return { ok: true, favorito: data[0].favorito === true };
}

/** Teto de leads içados por resposta de e-mail numa página. */
const MAX_ICADOS = 10;

/** Respostas de e-mail não lidas, indexadas por telefone|canal. */
async function naoLidasPorLead(): Promise<
    Map<string, { count: number; lastReplyAt: string }>
> {
    try {
        const linhas = await listLeadsWithUnreadEmail();
        return new Map(
            linhas.map((l) => [
                `${l.telefone}|${l.canal}`,
                { count: l.count, lastReplyAt: l.lastReplyAt },
            ]),
        );
    } catch (err) {
        // A lista de conversas é o coração do CRM: se o e-mail falhar, ela
        // continua abrindo sem o badge.
        console.error("[naoLidasPorLead]", err);
        return new Map();
    }
}

/**
 * Leads com resposta de e-mail não lida que NÃO vieram na página atual.
 *
 * Busca cada um pela própria RPC, e não por uma consulta paralela, pra que
 * tag, contador de WhatsApp e data da última mensagem venham calculados
 * exatamente do mesmo jeito — replicar isso aqui seria duas verdades sobre a
 * mesma linha.
 */
async function icarLeadsComEmail<T>({
    supabase,
    naoLidas,
    canal,
    jaNaPagina,
    mapear,
    limite,
}: {
    supabase: ReturnType<typeof createServerSupabaseClient>;
    naoLidas: Map<string, { count: number; lastReplyAt: string }>;
    canal: string | null;
    jaNaPagina: Set<string>;
    mapear: (linha: T) => ClienteListItem;
    /**
     * Teto de leads buscados. O padrão existe para o içamento na aba "Todas",
     * onde muitos leads içados empurrariam a lista normal para fora da tela. A
     * aba "E-mails" passa o número exato, porque ali o conjunto não é um
     * destaque no topo — é a lista inteira.
     */
    limite?: number;
}): Promise<ClienteListItem[]> {
    const faltantes = [...naoLidas.entries()]
        .filter(([k]) => !jaNaPagina.has(k))
        .sort((a, b) => b[1].lastReplyAt.localeCompare(a[1].lastReplyAt))
        .slice(0, limite ?? MAX_ICADOS);

    if (faltantes.length === 0) return [];

    const buscas = await Promise.all(
        faltantes.map(async ([k]) => {
            const [telefone, canalLead] = k.split("|");
            if (canal && canalLead !== canal) return null;

            const { data, error } = await supabase.rpc("list_clientes_by_last_msg", {
                p_canal: canalLead,
                p_search: telefone,
                p_offset: 0,
                p_limit: 5,
                p_label_ids: null,
            });
            if (error) {
                console.error("[icarLeadsComEmail]", error.message);
                return null;
            }
            // p_search é ILIKE '%...%': pode trazer vizinho, então confere o
            // telefone exato antes de aceitar.
            const linha = ((data || []) as T[]).find(
                (r) => String((r as { telefone: unknown }).telefone) === telefone,
            );
            return linha ? mapear(linha) : null;
        }),
    );

    return buscas.filter((c): c is ClienteListItem => c !== null);
}

/**
 * Lista participantes únicos de um grupo (apenas para telefones com sufixo
 * -group). Agrega por sender_name distinto + participantPhone do metadata,
 * com contagem de mensagens. Mensagens sem sender_name caem em "Desconhecido".
 */
export async function getGroupParticipants(telefone: string): Promise<{
    name: string | null;
    participantPhone: string | null;
    messageCount: number;
}[]> {
    await requireAuth();
    const supabase = createServerSupabaseClient();

    // Grupos só existem no canal alegrando (Z-API)
    const { data, error } = await supabase
        .from("messages")
        .select("sender_name, sender_type, metadata")
        .eq("telefone", telefone)
        .eq("canal", "alegrando")
        .eq("sender_type", "cliente");

    if (error) {
        console.error("[getGroupParticipants]", error.message);
        throw new Error("Não deu para carregar os participantes.");
    }

    const map = new Map<string, { name: string | null; participantPhone: string | null; count: number }>();
    for (const m of data) {
        const meta = (m.metadata ?? {}) as Record<string, unknown>;
        const participantPhone = (meta.participantPhone as string | null) ?? null;
        const name = m.sender_name || null;
        // Agrupar por telefone quando disponível; sem telefone e sem nome, todos
        // os "anônimos" caem num único bucket "__unknown__".
        const key = participantPhone || name || "__unknown__";
        const cur = map.get(key);
        if (cur) {
            cur.count += 1;
            if (!cur.participantPhone && participantPhone) cur.participantPhone = participantPhone;
            if (!cur.name && name) cur.name = name;
        } else {
            map.set(key, { name, participantPhone, count: 1 });
        }
    }

    return Array.from(map.values())
        .map((v) => ({ name: v.name, participantPhone: v.participantPhone, messageCount: v.count }))
        .sort((a, b) => b.messageCount - a.messageCount);
}

/**
 * Marca as mensagens de um cliente como lidas (atualiza lastSeenAt).
 */
export async function markAsRead(telefone: string, canal: string = "alegrando"): Promise<void> {
    await requireAuth();
    const supabase = createServerSupabaseClient();
    const { error } = await supabase
        .from("Clientes _WhatsApp")
        .update({ last_seen_at: new Date().toISOString() })
        .eq("telefone", telefone)
        .eq("canal", canal);
    // Quem chama já trata: sem lançar, a tela zerava o contador e o banco não.
    if (error) throw new Error(error.message);
}

/**
 * Busca um cliente pelo telefone (por canal — mesmo número pode existir em ambos).
 */
export async function getClienteByTelefone(
    telefone: string,
    canal: string = "alegrando"
): Promise<ClienteDetail | null> {
    await requireAuth();
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
        .from("Clientes _WhatsApp")
        .select("*")
        .eq("telefone", telefone)
        .eq("canal", canal)
        .maybeSingle();

    if (error || !data) return null;

    // Labels: usa o id do cliente como FK em lead_labels
    const [{ data: labelsRows }, regras] = await Promise.all([
        supabase.from("lead_labels").select("labels:label_id(id, name, color)").eq("lead_id", data.id),
        automaticasParaMostrar(),
    ]);

    const labels: LeadLabel[] = (labelsRows || [])
        .map((r) => {
            // O Supabase JS retorna a relação como objeto único ou array dependendo
            // da config; normaliza pra unwrappear.
            const lr = r as { labels: { id: string; name: string; color: string } | Array<{ id: string; name: string; color: string }> | null };
            const obj = Array.isArray(lr.labels) ? lr.labels[0] : lr.labels;
            if (!obj) return null;
            return { id: obj.id, name: obj.name, color: obj.color as LabelColor };
        })
        .filter((l): l is LeadLabel => l !== null);

    return {
        id: String(data.id),
        telefone: String(data.telefone),
        nome: data.nome,
        status: data.status,
        cpf: data.cpf,
        cnpj: data.cnpj || null,
        email: data.email,
        statusAtendimento: data.status_atendimento,
        linkedin: data.linkedin,
        facebook: data.facebook,
        instagram: data.instagram,
        iaAtiva: data.ia_ativa ?? true,
        kanbanColumnId: data.kanban_column_id,
        kanbanPosition: data.kanban_position,
        lastSeenAt: data.last_seen_at ? new Date(data.last_seen_at) : null,
        createdAt: data.created_at ? new Date(data.created_at) : null,
        ultimoPasseio: data.ultimo_passeio || null,
        ...regraDaFicha(data, regras),
        followupAtivo: data.followup_ativo ?? false,
        followupEnviado: data.followup_enviado ?? false,
        followupEnviadoEm: data.followup_enviado_em || null,
        posPasseioAtivo: data.pos_passeio_ativo ?? false,
        posPasseioEnviado: data.pos_passeio_enviado ?? false,
        posPasseioEnviadoEm: data.pos_passeio_enviado_em || null,
        fotoUrl: data.foto_url || null,
        endereco: data.endereco || null,
        canal: (data.canal as string) || "alegrando",
        responsavel: data.responsavel || null,
        segundoNumero: data.segundo_numero || null,
        aniversariante: data.aniversariante || null,
        instituicao: data.instituicao || null,
        instituicaoEndereco: data.instituicao_endereco || null,
        instituicaoTelefone: data.instituicao_telefone || null,
        instituicaoEmail: data.instituicao_email || null,
        diretoraNome: data.diretora_nome || null,
        diretoraNumero: data.diretora_numero || null,
        diretoraEmail: data.diretora_email || null,
        diretoraCpf: data.diretora_cpf || null,
        coordenadoraNome: data.coordenadora_nome || null,
        coordenadoraNumero: data.coordenadora_numero || null,
        coordenadoraEmail: data.coordenadora_email || null,
        coordenadoraCpf: data.coordenadora_cpf || null,
        coordenadoraAniversario: data.coordenadora_aniversario || null,
        diretoraAniversario: data.diretora_aniversario || null,
        labels,
    };
}

/**
 * Atualiza ia_ativa do cliente. IA só faz sentido no canal alegrando.
 */
export async function toggleIaAtiva(telefone: string, iaAtiva: boolean, canal: string = "alegrando") {
    await requireAuth();
    const supabase = createServerSupabaseClient();
    const { error } = await supabase
        .from("Clientes _WhatsApp")
        .update({ ia_ativa: iaAtiva })
        .eq("telefone", telefone)
        .eq("canal", canal);
    // Sem lançar, a tela dizia "conversa assumida" com a Jade ainda respondendo.
    if (error) throw new Error(error.message);

    return { success: true, iaAtiva };
}

/**
 * Atualiza dados do cliente. O parâmetro `canal` segrega o registro porque um
 * mesmo telefone pode existir nos dois canais (alegrando + festas) — sem ele o
 * update vazaria entre canais ou (no default antigo, hardcoded em "alegrando")
 * silenciosamente atualizaria zero linhas para contatos festas.
 */
export async function updateCliente(
    telefone: string,
    data: {
        nome?: string | null;
        status?: string | null;
        cpf?: string | null;
        cnpj?: string | null;
        email?: string | null;
        statusAtendimento?: string | null;
        linkedin?: string | null;
        facebook?: string | null;
        instagram?: string | null;
        kanbanColumnId?: string | null;
        kanbanPosition?: number;
        ultimoPasseio?: string | null;
        followupDias?: number;
        followupHora?: string;
        followupAtivo?: boolean;
        followupEnviado?: boolean;
        posPasseioAtivo?: boolean;
        posPasseioEnviado?: boolean;
        endereco?: string | null;
        responsavel?: string | null;
        segundoNumero?: string | null;
        aniversariante?: string | null;
        instituicao?: string | null;
        instituicaoEndereco?: string | null;
        instituicaoTelefone?: string | null;
        instituicaoEmail?: string | null;
        diretoraNome?: string | null;
        diretoraNumero?: string | null;
        diretoraEmail?: string | null;
        diretoraCpf?: string | null;
        coordenadoraNome?: string | null;
        coordenadoraNumero?: string | null;
        coordenadoraEmail?: string | null;
        coordenadoraCpf?: string | null;
        coordenadoraAniversario?: string | null;
        diretoraAniversario?: string | null;
    },
    canal: string = "alegrando"
) {
    const userId = await requireAuth();
    const parsed = updateClienteSchema.parse(data);
    const supabase = createServerSupabaseClient();

    const updateData: Record<string, unknown> = { updated_by: userId };
    if (parsed.nome !== undefined) updateData.nome = parsed.nome;
    if (parsed.status !== undefined) updateData.status = parsed.status;
    if (parsed.cpf !== undefined) updateData.cpf = parsed.cpf;
    if (parsed.cnpj !== undefined) updateData.cnpj = parsed.cnpj;
    if (parsed.email !== undefined) updateData.email = parsed.email;
    if (parsed.statusAtendimento !== undefined) updateData.status_atendimento = parsed.statusAtendimento;
    if (parsed.linkedin !== undefined) updateData.linkedin = parsed.linkedin;
    if (parsed.facebook !== undefined) updateData.facebook = parsed.facebook;
    if (parsed.instagram !== undefined) updateData.instagram = parsed.instagram;
    if (parsed.kanbanColumnId !== undefined) updateData.kanban_column_id = parsed.kanbanColumnId;
    if (parsed.kanbanPosition !== undefined) updateData.kanban_position = parsed.kanbanPosition;
    if (parsed.ultimoPasseio !== undefined) updateData.ultimo_passeio = parsed.ultimoPasseio;
    if (parsed.followupDias !== undefined) updateData.followup_dias = parsed.followupDias;
    if (parsed.followupHora !== undefined) updateData.followup_hora = horaEscolhida(parsed.followupHora);
    if (parsed.followupAtivo !== undefined) {
        updateData.followup_ativo = parsed.followupAtivo;
        // ao desativar follow-up, reseta o flag e o timestamp de enviado
        if (parsed.followupAtivo === false) {
            updateData.followup_enviado = false;
            updateData.followup_enviado_em = null;
        }
    }
    if (parsed.followupEnviado !== undefined) updateData.followup_enviado = parsed.followupEnviado;

    if (parsed.posPasseioAtivo !== undefined) {
        updateData.pos_passeio_ativo = parsed.posPasseioAtivo;
        if (parsed.posPasseioAtivo === false) {
            updateData.pos_passeio_enviado = false;
            updateData.pos_passeio_enviado_em = null;
        }
    }
    if (parsed.posPasseioEnviado !== undefined) updateData.pos_passeio_enviado = parsed.posPasseioEnviado;
    if (parsed.endereco !== undefined) updateData.endereco = parsed.endereco;
    if (parsed.responsavel !== undefined) updateData.responsavel = parsed.responsavel;
    if (parsed.segundoNumero !== undefined) updateData.segundo_numero = parsed.segundoNumero;
    if (parsed.aniversariante !== undefined) updateData.aniversariante = parsed.aniversariante;
    if (parsed.instituicao !== undefined) updateData.instituicao = parsed.instituicao;
    if (parsed.instituicaoEndereco !== undefined) updateData.instituicao_endereco = parsed.instituicaoEndereco;
    if (parsed.instituicaoTelefone !== undefined) updateData.instituicao_telefone = parsed.instituicaoTelefone;
    if (parsed.instituicaoEmail !== undefined) updateData.instituicao_email = parsed.instituicaoEmail;
    if (parsed.diretoraNome !== undefined) updateData.diretora_nome = parsed.diretoraNome;
    if (parsed.diretoraNumero !== undefined) updateData.diretora_numero = parsed.diretoraNumero;
    if (parsed.diretoraEmail !== undefined) updateData.diretora_email = parsed.diretoraEmail;
    if (parsed.diretoraCpf !== undefined) updateData.diretora_cpf = parsed.diretoraCpf;
    if (parsed.coordenadoraNome !== undefined) updateData.coordenadora_nome = parsed.coordenadoraNome;
    if (parsed.coordenadoraNumero !== undefined) updateData.coordenadora_numero = parsed.coordenadoraNumero;
    if (parsed.coordenadoraEmail !== undefined) updateData.coordenadora_email = parsed.coordenadoraEmail;
    if (parsed.coordenadoraCpf !== undefined) updateData.coordenadora_cpf = parsed.coordenadoraCpf;
    if (parsed.coordenadoraAniversario !== undefined) updateData.coordenadora_aniversario = parsed.coordenadoraAniversario;
    if (parsed.diretoraAniversario !== undefined) updateData.diretora_aniversario = parsed.diretoraAniversario;

    const { error } = await supabase
        .from("Clientes _WhatsApp")
        .update(updateData)
        .eq("telefone", telefone)
        .eq("canal", canal);
    // Quem chama já trata: sem lançar, a ficha dizia "salvo" e o banco não tinha gravado.
    if (error) {
        console.error("[updateCliente]", error.message);
        throw new Error("O banco não gravou a mudança.");
    }

    return { success: true };
}

/** O cliente já recebeu; reenviar por causa do registro mandaria duas vezes. */
const ENVIADA_SEM_REGISTRO = "A mensagem saiu, mas o CRM não conseguiu registrar. Não envie de novo.";

/** O texto que o follow-up manual manda agora, sem mandar. */
export async function previaFollowup(telefone: string): Promise<{ ok: true; tipo: "avaliacao" | "followup"; telefone: string; mensagem: string } | { ok: false; error: string }> {
    await requireAuth();
    const { data: lead, error } = await createServerSupabaseClient()
        .from("Clientes _WhatsApp")
        .select("telefone, nome, ultimo_passeio")
        .eq("telefone", telefone)
        .eq("canal", "alegrando")
        .maybeSingle();

    if (error || !lead) return { ok: false, error: "Lead não encontrado" };
    if (!lead.ultimo_passeio) return { ok: false, error: "Lead sem data de último passeio" };

    // Dia de hoje em São Paulo: com setHours no fuso do processo, na Vercel
    // (UTC) um clique depois das 21h de Brasília já contava o dia seguinte.
    const { regras } = await automaticasParaMostrar(), tipo = diasDesdeOPasseio(lead.ultimo_passeio, new Date()) <= regras.avaliacao.dias ? "avaliacao" : "followup";
    const template = await lerSetting(tipo === "avaliacao" ? "avaliacao_mensagem" : "followup_mensagem");
    const link_google = process.env.GOOGLE_REVIEW_LINK || "https://g.page/alegrando";
    return { ok: true, tipo, telefone: String(lead.telefone), mensagem: textoParaEscola(template, lead.nome, link_google) };
}

/**
 * Envia follow-up manual para um lead específico (canal alegrando — Festas não tem follow-up).
 */
export async function sendManualFollowup(telefone: string): Promise<{ success: boolean; type: string; error?: string; aviso?: string }> {
    const previa = await previaFollowup(telefone);
    if (!previa.ok) return { success: false, type: "none", error: previa.error };
    const { tipo, mensagem, telefone: tel } = previa;

    const supabase = createServerSupabaseClient();
    const { sendWhatsAppMessage } = await import("@/lib/whatsapp/sender");
    const result = await sendWhatsAppMessage(tel, mensagem);

    if (!result.success) {
        return { success: false, type: tipo, error: result.error };
    }

    const { error: erroMensagem } = await supabase.from("messages").insert({
        telefone: tel,
        canal: "alegrando",
        // 'equipe', como o resto: a trava de 23h do cron não enxerga 'humano'.
        sender_type: "equipe",
        sender_name: "Alegrando",
        content: mensagem,
    });

    // Só o follow-up conta como follow-up enviado. O pedido de avaliação (até um
    // dia depois do passeio) marcava também, e aí o follow-up de 45 dias nunca saía.
    const { error: erroMarca } = tipo === "followup"
        ? await supabase
            .from("Clientes _WhatsApp")
            .update({
                followup_enviado: true,
                followup_enviado_em: new Date().toISOString(),
            })
            .eq("telefone", telefone)
            .eq("canal", "alegrando")
        : { error: null };

    if (erroMensagem || erroMarca) {
        console.error("[sendManualFollowup]", erroMensagem?.message, erroMarca?.message);
        return { success: true, type: tipo, aviso: ENVIADA_SEM_REGISTRO };
    }

    return { success: true, type: tipo };
}

// =============================================
// HISTÓRICO DE PASSEIOS
// =============================================

export type PasseioHistorico = {
    id: string;
    telefone: string;
    destino: string;
    dataPaseio: string;
    createdAt: string;
};

/**
 * Lista passeios do histórico de um lead.
 */
export async function getPasseiosHistorico(telefone: string): Promise<PasseioHistorico[]> {
    await requireAuth();
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
        .from("passeios_historico")
        .select("*")
        .eq("telefone", telefone)
        .order("data_passeio", { ascending: false });

    if (error || !data) return [];

    return data.map(p => ({
        id: p.id,
        telefone: String(p.telefone),
        destino: p.destino,
        dataPaseio: p.data_passeio,
        createdAt: p.created_at,
    }));
}

/**
 * Adiciona um passeio ao histórico e atualiza ultimo_passeio se for o mais recente.
 */
export async function addPasseioHistorico(
    telefone: string,
    destino: string,
    dataPaseio: string
): Promise<PasseioHistorico | null> {
    await requireAuth();
    const supabase = createServerSupabaseClient();

    // 1. Inserir no histórico
    const { data, error } = await supabase
        .from("passeios_historico")
        .insert({ telefone, destino, data_passeio: dataPaseio })
        .select("*")
        .single();

    if (error || !data) return null;

    // 2. Verificar se é o mais recente e atualizar ultimo_passeio
    const { data: maisRecente } = await supabase
        .from("passeios_historico")
        .select("data_passeio")
        .eq("telefone", telefone)
        .order("data_passeio", { ascending: false })
        .limit(1)
        .single();

    if (maisRecente) {
        const { error: erroData } = await supabase
            .from("Clientes _WhatsApp")
            .update({ ultimo_passeio: maisRecente.data_passeio })
            .eq("telefone", telefone);
        if (erroData) console.error("[addPasseioHistorico] ultimo_passeio não atualizou:", erroData.message);
    }

    return {
        id: data.id,
        telefone: String(data.telefone),
        destino: data.destino,
        dataPaseio: data.data_passeio,
        createdAt: data.created_at,
    };
}

/**
 * Remove um passeio do histórico e recalcula ultimo_passeio.
 */
export async function deletePasseioHistorico(id: string, telefone: string): Promise<{ success: boolean; ultimoPasseio?: string | null }> {
    await requireAuth();
    const supabase = createServerSupabaseClient();

    const { error } = await supabase.from("passeios_historico")
        .delete()
        .eq("id", id)
        .eq("telefone", telefone);
    if (error) {
        console.error("[deletePasseioHistorico]", error.message);
        return { success: false };
    }

    // Recalcular ultimo_passeio
    const { data: maisRecente, error: erroLeitura } = await supabase
        .from("passeios_historico")
        .select("data_passeio")
        .eq("telefone", telefone)
        .order("data_passeio", { ascending: false })
        .limit(1)
        .maybeSingle();
    // Com a leitura falhando, `maisRecente` é null e apagaria a data certa.
    if (erroLeitura) {
        console.error("[deletePasseioHistorico] releitura:", erroLeitura.message);
        return { success: true };
    }

    const ultimoPasseio: string | null = maisRecente?.data_passeio || null;
    const { error: erroData } = await supabase
        .from("Clientes _WhatsApp")
        .update({ ultimo_passeio: ultimoPasseio })
        .eq("telefone", telefone);
    if (erroData) {
        console.error("[deletePasseioHistorico] ultimo_passeio não atualizou:", erroData.message);
        return { success: true };
    }

    return { success: true, ultimoPasseio };
}

/** O texto do pós-passeio com este link, sem mandar. */
export async function previaPosPasseio(telefone: string, link: string): Promise<{ ok: true; telefone: string; mensagem: string } | { ok: false; error: string }> {
    await requireAuth();
    const { data: lead, error } = await createServerSupabaseClient()
        .from("Clientes _WhatsApp")
        .select("telefone, nome")
        .eq("telefone", telefone)
        // Mesmo telefone nos dois canais devolve duas linhas, e aí nenhum envio saía.
        .eq("canal", "alegrando")
        .maybeSingle();

    if (error || !lead) return { ok: false, error: "Cliente não encontrado" };
    // lerSetting nunca devolve null: cai no default de settings_helper.
    const mensagem = textoDasFotos(await lerSetting("pos_passeio_mensagem"), lead.nome ?? "", link);
    if (mensagem === null) return { ok: false, error: "Lead sem nome: preencha o nome antes de enviar o pós-passeio." };
    return { ok: true, telefone: String(lead.telefone), mensagem };
}

/**
 * Envia mensagem manual de pós-passeio com link para as fotos e atualiza o flag.
 */
export async function sendPosPasseio(
    telefone: string,
    link: string
): Promise<{ success: boolean; error?: string; aviso?: string }> {
    const previa = await previaPosPasseio(telefone, link);
    if (!previa.ok) return { success: false, error: previa.error };
    const { telefone: tel, mensagem } = previa;

    const supabase = createServerSupabaseClient();
    const { sendWhatsAppMessage } = await import("@/lib/whatsapp/sender");

    const result = await sendWhatsAppMessage(tel, mensagem);

    if (result.success) {
        const { error: erroMensagem } = await supabase.from("messages").insert({
            telefone: tel,
            canal: "alegrando",
            sender_type: "equipe", // idem: 'humano' some da trava de 23h
            sender_name: "Alegrando",
            content: mensagem,
        });

        const { error: erroMarca } = await supabase
            .from("Clientes _WhatsApp")
            .update({
                pos_passeio_enviado: true,
                pos_passeio_enviado_em: new Date().toISOString(),
            })
            .eq("telefone", tel)
            .eq("canal", "alegrando");

        if (erroMensagem || erroMarca) {
            console.error("[sendPosPasseio]", erroMensagem?.message, erroMarca?.message);
            return { success: true, aviso: ENVIADA_SEM_REGISTRO };
        }
        return { success: true };
    }

    return { success: false, error: result.error || "Erro ao enviar via WhatsApp" };
}

/**
 * Cria um novo lead na tabela Clientes_WhatsApp.
 */
export async function createCliente(data: {
    telefone: string;
    nome: string | null;
    fotoUrl?: string | null;
    canal?: string;
    responsavel?: string | null;
    aniversariante?: string | null;
}): Promise<{ success: true; telefone: string } | { success: false; error: string; existente?: string }> {
    await requireAuth();

    const parsed = createClienteSchema.parse({
        telefone: data.telefone,
        nome: data.nome,
        fotoUrl: data.fotoUrl ?? null,
        canal: data.canal,
        responsavel: data.responsavel ?? null,
        aniversariante: data.aniversariante ?? null,
    });

    const telefoneCompleto = normalizeTelefoneBR(parsed.telefone);
    const telefoneCurto = telefoneCompleto.slice(2);

    const supabase = createServerSupabaseClient();

    const canalLead = parsed.canal || "alegrando";

    // Mesmo número pode existir em canais diferentes — checa apenas no canal alvo
    const { data: existing } = await supabase
        .from("Clientes _WhatsApp")
        .select("telefone")
        .or(`telefone.eq.${telefoneCompleto},telefone.eq.${telefoneCurto}`)
        .eq("canal", canalLead)
        // Com as duas formas gravadas, `maybeSingle` sozinho dá erro e o lead
        // seria criado pela terceira vez.
        .limit(1)
        .maybeSingle();

    // Devolve em vez de lançar: em produção o Next troca o texto do erro por um
    // genérico, e a equipe nunca lia que o contato já existia.
    if (existing) {
        return { success: false, error: "Já existe uma conversa com este telefone.", existente: String(existing.telefone) };
    }

    const { data: primeiraColuna } = await supabase
        .from("kanban_columns")
        .select("id")
        .eq("canal", canalLead)
        .order("position", { ascending: true })
        .limit(1)
        .maybeSingle();

    const { error } = await supabase.from("Clientes _WhatsApp").insert({
        telefone: telefoneCompleto,
        nome: parsed.nome || null,
        ia_ativa: canalLead === "festas" ? false : true,
        status_atendimento: "novo",
        foto_url: parsed.fotoUrl || null,
        kanban_column_id: primeiraColuna?.id || null,
        canal: canalLead,
        aniversariante: parsed.aniversariante || null,
        ...(parsed.responsavel ? { responsavel: parsed.responsavel } : {}),
    });

    if (error) {
        console.error("[createCliente]", error.message);
        return { success: false, error: "O banco não gravou o contato. Tente de novo." };
    }
    return { success: true, telefone: telefoneCompleto };
}

export async function deleteCliente(
    telefone: string,
    canal: string = "alegrando"
): Promise<{ success: boolean; error?: string }> {
    await requireAuth();
    const supabase = createServerSupabaseClient();

    // O Supabase devolve o erro, não lança: sem conferir cada passo, a tela dizia
    // "excluído" com o lead ainda no banco. O lead é o último: se algo antes
    // falhar, ele continua na lista e dá para tentar de novo.
    const { count, error: erroContagem } = await supabase
        .from("Clientes _WhatsApp")
        .select("telefone", { count: "exact", head: true })
        .eq("telefone", telefone);
    if (erroContagem) return falhou("deleteCliente", erroContagem.message, "Não deu para excluir agora. Nada foi apagado.");

    // Tasks/historico não são por canal — só deleta se for o último registro do telefone
    const passos = [
        ...((count ?? 0) <= 1
            ? [
                () => supabase.from("lead_tasks").delete().eq("telefone", telefone),
                () => supabase.from("passeios_historico").delete().eq("telefone", telefone),
            ]
            : []),
        () => supabase.from("messages").delete().eq("telefone", telefone).eq("canal", canal),
        () => supabase.from("Clientes _WhatsApp").delete().eq("telefone", telefone).eq("canal", canal),
    ];
    for (const passo of passos) {
        const { error } = await passo();
        if (error) return falhou("deleteCliente", error.message, "Não deu para excluir por completo. O lead continua na lista: tente de novo.");
    }
    return { success: true };
}

export async function clearClienteMessages(
    telefone: string,
    canal: string = "alegrando"
): Promise<{ success: boolean; error?: string }> {
    await requireAuth();
    const supabase = createServerSupabaseClient();

    const { error } = await supabase.from("messages").delete().eq("telefone", telefone).eq("canal", canal);
    if (error) return falhou("clearClienteMessages", error.message, "Não deu para apagar agora. As mensagens continuam aqui.");
    return { success: true };
}

function falhou(onde: string, motivo: string, error: string): { success: false; error: string } {
    console.error(`[${onde}]`, motivo);
    return { success: false, error };
}
