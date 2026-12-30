import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/lib/supabase/client";
import type { LeadMessage } from "@/lib/actions/leads";
import { ehOtimista, juntarMensagens, type Mexidas } from "@/lib/juntar-mensagens";

export function useLeadMessages(telefone: string, canal: string = "alegrando") {
    const [messages, setMessages] = useState<LeadMessage[]>([]);
    const [loading, setLoading] = useState(true);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const oldestCreatedAt = useRef<string | null>(null);
    const [erro, setErro] = useState(false);
    const [tentativa, setTentativa] = useState(0);
    const mexidas = useRef<Mexidas>(new Map());

    /**
     * Relê a última página e encaixa no que está na tela.
     *
     * O Realtime não reenvia o que passou enquanto o notebook dormia ou a rede
     * caiu: sem isto, a conversa aberta ficava sem as mensagens até trocar de
     * lead. Também fecha o balão de envio cujo aviso nunca chegou.
     */
    const sincronizar = useCallback(async () => {
        const desde = Date.now();
        const { data, error } = await fetchMessagePage(telefone, canal, null);
        if (error || !data) {
            console.warn("[messages] sincronização falhou:", error?.message);
            return;
        }
        const pagina = mapRows(data).reverse();
        setMessages((prev) => juntarMensagens(prev, pagina, { paginaCheia: data.length === 100, mexidas: mexidas.current, desde }));
    }, [telefone, canal]);

    useEffect(() => {
        let isMounted = true;
        setMessages([]);
        setErro(false);
        setHasMore(false);
        oldestCreatedAt.current = null;
        mexidas.current = new Map();
        const mexidasDaqui = mexidas.current;

        async function fetchInitial() {
            const desde = Date.now();
            try {
                setLoading(true);
                const { data, error } = await fetchMessagePage(telefone, canal, null);
                if (isMounted && error) {
                    // Falha não é conversa vazia: a tela avisa e deixa repetir.
                    console.error("[messages] Erro ao carregar mensagens:", error.message);
                    setErro(true);
                } else if (isMounted && data) {
                    if (data.length === 100) {
                        setHasMore(true);
                        oldestCreatedAt.current = data[data.length - 1].created_at as string;
                    } else {
                        setHasMore(false);
                    }
                    // Junta, e não troca: o que chegou enquanto a conversa abria já está na tela.
                    setMessages((prev) => juntarMensagens(prev, mapRows(data).reverse(), { paginaCheia: false, mexidas: mexidasDaqui, desde }));
                }
            } catch (err) {
                console.error("[messages] Erro ao carregar mensagens:", err);
                if (isMounted) setErro(true);
            } finally {
                if (isMounted) setLoading(false);
            }
        }

        fetchInitial();
        let caiu = false;

        // Inscreve no Supabase Realtime para a tabela messages filtrado pelo telefone
        // Realtime do Supabase só permite um filtro — filtramos canal localmente.
        const channel = supabase
            .channel(`public:messages:telefone_${telefone}_${canal}`)
            .on(
                "postgres_changes",
                {
                    event: "UPDATE",
                    schema: "public",
                    table: "messages",
                    filter: `telefone=eq.${telefone}`,
                },
                (payload) => {
                    const updated = payload.new;
                    if (updated.canal && updated.canal !== canal) return;
                    const meta = updated.metadata as Record<string, unknown> | null;
                    if (isMounted) {
                        mexidasDaqui.set(updated.id as string, { em: Date.now(), por: "aviso" });
                        setMessages((prev) =>
                            prev.map((m) =>
                                m.id === updated.id
                                    ? {
                                        ...m,
                                        content: updated.content as string,
                                        // Nulo = sem reações. Ausente = não mudou. Antes o vazio era
                                        // ignorado, e a reação que o cliente tirava ficava na tela.
                                        reactions: "reactions" in updated
                                            ? ((updated.reactions as Record<string, string[]> | null) ?? {})
                                            : m.reactions,
                                        pinned: updated.pinned === true,
                                        zapiMessageId: (meta?.messageId as string) ?? m.zapiMessageId,
                                        editedAt: (meta?.editedAt as string) ?? m.editedAt ?? null,
                                    }
                                    : m
                            )
                        );
                    }
                }
            )
            .on(
                "postgres_changes",
                {
                    event: "DELETE",
                    schema: "public",
                    table: "messages",
                    filter: `telefone=eq.${telefone}`,
                },
                (payload) => {
                    const deleted = payload.old;
                    if (isMounted && deleted?.id) {
                        mexidasDaqui.set(deleted.id as string, { em: Date.now(), por: "apagada" });
                        setMessages((prev) => prev.filter((m) => m.id !== deleted.id));
                    }
                }
            )
            .on(
                "postgres_changes",
                {
                    event: "INSERT",
                    schema: "public",
                    table: "messages",
                    filter: `telefone=eq.${telefone}`,
                },
                (payload) => {
                    const newMsg = payload.new;
                    if (newMsg.canal && newMsg.canal !== canal) return;
                    const meta = newMsg.metadata as Record<string, unknown> | null;
                    const formattedMsg: LeadMessage = {
                        id: newMsg.id,
                        senderType: newMsg.sender_type,
                        senderName: newMsg.sender_name,
                        content: newMsg.content,
                        mediaType: newMsg.media_type || "text",
                        createdAt: newMsg.created_at ? new Date(newMsg.created_at) : null,
                        createdBy: newMsg.created_by ?? null,
                        zapiMessageId: (meta?.messageId as string) ?? null,
                        reactions: (newMsg.reactions as Record<string, string[]>) ?? {},
                        pinned: newMsg.pinned === true,
                        replyTo: (meta?.replyTo as { content: string; senderName: string | null }) ?? null,
                        audioSeconds: typeof meta?.audioSeconds === "number" ? (meta.audioSeconds as number) : undefined,
                        editedAt: (meta?.editedAt as string) ?? null,
                    };

                    if (isMounted) {
                        mexidasDaqui.set(formattedMsg.id, { em: Date.now(), por: "aviso" });
                        setMessages((prev) => {
                            if (prev.some(m => m.id === formattedMsg.id)) return prev;

                            // Remove optimistic placeholder when the real equipe/humano message arrives.
                            // "equipe" = mensagem enviada pela equipe (via CRM ou celular físico).
                            let base = prev;
                            const isTeamMessage = formattedMsg.senderType === "equipe" || formattedMsg.senderType === "humano";
                            if (isTeamMessage) {
                                const sixtySecondsAgo = Date.now() - 60000;

                                // Evita duplicata: CRM salva direto (created_by != null) e o
                                // webhook fromMe do ZAPI pode chegar logo depois (created_by = null).
                                // Só é eco se UMA das duas veio do webhook (sem autor). Duas do CRM
                                // com o mesmo texto são dois envios: "Ok" e "Ok" de novo sumia.
                                const isDuplicate = prev.some(m => {
                                    if (ehOtimista(m)) return false;
                                    if (!m.createdBy === !formattedMsg.createdBy) return false;
                                    if (m.senderType !== formattedMsg.senderType) return false;
                                    if (m.content !== formattedMsg.content) return false;
                                    const msgTime = m.createdAt ? new Date(m.createdAt).getTime() : 0;
                                    return msgTime > sixtySecondsAgo;
                                });
                                if (isDuplicate) return prev;

                                // Fecha o balão mais antigo com o mesmo texto, demore quanto
                                // demorar. O limite de 5s deixava dois balões em envio lento.
                                const pendente = prev.findIndex((m) =>
                                    ehOtimista(m) && !m._failed && m.content === formattedMsg.content);
                                base = prev.filter((_, i) => i !== pendente);
                            }

                            const next = [...base, formattedMsg].sort((a, b) => {
                                const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                                const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                                return dateA - dateB;
                            });
                            return next;
                        });
                    }
                }
            )
            .subscribe((status) => {
                if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
                    console.warn(`[messages] Realtime da conversa ${status}.`);
                    caiu = true;
                } else if (status === "SUBSCRIBED" && caiu) {
                    caiu = false;
                    void sincronizar();
                }
            });

        const aoVoltar = () => { if (document.visibilityState === "visible") void sincronizar(); };
        document.addEventListener("visibilitychange", aoVoltar);

        return () => {
            isMounted = false;
            document.removeEventListener("visibilitychange", aoVoltar);
            supabase.removeChannel(channel);
        };
    }, [telefone, canal, tentativa, sincronizar]);

    const loadOlder = useCallback(async () => {
        if (!hasMore || loadingMore || !oldestCreatedAt.current) return;
        setLoadingMore(true);
        try {
            const { data, error } = await fetchMessagePage(telefone, canal, oldestCreatedAt.current);
            if (error) throw new Error(error.message);
            if (data) {
                const mapped = mapRows(data).reverse();
                setMessages((prev) => {
                    const ids = new Set(prev.map((m) => m.id));
                    return [...mapped.filter((m) => !ids.has(m.id)), ...prev];
                });
                if (data.length === 100) {
                    oldestCreatedAt.current = data[data.length - 1].created_at as string;
                } else {
                    setHasMore(false);
                    oldestCreatedAt.current = null;
                }
            }
        } finally {
            setLoadingMore(false);
        }
    }, [telefone, canal, hasMore, loadingMore]);

    const addOptimisticMessage = useCallback((
        content: string,
        senderName?: string,
        mediaType: LeadMessage["mediaType"] = "text",
    ): string => {
        // Sufixo aleatório evita colisão de id se dois envios caírem no mesmo ms.
        // O dedup do INSERT extrai o timestamp via parseInt (para no primeiro não-dígito).
        const id = `optimistic-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const optimistic: LeadMessage = {
            id,
            senderType: "equipe",
            senderName: senderName ?? "Alegrando",
            content,
            mediaType,
            createdAt: new Date(),
            createdBy: "optimistic",
            _optimistic: true,
        };
        setMessages((prev) => [...prev, optimistic]);
        return id;
    }, []);

    /** Atualiza campos de uma mensagem na UI imediatamente (optimistic). */
    const updateMessageById = useCallback((id: string, updates: Partial<LeadMessage>) => {
        mexidas.current.set(id, { em: Date.now(), por: "tela" });
        setMessages((prev) => {
            // Mídia: o balão recebe a URL final quando o envio termina, e a
            // mensagem gravada pode já ter chegado antes. Aí ela é a que fica.
            const jaChegou = id.startsWith("optimistic-") && updates.content && !updates._failed
                && prev.some((m) => !ehOtimista(m) && m.senderType !== "cliente" && m.content === updates.content
                    && Date.now() - (m.createdAt?.getTime() ?? 0) < 120_000);
            if (jaChegou) return prev.filter((m) => m.id !== id);
            return prev.map((m) => (m.id === id ? { ...m, ...updates } : m));
        });
    }, []);

    /** Remove uma mensagem da UI imediatamente (optimistic). */
    const removeMessageById = useCallback((id: string) => {
        mexidas.current.set(id, { em: Date.now(), por: "apagada" });
        setMessages((prev) => prev.filter((m) => m.id !== id));
    }, []);

    const recarregar = useCallback(() => setTentativa((n) => n + 1), []);

    return { messages, loading, erro, recarregar, sincronizar, hasMore, loadingMore, loadOlder, addOptimisticMessage, updateMessageById, removeMessageById };
}

/**
 * Mapeia uma linha do banco para LeadMessage.
 */
function mapRows(rows: Record<string, unknown>[]): LeadMessage[] {
    return rows.map((row) => {
        const meta = row.metadata as Record<string, unknown> | null;
        return {
            id: row.id as string,
            senderType: row.sender_type as string,
            senderName: (row.sender_name as string) || null,
            content: row.content as string,
            mediaType: (row.media_type as "text" | "audio" | "image" | "document" | "video" | "sticker" | "location" | "contact") || "text",
            createdAt: row.created_at ? new Date(row.created_at as string) : null,
            createdBy: (row.created_by as string) ?? null,
            zapiMessageId: (meta?.messageId as string) ?? null,
            reactions: (row.reactions as Record<string, string[]>) ?? {},
            pinned: row.pinned === true,
            replyTo: (meta?.replyTo as { content: string; senderName: string | null }) ?? null,
            audioSeconds: typeof meta?.audioSeconds === "number" ? (meta.audioSeconds as number) : undefined,
            editedAt: (meta?.editedAt as string) ?? null,
        };
    });
}

/**
 * Busca uma página de 100 mensagens, opcionalmente antes de `before` (ISO string).
 * Retorna rows brutas (ordem descendente do servidor) para inspecionar created_at.
 */
async function fetchMessagePage(telefone: string, canal: string, before: string | null) {
    let query = supabase
        .from("messages")
        .select("id, sender_type, sender_name, content, media_type, created_at, created_by, metadata, pinned, reactions")
        .eq("telefone", telefone)
        .eq("canal", canal)
        .order("created_at", { ascending: false })
        .limit(100);

    if (before) {
        query = query.lt("created_at", before);
    }

    return query;
}
