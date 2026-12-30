"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Mail, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase/client";
import {
    deleteEmailConversation,
    listLeadEmailConversations,
} from "@/lib/actions/emails";
import {
    EMAIL_FIELD_ORDER,
    type EmailConversation,
    type EmailFieldKey,
} from "@/lib/types/email";
import { isValidEmail } from "@/lib/email/format";
import { EmailComposeModal } from "@/components/emails/email-compose-modal";
import { EmailConversationItem } from "@/components/emails/email-conversation";
import { Bloco, BOTAO, BOTAO_FORTE, ICONE, TEXTO_MUDO } from "./ficha/partes";

/**
 * Rede de segurança, não o mecanismo principal.
 *
 * Quem atualiza a tela é o Realtime (logo abaixo). Este intervalo cobre o caso
 * de o socket cair sem avisar — o modo de falha do Realtime é silencioso, e uma
 * resposta que não aparece é indistinguível de nenhuma resposta ter chegado.
 */
const INTERVALO_ATUALIZACAO_MS = 120_000;

export interface LeadEmailSectionProps {
    telefone: string;
    canal: string;
    nome: string | null;
    /** Os quatro e-mails do lead, como estão no formulário do painel. */
    emails: Partial<Record<EmailFieldKey, string | null>>;
    onToast: (toast: { type: "success" | "error"; text: string }) => void;
    /**
     * Quantas respostas acabaram de ser lidas.
     *
     * Serve pro card do lead na lista lateral baixar o badge verde na hora,
     * sem esperar o próximo carregamento da lista.
     */
    onLidoLocal?: (quantidade: number) => void;
    /** Leva ao campo de e-mail da ficha. Sem ele, o canal não tem o campo. */
    onAdicionar?: () => void;
}

/**
 * Bloco de e-mail no painel do lead: botão que abre a composição e as
 * conversas já trocadas.
 *
 * A composição de e-mail NOVO vive no mesmo modal do disparo por tag — a barra
 * de formatação do Gmail não caberia nos 350px da coluna. Responder dentro de
 * uma conversa existente é inline, no próprio item.
 */
