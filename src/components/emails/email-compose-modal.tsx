"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { AlertCircle, ArrowLeft, CalendarClock, Loader2, Search, Send, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BOTAO_NEUTRO, BOTAO_PRINCIPAL, CAMPO, FOCO, Janela, Rotulo } from "@/components/ui/janela";
import { EmailChips } from "./email-chips";
import { isGooglePickerOpen } from "./drive-picker-button";
import { ignorarSeForPortalDeEmail } from "./portal-guards";
import { listLeadsByLabels, sendEmailToLead, sendEmailToLeads } from "@/lib/actions/emails";
import {
    EMAIL_FIELD_LABELS,
    EMAIL_FIELD_ORDER,
    EMAIL_FIELD_PRIORITY,
    type EmailFieldKey,
    type LeadEmailRow,
} from "@/lib/types/email";
import { EmailBodyEditor } from "./email-body-editor";
import { useEmailAttachments } from "./use-email-attachments";
import { Checkbox } from "@/components/ui/checkbox";
import { isEditorEmpty } from "@/lib/email/editor";
import { isValidEmail } from "@/lib/email/format";
import type { Label } from "@/lib/types/labels";
import { ArrasteParaConfirmar } from "@/components/ui/botao-vidro";

const PAGE_SIZE = 50;

/** Um lead só, aberto pelo painel de detalhes. */
export type ComposeLeadTarget = {
    mode: "lead";
    telefone: string;
    canal: string;
    nome: string | null;
    emails: Partial<Record<EmailFieldKey, string | null>>;
};

/** Vários leads, filtrados pelas tags ativas na lista de Conversas. */
export type ComposeTagsTarget = {
    mode: "tags";
    labelIds: string[];
    availableLabels: Label[];
    canal: "todos" | "alegrando" | "festas";
};

/**
 * Este modal serve pra INICIAR um e-mail — pra um lead ou por tag. Responder
 * dentro de uma conversa em andamento acontece inline, no item da conversa:
 * ali o destinatário e o assunto já estão decididos, e abrir a composição
 * inteira só afastaria a resposta do que se está lendo.
 */
export type ComposeTarget = ComposeLeadTarget | ComposeTagsTarget;

export interface EmailComposeModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    target: ComposeTarget;
    onToast: (toast: { type: "success" | "error"; text: string }) => void;
    /** Chamado depois de um envio bem-sucedido (pra recarregar histórico). */
    onSent?: () => void;
}

const GUARDAS = {
    onPointerDownOutside: ignorarSeForPortalDeEmail,
    onInteractOutside: ignorarSeForPortalDeEmail,
    onFocusOutside: ignorarSeForPortalDeEmail,
    // Esc com o Picker aberto é pra fechar o Picker, não a composição inteira.
    onEscapeKeyDown: (e: KeyboardEvent) => { if (isGooglePickerOpen()) e.preventDefault(); },
};
const FRACO = "text-[13px] text-[#676057] dark:text-[#94a3b8]";
const HOJE = () => new Date().toLocaleDateString("sv-SE");

/** Desmonta ao fechar: cada composição começa do zero. */
export function EmailComposeModal(props: EmailComposeModalProps) {
    return props.open ? <ComposeForm {...props} /> : null;
}

function humanSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function reachableEmails(lead: LeadEmailRow, fields: EmailFieldKey[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const key of EMAIL_FIELD_ORDER) {
        if (!fields.includes(key)) continue;
        const address = lead.emails[key];
        if (!address) continue;
        if (seen.has(address.toLowerCase())) continue;
        seen.add(address.toLowerCase());
        out.push(address);
    }
    return out;
}

