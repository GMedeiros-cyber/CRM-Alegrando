"use client";

import { useState, useEffect, useRef, useTransition, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import { Switch } from "@/components/ui/switch";
import { ChatWindow } from "./chat-window";
import { EmojiPickerInput } from "./emoji-picker-input";
import { NovoLeadModal } from "./novo-lead-modal";
import { RespostasRapidasMenu, useRespostasRapidasMenu } from "./respostas-rapidas-menu";
import { RespostasRapidasModal } from "./respostas-rapidas-modal";
import { CriarTagModal } from "@/components/labels/criar-tag-modal";
import { primeiroNome } from "@/lib/respostas-rapidas";
import { useUser } from "@clerk/nextjs";
import { LeadListItem, isGroupTelefone } from "./lead-list-item";
import { ListaCabecalho } from "./lista-cabecalho";
import type { FiltroIa, FiltroTipo } from "./filtros-lista";
import { LeadListSkeleton } from "./lead-list-skeleton";
import { AttachmentPreview, mimeDe, type ChatAttachment } from "./attachment-preview";
import { ImageEditor, type EditState } from "./image-editor";
import { DrivePickerButton } from "@/components/emails/drive-picker-button";
import { AudioPlayer } from "./audio-player";
import { AudioRecorder } from "./audio-recorder";
import { ClienteDetailPanel, INITIAL_FORM } from "./cliente-detail-panel";
import type { FormState, TaskItem } from "./cliente-detail-panel";
import {
    listClientes,
    getClienteByTelefone,
    updateCliente,
    toggleIaAtiva,
    markAsRead,
    sendManualFollowup,
    sendPosPasseio,
    getPasseiosHistorico,
    addPasseioHistorico,
    deletePasseioHistorico,
    deleteCliente,
    clearClienteMessages,
    createCliente,
    toggleFavorito,
} from "@/lib/actions/leads";
import type { PasseioHistorico } from "@/lib/actions/leads";
import { sendMessage, sendFileMessage, sendAudioMessage, createSignedUploadUrl, sendUploadedFileMessage, editMessage } from "@/lib/actions/messages";
import {
    getKanbanColumns,
    getLeadTasks,
    addLeadTask,
    toggleLeadTask,
    deleteLeadTask,
} from "@/lib/actions/kanban";
import type { KanbanColumn } from "@/lib/actions/kanban";
import { getAgendamentos, deleteAgendamento } from "@/lib/actions/agenda";
import type { AgendamentoEvent } from "@/lib/actions/agenda";
import type {
    ClienteListItem,
    ClienteDetail,
    ContagensAbas,
    ListaAba,
} from "@/lib/actions/leads";
import {
    Search,
    Bot,
    UserRound,
    Send,
    Loader2,
    MessageSquare,
    CheckCircle2,
    AlertCircle,
    ArrowLeft,
    PanelRightOpen,
    PanelRightClose,
    Paperclip,
    X,
    Users,
    Mail,
} from "lucide-react";
import {
    Sheet,
    SheetContent,
} from "@/components/ui/sheet";
import { cn, isValidPhotoUrl } from "@/lib/utils";
import { supabase } from "@/lib/supabase/client";
import { listLabels } from "@/lib/actions/labels";
import type { Label, LabelColor } from "@/lib/types/labels";
import { EmailComposeModal } from "@/components/emails/email-compose-modal";
import { listLeadsWithUnreadEmail } from "@/lib/actions/emails";
import { ignorarSeForPortalDeEmail } from "@/components/emails/portal-guards";
import { CANAL_ATIVO } from "@/lib/canal";
import { isGooglePickerOpen } from "@/components/emails/drive-picker-button";

function mapRowToLabel(row: Record<string, unknown>): Label {
    return {
        id: row.id as string,
        name: row.name as string,
        color: row.color as LabelColor,
        createdAt: new Date(row.created_at as string),
        updatedAt: new Date(row.updated_at as string),
    };
}

// =============================================
// STATUS STYLES
// =============================================
/**
 * Envoltório ÚNICO dos quatro botões do rodapé do chat (emoji, clipe, Drive,
 * microfone): mesmo alvo de 40px, mesma borda, mesmo hover. Antes cada um
 * tinha o seu — clipe e microfone com borda, emoji e Drive sem, tamanhos
 * diferentes. O microfone (audio-recorder.tsx) já usa exatamente estas classes.
 * Nenhuma ação aqui é só-no-hover: o hover muda cor, não visibilidade (§3).
 */
const BOTAO_RODAPE =
    "flex items-center justify-center w-10 h-10 rounded-xl transition-colors shrink-0 border "
    + "hover:bg-[#EEF2FF] dark:hover:bg-[#1e2536] border-[#C7D2FE] dark:border-[#3d4a60]/50 "
    + "text-[#6366F1] dark:text-[#94a3b8] hover:text-[#191918] dark:hover:text-white "
    + "disabled:opacity-30 disabled:cursor-not-allowed";

const statusStyles: Record<string, string> = {
    ativo: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    inativo: "bg-[#C7D2FE]/20 text-[#37352F] dark:text-[#cbd5e1] border-[#A5B4FC] dark:border-[#4a5568]/40",
    novo: "bg-blue-500/20 text-blue-300 border-blue-500/40",
};

// =============================================
// HELPERS
// =============================================
function isRecentlyCreated(createdAt: Date | null): boolean {
    if (!createdAt) return false;
    return Date.now() - new Date(createdAt).getTime() < 60_000;
}

/** Sem nome vai para o fim nos dois sentidos: um número solto não abre a lista. */
function porNome(a: ClienteListItem, b: ClienteListItem, invertido = false): number {
    if (!a.nome || !b.nome) {
        const semNome = Number(!a.nome) - Number(!b.nome);
        return invertido ? -semNome : semNome;
    }
    return a.nome.localeCompare(b.nome, "pt-BR", { numeric: true });
}

interface ListaVaziaProps {
    titulo: string;
    texto: string;
    acao?: { rotulo: string; aoClicar: () => void };
}

function ListaVazia({ titulo, texto, acao }: ListaVaziaProps) {
    return (
        <div className="flex flex-col items-center px-6 py-14 text-center">
            <p className="font-titulo text-[16px] font-semibold text-[#171614] dark:text-white">{titulo}</p>
            <p className="mt-1 max-w-[240px] text-[13px] leading-5 text-[#676057] dark:text-[#94a3b8]">{texto}</p>
            {acao && (
                <button
                    type="button"
                    onClick={acao.aoClicar}
                    className="mt-4 h-10 rounded-full bg-[#171614] px-4 text-[13px] font-bold text-white outline-none hover:bg-[#2E2B27] focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9] dark:bg-white dark:text-[#171614]"
                >
                    {acao.rotulo}
                </button>
            )}
        </div>
    );
}

// =============================================
// MAIN COMPONENT
// =============================================

const AGENDAMENTOS_TTL = 60_000; // 1 minuto
const CLIENTE_DETAIL_TTL = 60_000; // 1 minuto — detalhes do cliente, mensagens etc.
const CLIENTES_LIST_TTL = 30_000; // 30s — lista da sidebar (alterna entre canais)

type ClienteDetailCacheEntry = {
    data: Awaited<ReturnType<typeof getClienteByTelefone>>;
    tasks: TaskItem[];
    historico: PasseioHistorico[];
    kanban: KanbanColumn[];
    ts: number;
};

type ClientesListCacheEntry = {
    data: ClienteListItem[];
    total: number;
    contagens: ContagensAbas;
    ts: number;
};

export function ConversasLayout() {
    const searchParams = useSearchParams();
    const initialTelefone = searchParams.get("telefone");
    const initialCanal = searchParams.get("canal") || CANAL_ATIVO;

    // State
    const [clientesList, setClientesList] = useState<ClienteListItem[]>([]);
    const [selectedTelefone, setSelectedTelefone] = useState<string | null>(
        initialTelefone
    );
    const [selectedCanal, setSelectedCanal] = useState<string>(initialCanal);
    const [cliente, setCliente] = useState<ClienteDetail | null>(null);
    // O campo responde na hora; a consulta espera a pessoa parar de digitar.
    // Sem isso cada letra era uma ida ao servidor, e elas saem em fila.
    const [busca, setBusca] = useState("");
    const [searchTerm, setSearchTerm] = useState("");
    useEffect(() => {
        const t = setTimeout(() => setSearchTerm(busca.trim()), busca ? 250 : 0);
        return () => clearTimeout(t);
    }, [busca]);
    const [erroLista, setErroLista] = useState(false);
    const [loading, setLoading] = useState(true);
    // Skeleton separado do `loading` (spinner central): aparece só na transição
    // entre filtros (canal/labels/search) quando o cache anterior seria errado.
    const [showFilterSkeleton, setShowFilterSkeleton] = useState(false);
    const [loadingCliente, setLoadingCliente] = useState(false);
    const [isSendingMessage, startSendingMessage] = useTransition();
    const [isSavingCliente, startSavingCliente] = useTransition();
    const [isRunningAction, startRunningAction] = useTransition();
    const [toast, setToast] = useState<{
        type: "success" | "error";
        text: string;
    } | null>(null);

    // Form state
    const [form, setForm] = useState<FormState>(INITIAL_FORM);

    const [posPasseioLink, setPosPasseioLink] = useState("");

    // Chat
    const [chatMessage, setChatMessage] = useState("");
    const addOptimisticRef = useRef<((content: string, senderName?: string, mediaType?: import("@/lib/actions/leads").LeadMessage["mediaType"]) => string) | null>(null);
    const removeOptimisticRef = useRef<((id: string) => void) | null>(null);
    const updateOptimisticRef = useRef<((id: string, updates: Partial<import("@/lib/actions/leads").LeadMessage>) => void) | null>(null);
    // Retry de envios falhos: id do balão falho → função que reenvia o conteúdo
    const failedRetryRef = useRef<Map<string, () => void>>(new Map());
    const loadClienteVersionRef = useRef(0);
    const loadListVersionRef = useRef(0);
    // Última cache key fetchada com sucesso. Quando muda (canal/labels/search),
    // o cache anterior é semanticamente errado — próximo fetch mostra skeleton
    // em vez de stale.
    const lastFetchedKeyRef = useRef<string | null>(null);
    const agendamentosCache = useRef<{ data: AgendamentoEvent[]; ts: number } | null>(null);
    // Cache em memória para alternância rápida entre conversas/canais já vistos.
    // stale-while-revalidate: usa cache pra renderizar imediato e revalida em background.
    const clienteCache = useRef<Map<string, ClienteDetailCacheEntry>>(new Map());
    const clientesListCache = useRef<Map<string, ClientesListCacheEntry>>(new Map());
    // Marca uma janela curta após uma ação local optimistic em labels/lead_labels.
    // O Realtime de lead_labels ecoa de volta nossa própria escrita (Supabase
    // entrega INSERT/DELETE pra quem fez); sem isso o eco invalidaria os caches
    // e o próximo load redesenharia. 500ms cobre o round-trip do servidor.
    const recentlyOptimisticLabelChange = useRef<boolean>(false);
    function markOptimisticChange() {
        recentlyOptimisticLabelChange.current = true;
        setTimeout(() => {
            recentlyOptimisticLabelChange.current = false;
        }, 500);
    }
    const [replyTo, setReplyTo] = useState<import("@/lib/actions/leads").LeadMessage | null>(null);
    // Modo edição: a caixa de texto vira o editor da mensagem escolhida. O
    // rascunho que estava na caixa é guardado e volta ao cancelar/salvar —
    // perder texto digitado é o que o portal-guards existe para impedir (§4).
    const [editandoMsg, setEditandoMsg] = useState<import("@/lib/actions/leads").LeadMessage | null>(null);
    const rascunhoAntesDaEdicao = useRef("");

    // Tasks
    const [tasks, setTasks] = useState<TaskItem[]>([]);
    const [newTaskText, setNewTaskText] = useState("");

    // Kanban columns (para dropdown status)
    const [kanbanColumns, setKanbanColumns] = useState<KanbanColumn[]>([]);

    // Agendamentos
    const [agendamentos, setAgendamentos] = useState<AgendamentoEvent[]>([]);
    const [loadingAgendamentos, setLoadingAgendamentos] = useState(false);

    const [sortOrder, setSortOrder] = useState<string>("recent");
    // Canal fixo: festas foi encerrado e o seletor saiu da tela. Continua como
    // variavel (e nao literal) porque as consultas abaixo ja a recebem.
    const canalFiltro = CANAL_ATIVO;
    const [iaFiltro, setIaFiltro] = useState<FiltroIa>("todos");
    const [tipoFiltro, setTipoFiltro] = useState<FiltroTipo>("todos");
    const [aba, setAba] = useState<ListaAba>("todas");
    const [contagens, setContagens] = useState<ContagensAbas>({ todas: 0, aguardando: null, naoLidas: 0, favoritos: 0, emails: 0 });

    const [labelFiltro, setLabelFiltro] = useState<string[]>([]);
    function filtrarPorTags(ids: string[]) {
        setLabelFiltro(ids);
        localStorage.setItem("crm_label_filtro", JSON.stringify(ids));
    }
    const [availableLabels, setAvailableLabels] = useState<Label[]>([]);

    /**
     * Identidade da BASE das contagens — sem a aba, de propósito.
     *
     * Os quatro números descrevem canal + busca + tags e são iguais em todas as
     * abas. Trocar de aba, portanto, não os invalida. Antes a barra escondia os
     * selos enquanto `loading` estivesse ligado, e como a troca de aba dispara
     * carregamento, os números sumiam e voltavam a cada clique — o "efeito
     * refresh". Comparando a base, o pisca some e a proteção continua: mudar a
     * busca ou as tags ainda esconde os selos até chegarem os novos.
     */
    const baseAtual = `${searchTerm}|${canalFiltro}|${[...labelFiltro].sort().join(",")}`;
    const [baseDasContagens, setBaseDasContagens] = useState<string | null>(null);
    const contagensDesatualizadas = baseDasContagens !== baseAtual;
    const [emailBlastOpen, setEmailBlastOpen] = useState(false);
    useEffect(() => {
        // Query string ?ia=ativa|manual sobrescreve localStorage (vinda do dashboard)
        const queryIa = searchParams.get("ia");
        if (queryIa === "ativa") {
            setIaFiltro("ia_ativa");
        } else if (queryIa === "manual") {
            setIaFiltro("manual");
        } else {
            const storedIa = localStorage.getItem("crm_ia_filtro");
            if (storedIa === "todos" || storedIa === "ia_ativa" || storedIa === "manual") {
                setIaFiltro(storedIa);
            }
        }
        // Restaura filtro de tipo (grupos) do localStorage
        const storedTipo = localStorage.getItem("crm_tipo_filtro");
        if (storedTipo === "todos" || storedTipo === "grupos") {
            setTipoFiltro(storedTipo);
        }
        // Restaura filtro de labels do localStorage
        const storedLabels = localStorage.getItem("crm_label_filtro");
        if (storedLabels) {
            try {
                const parsed = JSON.parse(storedLabels);
                if (Array.isArray(parsed)) setLabelFiltro(parsed.filter((x): x is string => typeof x === "string"));
            } catch { /* localStorage corrompido, ignora */ }
        }
        // Carrega labels disponíveis
        listLabels().then(setAvailableLabels);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        localStorage.setItem("crm_ia_filtro", iaFiltro);
    }, [iaFiltro]);
    useEffect(() => {
        localStorage.setItem("crm_tipo_filtro", tipoFiltro);
    }, [tipoFiltro]);
    const [totalClientes, setTotalClientes] = useState(0);
    const [loadingMore, setLoadingMore] = useState(false);
    const CLIENTES_LIMIT = 50;

    /**
     * Total da aba ativa — e não o da base.
     *
     * `totalClientes` conta a base inteira (canal + busca + tags). Com uma aba
     * ligada a lista mostra menos que isso, e o gatilho de "carregar mais"
     * ficaria pedindo página pra sempre.
     */
    const totalEfetivo =
        aba === "todas"
            ? totalClientes
            : aba === "aguardando"
              ? (contagens.aguardando ?? totalClientes)
            : aba === "nao_lidas"
              ? contagens.naoLidas
              : aba === "favoritos"
                ? contagens.favoritos
                // E-mails vem inteira numa resposta só (é limitada pelo que
                // ainda não foi lido), então o total é o que já está na tela —
                // usar a contagem aqui faria "carregar mais" pedir para sempre
                // se um lead da lista de não lidas tivesse sumido da base.
                : totalClientes;

    /**
     * Estrela: pinta na hora e desfaz se o servidor recusar.
     *
     * Na aba Favoritos, desfavoritar NÃO tira o card da lista na hora — ele sai
     * no próximo carregamento. É deliberado: a linha sumindo sob o cursor logo
     * depois do clique tira a chance de desfazer um toque errado.
     */
    async function favoritar(item: ClienteListItem) {
        const novo = !item.favorito;
        const mesmo = (c: ClienteListItem) =>
            String(c.telefone) === String(item.telefone) && c.canal === item.canal;

        markOptimisticChange();
        setClientesList((prev) => prev.map((c) => (mesmo(c) ? { ...c, favorito: novo } : c)));
        setContagens((prev) => ({
            ...prev,
            favoritos: Math.max(0, prev.favoritos + (novo ? 1 : -1)),
        }));

        const res = await toggleFavorito(String(item.telefone), item.canal, novo);
        if (!res.ok) {
            setClientesList((prev) => prev.map((c) => (mesmo(c) ? { ...c, favorito: !novo } : c)));
            setContagens((prev) => ({
                ...prev,
                favoritos: Math.max(0, prev.favoritos + (novo ? -1 : 1)),
            }));
            setToast({ type: "error", text: res.error });
            return;
        }
        // Sem isto a aba Favoritos abria do cache, ainda sem a estrela nova.
        clientesListCache.current.clear();
    }

    // Mobile responsiveness
    const [mobileView, setMobileView] = useState<"list" | "chat">("list");
    const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);

    // Painel de detalhes recolhível (desktop) — libera espaço para o chat
    const [detailsCollapsed, setDetailsCollapsed] = useState(false);
    useEffect(() => {
        if (localStorage.getItem("crm_details_collapsed") === "1") setDetailsCollapsed(true);
    }, []);
    useEffect(() => {
        localStorage.setItem("crm_details_collapsed", detailsCollapsed ? "1" : "0");
    }, [detailsCollapsed]);

    // Passeios historico
    const [passeiosHistorico, setPaseiosHistorico] = useState<PasseioHistorico[]>([]);
    const [addingPasseio, setAddingPasseio] = useState(false);
    const [novoPasseioDestino, setNovoPasseioDestino] = useState("");
    const [novoPasseioData, setNovoPasseioData] = useState("");

    // Danger zone confirmations
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [confirmingClearMessages, setConfirmingClearMessages] = useState(false);

    // New lead modal
    const [showNewLeadModal, setShowNewLeadModal] = useState(false);
    const [showCriarTagModal, setShowCriarTagModal] = useState(false);
    const [showRespostasModal, setShowRespostasModal] = useState(false);

    // File attachments (preview before send).
    // União local|remote: o item do Drive chega sem File (já está no R2).
    const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
    // Editor de imagem aberto sobre um item da bandeja (null = fechado).
    const [editandoAnexoId, setEditandoAnexoId] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const chatInputRef = useRef<HTMLTextAreaElement>(null);

    /**
     * Auto-crescimento da caixa do chat, até ~5 linhas.
     *
     * `height: auto` antes de ler o `scrollHeight` não é redundante: sem isso o
     * scrollHeight nunca desce, e a caixa que cresceu não voltaria a encolher ao
     * apagar as linhas. Mexe no `style` direto em vez de guardar altura em
     * estado — é medição de layout, e passar por render daria um salto visível.
     */
    const ajustarAlturaCaixa = useCallback((el: HTMLTextAreaElement | null) => {
        if (!el) return;
        el.style.height = "auto";
        // `scrollHeight` conta conteúdo + padding, mas NÃO a borda — e o
        // `box-sizing: border-box` do Tailwind faz o `height` incluir a borda.
        // Sem somar os 2px de volta, a caixa nasce 2px curta demais e o
        // navegador mostra barra de rolagem já na primeira linha.
        const borda = el.offsetHeight - el.clientHeight;
        el.style.height = `${Math.min(el.scrollHeight + borda, 132)}px`;
    }, []);

    /**
     * Ref-callback, e não só um efeito: a caixa DESMONTA ao gravar áudio. Com
     * apenas o efeito abaixo, voltar da gravação com um rascunho de três linhas
     * remontava a caixa com altura de uma — e ela só se acertaria na tecla
     * seguinte. Medir no momento em que o nó entra no DOM resolve na origem.
     */
    const registrarCaixa = useCallback((el: HTMLTextAreaElement | null) => {
        chatInputRef.current = el;
        ajustarAlturaCaixa(el);
    }, [ajustarAlturaCaixa]);

    useEffect(() => {
        ajustarAlturaCaixa(chatInputRef.current);
    }, [chatMessage, ajustarAlturaCaixa]);

    // ========= Respostas rápidas ("/" na caixa vazia) =========
    // {atendente} = primeiro nome do Clerk de quem está mandando; {nome} = a
    // primeira palavra do nome do lead. Sem valor, o placeholder fica literal.
    const { user: usuarioClerk } = useUser();
    const menuRespostas = useRespostasRapidasMenu({
        texto: chatMessage,
        valores: { nome: primeiroNome(cliente?.nome), atendente: usuarioClerk?.firstName },
        onInserir: (conteudo) => {
            // Entra NA CAIXA, para revisar — nunca envia direto.
            setChatMessage(conteudo);
            setTimeout(() => {
                const el = chatInputRef.current;
                if (!el) return;
                el.focus();
                el.setSelectionRange(el.value.length, el.value.length);
            }, 0);
        },
    });

    // Audio attachment (preview before send)
    const [audioAttachment, setAudioAttachment] = useState<{ file: File; previewUrl: string } | null>(null);
    const [isSendingFile, setIsSendingFile] = useState(false);
    const [isRecordingAudio, setIsRecordingAudio] = useState(false);

    const firstCaptionRef = useRef<HTMLTextAreaElement>(null);
    const loadMoreRef = useRef<HTMLDivElement>(null);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const loadedCountRef = useRef(0);
    const loadMoreFnRef = useRef<() => void>(() => {});
    const selectedTelefoneRef = useRef<string | null>(null);

    // Espelhos para os callbacks do Realtime, que não podem recriar o canal.
    const clientesRef = useRef<ClienteListItem[]>([]);
    const mobileViewRef = useRef<"list" | "chat">("list");
    useEffect(() => { clientesRef.current = clientesList; }, [clientesList]);
    useEffect(() => { mobileViewRef.current = mobileView; }, [mobileView]);

    // NOVO badge ticker
    const [tick, setTick] = useState(0);

    // Auto-hide toast
    useEffect(() => {
        if (toast) {
            const t = setTimeout(() => setToast(null), 3000);
            return () => clearTimeout(t);
        }
    }, [toast]);

    // Ticker for NOVO badge auto-dismiss
    useEffect(() => {
        const hasRecent = clientesList.some(
            c => c.statusAtendimento === "novo" && isRecentlyCreated(c.createdAt)
        );
        if (!hasRecent) return;
        const interval = setInterval(() => setTick(t => t + 1), 10_000);
        return () => clearInterval(interval);
    }, [clientesList, tick]);

    // O tempo de espera anda sozinho, mesmo sem mensagem nova.
    useEffect(() => {
        const interval = setInterval(() => setTick((t) => t + 1), 60_000);
        return () => clearInterval(interval);
    }, []);

    // Filtro IA (client-side) + ordenação
    const sortedLeads = [...clientesList]
        .filter((c) => {
            // Ortogonal ao canal — vale em todos/alegrando/festas.
            if (tipoFiltro === "grupos" && !isGroupTelefone(c.telefone)) return false;
            if (iaFiltro === "ia_ativa") return c.iaAtiva === true;
            if (iaFiltro === "manual") return c.iaAtiva === false;
            return true;
        })
        .sort((a, b) => {
            // Em Aguardando, quem espera há mais tempo vem primeiro.
            if (aba === "aguardando" && sortOrder === "recent") {
                const espera = (c: ClienteListItem) => c.esperandoDesde ? new Date(c.esperandoDesde).getTime() : Infinity;
                return espera(a) - espera(b);
            }
            if (sortOrder === "recent") {
                const timeA = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
                const timeB = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
                return timeB - timeA;
            }
            if (sortOrder === "oldest") {
                const timeA = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
                const timeB = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
                return timeA - timeB;
            }
            if (sortOrder === "az") {
                return porNome(a, b);
            }
            if (sortOrder === "za") {
                return porNome(b, a, true);
            }
            return 0;
        });

    // Load clientes list (page 1) — com cache em memória por (search, canal).
    // Stale-while-revalidate: alternar Alegrando ↔ Festas (ou voltar a uma busca
    // recente) mostra a lista cacheada instantaneamente e revalida em background.
    const loadList = useCallback(async () => {
        const version = ++loadListVersionRef.current;
        // A base é a cacheKey SEM a aba: é a ela que as contagens pertencem.
        const baseKey = `${searchTerm}|${canalFiltro}|${[...labelFiltro].sort().join(",")}`;
        const cacheKey = `${baseKey}|${aba}`;
        const cached = clientesListCache.current.get(cacheKey);
        const hasFreshCache = cached && Date.now() - cached.ts < CLIENTES_LIST_TTL;

        // Cache key da última resposta bem-sucedida. Quando diverge da atual,
        // o cache anterior é semanticamente errado (canal/tags diferentes) —
        // mostra skeleton em vez de stale pra evitar a sensação de "carregou
        // errado mas se conserta".
        const keyChanged = lastFetchedKeyRef.current !== null
            && lastFetchedKeyRef.current !== cacheKey;

        if (hasFreshCache) {
            setClientesList(cached.data);
            loadedCountRef.current = cached.data.length;
            setTotalClientes(cached.total);
            setContagens(cached.contagens);
            setBaseDasContagens(baseKey);
            setLoading(false);
            setShowFilterSkeleton(false);
        } else if (cached && !keyChanged) {
            // SWR clássico: stale da MESMA key, revalida em background.
            setClientesList(cached.data);
            loadedCountRef.current = cached.data.length;
            setTotalClientes(cached.total);
            setContagens(cached.contagens);
            setBaseDasContagens(baseKey);
            setLoading(false);
            setShowFilterSkeleton(false);
        } else if (keyChanged) {
            // Mudança de filtro: skeleton dedicado em vez de stale errado.
            setShowFilterSkeleton(true);
            setLoading(false);
        } else {
            // Primeira carga, sem cache: spinner central padrão.
            setClientesList([]);
            setTotalClientes(0);
            setLoading(true);
            setShowFilterSkeleton(false);
        }

        try {
            const result = await listClientes({
                search: searchTerm || undefined,
                page: 1,
                limit: CLIENTES_LIMIT,
                canal: canalFiltro,
                labelIds: labelFiltro,
                aba,
                previa: true,
            });
            // Descarta respostas obsoletas — resolve a race condition em
            // sequências rápidas de troca de canal/filtro.
            if (loadListVersionRef.current !== version) return;
            // Falhou é diferente de vazio: "nenhum cliente" com o banco fora do
            // ar faria a equipe achar que os leads sumiram.
            setErroLista(result.erro === true);
            if (result.erro) {
                setClientesList([]);
                return;
            }

            const seen = new Set<string>();
            const unique = result.data.filter(c => {
                const key = String(c.telefone);
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            });
            setClientesList(unique);
            loadedCountRef.current = unique.length;
            setTotalClientes(result.total);
            setContagens(result.contagens);
            setBaseDasContagens(baseKey);
            clientesListCache.current.set(cacheKey, {
                data: unique,
                total: result.total,
                contagens: result.contagens,
                ts: Date.now(),
            });
            lastFetchedKeyRef.current = cacheKey;
        } catch (err) {
            if (loadListVersionRef.current !== version) return;
            console.error("[conversas] Erro ao carregar lista:", err);
            setErroLista(true);
        } finally {
            if (loadListVersionRef.current === version) {
                setLoading(false);
                setShowFilterSkeleton(false);
            }
        }
    }, [searchTerm, canalFiltro, labelFiltro, aba]);

    // Load more clientes (next page)
    const loadMore = useCallback(async () => {
        const version = loadListVersionRef.current;
        const nextPage = Math.floor(loadedCountRef.current / CLIENTES_LIMIT) + 1;
        setLoadingMore(true);
        try {
            const result = await listClientes({
                search: searchTerm || undefined,
                page: nextPage,
                limit: CLIENTES_LIMIT,
                canal: canalFiltro,
                labelIds: labelFiltro,
                aba,
                previa: true,
            });
            // O filtro mudou enquanto a página vinha: ela é da lista anterior.
            if (loadListVersionRef.current !== version || result.erro) return;
            setClientesList(prev => {
                const existentes = new Set(prev.map(c => String(c.telefone)));
                const novos = result.data.filter(c => !existentes.has(String(c.telefone)));
                const merged = [...prev, ...novos];
                loadedCountRef.current = merged.length;
                return merged;
            });
            setTotalClientes(result.total);
        } catch (err) {
            console.error("[conversas] Erro ao carregar mais:", err);
        } finally {
            setLoadingMore(false);
        }
    }, [searchTerm, canalFiltro, labelFiltro, aba]);

    useEffect(() => {
        loadList();
    }, [loadList]);

    useEffect(() => { loadMoreFnRef.current = loadMore; }, [loadMore]);

    /**
     * Rebusca a lista sem esqueleto e sem perder a rolagem.
     *
     * O Realtime serve de aviso: contagens, "Aguardando", ordem e leads que não
     * estavam na tela (o contato novo, sobretudo) vêm do servidor, no tamanho
     * que já está carregado. Vários avisos juntos viram uma consulta só.
     */
    const atualizarEmSilencio = useCallback(async () => {
        const version = loadListVersionRef.current;
        clientesListCache.current.clear();
        try {
            const result = await listClientes({
                search: searchTerm || undefined,
                page: 1,
                limit: Math.max(1, Math.ceil(clientesRef.current.length / CLIENTES_LIMIT)) * CLIENTES_LIMIT,
                canal: canalFiltro,
                labelIds: labelFiltro,
                aba,
                previa: true,
            });
            if (loadListVersionRef.current !== version || result.erro) return;
            setErroLista(false);
            setClientesList((prev) => {
                // A conversa aberta não some da lista sob a pessoa só porque
                // deixou de ser "não lida" ou "aguardando".
                const aberta = prev.find((c) => String(c.telefone) === String(selectedTelefoneRef.current));
                const manter = aba !== "todas" && aberta
                    && !result.data.some((c) => c.telefone === aberta.telefone && c.canal === aberta.canal);
                loadedCountRef.current = result.data.length;
                return manter ? [...result.data, aberta] : result.data;
            });
            setTotalClientes(result.total);
            setContagens(result.contagens);
        } catch (err) {
            console.error("[conversas] Erro ao atualizar a lista:", err);
        }
    }, [searchTerm, canalFiltro, labelFiltro, aba]);
    const atualizarFnRef = useRef<() => void>(() => {});
    useEffect(() => { atualizarFnRef.current = () => void atualizarEmSilencio(); }, [atualizarEmSilencio]);
    const timerAtualizar = useRef<ReturnType<typeof setTimeout> | null>(null);
    const agendarAtualizacao = useCallback(() => {
        if (timerAtualizar.current) clearTimeout(timerAtualizar.current);
        timerAtualizar.current = setTimeout(() => atualizarFnRef.current(), 700);
    }, []);
    useEffect(() => () => { if (timerAtualizar.current) clearTimeout(timerAtualizar.current); }, []);

    /** Zera o contador na hora e grava. Se a gravação falhar, o número volta do servidor. */
    const marcarLida = useCallback((telefone: string, canal: string) => {
        const zerar = () => {
            const atual = clientesRef.current.find((c) => String(c.telefone) === telefone && c.canal === canal);
            if (!atual || atual.unreadCount === 0) return;
            // O espelho muda junto: dois cliques seguidos não descontam em dobro.
            clientesRef.current = clientesRef.current.map((c) => (c === atual ? { ...c, unreadCount: 0 } : c));
            setClientesList((prev) => prev.map((c) =>
                String(c.telefone) === telefone && c.canal === canal ? { ...c, unreadCount: 0 } : c));
            setContagens((prev) => ({ ...prev, naoLidas: Math.max(0, prev.naoLidas - 1) }));
        };
        zerar();
        markAsRead(telefone, canal)
            .then(() => {
                // A lista pode ter chegado depois do clique com o número antigo.
                zerar();
                clientesListCache.current.clear();
            })
            .catch((err) => {
                console.error("[conversas] Erro ao marcar como lida:", err);
                agendarAtualizacao();
            });
    }, [agendarAtualizacao]);

    useEffect(() => {
        if (!loadMoreRef.current) return;
        const observer = new IntersectionObserver(
            (entries) => {
                if (
                    entries[0].isIntersecting &&
                    !loadingMore &&
                    clientesList.length < totalEfetivo
                ) {
                    loadMoreFnRef.current();
                }
            },
            {
                root: scrollContainerRef.current,
                threshold: 0.1,
                rootMargin: "0px 0px 100px 0px",
            }
        );
        observer.observe(loadMoreRef.current);
        return () => observer.disconnect();
    }, [loadingMore, clientesList.length, totalEfetivo]);

    // A conversa selecionada está mesmo à vista? No celular a lista cobre o
    // chat, e uma aba em segundo plano não foi lida por ninguém.
    function conversaNaTela() {
        return document.visibilityState === "visible"
            && (mobileViewRef.current === "chat" || window.matchMedia("(min-width: 768px)").matches);
    }

    // Realtime: atualiza o lead afetado na hora e rebusca o resto em seguida.
    // Usa ref para selectedTelefone — assim trocar de lead não recria o canal
    // WebSocket (evita ~50ms de churn por troca).
    useEffect(() => {
        const channel = supabase
            .channel("conversas-list-realtime")
            .on(
                "postgres_changes",
                { event: "INSERT", schema: "public", table: "messages" },
                (payload) => {
                    const newMsg = payload.new;
                    if (newMsg.canal && newMsg.canal !== canalFiltro) return;
                    const telefone = String(newMsg.telefone);
                    const doCliente =
                        newMsg.sender_type === "cliente" || newMsg.sender_type === "lead";
                    const quando = newMsg.created_at ? new Date(newMsg.created_at) : new Date();
                    const naTela =
                        String(selectedTelefoneRef.current) === telefone && conversaNaTela();

                    // Pinta já o que o evento traz; o resto vem na atualização.
                    setClientesList((prev) =>
                        prev.map((c) => {
                            if (String(c.telefone) !== telefone) return c;
                            return {
                                ...c,
                                lastMessageAt: quando,
                                ultimaMensagem: {
                                    texto: String(newMsg.content ?? ""),
                                    tipo: newMsg.media_type ?? null,
                                    remetente: String(newMsg.sender_type),
                                    remetenteNome: newMsg.sender_name ?? null,
                                },
                                esperandoDesde: doCliente ? (c.esperandoDesde ?? quando) : null,
                                unreadCount: doCliente && !naTela ? (c.unreadCount || 0) + 1 : c.unreadCount,
                            };
                        })
                    );
                    // Chegou com a conversa aberta e à vista: já foi lida. Antes
                    // ficava "não lida" no banco até alguém reabrir o lead.
                    if (doCliente && naTela) marcarLida(telefone, canalFiltro);
                    agendarAtualizacao();
                }
            )
            .on(
                "postgres_changes",
                { event: "UPDATE", schema: "public", table: "messages" },
                (payload) => {
                    // Editada ou apagada: só interessa se for a da prévia.
                    const m = payload.new;
                    const quando = m.created_at ? new Date(m.created_at).getTime() : 0;
                    setClientesList((prev) => prev.map((c) =>
                        String(c.telefone) === String(m.telefone) && c.ultimaMensagem && c.lastMessageAt
                            && new Date(c.lastMessageAt).getTime() === quando
                            && c.ultimaMensagem.texto !== m.content
                            ? { ...c, ultimaMensagem: { ...c.ultimaMensagem, texto: String(m.content ?? "") } }
                            : c));
                }
            )
            .subscribe((status) => {
                if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
                    console.warn(`[conversas] Realtime da lista ${status}.`);
                }
            });

        return () => {
            supabase.removeChannel(channel);
        };
    }, [canalFiltro, marcarLida, agendarAtualizacao]);

    // Voltou para a aba do CRM: o notebook pode ter dormido e perdido avisos,
    // e o que chegou na conversa aberta passa a estar lido.
    useEffect(() => {
        function aoVoltarParaAba() {
            if (document.visibilityState !== "visible") return;
            const aberta = selectedTelefoneRef.current;
            if (aberta && conversaNaTela()) marcarLida(String(aberta), canalFiltro);
            agendarAtualizacao();
        }
        document.addEventListener("visibilitychange", aoVoltarParaAba);
        return () => document.removeEventListener("visibilitychange", aoVoltarParaAba);
    }, [canalFiltro, marcarLida, agendarAtualizacao]);

    // Realtime: aplica mudanças no state local sem refetch agressivo.
    // Eco do próprio browser (após optimistic) é ignorado via ref de janela curta
    // pra não duplicar/re-renderizar — Realtime entrega INSERT do servidor mesmo
    // pra quem fez a escrita.
    useEffect(() => {
        const channel = supabase
            .channel("labels-sync-realtime")
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "labels" },
                (payload) => {
                    if (payload.eventType === "INSERT") {
                        const newLabel = mapRowToLabel(payload.new);
                        setAvailableLabels((prev) => {
                            // Idempotência: se já existe (optimistic local), não duplica.
                            if (prev.some((l) => l.id === newLabel.id)) return prev;
                            return [...prev, newLabel].sort((a, b) =>
                                a.name.localeCompare(b.name)
                            );
                        });
                    } else if (payload.eventType === "UPDATE") {
                        const updated = mapRowToLabel(payload.new);
                        const compact = { id: updated.id, name: updated.name, color: updated.color };
                        setAvailableLabels((prev) =>
                            prev.map((l) => (l.id === updated.id ? updated : l))
                        );
                        setClientesList((prev) =>
                            prev.map((c) => ({
                                ...c,
                                labels: (c.labels || []).map((l) =>
                                    l.id === updated.id ? compact : l
                                ),
                            }))
                        );
                        setCliente((prev) =>
                            prev
                                ? {
                                      ...prev,
                                      labels: (prev.labels || []).map((l) =>
                                          l.id === updated.id ? compact : l
                                      ),
                                  }
                                : prev
                        );
                    } else if (payload.eventType === "DELETE") {
                        const deletedId = (payload.old as { id?: string }).id;
                        if (!deletedId) return;
                        setAvailableLabels((prev) => prev.filter((l) => l.id !== deletedId));
                        setClientesList((prev) =>
                            prev.map((c) => ({
                                ...c,
                                labels: (c.labels || []).filter((l) => l.id !== deletedId),
                            }))
                        );
                        setCliente((prev) =>
                            prev
                                ? {
                                      ...prev,
                                      labels: (prev.labels || []).filter((l) => l.id !== deletedId),
                                  }
                                : prev
                        );
                        setLabelFiltro((prev) => prev.filter((id) => id !== deletedId));
                    }
                    // Invalida cache pra próximo load reler badges/cores corretos.
                    clientesListCache.current.clear();
                }
            )
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "lead_labels" },
                () => {
                    // Eco de uma ação optimistic local: já refletida no state, ignora.
                    if (recentlyOptimisticLabelChange.current) return;
                    // Mudança vinda de outro browser/sessão: invalida caches.
                    // Não dispara loadList — próximo trigger natural (filtro,
                    // troca de canal) repopula com a verdade do servidor.
                    clienteCache.current.clear();
                    clientesListCache.current.clear();
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, []);

    /**
     * Bolinha verde de e-mail no card, ao vivo.
     *
     * O contador não vem de `messages` como o do WhatsApp — é calculado no
     * servidor a partir de `email_replies`. Então o evento do Realtime não
     * traz o número pronto: ele serve só de aviso pra recontar. A consulta é
     * pequena (só respostas ainda não lidas) e roda a cada evento.
     *
     * Recontar em vez de somar 1 no cliente também conserta o caminho de
     * volta: quando alguém lê a resposta em outra aba, a bolinha some aqui.
     */
    useEffect(() => {
        async function recontar() {
            try {
                const naoLidas = await listLeadsWithUnreadEmail();
                const porLead = new Map(
                    naoLidas.map((n) => [`${n.telefone}|${n.canal}`, n.count]),
                );
                setClientesList((prev) =>
                    prev.map((c) => {
                        const novo = porLead.get(`${c.telefone}|${c.canal}`) ?? 0;
                        return c.emailUnreadCount === novo
                            ? c
                            : { ...c, emailUnreadCount: novo };
                    }),
                );
            } catch {
                // Badge é informação secundária: não vale derrubar a lista.
            }
        }

        const channel = supabase
            .channel("conversas-email-badge")
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "email_replies" },
                () => void recontar(),
            )
            .subscribe((status) => {
                if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
                    console.warn(`[email] Realtime do badge ${status}.`);
                }
            });

        return () => {
            supabase.removeChannel(channel);
        };
    }, []);

    // Load selected cliente — com cache em memória stale-while-revalidate.
    // Cache key = `${telefone}|${canal}`. Re-clicar mesmo cliente na sessão é
    // instantâneo (sem spinner); cache expira em 60s e revalida em background.
    const loadCliente = useCallback(async (telefone: string, canal: string = "alegrando") => {
        const version = ++loadClienteVersionRef.current;
        const cacheKey = `${telefone}|${canal}`;
        const cached = clienteCache.current.get(cacheKey);
        const hasFreshCache = cached && Date.now() - cached.ts < CLIENTE_DETAIL_TTL;

        // Helper que aplica uma entry do cache aos states. Reaproveitado em
        // cache hit (sem spinner) e fim do fetch (após revalidação).
        const applyEntry = (entry: ClienteDetailCacheEntry, todosAgendamentos: AgendamentoEvent[]) => {
            const { data: clienteData, tasks: tasksData, historico, kanban } = entry;
            setPaseiosHistorico(historico);
            if (!clienteData) return;
            setCliente(clienteData);
            setKanbanColumns(kanban);
            setForm({
                nome: clienteData.nome || "",
                email: clienteData.email || "",
                cpf: clienteData.cpf || "",
                cnpj: clienteData.cnpj || "",
                status: clienteData.status || "",
                linkedin: clienteData.linkedin || "",
                facebook: clienteData.facebook || "",
                instagram: clienteData.instagram || "",
                endereco: clienteData.endereco || "",
                responsavel: clienteData.responsavel || "",
                segundoNumero: clienteData.segundoNumero || "",
                aniversariante: clienteData.aniversariante || "",
                instituicao: clienteData.instituicao || "",
                instituicaoEndereco: clienteData.instituicaoEndereco || "",
                instituicaoTelefone: clienteData.instituicaoTelefone || "",
                instituicaoEmail: clienteData.instituicaoEmail || "",
                diretoraNome: clienteData.diretoraNome || "",
                diretoraNumero: clienteData.diretoraNumero || "",
                diretoraEmail: clienteData.diretoraEmail || "",
                diretoraCpf: clienteData.diretoraCpf || "",
                coordenadoraNome: clienteData.coordenadoraNome || "",
                coordenadoraNumero: clienteData.coordenadoraNumero || "",
                coordenadoraEmail: clienteData.coordenadoraEmail || "",
                coordenadoraCpf: clienteData.coordenadoraCpf || "",
                kanbanColumnId: clienteData.kanbanColumnId || "",
                ultimoPasseio: clienteData.ultimoPasseio || "",
                followupDias: clienteData.followupDias ?? 45,
                followupHora: clienteData.followupHora || "09:00",
                followupAtivo: clienteData.followupAtivo ?? false,
                followupEnviado: clienteData.followupEnviado ?? false,
                followupEnviadoEm: clienteData.followupEnviadoEm || "",
                posPasseioAtivo: clienteData.posPasseioAtivo ?? false,
                posPasseioEnviado: clienteData.posPasseioEnviado ?? false,
                posPasseioEnviadoEm: clienteData.posPasseioEnviadoEm || "",
            });
            setPosPasseioLink("");
            setTasks(tasksData);
            if (clienteData.nome) {
                const filtrados = todosAgendamentos.filter(
                    (ev) =>
                        ev.extendedProps.nomeEscola?.toLowerCase().trim() ===
                        clienteData.nome!.toLowerCase().trim()
                );
                setAgendamentos(filtrados);
            } else {
                setAgendamentos([]);
            }
        };

        if (hasFreshCache) {
            // Cache fresco: renderiza imediato, sem spinner, sem flicker.
            applyEntry(cached, agendamentosCache.current?.data ?? []);
            setLoadingCliente(false);
            setLoadingAgendamentos(false);
        } else if (cached) {
            // Cache stale: renderiza enquanto revalida em background, sem spinner.
            applyEntry(cached, agendamentosCache.current?.data ?? []);
            setLoadingCliente(false);
            setLoadingAgendamentos(false);
        } else {
            // Sem cache: limpa states e mostra spinner (comportamento original).
            setLoadingCliente(true);
            setLoadingAgendamentos(true);
            setTasks([]);
            setAgendamentos([]);
            setPaseiosHistorico([]);
        }
        setAddingPasseio(false);

        try {
            const tel = parseInt(telefone, 10);

            // Todas as chamadas em paralelo, incluindo getKanbanColumns
            // (antes era sequencial após o resto — -1 round trip percebido).
            const [clienteData, tasksData, todosAgendamentos, historico, kanban] = await Promise.all([
                getClienteByTelefone(telefone, canal),
                !isNaN(tel) ? getLeadTasks(tel) : Promise.resolve([]),
                (() => {
                    const ac = agendamentosCache.current;
                    if (ac && Date.now() - ac.ts < AGENDAMENTOS_TTL) {
                        return Promise.resolve(ac.data);
                    }
                    return getAgendamentos().then(data => {
                        agendamentosCache.current = { data, ts: Date.now() };
                        return data;
                    });
                })(),
                getPasseiosHistorico(telefone),
                getKanbanColumns(canal),
            ]);

            if (loadClienteVersionRef.current !== version) return;

            const entry: ClienteDetailCacheEntry = {
                data: clienteData,
                tasks: tasksData,
                historico,
                kanban,
                ts: Date.now(),
            };
            clienteCache.current.set(cacheKey, entry);
            applyEntry(entry, todosAgendamentos);
        } catch (err) {
            setToast({ type: "error", text: `Erro ao carregar cliente: ${err}` });
        } finally {
            setLoadingCliente(false);
            setLoadingAgendamentos(false);
        }
    }, []);

    /**
     * Botão voltar do navegador.
     *
     * Com `history.pushState` quem empilha a entrada somos nós, então o
     * `popstate` também é nosso: sem isto a URL voltaria e a tela ficaria no
     * lead anterior — voltar aparentemente sem efeito, que é pior do que não
     * ter histórico nenhum.
     */
    useEffect(() => {
        function aoVoltar() {
            const params = new URLSearchParams(window.location.search);
            const telefone = params.get("telefone");
            setSelectedTelefone(telefone);
            setSelectedCanal(params.get("canal") || CANAL_ATIVO);
            setMobileView(telefone ? "chat" : "list");
        }
        window.addEventListener("popstate", aoVoltar);
        return () => window.removeEventListener("popstate", aoVoltar);
    }, []);

    // No celular, a conversa aberta ocupa a tela toda: o menu de baixo sai.
    // Só CSS lê o atributo (globals.css), e só abaixo de 768px.
    useEffect(() => {
        const raiz = document.documentElement;
        raiz.toggleAttribute("data-conversa-aberta", mobileView === "chat");
        return () => raiz.removeAttribute("data-conversa-aberta");
    }, [mobileView]);

    // Select cliente and mark as read
    const handleSelectCliente = useCallback(
        async (telefone: string, canal: string = "alegrando") => {
            setSelectedTelefone(telefone);
            setSelectedCanal(canal);
            setMobileView("chat");
            setReplyTo(null);
            setEditandoMsg(null);

            // `history.pushState` em vez de `router.push`: a URL existe só para
            // o lead selecionado sobreviver a um F5 e poder ser compartilhado —
            // o estado da tela já é local, e nada aqui depende de re-render do
            // servidor. O `router.push` disparava uma busca do RSC payload a
            // cada troca de lead: uma ida ao serverless que, com a função fria,
            // custava segundos. Continua sendo pushState (e não replaceState)
            // para o botão voltar do navegador percorrer os leads visitados.
            window.history.pushState(
                null,
                "",
                `/conversas?telefone=${telefone}&canal=${canal}`,
            );
        },
        []
    );

    useEffect(() => {
        selectedTelefoneRef.current = selectedTelefone;
        if (selectedTelefone) loadCliente(selectedTelefone, selectedCanal);
    }, [selectedTelefone, selectedCanal, loadCliente]);

    // Marca como lida por qualquer caminho: clique, link com o telefone, botão
    // voltar. Antes só o clique marcava.
    useEffect(() => {
        if (!selectedTelefone) return;
        if (mobileView !== "chat" && !window.matchMedia("(min-width: 768px)").matches) return;
        if (document.visibilityState !== "visible") return;
        marcarLida(String(selectedTelefone), selectedCanal);
    }, [selectedTelefone, selectedCanal, mobileView, marcarLida]);

    // Handlers

    const formatUrl = (val: string | null) => {
        if (!val) return null;
        const url = val.trim();
        if (!url) return null;
        if (!url.startsWith('http')) return `https://${url}`;
        return url;
    };

    function handleSave() {
        if (!selectedTelefone) return;

        const linkedin = formatUrl(form.linkedin);
        const facebook = formatUrl(form.facebook);
        const instagram = formatUrl(form.instagram);

        setForm(f => ({
            ...f,
            linkedin: linkedin || "",
            facebook: facebook || "",
            instagram: instagram || ""
        }));

        startSavingCliente(async () => {
            try {
                await updateCliente(selectedTelefone, {
                    nome: form.nome || null,
                    email: form.email || null,
                    cpf: form.cpf || null,
                    cnpj: form.cnpj || null,
                    status: form.status || null,
                    linkedin,
                    facebook,
                    instagram,
                    endereco: form.endereco || null,
                    responsavel: form.responsavel || null,
                    segundoNumero: form.segundoNumero || null,
                    aniversariante: form.aniversariante || null,
                    instituicao: form.instituicao || null,
                    instituicaoEndereco: form.instituicaoEndereco || null,
                    instituicaoTelefone: form.instituicaoTelefone || null,
                    instituicaoEmail: form.instituicaoEmail || null,
                    diretoraNome: form.diretoraNome || null,
                    diretoraNumero: form.diretoraNumero || null,
                    diretoraEmail: form.diretoraEmail || null,
                    diretoraCpf: form.diretoraCpf || null,
                    coordenadoraNome: form.coordenadoraNome || null,
                    coordenadoraNumero: form.coordenadoraNumero || null,
                    coordenadoraEmail: form.coordenadoraEmail || null,
                    coordenadoraCpf: form.coordenadoraCpf || null,
                    kanbanColumnId: form.kanbanColumnId || null,
                    ultimoPasseio: form.ultimoPasseio || null,
                    followupDias: form.followupDias,
                    followupHora: form.followupHora,
                    followupAtivo: form.followupAtivo,
                }, selectedCanal);
                setToast({ type: "success", text: "Cliente atualizado!" });
                // Atualiza o estado local com o nome que acabou de ser salvo,
                // INCLUSIVE quando vira string vazia (usuário apagou). O fallback
                // anterior `form.nome || c.nome` mantinha o nome antigo no card
                // após o servidor ter recebido NULL — o card ficava "hardcoded".
                const novoNome = form.nome.trim() || null;
                setClientesList((prev) =>
                    prev.map((c) =>
                        String(c.telefone) === String(selectedTelefone) && c.canal === selectedCanal
                            ? { ...c, nome: novoNome }
                            : c
                    )
                );
                // Invalida cache deste cliente — próxima visita vai re-fetch
                // pra refletir os campos editados.
                clienteCache.current.delete(`${selectedTelefone}|${selectedCanal}`);
            } catch (err) {
                setToast({ type: "error", text: `Erro ao salvar: ${err}` });
            }
        });
    }

    function handleToggleIA() {
        if (!selectedTelefone || !cliente) return;
        const newVal = !cliente.iaAtiva;
        startSavingCliente(async () => {
            try {
                await toggleIaAtiva(selectedTelefone, newVal, selectedCanal);
                setCliente((prev) => (prev ? { ...prev, iaAtiva: newVal } : null));
                setClientesList((prev) =>
                    prev.map((c) =>
                        String(c.telefone) === String(selectedTelefone) && c.canal === selectedCanal
                            ? { ...c, iaAtiva: newVal }
                            : c
                    )
                );
                // Invalida cache deste cliente — flag ia_ativa mudou.
                clienteCache.current.delete(`${selectedTelefone}|${selectedCanal}`);
                setToast({
                    type: "success",
                    text: newVal
                        ? "IA reativada — n8n voltará a responder."
                        : "IA pausada — equipe assumiu o atendimento.",
                });
            } catch (err) {
                setToast({ type: "error", text: `Erro: ${err}` });
            }
        });
    }

    // Marca o balão optimistic como falho e registra o retry — clique no
    // balão (ChatWindow → handleRetryFailed) reenvia o mesmo conteúdo.
    function markSendFailed(optimisticId: string | null, retry: () => void) {
        if (!optimisticId) return;
        updateOptimisticRef.current?.(optimisticId, { _failed: true });
        failedRetryRef.current.set(optimisticId, retry);
    }

    function handleRetryFailed(msg: import("@/lib/actions/leads").LeadMessage) {
        const retry = failedRetryRef.current.get(msg.id);
        failedRetryRef.current.delete(msg.id);
        removeOptimisticRef.current?.(msg.id);
        retry?.();
    }

    function sendTextMessage(text: string, currentReply: import("@/lib/actions/leads").LeadMessage | null) {
        if (!cliente?.telefone) return;
        const senderName = "Alegrando";
        const optimisticId = addOptimisticRef.current?.(text, senderName) ?? null;

        (async () => {
            try {
                let res: { success: boolean };
                if (currentReply) {
                    const { replyToMessage } = await import("@/lib/actions/messages");
                    res = await replyToMessage({
                        telefone: cliente.telefone,
                        text,
                        senderName,
                        iaAtiva: cliente.iaAtiva,
                        replyToZapiId: currentReply.zapiMessageId ?? null,
                        replyToContent: currentReply.content,
                        replyToSenderName: currentReply.senderName ?? null,
                        canal: cliente.canal,
                    });
                } else {
                    res = await sendMessage({
                        telefone: cliente.telefone,
                        mensagem: text,
                        sender_name: senderName,
                        iaAtiva: cliente.iaAtiva,
                        canal: cliente.canal,
                    });
                }
                if (!res.success) {
                    markSendFailed(optimisticId, () => sendTextMessage(text, currentReply));
                }
            } catch {
                markSendFailed(optimisticId, () => sendTextMessage(text, currentReply));
            }
        })();
    }

    function handleSendMessage() {
        if (editandoMsg) { void salvarEdicaoMensagem(); return; }
        if (!cliente?.telefone || !chatMessage.trim()) return;
        const text = chatMessage.trim();
        const currentReply = replyTo;
        setChatMessage("");
        setReplyTo(null);
        sendTextMessage(text, currentReply);
    }

    // ========= Edição de mensagem (Z-API, só texto da equipe) =========
    function iniciarEdicaoMensagem(msg: import("@/lib/actions/leads").LeadMessage) {
        if (!editandoMsg) rascunhoAntesDaEdicao.current = chatMessage;
        setReplyTo(null);
        setEditandoMsg(msg);
        setChatMessage(msg.content);
        setTimeout(() => {
            const el = chatInputRef.current;
            if (!el) return;
            el.focus();
            el.setSelectionRange(el.value.length, el.value.length);
        }, 0);
    }

    function cancelarEdicaoMensagem() {
        setEditandoMsg(null);
        setChatMessage(rascunhoAntesDaEdicao.current);
        rascunhoAntesDaEdicao.current = "";
    }

    async function salvarEdicaoMensagem() {
        const msg = editandoMsg;
        const novoTexto = chatMessage.trim();
        if (!msg || !cliente?.telefone) return;
        if (!novoTexto || novoTexto === msg.content) { cancelarEdicaoMensagem(); return; }
        if (!msg.zapiMessageId) {
            setToast({ type: "error", text: "Esta mensagem não tem id do WhatsApp — não dá para editar." });
            cancelarEdicaoMensagem();
            return;
        }

        // Otimista: a bolha muda na hora; o UPDATE do Realtime confirma com o
        // mesmo conteúdo. Falha = volta o texto e avisa (nunca silencioso).
        const anterior = { content: msg.content, editedAt: msg.editedAt ?? null };
        updateOptimisticRef.current?.(msg.id, { content: novoTexto, editedAt: new Date().toISOString() });
        cancelarEdicaoMensagem();
        try {
            const res = await editMessage({
                dbMessageId: msg.id,
                zapiMessageId: msg.zapiMessageId,
                telefone: cliente.telefone,
                novoTexto,
                canal: cliente.canal ?? "alegrando",
            });
            if (!res.success) {
                updateOptimisticRef.current?.(msg.id, anterior);
                setToast({ type: "error", text: res.error ?? "Não deu para editar a mensagem." });
            }
        } catch (err) {
            updateOptimisticRef.current?.(msg.id, anterior);
            setToast({ type: "error", text: `Erro ao editar: ${err}` });
        }
    }

    // ========= Tasks handlers =========
    async function handleAddTask() {
        const text = newTaskText.trim();
        if (!text || !selectedTelefone) return;
        const tempId = `temp-${Date.now()}`;
        setTasks((prev) => [...prev, { id: tempId, text, done: false }]);
        setNewTaskText("");
        const result = await addLeadTask(Number(selectedTelefone), text);
        if (result) {
            setTasks((prev) => prev.map((t) => t.id === tempId ? result : t));
        }
    }

    async function handleToggleTask(id: string) {
        const task = tasks.find((t) => t.id === id);
        if (!task) return;
        setTasks((prev) => prev.map((t) => t.id === id ? { ...t, done: !t.done } : t));
        await toggleLeadTask(id, !task.done);
    }

    async function handleDeleteTask(id: string) {
        setTasks((prev) => prev.filter((t) => t.id !== id));
        await deleteLeadTask(id);
    }

    const pendingTasks = tasks.filter((t) => !t.done);
    const doneTasks = tasks.filter((t) => t.done);
    const sortedTasks = [...pendingTasks, ...doneTasks];
    const allTasksDone = tasks.length > 0 && pendingTasks.length === 0;

    // ========= Agendamentos handler =========
    async function handleDeleteAgendamento(googleEventId: string) {
        setAgendamentos((prev) => prev.filter((a) => a.extendedProps.googleEventId !== googleEventId));
        await deleteAgendamento(googleEventId);
    }

    // ========= Passeios historico handlers =========
    async function handleAddPasseio() {
        if (!selectedTelefone || !novoPasseioDestino || !novoPasseioData) return;
        const result = await addPasseioHistorico(selectedTelefone, novoPasseioDestino, novoPasseioData);
        if (result) {
            setPaseiosHistorico(prev => [result, ...prev]);
            setForm(f => ({ ...f, ultimoPasseio: result.dataPaseio > (f.ultimoPasseio || "") ? result.dataPaseio : f.ultimoPasseio }));
            setNovoPasseioDestino("");
            setNovoPasseioData("");
            setAddingPasseio(false);
            setToast({ type: "success", text: "Passeio registrado!" });
        }
    }

    async function handleDeletePasseio(id: string) {
        if (!selectedTelefone) return;
        await deletePasseioHistorico(id, selectedTelefone);
        setPaseiosHistorico(prev => prev.filter(p => p.id !== id));
        loadCliente(selectedTelefone);
        setToast({ type: "success", text: "Passeio removido." });
    }

    async function handleDeleteCliente() {
        if (!selectedTelefone) return;
        startRunningAction(async () => {
            const result = await deleteCliente(selectedTelefone, selectedCanal);
            if (result.success) {
                // Invalida caches: detalhes do cliente excluído + listas (todas
                // as variações de search/canal podem ter referência a ele).
                clienteCache.current.delete(`${selectedTelefone}|${selectedCanal}`);
                clientesListCache.current.clear();
                setSelectedTelefone(null);
                setCliente(null);
                setMobileView("list");
                setConfirmingDelete(false);
                loadList();
                setToast({ type: "success", text: "Cliente excluído." });
            } else {
                setToast({ type: "error", text: result.error || "Erro ao excluir." });
            }
        });
    }

    async function handleClearMessages() {
        if (!selectedTelefone) return;
        startRunningAction(async () => {
            const result = await clearClienteMessages(selectedTelefone, selectedCanal);
            if (result.success) {
                setConfirmingClearMessages(false);
                setToast({ type: "success", text: "Conversas apagadas." });
            } else {
                setToast({ type: "error", text: result.error || "Erro ao limpar." });
            }
        });
    }

    function handleSendManualFollowup() {
        if (!selectedTelefone) return;
        startRunningAction(async () => {
            try {
                const result = await sendManualFollowup(selectedTelefone);
                if (result.success) {
                    setToast({
                        type: "success",
                        text: result.type === "avaliacao"
                            ? "Mensagem de avaliacao enviada!"
                            : "Follow-up enviado com sucesso!",
                    });
                    loadCliente(selectedTelefone);
                } else {
                    setToast({ type: "error", text: result.error || "Erro ao enviar" });
                }
            } catch {
                setToast({ type: "error", text: "Erro ao enviar follow-up" });
            }
        });
    }

    function handleSendPosPasseio() {
        if (!selectedTelefone || !posPasseioLink.trim()) return;
        startRunningAction(async () => {
            try {
                const result = await sendPosPasseio(selectedTelefone, posPasseioLink);
                if (result.success) {
                    setToast({ type: "success", text: "Mensagem de fotos enviada!" });
                    setForm(f => ({ ...f, posPasseioEnviado: true, posPasseioEnviadoEm: new Date().toISOString() }));
                } else {
                    setToast({ type: "error", text: result.error || "Erro ao enviar." });
                }
            } catch {}
        });
    }

    // ========= File select handler (preview before send) =========

    /**
     * Entrada única da bandeja de anexos do chat.
     *
     * Extraído de `handleFileSelect` para o colar (Ctrl+V) cair exatamente no
     * mesmo lugar do 📎 — limite de tamanho, preview e foco na legenda. Dois
     * caminhos separados divergiriam no primeiro ajuste de limite.
     */
    function adicionarArquivos(files: File[]) {
        if (files.length === 0) return;
        // Teto do WhatsApp (doc da Z-API): 100MB para vídeo e documento. Não é
        // limite nosso — os 10/16MB antigos eram invenção do CRM. Mesma regra
        // para clipe, Ctrl+V e Drive (attachDriveFile, destino chat).
        const WHATSAPP_MAX = 100 * 1024 * 1024;
        for (const file of files) {
            if (file.size > WHATSAPP_MAX) {
                const mb = (file.size / 1024 / 1024).toFixed(0);
                const isVideo = file.type.startsWith("video/");
                setToast({
                    type: "error",
                    text: `"${file.name}" tem ${mb}MB. O WhatsApp aceita até 100MB` +
                        (isVideo ? " — vídeo 4K do celular costuma passar disso; grave em 1080p ou corte o trecho." : "."),
                });
                return;
            }
        }
        const newAttachments: ChatAttachment[] = files.map(file => ({
            kind: "local" as const,
            file,
            preview: file.type.startsWith("image/") || file.type.startsWith("video/")
                ? URL.createObjectURL(file)
                : null,
            caption: "",
            id: Date.now().toString() + Math.random().toString(36).slice(2),
        }));
        setAttachments(prev => [...prev, ...newAttachments]);
        // Auto-focus the caption of the first new attachment
        setTimeout(() => firstCaptionRef.current?.focus(), 50);
    }

    function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
        adicionarArquivos(Array.from(e.target.files || []));
        e.target.value = "";
    }

    /**
     * Colar na caixa do chat.
     *
     * Só intercepta quando o clipboard traz ARQUIVO. Texto — inclusive uma URL
     * de imagem copiada da web — segue o caminho normal e é colado como texto:
     * adivinhar que uma URL colada deveria virar anexo surpreende mais do que
     * ajuda, e quebraria o uso mais comum da caixa, que é colar um endereço pra
     * mandar pra escola.
     *
     * `clipboardData.files` já cobre tanto o print (bitmap `image/png`) quanto o
     * arquivo copiado do explorador de arquivos.
     */
    function handleChatPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
        const arquivos = Array.from(e.clipboardData?.files ?? []);
        if (arquivos.length === 0) return;
        e.preventDefault();
        adicionarArquivos(arquivos);
    }

    /**
     * Quebra de linha do Alt+Enter.
     *
     * `execCommand` em vez de montar a string na mão porque ele passa pela pilha
     * de desfazer do navegador e mantém o cursor onde estava — Ctrl+Z continua
     * funcionando. O `else` cobre o dia em que o navegador aposentar a API: aí o
     * cursor é reposicionado à mão, no frame seguinte, já que o valor só chega
     * ao DOM depois do render do React.
     */
    function inserirQuebraDeLinha() {
        const el = chatInputRef.current;
        if (!el) return;
        el.focus();
        if (document.execCommand("insertText", false, "\n")) return;

        const inicio = el.selectionStart ?? el.value.length;
        const fim = el.selectionEnd ?? inicio;
        const novo = `${el.value.slice(0, inicio)}\n${el.value.slice(fim)}`;
        setChatMessage(novo);
        requestAnimationFrame(() => {
            const alvo = chatInputRef.current;
            if (alvo) alvo.selectionStart = alvo.selectionEnd = inicio + 1;
        });
    }

    // ========= Audio record / send handlers =========
    function handleAudioRecorded(file: File, previewUrl: string) {
        if (file.size > 16 * 1024 * 1024) {
            URL.revokeObjectURL(previewUrl);
            setToast({ type: "error", text: "Áudio muito longo. Máximo 16MB." });
            return;
        }
        setAudioAttachment({ file, previewUrl });
    }

    function handleCancelAudio() {
        if (audioAttachment) URL.revokeObjectURL(audioAttachment.previewUrl);
        setAudioAttachment(null);
    }

    // Envia o áudio com bolha OTIMISTA: aparece na hora (tocando o blob local) e é
    // reconciliada com a URL real do R2 quando a action retorna — sem esperar o
    // ciclo todo (mata o delay percebido).
    function sendAudioCore(file: File, previewUrl: string, senderName: string, telefone: string, canal: string) {
        const optimisticId = addOptimisticRef.current?.(previewUrl, senderName, "audio") ?? null;
        (async () => {
            try {
                const formData = new FormData();
                formData.append("file", file);
                formData.append("telefone", telefone);
                formData.append("sender_name", senderName);
                formData.append("canal", canal);
                const res = await sendAudioMessage(formData);
                if (!res.success) {
                    markSendFailed(optimisticId, () => sendAudioCore(file, previewUrl, senderName, telefone, canal));
                    return;
                }
                // Troca o content pro URL real do R2: o Realtime dedupa por content
                // (se ligado); se off, a bolha persiste já com a URL definitiva.
                if (optimisticId && res.url) {
                    updateOptimisticRef.current?.(optimisticId, { content: res.url, _optimistic: false });
                }
                URL.revokeObjectURL(previewUrl);
            } catch {
                markSendFailed(optimisticId, () => sendAudioCore(file, previewUrl, senderName, telefone, canal));
            }
        })();
    }

    function handleSendAudio() {
        if (!cliente?.telefone || !audioAttachment) return;
        const { file, previewUrl } = audioAttachment;
        const senderName = "Alegrando";
        setAudioAttachment(null); // fecha o preview; a bolha otimista assume
        sendAudioCore(file, previewUrl, senderName, cliente.telefone, cliente.canal ?? "alegrando");
    }

    // ========= Send attachments handler =========
    // Até este tamanho o arquivo sobe pela server action (server → R2, com dedup);
    // acima, sobe direto browser→R2 via presigned PUT (next.config libera 10MB de
    // body na server action). O path >10MB exige CORS de PUT no bucket R2.
    const DIRECT_UPLOAD_THRESHOLD = 10 * 1024 * 1024;

    async function sendAttachment(att: ChatAttachment) {
        if (!cliente?.telefone) return;
        const senderName = "Alegrando";
        const mime = mimeDe(att);
        const isVideo = mime.startsWith("video/");
        const isImage = mime.startsWith("image/");
        const mediaType: "image" | "video" | "document" = isImage ? "image" : isVideo ? "video" : "document";
        const caption = att.caption.trim();

        // Item do Drive: já está no R2, no prefixo chat-<canal>/<telefone>/ que a
        // guarda de sendUploadedFileMessage exige. Não há upload a refazer —
        // baixar e re-subir seria queimar banda duas vezes pelo mesmo arquivo.
        if (att.kind === "remote") {
            const optimisticContent = mediaType === "document"
                ? `${att.url}|||${att.name}`
                : (caption ? `${att.url}|||${caption}` : att.url);
            const optId = addOptimisticRef.current?.(optimisticContent, senderName, mediaType) ?? null;
            try {
                const res = await sendUploadedFileMessage({
                    path: att.path,
                    telefone: cliente.telefone,
                    canal: cliente.canal ?? "alegrando",
                    caption: att.caption,
                    mediaType,
                    fileName: att.name,
                    mimeType: att.mime,
                    senderName,
                });
                if (res.success) {
                    if (optId && res.content) {
                        updateOptimisticRef.current?.(optId, { content: res.content, _optimistic: false });
                    } else if (optId) {
                        removeOptimisticRef.current?.(optId);
                    }
                } else if (optId) {
                    markSendFailed(optId, () => { void sendAttachment(att); });
                } else {
                    setToast({ type: "error", text: res.error || "Erro ao enviar arquivo." });
                }
            } catch (err) {
                if (optId) markSendFailed(optId, () => { void sendAttachment(att); });
                else setToast({ type: "error", text: `Erro ao enviar arquivo: ${err}` });
            }
            return;
        }

        // Bolha OTIMISTA pra TODO tipo (imagem/vídeo/documento): aparece na hora
        // usando o arquivo local — mata o delay percebido (upload R2 + envio +
        // insert). Imagem/vídeo reusam o object URL do preview; documento cria um
        // agora pra renderizar o card (nome/ícone/preview de PDF). É reconciliada
        // in-place com a URL real do R2 quando a action retorna (padrão do áudio):
        // o content passa a bater com o eco do Realtime, que então substitui esta
        // bolha sem flicker nem duplicata.
        const localUrl = att.preview ?? URL.createObjectURL(att.file);
        const optimisticContent = mediaType === "document"
            ? `${localUrl}|||${att.file.name}` // nome real no card enquanto envia
            : (caption ? `${localUrl}|||${caption}` : localUrl);
        const optimisticId = addOptimisticRef.current?.(optimisticContent, senderName, mediaType) ?? null;

        // Falha = o próprio balão fica marcado com retry (clique reenvia) — sem banner.
        const markFailed = (errText: string) => {
            if (optimisticId) {
                markSendFailed(optimisticId, () => { void sendAttachment(att); });
            } else {
                setToast({ type: "error", text: errText });
            }
        };

        try {
            let res: { success: boolean; error?: string; content?: string };

            if (att.file.size > DIRECT_UPLOAD_THRESHOLD) {
                const signed = await createSignedUploadUrl(att.file.name, cliente.telefone, cliente.canal ?? "alegrando", att.file.type);
                if (!signed.success || !signed.path || !signed.signedUrl) {
                    markFailed(signed.error || "Falha ao preparar upload.");
                    return;
                }
                // PUT direto no R2 via presigned URL. O Content-Type precisa bater
                // com o que foi assinado no server (senão o R2 recusa a assinatura).
                try {
                    const putRes = await fetch(signed.signedUrl, {
                        method: "PUT",
                        body: att.file,
                        headers: { "Content-Type": att.file.type || "application/octet-stream" },
                    });
                    if (!putRes.ok) {
                        markFailed(`Falha no upload: ${putRes.status}`);
                        return;
                    }
                } catch (err) {
                    markFailed(`Falha no upload: ${String(err)}`);
                    return;
                }
                res = await sendUploadedFileMessage({
                    path: signed.path,
                    telefone: cliente.telefone,
                    canal: cliente.canal ?? "alegrando",
                    caption: att.caption,
                    mediaType,
                    fileName: att.file.name,
                    mimeType: att.file.type,
                    senderName,
                });
            } else {
                const formData = new FormData();
                formData.append("file", att.file);
                formData.append("telefone", cliente.telefone);
                formData.append("sender_name", senderName);
                formData.append("caption", att.caption);
                formData.append("canal", cliente.canal ?? "alegrando");
                res = await sendFileMessage(formData);
            }

            if (res.success) {
                // Reconcilia in-place: troca o preview local pela URL/content REAL
                // do R2. O content bate com o eco do Realtime → a bolha definitiva
                // substitui esta sem flicker; se o Realtime atrasar/estiver off, a
                // bolha já mostra a mídia real (não some).
                if (optimisticId && res.content) {
                    updateOptimisticRef.current?.(optimisticId, { content: res.content, _optimistic: false });
                } else if (optimisticId) {
                    // Defensivo (action não devolveu content): remove e deixa o Realtime trazer.
                    removeOptimisticRef.current?.(optimisticId);
                }
                // Reconciliado: o object URL local não é mais referenciado → revoga.
                URL.revokeObjectURL(localUrl);
            } else {
                markFailed(res.error || "Erro ao enviar arquivo.");
            }
        } catch (err) {
            markFailed(`Erro ao enviar arquivo: ${err}`);
        }
    }

    /**
     * Editor de imagem sobre um item da bandeja.
     *
     * Item `remote` (Drive) não tem `File`, mas o bucket R2 manda CORS para
     * localhost:3000 e para crm.alegrando.cloud — medido —, então dá pra buscar
     * os bytes direto, sem passar por proxy. Editado, o item VIRA `local` e
     * segue o caminho normal de upload.
     */
    async function abrirEditor(id: string) {
        const att = attachments.find(a => a.id === id);
        if (!att) return;
        if (att.kind === "local") { setEditandoAnexoId(id); return; }
        try {
            const r = await fetch(att.url);
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const file = new File([await r.blob()], att.name, { type: att.mime });
            setAttachments(prev => prev.map(a => a.id === id
                ? { kind: "local", id: a.id, caption: a.caption, preview: att.url, file }
                : a));
            setEditandoAnexoId(id);
        } catch (err) {
            // Falha aqui não pode ser silenciosa: o lápis some sem explicação.
            setToast({ type: "error", text: `Não deu para abrir a imagem para edição: ${err}` });
        }
    }

    function salvarEdicao(id: string, r: { file: File; legenda: string; estado: EditState }) {
        setAttachments(prev => prev.map(a => {
            if (a.id !== id || a.kind !== "local") return a;
            // Guarda o ORIGINAL na primeira edição: reabrir parte sempre dele,
            // então editar duas vezes não empilha perda de qualidade.
            const original = a.original ?? a.file;
            if (a.preview?.startsWith("blob:")) URL.revokeObjectURL(a.preview);
            return {
                ...a, file: r.file, original, edits: r.estado,
                caption: r.legenda, preview: URL.createObjectURL(r.file),
            };
        }));
        setEditandoAnexoId(null);
    }

    function handleSendAttachments() {
        if (!cliente?.telefone || attachments.length === 0) return;
        if (isSendingFile) return; // guard contra duplo-clique
        const toSend = attachments;
        setIsSendingFile(true);
        setAttachments([]); // limpa preview imediatamente para impedir reenvio

        (async () => {
            try {
                for (const att of toSend) {
                    await sendAttachment(att);
                }
            } finally {
                setIsSendingFile(false);
            }
        })();
    }


    // =============================================
    // RENDER
    // =============================================
    const detailPanelContent = selectedTelefone && cliente ? (
        <ClienteDetailPanel
            cliente={cliente}
            selectedTelefone={selectedTelefone}
            form={form}
            tasks={tasks}
            passeiosHistorico={passeiosHistorico}
            agendamentos={agendamentos}
            kanbanColumns={kanbanColumns}
            loadingAgendamentos={loadingAgendamentos}
            posPasseioLink={posPasseioLink}
            addingPasseio={addingPasseio}
            novoPasseioDestino={novoPasseioDestino}
            novoPasseioData={novoPasseioData}
            confirmingDelete={confirmingDelete}
            confirmingClearMessages={confirmingClearMessages}
            isRunningAction={isRunningAction}
            isSavingCliente={isSavingCliente}
            newTaskText={newTaskText}
            onFormChange={(updates) => setForm((f) => ({ ...f, ...updates }))}
            onSave={handleSave}
            onToggleIA={handleToggleIA}
            onAddTask={handleAddTask}
            onToggleTask={handleToggleTask}
            onDeleteTask={handleDeleteTask}
            onDeleteAgendamento={handleDeleteAgendamento}
            onAddPasseio={handleAddPasseio}
            onDeletePasseio={handleDeletePasseio}
            onDeleteCliente={handleDeleteCliente}
            onClearMessages={handleClearMessages}
            onSendManualFollowup={handleSendManualFollowup}
            onSendPosPasseio={handleSendPosPasseio}
            setPosPasseioLink={setPosPasseioLink}
            setAddingPasseio={setAddingPasseio}
            setNovoPasseioDestino={setNovoPasseioDestino}
            setNovoPasseioData={setNovoPasseioData}
            setConfirmingDelete={setConfirmingDelete}
            setConfirmingClearMessages={setConfirmingClearMessages}
            setNewTaskText={setNewTaskText}
            startSavingCliente={(fn) => startSavingCliente(fn)}
            startRunningAction={(fn) => startRunningAction(fn)}
            onToast={setToast}
            onEmailLidoLocal={(quantidade) => {
                // Otimista, como o toggle de tag logo abaixo: a lista não é
                // recarregada só por causa disso. Se a contagem sair de sincro
                // (duas abas abertas, por exemplo), o próximo carregamento da
                // lista corrige — o número vem do banco.
                markOptimisticChange();
                setClientesList((prev) =>
                    prev.map((c) =>
                        String(c.telefone) === String(selectedTelefone) &&
                        c.canal === selectedCanal
                            ? {
                                  ...c,
                                  emailUnreadCount: Math.max(
                                      0,
                                      c.emailUnreadCount - quantidade,
                                  ),
                              }
                            : c,
                    ),
                );
            }}
            focusField={searchParams.get("focus")}
            leadLabels={cliente.labels}
            availableLabels={availableLabels}
            onLabelToggleLocal={(labelId, action) => {
                markOptimisticChange();
                // 1. Cliente atual (badge no painel)
                setCliente((prev) => {
                    if (!prev) return prev;
                    if (action === "add") {
                        const label = availableLabels.find((l) => l.id === labelId);
                        if (!label) return prev;
                        if ((prev.labels || []).some((l) => l.id === labelId)) return prev;
                        return {
                            ...prev,
                            labels: [
                                ...(prev.labels || []),
                                { id: label.id, name: label.name, color: label.color },
                            ],
                        };
                    }
                    return {
                        ...prev,
                        labels: (prev.labels || []).filter((l) => l.id !== labelId),
                    };
                });
                // 2. Item na lista lateral (badge na sidebar)
                setClientesList((prev) =>
                    prev.map((c) => {
                        if (
                            String(c.telefone) !== String(selectedTelefone) ||
                            c.canal !== selectedCanal
                        ) {
                            return c;
                        }
                        if (action === "add") {
                            const label = availableLabels.find((l) => l.id === labelId);
                            if (!label) return c;
                            if ((c.labels || []).some((l) => l.id === labelId)) return c;
                            return {
                                ...c,
                                labels: [
                                    ...(c.labels || []),
                                    { id: label.id, name: label.name, color: label.color },
                                ],
                            };
                        }
                        return {
                            ...c,
                            labels: (c.labels || []).filter((l) => l.id !== labelId),
                        };
                    })
                );
                // 3. Invalida cache pro próximo load reler do servidor.
                clienteCache.current.delete(`${selectedTelefone}|${selectedCanal}`);
                clientesListCache.current.clear();
            }}
            onLabelCreatedLocal={(label) => {
                markOptimisticChange();
                setAvailableLabels((prev) => {
                    if (prev.some((l) => l.id === label.id)) return prev;
                    return [...prev, label].sort((a, b) => a.name.localeCompare(b.name));
                });
            }}
            onLabelUpdatedLocal={(labelId, updates) => {
                markOptimisticChange();
                setAvailableLabels((prev) =>
                    prev.map((l) => (l.id === labelId ? { ...l, ...updates } : l))
                );
                setClientesList((prev) =>
                    prev.map((c) => ({
                        ...c,
                        labels: (c.labels || []).map((l) =>
                            l.id === labelId
                                ? {
                                      id: l.id,
                                      name: updates.name ?? l.name,
                                      color: updates.color ?? l.color,
                                  }
                                : l
                        ),
                    }))
                );
                setCliente((prev) =>
                    prev
                        ? {
                              ...prev,
                              labels: (prev.labels || []).map((l) =>
                                  l.id === labelId
                                      ? {
                                            id: l.id,
                                            name: updates.name ?? l.name,
                                            color: updates.color ?? l.color,
                                        }
                                      : l
                              ),
                          }
                        : prev
                );
                clientesListCache.current.clear();
                if (selectedTelefone) {
                    clienteCache.current.delete(`${selectedTelefone}|${selectedCanal}`);
                }
            }}
            onLabelDeletedLocal={(labelId) => {
                markOptimisticChange();
                setAvailableLabels((prev) => prev.filter((l) => l.id !== labelId));
                setClientesList((prev) =>
                    prev.map((c) => ({
                        ...c,
                        labels: (c.labels || []).filter((l) => l.id !== labelId),
                    }))
                );
                setCliente((prev) =>
                    prev
                        ? {
                              ...prev,
                              labels: (prev.labels || []).filter((l) => l.id !== labelId),
                          }
                        : prev
                );
                setLabelFiltro((prev) => prev.filter((id) => id !== labelId));
                clientesListCache.current.clear();
            }}
        />
    ) : (
        <div className="flex flex-col items-center justify-center h-full text-center px-6">
            <p className="text-sm text-[#6366F1] dark:text-[#94a3b8]">
                Selecione um cliente para ver os detalhes
            </p>
        </div>
    );

    const buscaPorNumero = searchTerm.replace(/\D/g, "").length >= 3;
    const temRecorte = !!searchTerm || iaFiltro !== "todos" || tipoFiltro !== "todos" || labelFiltro.length > 0;
    const vazio: ListaVaziaProps = temRecorte
        ? {
            titulo: "Nada encontrado",
            texto: searchTerm ? `Nenhuma conversa com “${searchTerm}” nesta lista.` : "Nenhuma conversa com esses filtros.",
            acao: {
                rotulo: "Limpar busca e filtros",
                aoClicar: () => { setBusca(""); setIaFiltro("todos"); setTipoFiltro("todos"); filtrarPorTags([]); },
            },
        }
        : aba === "aguardando"
          ? { titulo: "Ninguém esperando", texto: "Todo mundo que escreveu nos últimos 7 dias já teve resposta." }
          : aba === "nao_lidas"
            ? { titulo: "Tudo lido", texto: "As mensagens novas aparecem aqui." }
            : aba === "favoritos"
              ? { titulo: "Nenhum favorito", texto: "Toque na estrela de uma conversa para guardar aqui." }
              : aba === "emails"
                ? { titulo: "Nenhum e-mail novo", texto: "As respostas de e-mail ainda não lidas aparecem aqui." }
                : { titulo: "Nenhuma conversa ainda", texto: "Crie um lead ou espere a primeira mensagem." };

    return (
        // `data-tela-cheia` tira a margem e o teto de largura do layout do app.
        <div data-tela-cheia className="flex h-[calc(100dvh-var(--menu-baixo))] overflow-hidden bg-background">
            {/* =================== LEFT: CLIENTE LIST =================== */}
            <div className={cn(
                "w-full shrink-0 md:w-[325px] lg:w-[350px] xl:w-[372px] md:border-r border-[#E6DDCD] dark:border-[#2d3347] flex-col bg-[#F6F1E7] dark:bg-[#141c2c]",
                mobileView === "list" ? "flex" : "hidden md:flex"
            )}>
                <ListaCabecalho
                    busca={busca}
                    onBusca={setBusca}
                    filtros={{
                        ordem: sortOrder, onOrdem: setSortOrder,
                        ia: iaFiltro, onIa: setIaFiltro,
                        tipo: tipoFiltro, onTipo: setTipoFiltro,
                        tags: labelFiltro, onTags: filtrarPorTags,
                        todasAsTags: availableLabels,
                    }}
                    aba={aba}
                    onAba={setAba}
                    contagens={contagens}
                    carregandoContagens={contagensDesatualizadas}
                    onNovoLead={() => setShowNewLeadModal(true)}
                    onCriarTag={() => setShowCriarTagModal(true)}
                    onRespostas={() => setShowRespostasModal(true)}
                />

                {/* Disparo por tag: o público sai das tags ligadas (o modal
                    mostra e deixa desmarcar quem for). */}
                {labelFiltro.length > 0 && (
                    <button
                        type="button"
                        onClick={() => setEmailBlastOpen(true)}
                        className="mx-3 mb-3 flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#FF6B2C] px-4 text-[13px] font-bold text-[#171614] transition-colors hover:bg-[#FF8350] outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]"
                    >
                        <Mail className="h-4 w-4" />
                        <span className="truncate">
                            {labelFiltro.length === 1 ? "Enviar e-mail para esta tag" : `Enviar e-mail para ${labelFiltro.length} tags`}
                        </span>
                    </button>
                )}

                {/* List */}
                <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-3 pb-3 pt-0.5">
                    {loading || showFilterSkeleton ? (
                        <LeadListSkeleton count={7} />
                    ) : erroLista ? (
                        <ListaVazia
                            titulo="Não deu para carregar as conversas"
                            texto="Nada foi perdido. Confira a internet e tente de novo."
                            acao={{ rotulo: "Tentar de novo", aoClicar: () => void loadList() }}
                        />
                    ) : sortedLeads.length === 0 && clientesList.length >= totalEfetivo ? (
                        <ListaVazia {...vazio} />
                    ) : (
                        <div className="flex flex-col gap-1.5">
                            {sortedLeads.map((item) => (
                                <LeadListItem
                                    key={`${item.telefone.toString()}__${item.canal}`}
                                    item={item}
                                    isSelected={selectedTelefone === item.telefone.toString() && selectedCanal === item.canal}
                                    onClick={() => handleSelectCliente(item.telefone.toString(), item.canal)}
                                    tick={tick}
                                    onToggleFavorito={() => void favoritar(item)}
                                    mostrarTelefone={buscaPorNumero}
                                />
                            ))}
                            {clientesList.length < totalEfetivo && (
                                <div ref={loadMoreRef} className="flex justify-center py-4">
                                    {loadingMore && (
                                        <span className="flex items-center gap-1.5 text-xs text-[#6366F1] dark:text-[#94a3b8]">
                                            <Loader2 className="w-3 h-3 animate-spin" />
                                            Carregando...
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* =================== CENTER: CHAT =================== */}
            <div className={cn(
                "flex-1 flex-col min-w-0 bg-background overflow-x-hidden bento-enter [animation-delay:150ms]",
                mobileView === "chat" ? "flex" : "hidden md:flex"
            )}>
                {!selectedTelefone ? (
                    // Empty state
                    <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
                        <div className="w-16 h-16 rounded-2xl bg-card flex items-center justify-center mb-4">
                            <MessageSquare className="w-8 h-8 text-[#9B9A97] dark:text-[#64748b]" />
                        </div>
                        <h3 className="font-display text-lg font-semibold text-[#6366F1] dark:text-[#94a3b8]">
                            Selecione uma conversa
                        </h3>
                        <p className="text-sm text-[#6366F1] dark:text-[#94a3b8] mt-1 max-w-xs">
                            Clique em um cliente na lista à esquerda para ver o histórico de mensagens.
                        </p>
                    </div>
                ) : loadingCliente ? (
                    <div className="flex-1 flex items-center justify-center">
                        <Loader2 className="w-6 h-6 animate-spin text-brand-400" />
                    </div>
                ) : cliente ? (
                    <>
                        {/* Chat Header */}
                        <div className="px-3 md:px-5 py-3.5 border-b-2 border-border shrink-0 flex items-center justify-between bg-background/80 gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                                <button
                                    onClick={() => setMobileView("list")}
                                    className="md:hidden p-1.5 rounded-lg hover:bg-[#EEF2FF] dark:hover:bg-[#1e2536] text-[#6366F1] dark:text-[#94a3b8] hover:text-[#191918] dark:hover:text-white transition-colors shrink-0"
                                >
                                    <ArrowLeft className="w-5 h-5" />
                                </button>
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className={cn(
                                        "w-10 h-10 rounded-full shrink-0 border overflow-hidden flex items-center justify-center text-sm font-bold",
                                        isGroupTelefone(cliente.telefone)
                                            ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-400"
                                            : "bg-[#E0E7FF] dark:bg-[#2d3347] border-[#A5B4FC] dark:border-[#4a5568] text-[#191918] dark:text-white"
                                    )}>
                                        {isValidPhotoUrl(cliente.fotoUrl) ? (
                                            <Image
                                                src={cliente.fotoUrl}
                                                alt={cliente.nome || "avatar"}
                                                width={40}
                                                height={40}
                                                className="w-full h-full object-cover"
                                                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                                                unoptimized={cliente.fotoUrl.includes("pps.whatsapp.net")}
                                            />
                                        ) : isGroupTelefone(cliente.telefone) ? (
                                            <Users className="w-5 h-5" />
                                        ) : (
                                            (cliente.nome || String(cliente.telefone)).charAt(0).toUpperCase()
                                        )}
                                    </div>
                                    <div className="min-w-0">
                                        <h3 className="font-display text-base font-bold text-[#191918] dark:text-white leading-tight truncate tracking-tight">
                                            {cliente.nome || "Sem nome"}
                                        </h3>
                                        <p className="text-xs text-[#191918] dark:text-white font-mono font-medium tracking-wide mt-0.5">
                                            {isGroupTelefone(cliente.telefone) ? "Grupo WhatsApp" : cliente.telefone}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                                {/* Search in conversation */}
                                <button
                                    onClick={() => window.dispatchEvent(new Event("chat-search-open"))}
                                    className="p-2 rounded-lg hover:bg-[#EEF2FF] dark:hover:bg-[#1e2536] text-[#6366F1] dark:text-[#94a3b8] hover:text-[#191918] dark:hover:text-white transition-colors"
                                    title="Buscar na conversa"
                                >
                                    <Search className="w-4 h-4" />
                                </button>

                                {/* Mobile: details button */}
                                <button
                                    onClick={() => setMobileDetailsOpen(true)}
                                    title="Dados do cliente"
                                    aria-label="Dados do cliente"
                                    className="lg:hidden p-2 rounded-lg hover:bg-[#EEF2FF] dark:hover:bg-[#1e2536] text-[#6366F1] dark:text-[#94a3b8] hover:text-[#191918] dark:hover:text-white transition-colors"
                                >
                                    <PanelRightOpen className="w-5 h-5" />
                                </button>

                                {/* AI Toggle */}
                                {(
                                    <div
                                        className={cn(
                                            "hidden md:flex items-center gap-3 px-3 py-2 rounded-xl border-2 transition-colors",
                                            cliente.iaAtiva
                                                ? "bg-emerald-500/15 border-emerald-500/50"
                                                : "bg-orange-500/15 border-orange-500/50"
                                        )}
                                    >
                                        <div className="flex items-center gap-2">
                                            {cliente.iaAtiva ? (
                                                <Bot className="w-4 h-4 text-emerald-400" />
                                            ) : (
                                                <UserRound className="w-4 h-4 text-orange-400" />
                                            )}
                                            <span
                                                className={cn(
                                                    "text-xs font-semibold",
                                                    cliente.iaAtiva ? "text-emerald-300" : "text-orange-300"
                                                )}
                                            >
                                                {cliente.iaAtiva ? "IA Ativa" : "Modo Manual"}
                                            </span>
                                        </div>
                                        <Switch
                                            checked={cliente.iaAtiva}
                                            onCheckedChange={handleToggleIA}
                                            className="data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-orange-500"
                                        />
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Toast */}
                        {toast && (
                            <div
                                className={cn(
                                    "mx-5 mt-2 px-4 py-2 rounded-lg flex items-center gap-2 text-xs font-medium animate-in fade-in slide-in-from-top-2",
                                    toast.type === "success"
                                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                        : "bg-red-500/20 text-red-300 border border-red-500/30"
                                )}
                            >
                                {toast.type === "success" ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                )}
                                {toast.text}
                            </div>
                        )}

                        {/* Messages — Realtime via Supabase */}
                        <ChatWindow
                            key={cliente.telefone}
                            telefone={cliente.telefone}
                            canal={cliente.canal}
                            leadName={cliente.nome}
                            onReady={(fns) => {
                                addOptimisticRef.current = fns.addOptimisticMessage;
                                removeOptimisticRef.current = fns.removeMessageById;
                                updateOptimisticRef.current = fns.updateMessageById;
                            }}
                            onReply={(msg) => setReplyTo(msg)}
                            onRetryFailed={handleRetryFailed}
                            onEdit={cliente.canal !== "festas" ? iniciarEdicaoMensagem : undefined}
                        />

                        {/* Audio preview */}
                        {audioAttachment && (
                            <div className="px-5 py-3 border-t border-border/50 bg-[#F7F7F5] dark:bg-[#0f1829]/60 flex items-center gap-3">
                                <AudioPlayer src={audioAttachment.previewUrl} variant="sent" className="flex-1" />
                                <button
                                    onClick={handleCancelAudio}
                                    className="p-1.5 rounded-lg text-[#6366F1] dark:text-[#94a3b8] hover:text-[#191918] dark:hover:text-white hover:bg-[#EEF2FF] dark:hover:bg-[#1e2536] transition-colors shrink-0"
                                    title="Cancelar"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                                <button
                                    onClick={handleSendAudio}
                                    className="flex items-center justify-center h-9 px-3 rounded-lg bg-brand-500 text-[#191918] dark:text-white text-sm font-semibold hover:bg-brand-600 transition-colors shadow shadow-brand-500/25 shrink-0 gap-1.5"
                                >
                                    <Send className="w-3.5 h-3.5" />
                                    Enviar
                                </button>
                            </div>
                        )}

                        {/* Attachment preview area */}
                        {attachments.length > 0 && (
                            <AttachmentPreview
                                attachments={attachments}
                                firstCaptionRef={firstCaptionRef}
                                onRemove={(id) => setAttachments(prev => prev.filter(a => a.id !== id))}
                                onCaptionChange={(id, caption) => setAttachments(prev =>
                                    prev.map(a => a.id === id ? { ...a, caption } : a)
                                )}
                                onSend={handleSendAttachments}
                                onEdit={(id) => { void abrirEditor(id); }}
                            />
                        )}

                        {/* Editor de imagem — overlay sobre a tela inteira.
                            Só monta com item local (o remote vira local em abrirEditor). */}
                        {(() => {
                            const alvo = attachments.find(a => a.id === editandoAnexoId);
                            if (!alvo || alvo.kind !== "local") return null;
                            return (
                                <ImageEditor
                                    key={alvo.id}
                                    file={alvo.original ?? alvo.file}
                                    legendaInicial={alvo.caption}
                                    estadoInicial={alvo.edits ?? null}
                                    onCancelar={() => setEditandoAnexoId(null)}
                                    onSalvar={(r) => salvarEdicao(alvo.id, r)}
                                />
                            );
                        })()}

                        {/* Edição: faixa igual à do reply, com o texto original e o X pra cancelar */}
                        {editandoMsg && (
                            <div className="px-5 py-2 border-t border-border/50 bg-[#F7F7F5] dark:bg-[#0f1829]/60 flex items-center gap-2">
                                <div className="w-1 h-8 rounded-full bg-[#6366F1] shrink-0" />
                                <div className="flex-1 min-w-0">
                                    <p className="text-[11px] font-medium text-[#6366F1]">Editando mensagem</p>
                                    <p className="text-xs text-[#6366F1] dark:text-[#94a3b8] truncate">{editandoMsg.content}</p>
                                </div>
                                <button
                                    onClick={cancelarEdicaoMensagem}
                                    title="Cancelar edição (Esc)"
                                    className="p-1 text-[#6366F1] dark:text-[#94a3b8] hover:text-[#191918] dark:hover:text-white transition-colors shrink-0"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        )}

                        {/* Reply preview */}
                        {replyTo && (

                            <div className="px-5 py-2 border-t border-border/50 bg-[#F7F7F5] dark:bg-[#0f1829]/60 flex items-center gap-2">
                                <div className="w-1 h-8 rounded-full bg-brand-500 shrink-0" />
                                <div className="flex-1 min-w-0">
                                    <p className="text-[11px] font-medium text-brand-400">
                                        Respondendo a {replyTo.senderName || (replyTo.senderType === "lead" || replyTo.senderType === "cliente" ? "Cliente" : "Equipe")}
                                    </p>
                                    <p className="text-xs text-[#6366F1] dark:text-[#94a3b8] truncate">{replyTo.content}</p>
                                </div>
                                <button
                                    onClick={() => setReplyTo(null)}
                                    className="p-1 text-[#6366F1] dark:text-[#94a3b8] hover:text-[#191918] dark:hover:text-white transition-colors shrink-0"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        )}

                        {/* Input */}
                        <div className="px-5 py-3 border-t-2 border-border shrink-0 bg-background/80">
                            {/* `items-end` e não `items-center`: a caixa cresce pra
                                cima ao quebrar linha, e os botões precisam ficar
                                colados na base junto com a última linha. Em
                                repouso tudo tem h-10, então o visual é o mesmo. */}
                            <div className="relative flex gap-2 items-end">
                                {/* Menu da "/" — acima da caixa, sem roubar o foco. */}
                                <RespostasRapidasMenu menu={menuRespostas} onGerenciar={() => setShowRespostasModal(true)} />
                                {/* Emoji picker */}
                                <EmojiPickerInput
                                    onEmojiSelect={(emoji) => setChatMessage((prev) => prev + emoji)}
                                    triggerClassName={BOTAO_RODAPE}
                                />
                                {/* File attachment */}
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    multiple
                                    accept="image/*,video/*,application/pdf,.doc,.docx"
                                    className="hidden"
                                    onChange={handleFileSelect}
                                />
                                {!isRecordingAudio && (
                                    <button
                                        onClick={() => fileInputRef.current?.click()}
                                        disabled={cliente.iaAtiva}
                                        className={cn(
                                            BOTAO_RODAPE,
                                            attachments.length > 0 && "bg-brand-500/20 border-brand-500/50 text-brand-400"
                                        )}
                                        title="Anexar arquivo"
                                    >
                                        <Paperclip className="w-4 h-4" />
                                    </button>
                                )}
                                {/* Drive: cai na MESMA bandeja do clipe, como item `remote`
                                    (o arquivo já foi republicado no R2 pelo attachDriveFile). */}
                                {!isRecordingAudio && !cliente.iaAtiva && (
                                    <DrivePickerButton
                                        className={BOTAO_RODAPE}
                                        destino={{
                                            tipo: "chat",
                                            telefone: cliente.telefone,
                                            canal: cliente.canal ?? "alegrando",
                                        }}
                                        onError={(m) => setToast({ type: "error", text: m })}
                                        onAttach={(a) => {
                                            const mime = a.mimeType ?? "application/octet-stream";
                                            setAttachments((prev) => [...prev, {
                                                kind: "remote",
                                                id: Date.now().toString() + Math.random().toString(36).slice(2),
                                                caption: "",
                                                // O bucket é público e manda CORS, então a URL do R2
                                                // serve direto como preview — sem baixar de novo.
                                                preview: mime.startsWith("image/") || mime.startsWith("video/")
                                                    ? a.url : null,
                                                path: a.path,
                                                url: a.url,
                                                name: a.filename,
                                                mime,
                                                size: a.size ?? 0,
                                            }]);
                                            setTimeout(() => firstCaptionRef.current?.focus(), 50);
                                        }}
                                    />
                                )}
                                <AudioRecorder
                                    disabled={cliente.iaAtiva || !!audioAttachment}
                                    onRecorded={handleAudioRecorded}
                                    onRecordingChange={setIsRecordingAudio}
                                    onError={(msg) => setToast({ type: "error", text: msg })}
                                />
                                {!isRecordingAudio && (
                                    <>
                                        <textarea
                                            ref={registrarCaixa}
                                            rows={1}
                                            value={chatMessage}
                                            onChange={(e) => setChatMessage(e.target.value)}
                                            onPaste={handleChatPaste}
                                            disabled={cliente.iaAtiva || attachments.length > 0}
                                            placeholder={
                                                cliente.iaAtiva
                                                    ? "Pause a IA para enviar manualmente..."
                                                    : editandoMsg
                                                        ? "Edite a mensagem e pressione Enter"
                                                    : attachments.length > 0
                                                        ? "Adicione legenda nos arquivos acima ou clique em enviar"
                                                        : "Digite uma mensagem..."
                                            }
                                            // Sem barra de rolagem visível: a
                                            // caixa cresce até 5 linhas e, daí
                                            // pra frente, rola pela roda do
                                            // mouse. A barra ocupava espaço ao
                                            // lado do botão de enviar e não
                                            // acrescentava nada.
                                            className="rounded-xl flex-1 min-h-10 resize-none overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border px-3 py-2 text-sm leading-6 shadow-xs outline-none transition-[color,box-shadow] disabled:cursor-not-allowed disabled:opacity-50 bg-[#EEF2FF] dark:bg-[#1e2536] border-[#A5B4FC] dark:border-[#4a5568] text-[#191918] dark:text-white placeholder:text-[#6366F1] dark:placeholder:text-[#94a3b8] focus:border-brand-500 focus:ring-[3px] focus:ring-brand-500/20"
                                            onKeyDown={(e) => {
                                                // Acento morto e IME: enquanto a
                                                // composição está aberta, a tecla é
                                                // do teclado, não nossa. Sem esta
                                                // guarda, digitar "não" no ABNT2
                                                // podia enviar no meio da palavra.
                                                // `keyCode 229` cobre o Safari, que
                                                // nem sempre popula `isComposing`.
                                                // Vale para Enter E para o menu da
                                                // "/", por isso vem antes de tudo.
                                                if (e.nativeEvent.isComposing || e.keyCode === 229) return;

                                                // Menu da "/" aberto: ↑/↓/Enter/Esc
                                                // são dele. `true` = consumiu.
                                                if (menuRespostas.onKeyDown(e)) return;

                                                if (e.key === "Escape" && editandoMsg) { e.preventDefault(); cancelarEdicaoMensagem(); return; }
                                                if (e.key !== "Enter") return;

                                                // Shift+Enter: o textarea já quebra
                                                // linha sozinho. Deixar o default
                                                // correr preserva o desfazer nativo
                                                // e o cursor no meio do texto.
                                                if (e.shiftKey) return;

                                                // Alt+Enter NÃO tem quebra por
                                                // padrão — ao contrário do Shift, o
                                                // navegador engole a tecla. Por isso
                                                // este ramo insere na mão, e não
                                                // basta um `return` como o de cima.
                                                if (e.altKey) {
                                                    e.preventDefault();
                                                    inserirQuebraDeLinha();
                                                    return;
                                                }

                                                if (e.ctrlKey || e.metaKey) return;

                                                if (!cliente.iaAtiva && attachments.length === 0) {
                                                    e.preventDefault();
                                                    handleSendMessage();
                                                }
                                            }}
                                        />
                                        <button
                                            onClick={attachments.length > 0 ? handleSendAttachments : handleSendMessage}
                                            disabled={
                                                isSendingMessage ||
                                                isSendingFile ||
                                                cliente.iaAtiva ||
                                                (attachments.length === 0 && !chatMessage.trim())
                                            }
                                            className="flex items-center justify-center w-10 h-10 rounded-xl bg-brand-500 text-[#191918] dark:text-white hover:bg-brand-600 disabled:opacity-50 transition-colors shadow-lg shadow-brand-500/25 shrink-0"
                                        >
                                            {isSendingMessage || isSendingFile ? (
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                            ) : (
                                                <Send className="w-4 h-4" />
                                            )}
                                        </button>
                                    </>
                                )}
                            </div>
                            <p className="text-[10px] text-[#9B9A97] dark:text-[#64748b] mt-1.5 text-center">
                                {cliente.iaAtiva
                                    ? "IA ativa — pause para enviar mensagens manualmente"
                                    : "Enter envia · Alt+Enter (ou Shift+Enter) quebra linha · 📎 ou Ctrl+V para anexar · / respostas rápidas"}
                            </p>
                        </div>
                    </>
                ) : null}
            </div>

            {/* =================== RIGHT: DETAILS (desktop) =================== */}
            {/* Recolhível: o chat (flex-1) reflowa sozinho; transition na largura
                dá o ajuste suave. Em mobile o painel continua como Sheet. */}
            {/* Coluna fixa só a partir de `lg`, e não de `md`, por aritmética:
                a 768px sobram 656px de conteúdo, e lista (350) + detalhes (300)
                + bordas já somam 654 — o chat ficava com 6px, ilegível. Entre
                768 e 1023 os detalhes continuam a um toque, pelo mesmo Sheet
                que o mobile usa. */}
            <div className={cn(
                "hidden lg:flex flex-col border-l-2 border-border bg-background bento-enter [animation-delay:300ms] transition-all duration-300 overflow-hidden",
                detailsCollapsed ? "w-[44px] min-w-[44px]" : "w-[300px] min-w-[300px]"
            )}>
                {detailsCollapsed ? (
                    <button
                        onClick={() => setDetailsCollapsed(false)}
                        title="Expandir dados do cliente"
                        className="mt-3 mx-auto p-2 rounded-lg hover:bg-[#EEF2FF] dark:hover:bg-[#1e2536] text-[#6366F1] dark:text-[#94a3b8] hover:text-[#191918] dark:hover:text-white transition-colors"
                    >
                        <PanelRightOpen className="w-4 h-4" />
                    </button>
                ) : (
                    <>
                        <div className="flex justify-end px-2 pt-2 shrink-0">
                            <button
                                onClick={() => setDetailsCollapsed(true)}
                                title="Recolher dados do cliente"
                                className="p-1.5 rounded-lg hover:bg-[#EEF2FF] dark:hover:bg-[#1e2536] text-[#6366F1] dark:text-[#94a3b8] hover:text-[#191918] dark:hover:text-white transition-colors"
                            >
                                <PanelRightClose className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="flex-1 overflow-y-auto">
                            {detailPanelContent}
                        </div>
                    </>
                )}
            </div>

            {/* =================== MOBILE: Details Sheet =================== */}
            <Sheet open={mobileDetailsOpen} onOpenChange={setMobileDetailsOpen}>
                {/* As guardas existem por causa do campo de responder e-mail que
                    vive aqui dentro: a barra de formatação e o Google Picker são
                    portalizados no body, e sem isto o Radix leria um clique neles
                    como "fora" e fecharia o painel com o rascunho junto. */}
                <SheetContent
                    side="right"
                    className="w-[320px] max-w-[90vw] bg-background border-border overflow-y-auto p-0 lg:hidden"
                    onPointerDownOutside={ignorarSeForPortalDeEmail}
                    onInteractOutside={ignorarSeForPortalDeEmail}
                    onFocusOutside={ignorarSeForPortalDeEmail}
                    onEscapeKeyDown={(e) => {
                        if (isGooglePickerOpen()) e.preventDefault();
                    }}
                >
                    {detailPanelContent}
                </SheetContent>
            </Sheet>

            {/* =================== NEW LEAD MODAL =================== */}
            {showNewLeadModal && (
                <NovoLeadModal
                    onClose={() => { setShowNewLeadModal(false); }}
                    onCreated={(tel, canal) => { loadList(); handleSelectCliente(tel, canal); }}
                    onToast={setToast}
                />
            )}

            {showCriarTagModal && (
                <CriarTagModal
                    onClose={() => setShowCriarTagModal(false)}
                    availableLabels={availableLabels}
                    onUpdated={(labelId, updates) => {
                        markOptimisticChange();
                        setAvailableLabels((prev) =>
                            prev.map((l) => (l.id === labelId ? { ...l, ...updates } : l)).sort((a, b) => a.name.localeCompare(b.name)),
                        );
                        clienteCache.current.delete(`${selectedTelefone}|${selectedCanal}`);
                        clientesListCache.current.clear();
                    }}
                    onCreated={(label) => {
                        markOptimisticChange();
                        setAvailableLabels((prev) =>
                            prev.some((l) => l.id === label.id) ? prev : [...prev, label].sort((a, b) => a.name.localeCompare(b.name)),
                        );
                    }}
                    onToast={setToast}
                />
            )}

            {showRespostasModal && (
                <RespostasRapidasModal
                    onClose={() => setShowRespostasModal(false)}
                    onChanged={() => { void menuRespostas.recarregar(); }}
                    onToast={setToast}
                />
            )}

            {/* =================== DISPARO DE E-MAIL (POR TAG) =================== */}
            <EmailComposeModal
                open={emailBlastOpen}
                onOpenChange={setEmailBlastOpen}
                target={{
                    mode: "tags",
                    labelIds: labelFiltro,
                    availableLabels,
                    canal: canalFiltro,
                }}
                onToast={setToast}
            />
        </div>
    );
}