export function LeadEmailSection({
    telefone,
    canal,
    nome,
    emails,
    onToast,
    onLidoLocal,
    onAdicionar,
}: LeadEmailSectionProps) {
    const hasEmail = EMAIL_FIELD_ORDER.some((key) => {
        const value = (emails[key] || "").trim();
        return value.length > 0 && isValidEmail(value);
    });

    const [composeOpen, setComposeOpen] = useState(false);
    const [conversas, setConversas] = useState<EmailConversation[]>([]);
    const [carregando, setCarregando] = useState(true);
    // Falha não é "nenhum e-mail": a lista vazia diria que a escola nunca respondeu.
    const [falhou, setFalhou] = useState(false);
    const [atualizando, setAtualizando] = useState(false);

    // Guarda a chamada em voo pra um clique repetido no refresh não empilhar
    // requisição nem piscar o ícone fora de hora.
    const emVoo = useRef(false);
    // Chegou pedido enquanto a busca anterior rodava.
    const pendente = useRef(false);

    /**
     * Recarrega as conversas do servidor, no máximo uma de cada vez.
     *
     * Pedido que chega no meio de uma busca é ADIADO, nunca descartado: o
     * evento do Realtime que troca `pending` por `sent` costuma cair poucos
     * segundos depois do envio — bem em cima do refetch que o próprio envio
     * disparou. Simplesmente ignorá-lo deixava a bolha em "Na fila de envio"
     * até o intervalo de segurança de dois minutos, o que na tela é
     * indistinguível de "o Realtime não está funcionando".
     *
     * Nenhum setState acontece antes do primeiro `await`, então dá pra chamar
     * esta função direto de dentro de um efeito.
     */
    const buscar = useCallback(
        async (aoFalhar?: () => void): Promise<void> => {
            if (emVoo.current) {
                pendente.current = true;
                return;
            }
            emVoo.current = true;

            try {
                do {
                    pendente.current = false;
                    try {
                        setConversas(await listLeadEmailConversations(telefone, canal));
                        setFalhou(false);
                    } catch {
                        setFalhou(true);
                        aoFalhar?.();
                    }
                } while (pendente.current);
            } finally {
                emVoo.current = false;
                setCarregando(false);
            }
        },
        [telefone, canal],
    );

    useEffect(() => { void buscar(); }, [buscar]);

    /** Refresh manual: só aqui o ícone gira e o erro vira aviso na tela. */
    function atualizarAgora() {
        if (emVoo.current) return;
        setAtualizando(true);
        void buscar(() =>
            onToast({ type: "error", text: "Não foi possível atualizar os e-mails." }),
        ).finally(() => setAtualizando(false));
    }

    /**
     * Resposta nova aparece sozinha.
     *
     * O socket vai autenticado: o cliente do browser é criado com
     * `accessToken` apontando pro token do Clerk, e o Realtime usa o mesmo
     * token do PostgREST — então a policy de `authenticated` aprova a linha e
     * o evento é entregue. (A lib reautentica o socket a cada heartbeat, então
     * a rotação do token do Clerk não derruba a assinatura.)
     *
     * O callback REBUSCA em vez de remendar o estado local: as conversas são
     * agrupadas por thread no servidor, e reproduzir esse agrupamento aqui a
     * partir de uma linha solta seria uma segunda verdade sobre o mesmo dado.
     */
    useEffect(() => {
        const canal_ = supabase
            .channel(`email-lead-${telefone}-${canal}`)
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "email_replies" },
                () => void buscar(),
            )
            .on(
                "postgres_changes",
                { event: "UPDATE", schema: "public", table: "email_sends" },
                () => void buscar(),
            )
            .subscribe((status) => {
                // Sem isto a falha é muda: o canal morre e a tela só fica
                // parada, sem nada que distinga isso de "não chegou resposta".
                if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
                    console.warn(`[email] Realtime ${status} — caiu no intervalo de segurança.`);
                }
            });

        return () => { void supabase.removeChannel(canal_); };
    }, [telefone, canal, buscar]);

    /**
     * Atualização periódica + ao voltar pra aba.
     *
     * O `visibilitychange` é o que resolve o caso do dia a dia: a pessoa
     * troca de janela, volta depois de um tempo e quer ver o que chegou sem
     * ter que sair do lead e entrar de novo.
     */
    useEffect(() => {
        const timer = setInterval(() => {
            if (document.visibilityState === "visible") void buscar();
        }, INTERVALO_ATUALIZACAO_MS);

        const aoVoltar = () => {
            if (document.visibilityState === "visible") void buscar();
        };
        document.addEventListener("visibilitychange", aoVoltar);

        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", aoVoltar);
        };
    }, [buscar]);

    /** Tira o destaque de não lida na hora do clique, sem esperar o refetch. */
    function marcarLidas(replyIds: string[]) {
        if (replyIds.length === 0) return;
        onLidoLocal?.(replyIds.length);
        const alvo = new Set(replyIds);
        setConversas((prev) =>
            prev.map((c) => {
                if (!c.messages.some((m) => alvo.has(m.id))) return c;
                const messages = c.messages.map((m) =>
                    alvo.has(m.id) && m.direcao === "recebido" && m.readAt === null
                        ? { ...m, readAt: new Date().toISOString() }
                        : m,
                );
                return {
                    ...c,
                    messages,
                    unreadCount: messages.filter(
                        (m) => m.direcao === "recebido" && m.readAt === null,
                    ).length,
                };
            }),
        );
    }

    async function apagar(sendIds: string[]) {
        const res = await deleteEmailConversation(sendIds).catch(() => ({ ok: false as const, error: "Não deu para apagar. Confira a internet e tente de novo." }));
        onToast(
            res.ok
                ? { type: "success", text: res.eraAgendado ? "Envio cancelado" : "Conversa apagada" }
                : { type: "error", text: res.error },
        );
        void buscar();
    }

    return (
        <>
            <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => setComposeOpen(true)} disabled={!hasEmail} className={cn(BOTAO_FORTE, "h-11 flex-1 text-[13.5px] [@media(hover:none)]:h-11")}>
                    <Mail className="h-4 w-4" />Escrever e-mail
                </button>
                <button type="button" onClick={atualizarAgora} disabled={atualizando} title="Atualizar e-mails" aria-label="Atualizar e-mails" className={cn(ICONE, "h-11 w-11 bg-white dark:bg-[#1e2536] [@media(hover:none)]:h-11 [@media(hover:none)]:w-11")}>
                    <RefreshCw className={cn("h-4 w-4", atualizando && "animate-spin")} />
                </button>
            </div>

            {!hasEmail && (
                <Bloco titulo="Nenhum e-mail cadastrado" acao={onAdicionar && <button type="button" onClick={onAdicionar} className={BOTAO}>Adicionar</button>}>
                    {!onAdicionar && <p className={TEXTO_MUDO}>Este canal não guarda e-mail.</p>}
                </Bloco>
            )}

            {carregando ? (
                <div role="status" aria-label="Carregando os e-mails" className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-[#FF6B2C]" /></div>
            ) : conversas.length > 0 ? (
                conversas.map((conversa) => (
                    <EmailConversationItem
                        key={conversa.id}
                        conversa={conversa}
                        onRead={marcarLidas}
                        onDelete={(ids) => void apagar(ids)}
                        onReplied={() => void buscar()}
                        onToast={onToast}
                    />
                ))
            ) : falhou ? (
                <Bloco titulo="Não deu para carregar" acao={<button type="button" onClick={atualizarAgora} className={BOTAO}>Tentar de novo</button>}>
                    <p className={TEXTO_MUDO}>Os e-mails continuam guardados.</p>
                </Bloco>
            ) : hasEmail && (
                <p className={cn(TEXTO_MUDO, "px-1 py-3 text-center")}>Nenhum e-mail trocado ainda.</p>
            )}

            <EmailComposeModal
                open={composeOpen}
                onOpenChange={setComposeOpen}
                target={{ mode: "lead", telefone, canal, nome, emails }}
                onToast={onToast}
                onSent={() => void buscar()}
            />
        </>
    );
}
