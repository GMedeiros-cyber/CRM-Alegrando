"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
    AlertTriangle,
    CalendarClock,
    CheckCircle2,
    ChevronDown,
    Clock,
    CornerDownLeft,
    Loader2,
    Quote,
    Send,
    Trash2,
    X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { markEmailRepliesRead, replyToEmailReply } from "@/lib/actions/emails";
import { separarCitacao } from "@/lib/email/format";
import { isEditorEmpty } from "@/lib/email/editor";
import { AttachmentTray } from "./attachment-tray";
import { CartoesDeLink } from "./link-cards";
import { TextoComLinks } from "./texto-com-links";
import { EmailBodyEditor } from "./email-body-editor";
import { useEmailAttachments } from "./use-email-attachments";
import type { EmailConversation, EmailThreadMessage } from "@/lib/types/email";
import { FOCO } from "@/components/ui/janela";
import { BOTAO, BOTAO_FORTE, Confirmar, ICONE } from "@/components/conversas/ficha/partes";

const PEQUENO = cn("flex min-h-8 items-center gap-1 rounded-[10px] px-2 text-[12.5px] font-bold text-[#171614] hover:bg-black/5 dark:text-white dark:hover:bg-white/10 [@media(hover:none)]:min-h-10", FOCO);

const STATUS_UI = {
    sent: { icon: <CheckCircle2 className="h-3.5 w-3.5" />, text: "Enviado", className: "text-[#2F6B4A] dark:text-[#7BD1A0]" },
    failed: { icon: <X className="h-3.5 w-3.5" />, text: "Falhou", className: "text-[#B3261E] dark:text-[#FFB4AB]" },
    pending: { icon: <Clock className="h-3.5 w-3.5" />, text: "Na fila", className: "text-[#676057] dark:text-[#94a3b8]" },
    canceled: { icon: <X className="h-3.5 w-3.5" />, text: "Parado", className: "text-[#676057] dark:text-[#94a3b8]" },
    scheduled: { icon: <CalendarClock className="h-3.5 w-3.5" />, text: "Programado", className: "text-[#B23C0C] dark:text-[#FF9A6E]" },
} as const;

function formatarData(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
    });
}

export interface EmailConversationItemProps {
    conversa: EmailConversation;
    /** Marca as respostas como lidas no estado local, sem refetch. */
    onRead: (replyIds: string[]) => void;
    onDelete: (sendIds: string[]) => void;
    onReplied: () => void;
    onToast: (toast: { type: "success" | "error"; text: string }) => void;
}

/**
 * Uma conversa de e-mail: recolhida vira uma linha; expandida mostra a troca
 * inteira em ordem e o campo de responder no fim.
 *
 * A resposta acontece AQUI dentro, e não num modal: dentro de uma conversa em
 * andamento o destinatário e o assunto já estão decididos, então abrir a
 * composição inteira só afastaria a resposta do que se está lendo.
 */
