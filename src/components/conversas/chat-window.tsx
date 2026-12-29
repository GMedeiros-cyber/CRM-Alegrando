"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ChevronDown, ChevronUp, Loader2, Pin, Search, X } from "lucide-react";
import { useLeadMessages } from "@/hooks/useLeadMessages";
import type { LeadMessage } from "@/lib/actions/leads";
import { deleteMessage, pinMessage, reactToMessage } from "@/lib/actions/messages";
import { acharTermo, APAGADA, textoParaCopiar, textoVisivel } from "@/lib/texto-mensagem";
import { cn } from "@/lib/utils";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { isGroupTelefone } from "./lead-list-item";
import { Balao, EU } from "./mensagem-balao";
import type { AcoesDaMensagem } from "./mensagem-menu";
import { JanelaApagar, JanelaFixar, JanelaPdf, type DuracaoFixada } from "./chat-janelas";

export interface ChatWindowHandles {
    addOptimisticMessage: (content: string, senderName?: string, mediaType?: LeadMessage["mediaType"]) => string;
    removeMessageById: (id: string) => void;
    updateMessageById: (id: string, updates: Partial<LeadMessage>) => void;
    /** Relê o servidor: fecha o balão de envio se o aviso do Realtime não veio. */
    sincronizar: () => Promise<void>;
}

interface ChatWindowProps {
    telefone: string;
    canal?: string;
    onReady: (fns: ChatWindowHandles) => void;
    onReply: (msg: LeadMessage) => void;
    onRetryFailed: (msg: LeadMessage) => void;
    /** Editar texto da equipe (Z-API). Ausente = o menu não oferece. */
    onEdit?: (msg: LeadMessage) => void;
    onAviso: (tipo: "success" | "error", texto: string) => void;
}

const FOCO = "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]";
const REDONDO = cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#171614] transition-colors hover:bg-[#EFE8DB] disabled:opacity-35 dark:text-[#cbd5e1] dark:hover:bg-[#2d3347]", FOCO);
/** Até esta distância do fim, mensagem nova rola a tela sozinha. */
const PERTO_DO_FIM = 120;
/** Mensagens da mesma pessoa dentro deste intervalo formam um bloco só. */
const MESMO_BLOCO_MS = 5 * 60_000;

const diaDe = (m: LeadMessage) => (m.createdAt ? new Date(m.createdAt).toDateString() : "");