function ComposeForm({ target, onOpenChange, onToast, onSent }: EmailComposeModalProps) {
    const [subject, setSubject] = useState("");
    const [body, setBody] = useState("");

    const [scheduleOpen, setScheduleOpen] = useState(false);
    const [scheduleDate, setScheduleDate] = useState("");
    const [scheduleTime, setScheduleTime] = useState("09:00");

    const [view, setView] = useState<"compose" | "confirm">("compose");
    const [descartando, setDescartando] = useState(false);
    const [error, setError] = useState("");
    const [enviandoSo, startSending] = useTransition();
    const [enviandoMassa, setEnviandoMassa] = useState(false);
    const sending = enviandoSo || enviandoMassa;

    const anexos = useEmailAttachments(setError);
    const { attachments, uploading } = anexos;

    // ---------------------------------------------------------- destinatários
    const leadAvailable = useMemo(() => {
        if (target.mode !== "lead") return [];
        return EMAIL_FIELD_ORDER.flatMap((key) => {
            const value = (target.emails[key] || "").trim();
            return value && isValidEmail(value) ? [{ key, address: value }] : [];
        });
    }, [target]);

    const [touchedFields, setTouchedFields] = useState<EmailFieldKey[] | null>(null);
    const defaultLeadField = EMAIL_FIELD_PRIORITY.find((key) =>
        leadAvailable.some((a) => a.key === key),
    );
    const [tagFields, setTagFields] = useState<EmailFieldKey[]>(["email"]);

    const fields = useMemo(
        () =>
            target.mode === "lead"
                ? touchedFields ?? (defaultLeadField ? [defaultLeadField] : [])
                : tagFields,
        [target.mode, touchedFields, defaultLeadField, tagFields],
    );

    function toggleField(key: EmailFieldKey) {
        if (target.mode === "lead") {
            setTouchedFields(
                fields.includes(key) ? fields.filter((k) => k !== key) : [...fields, key],
            );
        } else {
            setTagFields((prev) =>
                prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
            );
        }
    }

    // ------------------------------------------------------- lista (modo tags)
    type LoadState = { loading: true } | { loading: false; rows: LeadEmailRow[]; error: string };
    const [state, setState] = useState<LoadState>(
        target.mode === "tags" ? { loading: true } : { loading: false, rows: [], error: "" },
    );
    const [excluded, setExcluded] = useState<Set<string>>(new Set());
    const [search, setSearch] = useState("");
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

    const labelKey = target.mode === "tags" ? target.labelIds.join(",") : "";
    useEffect(() => {
        if (!labelKey) return;
        let cancelled = false;
        listLeadsByLabels(labelKey.split(","))
            .then((rows) => { if (!cancelled) setState({ loading: false, rows, error: "" }); })
            .catch((err: unknown) => {
                if (cancelled) return;
                setState({
                    loading: false,
                    rows: [],
                    error: err instanceof Error ? err.message : "Erro ao carregar leads.",
                });
            });
        return () => { cancelled = true; };
    }, [labelKey]);

    const leads = useMemo(() => {
        if (target.mode !== "tags" || state.loading) return [];
        return target.canal === "todos"
            ? state.rows
            : state.rows.filter((r) => r.canal === target.canal);
    }, [state, target]);

    const withEmails = useMemo(
        () => leads.map((lead) => ({ lead, addresses: reachableEmails(lead, fields) })),
        [leads, fields],
    );
    const reachable = useMemo(
        () => withEmails.filter((r) => r.addresses.length > 0),
        [withEmails],
    );
    const selectedIds = useMemo(
        () => reachable.filter((r) => !excluded.has(r.lead.leadId)).map((r) => r.lead.leadId),
        [reachable, excluded],
    );

    const term = search.trim().toLowerCase();
    const filtered = useMemo(() => {
        if (!term) return withEmails;
        return withEmails.filter(({ lead }) =>
            [lead.nome || "", lead.telefone, ...Object.values(lead.emails)]
                .join(" ")
                .toLowerCase()
                .includes(term),
        );
    }, [withEmails, term]);
    const filteredReachableIds = useMemo(
        () => filtered.filter((r) => r.addresses.length > 0).map((r) => r.lead.leadId),
        [filtered],
    );

    const semEmail = leads.length - reachable.length;
    const desmarcados = reachable.length - selectedIds.length;

    function toggleLead(leadId: string) {
        setExcluded((prev) => {
            const next = new Set(prev);
            if (next.has(leadId)) next.delete(leadId);
            else next.add(leadId);
            return next;
        });
    }

    function setAllFiltered(checked: boolean) {
        setExcluded((prev) => {
            const next = new Set(prev);
            for (const id of filteredReachableIds) {
                if (checked) next.delete(id);
                else next.add(id);
            }
            return next;
        });
    }

    // ------------------------------------------------------------------ envio
    const scheduledFor = useMemo(() => {
        if (!scheduleOpen || !scheduleDate) return null;
        const iso = new Date(`${scheduleDate}T${scheduleTime || "09:00"}:00`);
        return Number.isNaN(iso.getTime()) ? null : iso.toISOString();
    }, [scheduleOpen, scheduleDate, scheduleTime]);

    const jaPassou = !!scheduledFor && scheduledFor <= new Date().toISOString();
    const recipientCount = target.mode === "lead" ? (fields.length > 0 ? 1 : 0) : selectedIds.length;
    const canSend =
        recipientCount > 0 &&
        subject.trim().length > 0 &&
        !isEditorEmpty(body) &&
        !uploading &&
        (!scheduleOpen || (Boolean(scheduledFor) && !jaPassou));

    /** Devolve se foi. O "arraste para enviar" precisa saber para voltar ao começo. */
    async function enviar(): Promise<boolean> {
        setError("");
        try {
            const result =
                target.mode === "lead"
                    ? await sendEmailToLead({
                          telefone: target.telefone,
                          canal: target.canal,
                          fields,
                          subject,
                          body,
                          attachments,
                          scheduledFor,
                      })
                    : await sendEmailToLeads({
                          leadIds: selectedIds,
                          fields,
                          subject,
                          body,
                          attachments,
                          scheduledFor,
                      });

            if (!result.ok) {
                setError(result.error);
                // No disparo a pessoa fica na conferência: voltar para a escrita
                // escondia o erro embaixo da lista de leads.
                return false;
            }

            const when = result.scheduled
                ? `programado para ${new Date(scheduledFor!).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
                : result.processing
                  ? "na fila de envio"
                  : "enviado";

            onToast({
                type: "success",
                text:
                    result.count === 1
                        ? `E-mail ${when}`
                        : `${result.count} e-mails — ${when}`,
            });
            onSent?.();
            onOpenChange(false);
            return true;
        } catch (err) {
            console.error("[email] envio:", err);
            setError(
                target.mode === "tags"
                    ? "A conexão caiu durante o envio. Confira em E-mails o que já saiu antes de tentar de novo."
                    : "Não deu para enviar. Confira a internet e tente de novo.",
            );
            return false;
        }
    }

    function doSend() {
        startSending(async () => { await enviar(); });
    }

    /** Individual vai direto; disparo em massa passa pela confirmação. */
    function handlePrimary() {
        if (target.mode === "lead") doSend();
        else setView("confirm");
    }

    const sendLabel = scheduleOpen
        ? "Programar envio"
        : target.mode === "lead"
          ? "Enviar"
          : `Enviar para ${recipientCount} ${recipientCount === 1 ? "lead" : "leads"}`;

    const temTexto = subject.trim() !== "" || !isEditorEmpty(body) || attachments.length > 0;
    const conferindo = view === "confirm" && target.mode === "tags";
    const nomesDasTags = target.mode === "tags"
        ? target.availableLabels.filter((l) => target.labelIds.includes(l.id)).map((l) => l.name).join(", ")
        : "";

    return (
        <Janela
            titulo={conferindo ? `${scheduleOpen ? "Programar" : "Enviar"} para ${recipientCount} ${recipientCount === 1 ? "lead" : "leads"}?` : "Escrever e-mail"}
            texto={conferindo ? "Confira antes de enviar: não dá para desfazer." : target.mode === "lead" ? target.nome || target.telefone : `Para os leads com a tag ${nomesDasTags || "escolhida"}`}
            largura="sm:max-w-[720px]"
            travada={sending}
            guardas={GUARDAS}
            // Um clique fora jogava o e-mail inteiro no lixo, sem perguntar.
            onFechar={() => (temTexto ? setDescartando(true) : onOpenChange(false))}
            rodape={
                <div className="flex w-full min-w-0 flex-col gap-2.5">
                    {/* Aqui, e não na área que rola: lá, uma falha de envio ficava fora da vista. */}
                    {error && <ErrorBox message={error} onDismiss={() => setError("")} />}
                    {descartando ? (
                        <div role="alertdialog" aria-label="Descartar o e-mail" className="flex flex-wrap items-center gap-2">
                            <p className="min-w-[180px] flex-1 text-[13.5px] font-semibold text-[#171614] dark:text-white">Descartar o que você escreveu?</p>
                            <button type="button" autoFocus onClick={() => setDescartando(false)} className={BOTAO_NEUTRO}>Continuar escrevendo</button>
                            <button type="button" onClick={() => onOpenChange(false)} className={cn(BOTAO_NEUTRO, "bg-[#FBE3E0] text-[#A3231A] hover:bg-[#F6CFCA] dark:bg-[#4a2323] dark:text-[#FFB4AB] dark:hover:bg-[#5c2b2b]")}>Descartar</button>
                        </div>
                    ) : conferindo ? (
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                            <button type="button" onClick={() => setView("compose")} disabled={sending} className={cn(BOTAO_NEUTRO, "h-12 shrink-0")}>
                                <ArrowLeft className="h-4 w-4" />Voltar
                            </button>
                            {/* Arrastar, e não clicar: disparo para dezenas de escolas não
                                tem volta, e um clique a mais já aconteceu. Pelo teclado,
                                as setas ou End levam até o fim. */}
                            <div className="min-w-0 flex-1">
                                <ArrasteParaConfirmar
                                    trabalhando={scheduleOpen ? "Programando" : "Enviando"}
                                    pronto={scheduleOpen ? "Programado" : "Enviado"}
                                    falhou="Não foi. Arraste de novo"
                                    aoConfirmar={async () => {
                                        setEnviandoMassa(true);
                                        const foi = await enviar();
                                        setEnviandoMassa(false);
                                        if (!foi) throw new Error("envio recusado");
                                    }}
                                >
                                    {`Arraste para ${scheduleOpen ? "programar" : "enviar"} a ${recipientCount}`}
                                </ArrasteParaConfirmar>
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-wrap items-center gap-2">
                            {!scheduleOpen && (
                                <button type="button" onClick={() => setScheduleOpen(true)} disabled={sending} className={cn(BOTAO_NEUTRO, "max-sm:px-4")}>
                                    <CalendarClock className="h-4 w-4" />Programar
                                </button>
                            )}
                            <button type="button" onClick={handlePrimary} disabled={!canSend || sending} className={cn(BOTAO_PRINCIPAL, "ml-auto max-sm:px-4")}>
                                {sending ? "Enviando" : sendLabel}
                                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : scheduleOpen ? <CalendarClock className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                            </button>
                        </div>
                    )}
                </div>
            }
        >
            {/* Escondida, e não desmontada: o corpo é contentEditable. Ao voltar da
                conferência ele aparecia vazio, com o texto antigo ainda valendo no envio. */}
            <div className={cn("flex flex-col gap-4", conferindo && "hidden")}>
                {target.mode === "lead" ? (
                    leadAvailable.length === 0 ? (
                        <p className={FRACO}>Este lead não tem e-mail cadastrado.</p>
                    ) : (
                        <fieldset className="min-w-0">
                            <legend className="mb-1.5 text-[12.5px] font-semibold text-[#171614] dark:text-white">Para</legend>
                            <div className="flex flex-wrap gap-1.5">
                                {leadAvailable.map(({ key, address }) => (
                                    <label key={key} className="flex min-h-11 min-w-0 max-w-full cursor-pointer items-center gap-2.5 rounded-[14px] bg-white px-3 dark:bg-[#1e2536]">
                                        <Checkbox checked={fields.includes(key)} onChange={() => toggleField(key)} />
                                        <span className="flex min-w-0 flex-wrap gap-x-2 text-[13.5px] leading-[18px]">
                                            <b className="font-semibold text-[#171614] dark:text-white">{EMAIL_FIELD_LABELS[key]}</b>
                                            <span className="min-w-0 truncate text-[#676057] dark:text-[#94a3b8]">{address}</span>
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                    )
                ) : (
                    <TagRecipients
                        state={state}
                        leads={leads}
                        filtered={filtered}
                        visibleCount={visibleCount}
                        setVisibleCount={setVisibleCount}
                        reachableCount={reachable.length}
                        selectedCount={selectedIds.length}
                        excluded={excluded}
                        toggleLead={toggleLead}
                        setAllFiltered={setAllFiltered}
                        filteredReachableIds={filteredReachableIds}
                        search={search}
                        setSearch={setSearch}
                        fields={fields}
                        toggleField={toggleField}
                    />
                )}

                {scheduleOpen && (
                    <div className="rounded-[18px] bg-[#FFE7DB] p-3.5 dark:bg-[#5a3322]">
                        <div className="mb-1.5 flex items-center justify-between gap-2 text-[13px] text-[#171614] dark:text-white">
                            <span className="font-semibold">Quando sai</span>
                            <button type="button" onClick={() => { setScheduleOpen(false); setScheduleDate(""); }} className={cn("-mr-1.5 min-h-9 rounded-[10px] px-1.5 font-bold underline underline-offset-2 [@media(hover:none)]:min-h-10", FOCO)}>Não programar</button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <input type="date" aria-label="Dia do envio" min={HOJE()} value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} className={cn(CAMPO, "h-11 min-w-[140px] flex-1 appearance-none dark:[color-scheme:dark]")} />
                            <input type="time" aria-label="Horário do envio" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} className={cn(CAMPO, "h-11 min-w-[140px] flex-1 appearance-none dark:[color-scheme:dark]")} />
                        </div>
                        {jaPassou && <p role="alert" className="mt-1.5 text-[12.5px] font-semibold text-[#B3261E] dark:text-[#FFB4AB]">Esse horário já passou.</p>}
                    </div>
                )}

                <div>
                    <Rotulo htmlFor="email-assunto">Assunto</Rotulo>
                    <input id="email-assunto" value={subject} onChange={(e) => setSubject(e.target.value)} className={cn(CAMPO, "h-11")} />
                </div>
                <div>
                    <span className="mb-1.5 block text-[12.5px] font-semibold text-[#171614] dark:text-white">Mensagem</span>
                    <EmailBodyEditor anexos={anexos} onChange={setBody} onError={setError} placeholder="Escreva a mensagem" containerClassName="rounded-[18px] border-transparent dark:border-transparent dark:bg-[#1e2536]" bodyClassName="min-h-[150px]" />
                </div>
            </div>

            {conferindo && (
                <dl className="space-y-3 rounded-[20px] bg-white p-4 dark:bg-[#1e2536]">
                    <ConfirmRow label="Assunto">{subject}</ConfirmRow>
                    <ConfirmRow label="Tags">{nomesDasTags || "Nenhuma"}</ConfirmRow>
                    <ConfirmRow label="E-mails usados">{fields.map((f) => EMAIL_FIELD_LABELS[f]).join(", ") || "Nenhum"}</ConfirmRow>
                    <ConfirmRow label="Quem fica de fora">
                        {semEmail === 0 && desmarcados === 0
                            ? "Ninguém: todos os leads das tags entram"
                            : [
                                  semEmail > 0 ? `${semEmail} sem e-mail cadastrado` : null,
                                  desmarcados > 0 ? `${desmarcados} desmarcado${desmarcados === 1 ? "" : "s"}` : null,
                              ].filter(Boolean).join(", ")}
                    </ConfirmRow>
                    {attachments.length > 0 && (
                        <ConfirmRow label="Anexos">
                            {attachments.map((a) => a.filename).join(", ")} ({humanSize(attachments.reduce((soma, a) => soma + a.size, 0))})
                        </ConfirmRow>
                    )}
                    {scheduledFor && <ConfirmRow label="Sai em">{new Date(scheduledFor).toLocaleString("pt-BR", { dateStyle: "long", timeStyle: "short" })}</ConfirmRow>}
                </dl>
            )}
        </Janela>
    );
}

function TagRecipients({
    state,
    leads,
    filtered,
    visibleCount,
    setVisibleCount,
    reachableCount,
    selectedCount,
    excluded,
    toggleLead,
    setAllFiltered,
    filteredReachableIds,
    search,
    setSearch,
    fields,
    toggleField,
}: {
    state: { loading: true } | { loading: false; rows: LeadEmailRow[]; error: string };
    leads: LeadEmailRow[];
    filtered: { lead: LeadEmailRow; addresses: string[] }[];
    visibleCount: number;
    setVisibleCount: (fn: (v: number) => number) => void;
    reachableCount: number;
    selectedCount: number;
    excluded: Set<string>;
    toggleLead: (id: string) => void;
    setAllFiltered: (checked: boolean) => void;
    filteredReachableIds: string[];
    search: string;
    setSearch: (v: string) => void;
    fields: EmailFieldKey[];
    toggleField: (key: EmailFieldKey) => void;
}) {
    const term = search.trim();
    const visible = filtered.slice(0, visibleCount);

    if (state.loading) {
        return <p role="status" className={cn(FRACO, "flex items-center justify-center gap-2 py-8")}><Loader2 className="h-4 w-4 animate-spin" />Carregando os leads</p>;
    }
    if (state.error) return <ErrorBox message={state.error} />;
    if (leads.length === 0) return <p className={cn(FRACO, "py-4 text-center")}>Nenhum lead nessas tags.</p>;

    const LINK = cn("min-h-9 rounded-[10px] px-1.5 text-[13px] font-bold text-[#171614] underline underline-offset-2 disabled:opacity-40 dark:text-white [@media(hover:none)]:min-h-10", FOCO);
    return (
        <div className="flex flex-col gap-2.5">
            <fieldset className="min-w-0">
                <legend className="mb-1.5 text-[12.5px] font-semibold text-[#171614] dark:text-white">E-mail usado de cada lead</legend>
                <div className="flex flex-wrap gap-1.5">
                    {EMAIL_FIELD_ORDER.map((key) => (
                        <label key={key} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-[14px] bg-white px-3 text-[13px] font-semibold text-[#171614] dark:bg-[#1e2536] dark:text-white">
                            <Checkbox checked={fields.includes(key)} onChange={() => toggleField(key)} />
                            {EMAIL_FIELD_LABELS[key]}
                        </label>
                    ))}
                </div>
            </fieldset>

            <p className={FRACO}>
                <b className="text-[#171614] dark:text-white">{selectedCount} {selectedCount === 1 ? "lead vai receber" : "leads vão receber"}</b>, de {leads.length} nas tags e {reachableCount} com e-mail.
            </p>

            <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[180px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#676057] dark:text-[#94a3b8]" />
                    <input
                        value={search}
                        onChange={(e) => { setSearch(e.target.value); setVisibleCount(() => PAGE_SIZE); }}
                        aria-label="Buscar nesta lista"
                        placeholder="Buscar nesta lista"
                        className={cn(CAMPO, "h-10 pl-9")}
                    />
                </div>
                <button type="button" onClick={() => setAllFiltered(true)} disabled={filteredReachableIds.length === 0} className={LINK}>
                    Marcar {term ? `os ${filteredReachableIds.length} da busca` : "todos"}
                </button>
                <button type="button" onClick={() => setAllFiltered(false)} disabled={filteredReachableIds.length === 0} className={LINK}>Desmarcar</button>
            </div>

            <div className="max-h-[220px] overflow-y-auto rounded-[18px] bg-white p-1.5 dark:bg-[#1e2536]">
                {visible.length === 0 ? (
                    <p className={cn(FRACO, "p-2")}>Nenhum lead encontrado.</p>
                ) : (
                    visible.map(({ lead, addresses }) => {
                        const unreachable = addresses.length === 0;
                        const checked = !unreachable && !excluded.has(lead.leadId);
                        const entries = EMAIL_FIELD_ORDER.filter(
                            (k) => fields.includes(k) && lead.emails[k],
                        ).map((k) => ({ key: k, address: lead.emails[k]! }));

                        return (
                            <label
                                key={lead.leadId}
                                className={cn("flex min-h-11 items-start gap-2.5 rounded-[12px] px-2 py-2", unreachable ? "cursor-not-allowed" : "cursor-pointer hover:bg-[#F6F1E7] dark:hover:bg-[#2d3347]")}
                            >
                                <Checkbox checked={checked} disabled={unreachable} onChange={() => toggleLead(lead.leadId)} />
                                <div className="min-w-0 flex-1">
                                    <p className={cn("truncate text-[13.5px] font-semibold", unreachable ? "text-[#676057] dark:text-[#94a3b8]" : "text-[#171614] dark:text-white")}>
                                        {lead.nome || lead.telefone || "Sem nome"}
                                    </p>
                                    {unreachable
                                        ? <p className="text-[12.5px] text-[#676057] dark:text-[#94a3b8]">Sem e-mail cadastrado</p>
                                        : <EmailChips entries={entries} telefone={lead.telefone} canal={lead.canal} />}
                                </div>
                            </label>
                        );
                    })
                )}
                {visibleCount < filtered.length && (
                    <button type="button" onClick={() => setVisibleCount((v) => v + PAGE_SIZE)} className={cn(LINK, "w-full text-center")}>
                        Mostrar mais {Math.min(PAGE_SIZE, filtered.length - visibleCount)}
                    </button>
                )}
            </div>
        </div>
    );
}

function ErrorBox({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
    return (
        <div role="alert" className="flex items-start gap-2 rounded-[14px] bg-[#FBE3E0] px-3 py-2.5 text-[#8C1D18] dark:bg-[#4a2323] dark:text-[#FFB4AB]">
            <AlertCircle className="mt-px h-4 w-4 shrink-0" />
            <p className="min-w-0 flex-1 break-words text-[13px] leading-[18px]">{message}</p>
            {onDismiss && <button type="button" onClick={onDismiss} aria-label="Fechar aviso" className={cn("-m-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]", FOCO)}><X className="h-4 w-4" /></button>}
        </div>
    );
}

function ConfirmRow({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <dt className="text-[12.5px] text-[#676057] dark:text-[#94a3b8]">{label}</dt>
            <dd className="break-words text-[14px] font-semibold text-[#171614] dark:text-white">{children}</dd>
        </div>
    );
}