export function EmailConversationItem({
    conversa,
    onRead,
    onDelete,
    onReplied,
    onToast,
}: EmailConversationItemProps) {
    const [aberta, setAberta] = useState(false);
    const [jaAbriu, setJaAbriu] = useState(false);
    const [confirmando, setConfirmando] = useState(false);

    const status = STATUS_UI[conversa.status] ?? STATUS_UI.pending;
    const recebidas = conversa.messages.filter((m) => m.direcao === "recebido");
    const temNaoLida = conversa.unreadCount > 0;

    function alternar() {
        const abrindo = !aberta;
        setAberta(abrindo);
        if (abrindo) setJaAbriu(true);

        // Abrir é o gesto de ler.
        if (abrindo && temNaoLida) {
            const ids = recebidas.filter((m) => m.readAt === null).map((m) => m.id);
            onRead(ids);
            void markEmailRepliesRead(ids);
        }
    }

    if (confirmando) {
        const agendado = conversa.status === "scheduled";
        return (
            <div className="rounded-[20px] bg-white p-3.5 dark:bg-[#1e2536]">
                <Confirmar
                    perigo
                    sim={agendado ? "Cancelar o envio" : "Apagar do CRM"}
                    pergunta={agendado
                        ? <>Cancelar o envio programado de <b>{conversa.subject}</b>?</>
                        : <>Apagar <b>{conversa.subject}</b> do histórico? Some só daqui: o que já foi entregue continua com quem recebeu.</>}
                    onNao={() => setConfirmando(false)}
                    onSim={() => {
                        setConfirmando(false);
                        onDelete(conversa.messages.filter((m) => m.direcao === "enviado").map((m) => m.id));
                    }}
                />
            </div>
        );
    }

    return (
        <div className="rounded-[20px] bg-white dark:bg-[#1e2536]">
            {/* ---- cabeçalho da conversa ---- */}
            <div className="flex items-start gap-1 p-1.5">
                <button
                    type="button"
                    onClick={alternar}
                    aria-expanded={aberta}
                    className={cn("flex min-w-0 flex-1 items-start gap-2 rounded-[15px] p-2 text-left transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#2d3347]", FOCO)}
                >
                    <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                            <span className={cn("min-w-0 truncate text-[13.5px] text-[#171614] dark:text-white", temNaoLida ? "font-extrabold" : "font-semibold")}>{conversa.subject}</span>
                            {temNaoLida && (
                                <span aria-label={conversa.unreadCount === 1 ? "1 resposta nova" : `${conversa.unreadCount} respostas novas`} className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[#FF6B2C] px-1 text-[11.5px] font-extrabold text-[#171614]">{conversa.unreadCount}</span>
                            )}
                        </span>
                        <span className="block truncate text-[12.5px] leading-[18px] text-[#676057] dark:text-[#94a3b8]">{conversa.recipientEmail}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 text-[12.5px] leading-[18px] text-[#676057] dark:text-[#94a3b8]">
                            <span className={cn("flex items-center gap-1 font-semibold", status.className)}>{status.icon}{status.text}</span>
                            <span className="tabular-nums">{formatarData(conversa.lastActivityAt)}</span>
                            {recebidas.length > 0 && <span>{recebidas.length} {recebidas.length === 1 ? "resposta" : "respostas"}</span>}
                        </span>
                        {conversa.status === "failed" && conversa.error && <span className="block break-words text-[12.5px] leading-[18px] text-[#B3261E] dark:text-[#FFB4AB]">{conversa.error}</span>}
                    </span>
                    <ChevronDown className={cn("mt-0.5 h-4 w-4 shrink-0 text-[#676057] transition-transform dark:text-[#94a3b8]", aberta && "rotate-180")} />
                </button>
                <button type="button" onClick={() => setConfirmando(true)} title={conversa.status === "scheduled" ? "Cancelar o envio" : "Apagar do histórico"} aria-label={`${conversa.status === "scheduled" ? "Cancelar o envio" : "Apagar do histórico"}: ${conversa.subject}`} className={cn(ICONE, "mt-1")}><Trash2 className="h-4 w-4" /></button>
            </div>

            {/* ---- a troca ----
                Uma vez aberta, a conversa fica MONTADA e só some da tela. É o
                que salva o rascunho: o corpo do editor é contentEditable, então
                desmontar leva junto o texto digitado, e recolher a conversa sem
                querer apagaria uma resposta pela metade. */}
            {jaAbriu && (
                <div
                    className={cn(
                        "space-y-2 px-3 pb-3",
                        !aberta && "hidden",
                    )}
                >
                    {conversa.messages.map((msg) => (
                        <MensagemDaThread key={`${msg.direcao}-${msg.id}`} msg={msg} />
                    ))}

                    {conversa.replyTargetId ? (
                        <RespostaInline
                            replyId={conversa.replyTargetId}
                            onReplied={onReplied}
                            onToast={onToast}
                        />
                    ) : (
                        <p className="px-1 text-[12.5px] leading-[18px] text-[#676057] dark:text-[#94a3b8]">
                            Sem resposta ainda. Quando chegar, dá para responder por aqui.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}

/**
 * Altura em que o corpo passa a ser recolhido — cerca de 7 linhas no tamanho
 * usado aqui (13px com entrelinha de 19).
 */
const MAX_ALTURA_CORPO = 136;

/**
 * O corpo da mensagem, recolhido quando é longo demais.
 *
 * Uma proposta de vários parágrafos ocupava a conversa inteira e empurrava o
 * resto pra fora da vista. Vale pros dois lados: resposta de escola também
 * vem quilométrica.
 *
 * Recorte VISUAL (max-height), nunca da string: o texto passa pelo autolink,
 * que monta nós React, e cortar caractere quebraria um link no meio.
 */
function CorpoRecolhivel({ texto }: { texto: string }) {
    const [expandido, setExpandido] = useState(false);
    const [transborda, setTransborda] = useState(false);
    const corpoRef = useRef<HTMLDivElement | null>(null);
    const botaoRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => {
        const el = corpoRef.current;
        if (!el) return;

        // ResizeObserver, e não uma medição única: o mesmo texto ocupa um
        // número diferente de linhas no painel do desktop, no Sheet do mobile
        // e ao girar o celular. Medir uma vez deixaria o botão sobrando ou
        // faltando depois. (Também é o jeito de mexer no estado a partir de um
        // sistema externo, sem setState síncrono dentro do efeito.)
        const observador = new ResizeObserver(() => {
            // scrollHeight continua sendo a altura real do conteúdo mesmo com
            // o clamp aplicado, então a medida não se auto-invalida.
            setTransborda(el.scrollHeight > MAX_ALTURA_CORPO + 4);
        });
        observador.observe(el);
        return () => observador.disconnect();
    }, [texto]);

    const recolhido = transborda && !expandido;

    return (
        <>
            <div
                ref={corpoRef}
                className={cn(recolhido && "overflow-hidden")}
                style={recolhido ? { maxHeight: MAX_ALTURA_CORPO } : undefined}
            >
                <TextoComLinks
                    texto={texto}
                    className="mt-1 text-[13px] leading-[19px] text-[#171614] dark:text-[#e2e8f0]"
                />
            </div>

            {transborda && (
                <button
                    ref={botaoRef}
                    type="button"
                    aria-expanded={expandido}
                    onClick={() => {
                        const fechando = expandido;
                        setExpandido(!expandido);
                        // Ao recolher, o botão sobe centenas de pixels e a
                        // pessoa perde a referência do que estava lendo.
                        if (fechando) {
                            requestAnimationFrame(() =>
                                botaoRef.current?.scrollIntoView({ block: "nearest" }),
                            );
                        }
                    }}
                    className={cn(PEQUENO, "-ml-2 mt-1")}
                >
                    <ChevronDown
                        className={cn("h-3.5 w-3.5 shrink-0 transition-transform", expandido && "rotate-180")}
                    />
                    {expandido ? "Mostrar menos" : "Mostrar mensagem inteira"}
                </button>
            )}
        </>
    );
}

function MensagemDaThread({ msg }: { msg: EmailThreadMessage }) {
    const [mostrarCitacao, setMostrarCitacao] = useState(false);
    const enviada = msg.direcao === "enviado";

    // Pendente que venceu a janela deixa de ser espera e passa a contar como
    // perda, no mesmo aviso âmbar. Sem isso a bolha giraria "carregando" para
    // sempre se o worker tivesse parado — uma mentira no lugar do sumiço
    // silencioso que a coluna existe para acabar. Quem venceu foi decidido no
    // servidor: relógio de navegador não entra nessa conta.
    const esperandoAnexo = msg.attachmentsPendingExpired ? 0 : msg.attachmentsPending;
    const anexosPerdidos =
        msg.attachmentsMissing > 0
            ? msg.attachmentsMissing
            : msg.attachmentsPendingExpired
              ? msg.attachmentsPending
              : 0;

    // O corpo recebido vem de fora — é a escola que escreve. Só texto: HTML de
    // terceiro renderizado no painel abriria uma porta de XSS.
    const { principal, citacao } = useMemo(() => {
        const corpo = msg.bodyText?.trim() || "";
        if (enviada) return { principal: corpo, citacao: "" };

        // Rede de segurança pras respostas ingeridas antes do corte existir.
        const limpo = separarCitacao(corpo);

        // O histórico citado sai do corpo ORIGINAL: depois do corte na
        // ingestão, body_text já não o contém.
        const completo = msg.bodyTextFull?.trim() || "";
        if (!completo) return { principal: limpo.principal, citacao: limpo.citacao };

        let citacao = separarCitacao(completo).citacao;

        // Sobrou texto no original que nenhum marcador reconheceu: mostrar o
        // excedente é melhor do que escondê-lo sem que ninguém saiba.
        if (!citacao && completo.length > limpo.principal.length + 20) {
            citacao = completo.slice(limpo.principal.length).trim();
        }

        return { principal: limpo.principal, citacao };
    }, [enviada, msg.bodyText, msg.bodyTextFull]);

    return (
        <div
            className={cn(
                "rounded-[16px] px-3 py-2.5",
                msg.devolucao
                    ? "bg-[#FBE3E0] dark:bg-[#4a2323]"
                    : enviada
                      ? "ml-4 bg-[#FFE7DB] dark:bg-[#5a3322]"
                      : cn("mr-4 bg-[#F6F1E7] dark:bg-[#141c2c]", msg.readAt === null && "ring-2 ring-[#FF6B2C]"),
            )}
        >
            <div className="flex items-baseline gap-1.5">
                {msg.devolucao && <AlertTriangle className="h-3.5 w-3.5 shrink-0 self-center text-[#B3261E] dark:text-[#FFB4AB]" />}
                <span
                    className={cn(
                        "truncate text-[12.5px] font-bold",
                        msg.devolucao
                            ? "text-[#8C1D18] dark:text-[#FFB4AB]"
                            : "text-[#171614] dark:text-white",
                    )}
                >
                    {msg.devolucao ? "Não entregue" : msg.autor}
                </span>
                <span className="ml-auto shrink-0 text-[12px] tabular-nums text-[#676057] dark:text-[#cbd5e1]">
                    {formatarData(msg.at)}
                </span>
            </div>

            <CorpoRecolhivel
                texto={
                    principal ||
                    // Chip do Drive sozinho, sem uma palavra digitada: o corpo
                    // fica mesmo vazio depois de tirar o título duplicado, e os
                    // cartões abaixo já dizem tudo que há pra dizer.
                    (msg.links.length > 0 ? "" : "(sem conteúdo)")
                }
            />

            {/* Logo abaixo do corpo porque era ali que estavam: o chip do Drive
                é um bloco NO corpo, não um anexo. */}
            <CartoesDeLink links={msg.links} />

            {/* Estado do envio como nota de rodapé, e não no lugar do texto:
                antes o corpo do que a equipe mandou nem aparecia, e a conversa
                ficava com metade das falas em branco. */}
            {enviada && msg.status !== "sent" && (
                <p className="mt-1 text-[12.5px] text-[#676057] dark:text-[#cbd5e1]">
                    {msg.status === "failed"
                        ? msg.error || "Falha no envio"
                        : msg.status === "scheduled"
                          ? "Programado"
                          : "Na fila de envio"}
                </p>
            )}

            {/* "histórico citado", e não "mensagem completa": na mesma bolha há
                outro controle, o do corpo longo. Com rótulos parecidos ninguém
                saberia qual faz o quê. */}
            {!enviada && citacao && (
                <>
                    <button
                        type="button"
                        onClick={() => setMostrarCitacao((v) => !v)}
                        aria-expanded={mostrarCitacao}
                        className={cn(PEQUENO, "-ml-2 mt-1")}
                    >
                        <Quote className="h-3.5 w-3.5 shrink-0" />
                        {mostrarCitacao ? "Ocultar" : "Ver"} histórico citado
                    </button>
                    {mostrarCitacao && (
                        <div className="mt-1 max-h-40 overflow-y-auto border-l-2 border-[#E6DDCD] dark:border-[#3d4a60] pl-2">
                            <TextoComLinks
                                texto={citacao}
                                className="text-[12px] leading-snug text-[#676057] dark:text-[#94a3b8]"
                            />
                        </div>
                    )}
                </>
            )}

            {msg.attachments.length > 0 && (
                <div className="-mx-3 -mb-2.5 mt-1.5">
                    <AttachmentTray
                        attachments={msg.attachments}
                        uploading={[]}
                        onRemove={() => {}}
                        somenteLeitura
                    />
                </div>
            )}

            {/* Espera, não perda. O worker grava o texto assim que monta a
                mensagem e só depois baixa e sobe os anexos — sem este aviso, a
                resposta apareceria "sem anexo" por alguns segundos e quem
                estivesse lendo concluiria que a escola não mandou nada.

                Cinza com spinner, deliberadamente longe do âmbar com triângulo
                logo abaixo: um diz "está vindo", o outro diz "não veio". Se os
                dois se parecessem, a bolha mentiria em metade dos casos. */}
            {esperandoAnexo > 0 && (
                <p className="mt-1 flex items-center gap-1 text-[12px] text-[#676057] dark:text-[#94a3b8]">
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                    {esperandoAnexo === 1
                        ? "Carregando 1 anexo…"
                        : `Carregando ${esperandoAnexo} anexos…`}
                </p>
            )}

            {/* Sem isto, anexo que falhou some sem deixar rastro e quem lê a
                conversa nem sabe que havia arquivo. Discreto de propósito: é
                aviso, não alarme. */}
            {anexosPerdidos > 0 && (
                <p className="mt-1 flex items-center gap-1 text-[12.5px] font-semibold text-[#8A4B08] dark:text-[#FFC48A]">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    {anexosPerdidos === 1
                        ? "1 anexo não pôde ser carregado"
                        : `${anexosPerdidos} anexos não puderam ser carregados`}
                </p>
            )}
        </div>
    );
}

/**
 * O campo de responder, com a mesma caixa de escrita do e-mail novo.
 *
 * Usa o `EmailBodyEditor` — o mesmo do modal — em vez de um campo próprio:
 * anexo, Drive, colar arquivo, lightbox e os acertos de foco/portal do Radix
 * já foram pagos uma vez ali, e um segundo editor os reintroduziria.
 */
function RespostaInline({
    replyId,
    onReplied,
    onToast,
}: {
    replyId: string;
    onReplied: () => void;
    onToast: (toast: { type: "success" | "error"; text: string }) => void;
}) {
    const [aberto, setAberto] = useState(false);
    const [corpo, setCorpo] = useState("");
    const [erro, setErro] = useState("");
    const [enviando, startEnviando] = useTransition();
    const anexos = useEmailAttachments(setErro);
    // Remonta o editor a cada envio: o conteúdo dele é contentEditable, então
    // sem trocar a chave o texto anterior continuaria na tela.
    const [rodada, setRodada] = useState(0);

    const temRascunho = !isEditorEmpty(corpo) || anexos.attachments.length > 0;
    const podeEnviar = !isEditorEmpty(corpo) && !anexos.uploading && !enviando;

    function enviar() {
        if (!podeEnviar) return;
        setErro("");

        startEnviando(async () => {
            const res = await replyToEmailReply({
                replyId,
                body: corpo,
                attachments: anexos.attachments,
            });
            if (!res.ok) {
                setErro(res.error);
                return;
            }
            setCorpo("");
            anexos.limpar();
            setRodada((n) => n + 1);
            setAberto(false);
            onToast({ type: "success", text: "Resposta enviada" });
            onReplied();
        });
    }

    function cancelar() {
        setErro("");
        setCorpo("");
        anexos.limpar();
        setRodada((n) => n + 1);
        setAberto(false);
    }

    return (
        <div className="pt-1">
            {!aberto && (
                <button
                    type="button"
                    onClick={() => setAberto(true)}
                    className={cn(BOTAO, "w-full")}
                >
                    <CornerDownLeft className="h-3.5 w-3.5" />
                    Responder
                    {/* Recolher não joga o texto fora, mas some com ele da
                        tela — sem este aviso a resposta pela metade parece
                        perdida. */}
                    {temRascunho && (
                        <span className="rounded-full bg-[#FF6B2C] px-2 text-[12px] font-bold text-[#171614]">
                            rascunho
                        </span>
                    )}
                </button>
            )}

            {/* Escondido, e não desmontado: o corpo é contentEditable, então
                desmontar apagaria o que já foi digitado. */}
            <div className={cn("space-y-1.5", !aberto && "hidden")}>
                <EmailBodyEditor
                    key={rodada}
                    anexos={anexos}
                    onChange={setCorpo}
                    onError={setErro}
                    placeholder="Responder nesta conversa"
                    containerClassName="max-h-[320px]"
                    bodyClassName="min-h-[56px]"
                />

                {erro && (
                    <p role="alert" className="rounded-[12px] bg-[#FBE3E0] px-2.5 py-2 text-[12.5px] leading-[18px] text-[#8C1D18] dark:bg-[#4a2323] dark:text-[#FFB4AB]">
                        {erro}
                    </p>
                )}

                {/* Secundários agrupados à esquerda e o primário empurrado pra
                    direita: além de caber, mantém "Descartar" longe do botão
                    de enviar. Quebra em duas linhas quando o painel aperta —
                    antes a linha estourava a largura e o "Descartar" saía. */}
                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => setAberto(false)}
                            disabled={enviando}
                            title="Recolher sem apagar o que já foi escrito"
                            className={BOTAO}
                        >
                            Recolher
                        </button>
                        {temRascunho && (
                            <button
                                type="button"
                                onClick={cancelar}
                                disabled={enviando}
                                title="Descartar o rascunho"
                                aria-label="Descartar o rascunho"
                                className={ICONE}
                            >
                                <Trash2 className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={enviar}
                        disabled={!podeEnviar}
                        className={cn(BOTAO_FORTE, "ml-auto bg-[#FF6B2C] text-[#171614] hover:bg-[#FF8350] dark:bg-[#FF6B2C] dark:hover:bg-[#FF8350]")}
                    >
                        {enviando ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                            <Send className="h-3.5 w-3.5" />
                        )}
                        {enviando ? "Enviando" : "Enviar resposta"}
                    </button>
                </div>
            </div>
        </div>
    );
}