function rotuloDoDia(data: Date): string {
    const hoje = new Date();
    const dias = Math.round((new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime()
        - new Date(data.getFullYear(), data.getMonth(), data.getDate()).getTime()) / 86_400_000);
    if (dias === 0) return "Hoje";
    if (dias === 1) return "Ontem";
    if (dias > 1 && dias < 7) {
        const s = data.toLocaleDateString("pt-BR", { weekday: "long" });
        return s.charAt(0).toUpperCase() + s.slice(1);
    }
    return data.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function mesmoBloco(a: LeadMessage | undefined, b: LeadMessage | undefined): boolean {
    return !!a && !!b
        && a.senderType === b.senderType
        && a.senderName === b.senderName
        && diaDe(a) === diaDe(b)
        && Math.abs((b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)) < MESMO_BLOCO_MS;
}

function Aviso({ titulo, texto, acao }: { titulo: string; texto: string; acao?: { rotulo: string; aoClicar: () => void } }) {
    return (
        <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <p className="font-titulo text-[16px] font-semibold text-[#171614] dark:text-white">{titulo}</p>
            <p className="mt-1 max-w-[260px] text-[13px] leading-5 text-[#676057] dark:text-[#94a3b8]">{texto}</p>
            {acao && <button type="button" onClick={acao.aoClicar} className={cn("mt-4 h-10 rounded-full bg-[#171614] px-4 text-[13px] font-bold text-white hover:bg-[#2E2B27] dark:bg-white dark:text-[#171614]", FOCO)}>{acao.rotulo}</button>}
        </div>
    );
}

export function ChatWindow({ telefone, canal, onReady, onReply, onRetryFailed, onEdit, onAviso }: ChatWindowProps) {
    const {
        messages, loading, erro, recarregar, sincronizar, hasMore, loadingMore, loadOlder,
        addOptimisticMessage, updateMessageById, removeMessageById,
    } = useLeadMessages(telefone, canal);
    const grupo = isGroupTelefone(telefone);

    const [imagem, setImagem] = useState<{ url: string; name: string } | null>(null);
    const [pdf, setPdf] = useState<{ url: string; nome: string } | null>(null);
    const [fixando, setFixando] = useState<LeadMessage | null>(null);
    const [apagando, setApagando] = useState<LeadMessage | null>(null);

    // Os avisos do pai mudam a cada tecla digitada; os balões não podem
    // redesenhar por isso, então leem sempre a versão mais nova daqui.
    const pai = useRef({ onReply, onRetryFailed, onEdit, onAviso });
    useEffect(() => { pai.current = { onReply, onRetryFailed, onEdit, onAviso }; });

    useEffect(() => {
        onReady({ addOptimisticMessage, removeMessageById, updateMessageById, sincronizar });
    }, [onReady, addOptimisticMessage, removeMessageById, updateMessageById, sincronizar]);

    // ===== Rolagem =====
    const areaRef = useRef<HTMLDivElement>(null);
    const conteudoRef = useRef<HTMLDivElement>(null);
    const pertoDoFim = useRef(true);
    const [longeDoFim, setLongeDoFim] = useState(false);
    const [novas, setNovas] = useState(0);
    const antes = useRef<{ primeira?: string; ultima?: string; altura: number }>({ altura: 0 });

    const irAoFim = useCallback((suave = false) => {
        const area = areaRef.current;
        if (!area) return;
        pertoDoFim.current = true;
        setNovas(0);
        area.scrollTo({ top: area.scrollHeight, behavior: suave ? "smooth" : "auto" });
    }, []);

    // Só rola quando faz sentido. Antes qualquer mudança (reagir, fixar, carregar
    // as antigas) jogava a pessoa para o fim da conversa.
    useLayoutEffect(() => {
        const area = areaRef.current;
        if (!area || messages.length === 0) return;
        const primeira = messages[0].id;
        const ultima = messages[messages.length - 1];
        const a = antes.current;
        if (a.ultima === undefined) {
            irAoFim();
        } else if (ultima.id !== a.ultima) {
            const daEquipe = ultima.id.startsWith("optimistic-");
            if (daEquipe || pertoDoFim.current) irAoFim();
            else {
                const desde = messages.findIndex((m) => m.id === a.ultima);
                if (desde !== -1) setNovas((n) => n + messages.length - 1 - desde);
            }
        } else if (primeira !== a.primeira) {
            // Entraram antigas em cima: segura a mensagem que estava sendo lida.
            area.scrollTop += area.scrollHeight - a.altura;
        }
        antes.current = { primeira, ultima: ultima.id, altura: area.scrollHeight };
    }, [messages, irAoFim]);

    // Foto que termina de carregar e teclado que abre mudam a altura: quem
    // estava no fim continua no fim.
    useEffect(() => {
        const area = areaRef.current, conteudo = conteudoRef.current;
        if (!area || !conteudo) return;
        const obs = new ResizeObserver(() => {
            if (pertoDoFim.current) area.scrollTop = area.scrollHeight;
            antes.current.altura = area.scrollHeight;
        });
        obs.observe(area);
        obs.observe(conteudo);
        return () => obs.disconnect();
    }, [loading, messages.length === 0]); // eslint-disable-line react-hooks/exhaustive-deps

    function aoRolar() {
        const area = areaRef.current;
        if (!area) return;
        const falta = area.scrollHeight - area.scrollTop - area.clientHeight;
        pertoDoFim.current = falta < PERTO_DO_FIM;
        setLongeDoFim(falta > 400);
        if (pertoDoFim.current) setNovas(0);
    }

    const irPara = useCallback((id: string) => {
        const alvo = areaRef.current?.querySelector<HTMLElement>(`[data-msg="${CSS.escape(id)}"]`);
        if (!alvo) return;
        pertoDoFim.current = false;
        alvo.scrollIntoView({ behavior: "smooth", block: "center" });
        alvo.animate([{ backgroundColor: "rgba(255,216,77,.45)" }, { backgroundColor: "transparent" }], { duration: 1600, easing: "ease-out" });
    }, []);

    async function carregarAntigas() {
        try {
            await loadOlder();
        } catch (err) {
            console.error("[chat] mensagens anteriores:", err);
            onAviso("error", "Não deu para carregar as mensagens anteriores.");
        }
    }

    // ===== Busca =====
    const [buscando, setBuscando] = useState(false);
    const [termo, setTermo] = useState("");
    /** Conta a partir da mais recente, que é o que a pessoa costuma procurar. */
    const [posicao, setPosicao] = useState(0);
    const achadas = useMemo(() => {
        if (termo.trim().length < 2) return [];
        return messages.filter((m) => m.content !== APAGADA && acharTermo(textoVisivel(m), termo).length > 0).map((m) => m.id).reverse();
    }, [messages, termo]);
    const indice = achadas.length ? Math.min(posicao, achadas.length - 1) : -1;
    const atual = achadas[indice];
    useEffect(() => {
        if (!atual) return;
        const alvo = areaRef.current?.querySelector(`[data-msg="${CSS.escape(atual)}"]`);
        pertoDoFim.current = false;
        alvo?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, [atual]);
    useEffect(() => {
        const abrir = () => setBuscando(true);
        window.addEventListener("chat-search-open", abrir);
        return () => window.removeEventListener("chat-search-open", abrir);
    }, []);
    const andar = (passo: number) => { if (achadas.length) setPosicao((indice + passo + achadas.length) % achadas.length); };
    const fecharBusca = () => { setBuscando(false); setTermo(""); setPosicao(0); };

    // ===== Ações =====
    const reagir = useCallback(async (m: LeadMessage, emoji: string) => {
        const anterior = m.reactions ?? {};
        const nova: Record<string, string[]> = {};
        for (const [e, quem] of Object.entries(anterior)) {
            const resto = quem.filter((u) => u !== EU);
            if (resto.length) nova[e] = resto;
        }
        if (emoji) nova[emoji] = [...(nova[emoji] ?? []), EU];
        updateMessageById(m.id, { reactions: nova });
        try {
            const r = await reactToMessage({ dbMessageId: m.id, zapiMessageId: m.zapiMessageId ?? null, emoji, telefone, userId: EU, canal, currentReactions: anterior });
            if (!r.success) throw new Error(r.error);
            if (r.newReactions) updateMessageById(m.id, { reactions: r.newReactions });
        } catch (err) {
            console.error("[chat] reagir:", err);
            updateMessageById(m.id, { reactions: anterior });
            pai.current.onAviso("error", "O WhatsApp não aceitou a reação.");
        }
    }, [telefone, canal, updateMessageById]);

    const mudarFixada = useCallback(async (m: LeadMessage, fixar: boolean, duration?: DuracaoFixada) => {
        updateMessageById(m.id, { pinned: fixar });
        try {
            const r = await pinMessage({ dbMessageId: m.id, zapiMessageId: m.zapiMessageId ?? null, telefone, pin: fixar, duration, canal });
            if (!r.success) throw new Error(r.error);
            if (r.aviso) pai.current.onAviso("error", r.aviso);
        } catch (err) {
            console.error("[chat] fixar:", err);
            updateMessageById(m.id, { pinned: !fixar });
            pai.current.onAviso("error", fixar ? "Não deu para fixar a mensagem." : "Não deu para desafixar a mensagem.");
        }
    }, [telefone, canal, updateMessageById]);

    const copiar = useCallback(async (m: LeadMessage) => {
        try {
            await navigator.clipboard.writeText(textoParaCopiar(m));
            pai.current.onAviso("success", "Copiado");
        } catch {
            pai.current.onAviso("error", "O navegador não deixou copiar.");
        }
    }, []);

    async function apagar(paraTodos: boolean) {
        const m = apagando;
        if (!m) return;
        setApagando(null);
        // Marca nos dois casos em vez de sumir: se falhar, é só desfazer.
        updateMessageById(m.id, { content: APAGADA, mediaType: "text" });
        try {
            const r = await deleteMessage({ dbMessageId: m.id, zapiMessageId: m.zapiMessageId ?? null, telefone, owner: paraTodos, canal, mediaType: m.mediaType, content: m.content });
            if (!r.success) throw new Error(r.error);
            if (!paraTodos) removeMessageById(m.id);
        } catch (err) {
            console.error("[chat] apagar:", err);
            updateMessageById(m.id, { content: m.content, mediaType: m.mediaType });
            onAviso("error", paraTodos ? "O WhatsApp não aceitou apagar. O cliente ainda vê a mensagem." : "Não deu para apagar a mensagem.");
        }
    }

    const temEdicao = !!onEdit;
    const acoes = useMemo<AcoesDaMensagem>(() => ({
        responder: (m) => pai.current.onReply(m),
        copiar: (m) => void copiar(m),
        fixar: (m) => { if (m.pinned) void mudarFixada(m, false); else setFixando(m); },
        apagar: setApagando,
        reagir: (m, e) => void reagir(m, e),
        editar: temEdicao ? (m) => pai.current.onEdit?.(m) : undefined,
    }), [copiar, mudarFixada, reagir, temEdicao]);
    const reenviar = useCallback((m: LeadMessage) => pai.current.onRetryFailed(m), []);
    const descartar = useCallback((m: LeadMessage) => removeMessageById(m.id), [removeMessageById]);

    const fixadas = messages.filter((m) => m.pinned && m.content !== APAGADA);
    // Clicar no aviso percorre as fixadas, da mais nova para a mais antiga.
    const [qualFixada, setQualFixada] = useState(0);
    const fixada = fixadas.length ? fixadas[fixadas.length - 1 - (qualFixada % fixadas.length)] : null;

    if (loading) {
        return (
            <div className="flex flex-1 flex-col justify-end gap-3 p-5" aria-busy="true" aria-label="Carregando a conversa">
                {["w-[46%]", "w-[58%] self-end", "w-[38%]", "w-[50%] self-end"].map((c, i) => (
                    <div key={i} className={cn("h-12 animate-pulse rounded-[18px] bg-[#F6F1E7] dark:bg-[#2d3347]", c)} />
                ))}
            </div>
        );
    }
    if (erro) return <Aviso titulo="Não deu para abrir a conversa" texto="As mensagens estão guardadas. Confira a internet e tente de novo." acao={{ rotulo: "Tentar de novo", aoClicar: recarregar }} />;
    if (messages.length === 0) return <Aviso titulo="Nenhuma mensagem ainda" texto="Escreva aqui embaixo para começar a conversa." />;

    return (
        <div className="relative flex min-h-0 flex-1 flex-col">
            {fixada && (
                <div className="flex shrink-0 items-center gap-2 border-b border-[#E6DDCD] pl-4 pr-2 dark:border-[#3d4a60]">
                    <Pin className="h-4 w-4 shrink-0 text-[#B23C0C] dark:text-[#FF9A6E]" />
                    <button type="button" onClick={() => { irPara(fixada.id); setQualFixada((n) => n + 1); }} className={cn("min-w-0 flex-1 truncate rounded-lg py-3 text-left text-[13px] font-semibold text-[#171614] dark:text-white", FOCO)}>
                        {fixadas.length > 1 && <span className="text-[#676057] dark:text-[#94a3b8]">{fixadas.length} fixadas: </span>}
                        {textoVisivel(fixada)}
                    </button>
                    <button type="button" onClick={() => void mudarFixada(fixada, false)} aria-label="Desafixar" title="Desafixar" className={REDONDO}><X className="h-4 w-4" /></button>
                </div>
            )}

            {buscando && (
                <div role="search" className="shrink-0 border-b border-[#E6DDCD] px-3 py-2 dark:border-[#3d4a60]">
                    <div className="flex items-center gap-1">
                        <div className="relative min-w-0 flex-1">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#676057] dark:text-[#94a3b8]" />
                            <input
                                autoFocus
                                value={termo}
                                onChange={(e) => { setTermo(e.target.value); setPosicao(0); }}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") { e.preventDefault(); andar(e.shiftKey ? -1 : 1); }
                                    if (e.key === "Escape") fecharBusca();
                                }}
                                placeholder="Buscar na conversa"
                                aria-label="Buscar na conversa"
                                className={cn("h-10 w-full rounded-[14px] bg-[#F6F1E7] pl-9 pr-3 text-[14px] text-[#171614] placeholder:text-[#676057] dark:bg-[#0f1829] dark:text-white dark:placeholder:text-[#94a3b8] [@media(hover:none)]:text-[16px]", FOCO)}
                            />
                        </div>
                        {termo.trim().length > 1 && <span aria-live="polite" className="shrink-0 px-1 text-[12.5px] font-semibold tabular-nums text-[#676057] dark:text-[#94a3b8]">{achadas.length ? `${indice + 1} de ${achadas.length}` : "Nada"}</span>}
                        <button type="button" onClick={() => andar(1)} disabled={!achadas.length} aria-label="Mais antiga" title="Mais antiga (Enter)" className={REDONDO}><ChevronUp className="h-4 w-4" /></button>
                        <button type="button" onClick={() => andar(-1)} disabled={!achadas.length} aria-label="Mais recente" title="Mais recente (Shift+Enter)" className={REDONDO}><ChevronDown className="h-4 w-4" /></button>
                        <button type="button" onClick={fecharBusca} aria-label="Fechar busca" title="Fechar (Esc)" className={REDONDO}><X className="h-4 w-4" /></button>
                    </div>
                    {hasMore && termo.trim().length > 1 && (
                        <button type="button" onClick={() => void carregarAntigas()} disabled={loadingMore} className={cn("mt-1 min-h-9 rounded-full px-2 text-left text-[12.5px] font-semibold text-[#B23C0C] underline underline-offset-2 dark:text-[#FF9A6E]", FOCO)}>
                            {loadingMore ? "Carregando…" : `Busca nas últimas ${messages.length} mensagens. Incluir mais antigas`}
                        </button>
                    )}
                </div>
            )}

            <div ref={areaRef} onScroll={aoRolar} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [overflow-anchor:none]">
                <div ref={conteudoRef} role="log" aria-label="Mensagens" className="flex min-h-full flex-col px-3.5 pb-3 pt-4 md:px-[18px]">
                    {hasMore && (
                        <button type="button" onClick={() => void carregarAntigas()} disabled={loadingMore} className={cn("mb-2 flex h-9 items-center gap-2 self-center rounded-full bg-[#F6F1E7] px-4 text-[12.5px] font-bold text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#2d3347] dark:text-[#cbd5e1]", FOCO)}>
                            {loadingMore ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ChevronUp className="h-3.5 w-3.5" />}
                            {loadingMore ? "Carregando" : "Mensagens anteriores"}
                        </button>
                    )}
                    <div className="flex-1" />
                    {messages.map((m, i) => {
                        const anterior = messages[i - 1];
                        const mudouODia = !!m.createdAt && (!anterior || diaDe(anterior) !== diaDe(m));
                        return (
                            <div key={m.id}>
                                {mudouODia && (
                                    <p className="mx-auto mb-1 mt-4 w-fit select-none rounded-full bg-[#F6F1E7] px-3 py-1 text-[11.5px] font-semibold text-[#676057] dark:bg-[#2d3347] dark:text-[#C9C1B3]">{rotuloDoDia(new Date(m.createdAt!))}</p>
                                )}
                                <Balao
                                    mensagem={m}
                                    abre={!mesmoBloco(anterior, m)}
                                    fecha={!mesmoBloco(m, messages[i + 1])}
                                    grupo={grupo}
                                    atual={m.id === atual}
                                    busca={termo.trim().length > 1 ? termo : ""}
                                    acoes={acoes}
                                    onImagem={setImagem}
                                    onPdf={setPdf}
                                    onReenviar={reenviar}
                                    onDescartar={descartar}
                                />
                            </div>
                        );
                    })}
                </div>
            </div>

            {(longeDoFim || novas > 0) && (
                <button
                    type="button"
                    onClick={() => irAoFim(true)}
                    aria-label={novas ? `${novas} novas, ir para o fim` : "Ir para o fim"}
                    className={cn("absolute bottom-3 right-4 flex h-11 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold shadow-lg shadow-black/15 animate-in fade-in zoom-in-90", FOCO, novas ? "bg-[#FF6B2C] pr-4 text-[#171614]" : "bg-[#171614] text-white dark:bg-white dark:text-[#171614]")}
                >
                    <ArrowDown className="h-[18px] w-[18px]" />
                    {novas > 0 && `${novas} ${novas === 1 ? "nova" : "novas"}`}
                </button>
            )}

            <JanelaFixar aberta={!!fixando} onFechar={() => setFixando(null)} onFixar={(d) => { if (fixando) void mudarFixada(fixando, true, d); setFixando(null); }} />
            <JanelaApagar aberta={!!apagando} podeParaTodos={!!apagando?.zapiMessageId} onApagar={(t) => void apagar(t)} onFechar={() => setApagando(null)} />
            <JanelaPdf pdf={pdf} onFechar={() => setPdf(null)} />
            <ImageLightbox preview={imagem} onClose={() => setImagem(null)} />
        </div>
    );
}
