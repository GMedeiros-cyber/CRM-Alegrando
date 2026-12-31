"use client";

import { useState, useEffect, useTransition, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { EventClickArg } from "@fullcalendar/core";
import type { DateClickArg } from "@fullcalendar/interaction";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/date-picker";
import { TimePicker } from "@/components/ui/time-picker";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog";
import {
    CalendarDays,
    MapPin,
    Users,
    School,
    Save,
    Trash2,
    Loader2,
    RefreshCw,
    FileText,
    Search,
    Check,
    ChevronsUpDown,
} from "lucide-react";
import {
    getAgendamentos,
    createAgendamento,
    updateAgendamento,
    deleteAgendamento,
} from "@/lib/actions/agenda";
import type { AgendamentoEvent } from "@/lib/actions/agenda";
import { listClientes } from "@/lib/actions/leads";
import type { ClienteListItem } from "@/lib/actions/leads";
import { format } from "date-fns";

// =============================================
// CLIENTE COMBOBOX (Popover + busca embutida)
// Definido em nível de módulo: se fosse declarado dentro de AgendaCalendar,
// cada tecla digitada recriaria o componente e o input perderia o foco.
// =============================================
interface ClienteComboboxProps {
    value: string;
    onChange: (v: string) => void;
    open: boolean;
    setOpen: (v: boolean) => void;
    clientes: ClienteListItem[];
    clientesFiltrados: ClienteListItem[];
    loadingClientes: boolean;
    buscaCliente: string;
    setBuscaCliente: (v: string) => void;
}

function ClienteCombobox({
    value,
    onChange,
    open,
    setOpen,
    clientes,
    clientesFiltrados,
    loadingClientes,
    buscaCliente,
    setBuscaCliente,
}: ClienteComboboxProps) {
    const selecionado = clientes.find((c) => c.telefone === value);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    className="w-full flex items-center justify-between h-10 px-3 rounded-xl text-sm bg-[#F7F7F5] dark:bg-[#0f1829] border border-[#A5B4FC] dark:border-[#4a5568] text-[#191918] dark:text-white hover:border-[#6366F1] dark:hover:border-[#A5B4FC] transition-colors"
                >
                    <span className={selecionado ? "text-[#191918] dark:text-white" : "text-muted-foreground"}>
                        {selecionado ? (selecionado.nome || selecionado.telefone) : "Selecione um cliente..."}
                    </span>
                    <ChevronsUpDown className="w-4 h-4 text-muted-foreground shrink-0 ml-2" />
                </button>
            </PopoverTrigger>
            <PopoverContent
                className="w-[--radix-popover-trigger-width] p-0 bg-[#EEF2FF] dark:bg-[#1e2536] border border-[#C7D2FE] dark:border-[#3d4a60] rounded-xl shadow-lg"
                align="start"
            >
                {/* Input de busca */}
                <div className="flex items-center gap-2 px-3 py-2 border-b border-[#C7D2FE] dark:border-[#3d4a60]">
                    <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <input
                        autoFocus
                        type="text"
                        value={buscaCliente}
                        onChange={(e) => setBuscaCliente(e.target.value)}
                        placeholder="Buscar por nome ou telefone..."
                        className="flex-1 bg-transparent text-sm text-[#191918] dark:text-white placeholder:text-muted-foreground outline-none"
                    />
                </div>

                {/* Lista */}
                <div className="max-h-52 overflow-y-scroll overscroll-contain py-1">
                    {loadingClientes && clientes.length === 0 ? (
                        <div className="flex items-center justify-center py-4 gap-2 text-sm text-muted-foreground">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Carregando...
                        </div>
                    ) : clientesFiltrados.length === 0 ? (
                        <div className="py-4 text-center text-sm text-muted-foreground">
                            Nenhum cliente encontrado
                        </div>
                    ) : (
                        <>
                            {clientesFiltrados.map((c) => (
                                <button
                                    key={c.telefone}
                                    type="button"
                                    onClick={() => {
                                        onChange(c.telefone);
                                        setBuscaCliente("");
                                        setOpen(false);
                                    }}
                                    className="w-full flex items-center justify-between px-3 py-2 text-sm text-[#191918] dark:text-white hover:bg-[#C7D2FE]/40 dark:hover:bg-[#2d3a4f] transition-colors text-left"
                                >
                                    <span>{c.nome || c.telefone}</span>
                                    {value === c.telefone && (
                                        <Check className="w-3.5 h-3.5 text-[#6366F1] shrink-0" />
                                    )}
                                </button>
                            ))}
                            <button
                                type="button"
                                onClick={() => {
                                    onChange("__none__");
                                    setBuscaCliente("");
                                    setOpen(false);
                                }}
                                className="w-full flex items-center justify-between px-3 py-2 text-sm text-muted-foreground hover:bg-[#C7D2FE]/40 dark:hover:bg-[#2d3a4f] transition-colors"
                            >
                                — Nenhum —
                                {value === "__none__" && (
                                    <Check className="w-3.5 h-3.5 text-[#6366F1] shrink-0" />
                                )}
                            </button>
                        </>
                    )}
                </div>
            </PopoverContent>
        </Popover>
    );
}

// =============================================
// COMPONENT
// =============================================
interface AgendaCalendarProps {
    onEventsChange?: (events: AgendamentoEvent[]) => void;
}

export function AgendaCalendar({ onEventsChange }: AgendaCalendarProps) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    // Data mínima = hoje
    const today = format(new Date(), "yyyy-MM-dd");

    // Events from Google Calendar
    const [allEvents, setAllEvents] = useState<AgendamentoEvent[]>([]);
    const [loadingEvents, setLoadingEvents] = useState(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [dateError, setDateError] = useState<string | null>(null);
    const [saveError, setSaveError] = useState<string | null>(null);

    // Clientes list for the select — lazy load quando o modal abre
    const [clientes, setClientes] = useState<ClienteListItem[]>([]);
    const [loadingClientes, setLoadingClientes] = useState(false);
    const clientesLoadedRef = useRef(false);
    const [buscaCliente, setBuscaCliente] = useState("");
    const [openClienteCreate, setOpenClienteCreate] = useState(false);
    const [openClienteEdit, setOpenClienteEdit] = useState(false);

    // Modal state
    const [modalOpen, setModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState<"create" | "view">("create");
    const [selectedEvent, setSelectedEvent] = useState<AgendamentoEvent | null>(null);

    // Form state (create)
    const [form, setForm] = useState({
        titulo: "",
        descricao: "",
        dataInicio: "",
        horaInicio: "09:00",
        dataFim: "",
        horaFim: "17:00",
        clienteTelefone: "",
    });

    // Edit state (inline edit)
    const [editing, setEditing] = useState(false);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [editForm, setEditForm] = useState({
        titulo: "",
        descricao: "",
        dataInicio: "",
        horaInicio: "",
        dataFim: "",
        horaFim: "",
        clienteTelefone: "",
    });

    // =============================================
    // DATA LOADING
    // =============================================
    const loadEvents = useCallback(async () => {
        try {
            setLoadingEvents(true);
            setErrorMsg(null);
            const events = await getAgendamentos();
            setAllEvents(events);
            onEventsChange?.(events);
        } catch (err) {
            setErrorMsg(String(err));
        } finally {
            setLoadingEvents(false);
        }
    }, [onEventsChange]);

    // O Assistente apagou um agendamento: o calendário precisa saber.
    useEffect(() => {
        const reler = () => void loadEvents();
        window.addEventListener("agenda:reler", reler);
        return () => window.removeEventListener("agenda:reler", reler);
    }, [loadEvents]);

    const loadClientes = useCallback(async () => {
        // Idempotente: uma vez carregado por sessão do componente, reusa.
        if (clientesLoadedRef.current) return;
        try {
            setLoadingClientes(true);
            const result = await listClientes({ limit: 1000, canal: "alegrando" });
            setClientes(result.data);
            clientesLoadedRef.current = true;
            if (result.total > result.data.length) {
                console.warn(
                    `[agenda] ${result.total - result.data.length} clientes não foram ` +
                    `carregados no dropdown (limit=1000). Considere implementar search async.`
                );
            }
        } catch (err) {
            console.error("[agenda] Erro ao carregar clientes:", err);
        } finally {
            setLoadingClientes(false);
        }
    }, []);

    // Lista filtrada pela busca de texto (nome ou telefone) — em memória, sem nova query.
    const clientesFiltrados = useMemo(() => {
        const termo = buscaCliente.toLowerCase().trim();
        if (!termo) return clientes;
        return clientes.filter((c) =>
            (c.nome || "").toLowerCase().includes(termo) ||
            String(c.telefone).includes(termo)
        );
    }, [clientes, buscaCliente]);

    // Load initial data
    useEffect(() => {
        loadEvents();
    }, [loadEvents]);

    // Reset confirmingDelete e busca quando modal fecha ou evento muda
    useEffect(() => {
        if (!modalOpen) {
            setConfirmingDelete(false);
            setBuscaCliente("");
            setOpenClienteCreate(false);
            setOpenClienteEdit(false);
        }
    }, [modalOpen]);

    // Inicializa editForm quando evento selecionado
    useEffect(() => {
        if (selectedEvent && modalMode === "view") {
            const startDate = selectedEvent.start.split("T")[0];
            const startTime = selectedEvent.start.includes("T")
                ? selectedEvent.start.split("T")[1].substring(0, 5)
                : "09:00";
            const endDate = selectedEvent.end?.split("T")[0] || startDate;
            const endTime = selectedEvent.end?.includes("T")
                ? selectedEvent.end.split("T")[1].substring(0, 5)
                : "17:00";
            setEditForm({
                titulo: selectedEvent.title,
                descricao: selectedEvent.extendedProps.description || "",
                dataInicio: startDate,
                horaInicio: startTime,
                dataFim: endDate,
                horaFim: endTime,
                clienteTelefone: selectedEvent.extendedProps.leadId || "",
            });
            setEditing(false);
        }
    }, [selectedEvent, modalMode]);

    // =============================================
    // MODAL HANDLERS
    // =============================================

    const openCreateModal = useCallback(() => {
        const todayStr = format(new Date(), "yyyy-MM-dd");
        setModalMode("create");
        setSelectedEvent(null);
        setSaveError(null);
        setDateError(null);
        setForm({
            titulo: "",
            descricao: "",
            dataInicio: todayStr,
            horaInicio: "09:00",
            dataFim: todayStr,
            horaFim: "17:00",
            clienteTelefone: "",
        });
        loadClientes();
        setModalOpen(true);
    }, [loadClientes]);

    const handleCreateEvent = useCallback(() => {
        openCreateModal();
    }, [openCreateModal]);

    useEffect(() => {
        window.addEventListener("agenda:create", handleCreateEvent);
        return () => window.removeEventListener("agenda:create", handleCreateEvent);
    }, [handleCreateEvent]);

    // Listener para abrir evento a partir da lista de Próximos Eventos
    useEffect(() => {
        function handleOpenEvent(e: Event) {
            const customEvent = e as CustomEvent<{ eventId: string }>;
            const evt = allEvents.find((ev) => ev.id === customEvent.detail.eventId);
            if (evt) {
                setModalMode("view");
                setSelectedEvent(evt);
                setEditing(true);
                loadClientes();
                setModalOpen(true);
            }
        }
        window.addEventListener("agenda:open-event", handleOpenEvent);
        return () => window.removeEventListener("agenda:open-event", handleOpenEvent);
    }, [allEvents, loadClientes]);

    function handleDateClick(info: DateClickArg) {
        setModalMode("create");
        setSelectedEvent(null);
        setForm({
            titulo: "",
            descricao: "",
            dataInicio: info.dateStr.split("T")[0],
            horaInicio: "09:00",
            dataFim: info.dateStr.split("T")[0],
            horaFim: "17:00",
            clienteTelefone: "",
        });
        loadClientes();
        setModalOpen(true);
    }

    function handleEventClick(info: EventClickArg) {
        const evt = allEvents.find((e) => e.id === info.event.id);
        if (evt) {
            setModalMode("view");
            setSelectedEvent(evt);
            setSaveError(null);
            setDateError(null);
            setEditing(true);
            loadClientes();
            setModalOpen(true);
        }
    }

    // =============================================
    // CRUD HANDLERS
    // =============================================

    // 3️⃣ Save new event → Google Calendar + email convidado
    function handleSaveEvent() {
        if (!form.titulo || !form.dataInicio) return;
        setSaveError(null);

        if (form.dataInicio < today) {
            setDateError("Não é possível criar eventos em datas passadas.");
            return;
        }

        if (form.dataFim && form.dataFim < form.dataInicio) {
            setDateError("Data fim não pode ser anterior à data de início.");
            return;
        }
        setDateError(null);

        const efectivoTelefone = form.clienteTelefone === "__none__" ? "" : form.clienteTelefone;
        const cliente = clientes.find((c) => c.telefone === efectivoTelefone);

        const tituloFinal = form.titulo || (cliente ? `Alegrando x ${cliente.nome}` : "Sem título");

        startTransition(async () => {
            try {
                await createAgendamento({
                    titulo: tituloFinal,
                    descricao: form.descricao,
                    dataInicio: form.dataInicio,
                    horaInicio: form.horaInicio,
                    dataFim: form.dataFim || form.dataInicio,
                    horaFim: form.horaFim,
                    leadId: efectivoTelefone,
                    nomeEscola: cliente?.nome || form.titulo,
                    status: "confirmado",
                    emailConvidado: cliente?.email || undefined,
                    nomeConvidado: cliente?.nome || undefined,
                });
                setModalOpen(false);
                await loadEvents();
            } catch (err) {
                setSaveError(err instanceof Error ? err.message : String(err));
            }
        });
    }

    // 2️⃣ Update event → Google Calendar
    async function handleUpdateEvent() {
        if (!selectedEvent) return;
        setSaveError(null);

        if (editForm.dataInicio < today) {
            setDateError("Não é possível criar eventos em datas passadas.");
            return;
        }

        if (editForm.dataFim && editForm.dataFim < editForm.dataInicio) {
            setDateError("Data fim não pode ser anterior à data de início.");
            return;
        }
        setDateError(null);

        const efectivoTelefone = editForm.clienteTelefone === "__none__" ? "" : editForm.clienteTelefone;
        const cliente = clientes.find((c) => c.telefone === efectivoTelefone);

        const tituloFinal = editForm.titulo || (cliente ? `Alegrando x ${cliente.nome}` : "Sem título");

        startTransition(async () => {
            try {
                await updateAgendamento(selectedEvent.extendedProps.googleEventId, {
                    titulo: tituloFinal,
                    descricao: editForm.descricao,
                    dataInicio: editForm.dataInicio,
                    horaInicio: editForm.horaInicio,
                    dataFim: editForm.dataFim,
                    horaFim: editForm.horaFim,
                    leadId: efectivoTelefone || undefined,
                    nomeEscola: cliente?.nome || editForm.titulo,
                });
                setEditing(false);
                setModalOpen(false);
                await loadEvents();
            } catch (err) {
                setSaveError(err instanceof Error ? err.message : String(err));
            }
        });
    }

    // Delete event → Google Calendar
    function handleDeleteEvent(googleEventId: string) {
        startTransition(async () => {
            try {
                await deleteAgendamento(googleEventId);
                setSelectedEvent(null);
                setModalOpen(false);
                await loadEvents();
            } catch (err) {
                setSaveError(err instanceof Error ? err.message : String(err));
            }
        });
    }

    function goToConversas(telefone: string) {
        setModalOpen(false);
        if (telefone) {
            router.push(`/conversas?telefone=${telefone}`);
        }
    }

    return (
        <>
            {/* =================== CALENDAR =================== */}
            {errorMsg && (
                <div className="mb-3 px-4 py-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-sm">
                    ❌ Erro Google Calendar: {errorMsg}
                </div>
            )}
            <div className="flex items-center justify-end mb-3">
                <button
                    onClick={() => loadEvents()}
                    disabled={loadingEvents}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E0E7FF] dark:bg-[#2d3347] text-[#37352F] dark:text-[#cbd5e1] text-sm hover:bg-[#C7D2FE] dark:hover:bg-[#3d4a60] transition-colors disabled:opacity-40"
                >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingEvents ? "animate-spin" : ""}`} />
                    Atualizar
                </button>
            </div>
            <div className="agenda-dark-calendar relative">
                {loadingEvents && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#F7F7F5] dark:bg-[#0f1829]/60 rounded-2xl backdrop-blur-sm">
                        <div className="flex items-center gap-3 text-[#37352F] dark:text-[#cbd5e1]">
                            <Loader2 className="w-6 h-6 animate-spin text-brand-400" />
                            <span className="text-sm font-medium">
                                Carregando Google Calendar...
                            </span>
                        </div>
                    </div>
                )}
                <FullCalendar
                    plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
                    initialView="dayGridMonth"
                    locale="pt-br"
                    headerToolbar={{
                        left: "prev,next today",
                        center: "title",
                        right: "dayGridMonth,timeGridWeek,timeGridDay",
                    }}
                    buttonText={{
                        today: "Hoje",
                        month: "Mês",
                        week: "Semana",
                        day: "Dia",
                    }}
                    events={allEvents}
                    dateClick={handleDateClick}
                    eventClick={handleEventClick}
                    height="auto"
                    contentHeight="auto"
                    dayMaxEvents={3}
                    editable={false}
                    selectable={false}
                    eventDisplay="block"
                    eventClassNames="cursor-pointer"
                    nowIndicator={true}
                    fixedWeekCount={false}
                />
            </div>

            {/* =================== MODAL =================== */}
            <Dialog open={modalOpen} onOpenChange={setModalOpen}>
                <DialogContent
                    className={
                        modalMode === "view"
                            ? "bg-[#EEF2FF] dark:bg-[#1e2536] border-2 border-[#C7D2FE] dark:border-[#3d4a60] text-[#191918] dark:text-white max-w-md max-h-[90vh] overflow-y-auto"
                            : "bg-[#EEF2FF] dark:bg-[#1e2536] border-2 border-[#C7D2FE] dark:border-[#3d4a60] text-[#191918] dark:text-white max-w-md"
                    }
                >
                    {modalMode === "create" ? (
                        <>
                            <DialogHeader>
                                <DialogTitle className="font-display text-lg text-[#191918] dark:text-white flex items-center gap-2">
                                    <CalendarDays className="w-5 h-5 text-brand-400" />
                                    Novo Agendamento
                                </DialogTitle>
                                <DialogDescription className="text-[#6366F1] dark:text-[#94a3b8]">
                                    Crie um novo evento no Google Calendar.
                                </DialogDescription>
                            </DialogHeader>

                            <div className="space-y-4 mt-4">
                                {/* Título */}
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">
                                        Título do Evento
                                    </Label>
                                    <Input
                                        value={form.titulo}
                                        onChange={(e) =>
                                            setForm((f) => ({ ...f, titulo: e.target.value }))
                                        }
                                        placeholder="Ex: Excursão Sítio — Colégio Lumiar"
                                        className="bg-[#F7F7F5] dark:bg-[#0f1829] border-[#A5B4FC] dark:border-[#4a5568] text-[#191918] dark:text-white placeholder:text-[#6366F1] dark:text-[#94a3b8] rounded-xl"
                                    />
                                </div>

                                {/* Descrição */}
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">
                                        Descrição / Pauta
                                    </Label>
                                    <textarea
                                        value={form.descricao}
                                        onChange={(e) => setForm((f) => ({ ...f, descricao: e.target.value }))}
                                        placeholder="Ex: Apresentação do roteiro Hopi Hari para 80 alunos do 5º ano"
                                        rows={2}
                                        className="w-full rounded-xl bg-[#F7F7F5] dark:bg-[#0f1829] border border-[#A5B4FC] dark:border-[#4a5568] text-[#191918] dark:text-white placeholder:text-[#6366F1] dark:text-[#94a3b8] px-3 py-2 text-sm resize-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500/20 outline-none"
                                    />
                                </div>

                                {/* Datas */}
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">
                                            Data Início
                                        </Label>
                                        <DatePicker
                                            value={form.dataInicio}
                                            onChange={(v) => {
                                                setDateError(null);
                                                setForm((f) => ({ ...f, dataInicio: v }));
                                            }}
                                            minDate={new Date()}
                                            className="w-full rounded-xl"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">
                                            Hora Início
                                        </Label>
                                        <TimePicker
                                            value={form.horaInicio}
                                            onChange={(v) => setForm((f) => ({ ...f, horaInicio: v }))}
                                            className="w-full rounded-xl"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">
                                            Data Fim
                                        </Label>
                                        <DatePicker
                                            value={form.dataFim}
                                            onChange={(v) => {
                                                setDateError(null);
                                                setForm((f) => ({ ...f, dataFim: v }));
                                            }}
                                            minDate={new Date()}
                                            className="w-full rounded-xl"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">
                                            Hora Fim
                                        </Label>
                                        <TimePicker
                                            value={form.horaFim}
                                            onChange={(v) => setForm((f) => ({ ...f, horaFim: v }))}
                                            className="w-full rounded-xl"
                                        />
                                    </div>
                                </div>

                                {/* Cliente select */}
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider flex items-center gap-1">
                                        <School className="w-3 h-3" />
                                        Vincular a um Cliente
                                    </Label>
                                    <ClienteCombobox
                                        value={form.clienteTelefone}
                                        onChange={(v) => setForm((f) => ({ ...f, clienteTelefone: v }))}
                                        open={openClienteCreate}
                                        setOpen={setOpenClienteCreate}
                                        clientes={clientes}
                                        clientesFiltrados={clientesFiltrados}
                                        loadingClientes={loadingClientes}
                                        buscaCliente={buscaCliente}
                                        setBuscaCliente={setBuscaCliente}
                                    />
                                </div>

                                {/* Erro de data */}
                                {dateError && (
                                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-sm">
                                        {dateError}
                                    </div>
                                )}

                                {/* Erro de salvamento */}
                                {saveError && (
                                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-sm">
                                        {saveError}
                                    </div>
                                )}

                                {/* Save button */}
                                <button
                                    onClick={handleSaveEvent}
                                    disabled={!form.titulo || !form.dataInicio || isPending}
                                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500 text-[#191918] dark:text-white font-medium text-sm hover:bg-brand-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-lg shadow-brand-500/25 mt-2"
                                >
                                    {isPending ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                        <Save className="w-4 h-4" />
                                    )}
                                    {isPending ? "Salvando..." : "Salvar Agendamento"}
                                </button>
                            </div>
                        </>
                    ) : selectedEvent ? (
                        <>
                            <DialogHeader>
                                <DialogTitle className="font-display text-lg text-[#191918] dark:text-white">
                                    {selectedEvent.title}
                                </DialogTitle>
                                <DialogDescription className="text-[#6366F1] dark:text-[#94a3b8]">
                                    Detalhes do agendamento
                                </DialogDescription>
                            </DialogHeader>

                            <div className="space-y-4 mt-4">
                                {/* Color bar */}
                                <div
                                    className="h-2 rounded-full"
                                    style={{ backgroundColor: selectedEvent.backgroundColor }}
                                />

                                {/* Details grid */}
                                <div className="grid grid-cols-2 gap-3">
                                    {selectedEvent.extendedProps.leadId ? (
                                        <div className="bg-[#F7F7F5] dark:bg-[#0f1829]/60 rounded-xl p-3 border border-brand-500/30">
                                            <div className="flex items-center gap-1.5 mb-1">
                                                <School className="w-4 h-4 text-brand-400" />
                                                <span className="text-[10px] font-semibold text-brand-400 uppercase tracking-wider">
                                                    Lead Vinculado
                                                </span>
                                            </div>
                                            <p className="text-sm font-medium text-brand-300">{selectedEvent.extendedProps.nomeEscola}</p>
                                        </div>
                                    ) : (
                                        <InfoCard
                                            icon={<School className="w-4 h-4 text-[#6366F1] dark:text-[#94a3b8]" />}
                                            label="Título"
                                            value={selectedEvent.extendedProps.nomeEscola || selectedEvent.title}
                                        />
                                    )}
                                    <InfoCard
                                        icon={<CalendarDays className="w-4 h-4 text-blue-400" />}
                                        label="Data"
                                        value={formatDateRange(
                                            selectedEvent.start,
                                            selectedEvent.end
                                        )}
                                    />
                                    {selectedEvent.extendedProps.description && (
                                        <div className="col-span-2 bg-[#F7F7F5] dark:bg-[#0f1829]/60 rounded-xl p-3 border border-[#C7D2FE] dark:border-[#3d4a60]/50">
                                            <div className="flex items-center gap-1.5 mb-1">
                                                <FileText className="w-4 h-4 text-[#6366F1] dark:text-[#94a3b8]" />
                                                <span className="text-[10px] font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">
                                                    Descrição
                                                </span>
                                            </div>
                                            <p className="text-sm text-[#37352F] dark:text-[#cbd5e1] whitespace-pre-line">
                                                {selectedEvent.extendedProps.description}
                                            </p>
                                        </div>
                                    )}
                                    {selectedEvent.extendedProps.destino && (
                                        <InfoCard
                                            icon={<MapPin className="w-4 h-4 text-emerald-400" />}
                                            label="Destino"
                                            value={selectedEvent.extendedProps.destino}
                                        />
                                    )}
                                    {selectedEvent.extendedProps.quantidadeAlunos != null &&
                                     selectedEvent.extendedProps.quantidadeAlunos > 0 && (
                                        <InfoCard
                                            icon={<Users className="w-4 h-4 text-violet-400" />}
                                            label="Alunos"
                                            value={`${selectedEvent.extendedProps.quantidadeAlunos} alunos`}
                                        />
                                    )}
                                </div>

                                {/* Formulário de edição direto */}
                                <div className="space-y-3">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">Título</Label>
                                        <Input
                                            value={editForm.titulo}
                                            onChange={(e) => setEditForm(f => ({ ...f, titulo: e.target.value }))}
                                            className="bg-[#F7F7F5] dark:bg-[#0f1829] border-[#A5B4FC] dark:border-[#4a5568] text-[#191918] dark:text-white rounded-xl"
                                        />
                                    </div>
                                    {/* Descrição */}
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">
                                            Descrição / Pauta
                                        </Label>
                                        <textarea
                                            value={editForm.descricao}
                                            onChange={(e) => setEditForm((f) => ({ ...f, descricao: e.target.value }))}
                                            placeholder="Descrição do evento..."
                                            rows={2}
                                            className="w-full rounded-xl bg-[#F7F7F5] dark:bg-[#0f1829] border border-[#A5B4FC] dark:border-[#4a5568] text-[#191918] dark:text-white placeholder:text-[#6366F1] dark:text-[#94a3b8] px-3 py-2 text-sm resize-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500/20 outline-none"
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">Data Início</Label>
                                            <DatePicker
                                                value={editForm.dataInicio}
                                                onChange={(v) => { setDateError(null); setEditForm(f => ({ ...f, dataInicio: v })); }}
                                                minDate={new Date()}
                                                className="w-full rounded-xl"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">Hora Início</Label>
                                            <TimePicker
                                                value={editForm.horaInicio}
                                                onChange={(v) => setEditForm(f => ({ ...f, horaInicio: v }))}
                                                className="w-full rounded-xl"
                                            />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">Data Fim</Label>
                                            <DatePicker
                                                value={editForm.dataFim}
                                                onChange={(v) => { setDateError(null); setEditForm(f => ({ ...f, dataFim: v })); }}
                                                minDate={new Date()}
                                                className="w-full rounded-xl"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">Hora Fim</Label>
                                            <TimePicker
                                                value={editForm.horaFim}
                                                onChange={(v) => setEditForm(f => ({ ...f, horaFim: v }))}
                                                className="w-full rounded-xl"
                                            />
                                        </div>
                                    </div>
                                    {/* Cliente select */}
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider flex items-center gap-1">
                                            <School className="w-3 h-3" />
                                            Vincular a um Cliente
                                        </Label>
                                        <ClienteCombobox
                                            value={editForm.clienteTelefone}
                                            onChange={(v) => setEditForm((f) => ({ ...f, clienteTelefone: v }))}
                                            open={openClienteEdit}
                                            setOpen={setOpenClienteEdit}
                                            clientes={clientes}
                                            clientesFiltrados={clientesFiltrados}
                                            loadingClientes={loadingClientes}
                                            buscaCliente={buscaCliente}
                                            setBuscaCliente={setBuscaCliente}
                                        />
                                    </div>
                                    {dateError && (
                                        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-sm">
                                            {dateError}
                                        </div>
                                    )}
                                    {saveError && (
                                        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-sm">
                                            {saveError}
                                        </div>
                                    )}
                                    {confirmingDelete ? (
                                        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 space-y-2">
                                            <p className="text-sm text-red-300 font-medium text-center">
                                                Excluir este evento?
                                            </p>
                                            <p className="text-xs text-red-400/70 text-center">
                                                Esta ação removerá o evento do Google Calendar.
                                            </p>
                                            <div className="flex gap-2">
                                                <button
                                                    onClick={() => setConfirmingDelete(false)}
                                                    disabled={isPending}
                                                    className="flex-1 px-3 py-2 rounded-lg bg-[#E0E7FF] dark:bg-[#2d3347] text-[#191918] dark:text-white text-sm font-medium hover:bg-[#C7D2FE] dark:hover:bg-[#3d4a60] transition-colors disabled:opacity-40"
                                                >
                                                    Cancelar
                                                </button>
                                                <button
                                                    onClick={() => handleDeleteEvent(selectedEvent.extendedProps.googleEventId)}
                                                    disabled={isPending}
                                                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-500 text-[#191918] dark:text-white text-sm font-medium hover:bg-red-600 transition-colors disabled:opacity-40"
                                                >
                                                    {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                                                    Excluir
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="flex gap-2">
                                            <button
                                                onClick={handleUpdateEvent}
                                                disabled={isPending}
                                                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500 text-[#191918] dark:text-white font-medium text-sm hover:bg-brand-600 disabled:opacity-40 transition-colors shadow-lg shadow-brand-500/25"
                                            >
                                                {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                                Salvar
                                            </button>
                                            {selectedEvent.extendedProps.leadId && (
                                                <button
                                                    onClick={() => goToConversas(selectedEvent.extendedProps.leadId)}
                                                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#E0E7FF] dark:bg-[#2d3347] text-[#191918] dark:text-white font-medium text-sm hover:bg-[#C7D2FE] dark:hover:bg-[#3d4a60] transition-colors"
                                                >
                                                    💬 Conversa
                                                </button>
                                            )}
                                            <button
                                                onClick={() => setConfirmingDelete(true)}
                                                disabled={isPending}
                                                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-red-500/15 text-red-400 font-medium text-sm hover:bg-red-500/25 border border-red-500/30 transition-colors disabled:opacity-40"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </>
                    ) : null}
                </DialogContent>
            </Dialog>
        </>
    );
}

// =============================================
// HELPERS
// =============================================
function formatDateRange(start: string, end: string): string {
    const s = new Date(start);
    const e = new Date(end);
    const dateOpts: Intl.DateTimeFormatOptions = {
        day: "2-digit",
        month: "short",
    };
    const timeOpts: Intl.DateTimeFormatOptions = {
        hour: "2-digit",
        minute: "2-digit",
    };

    if (!start.includes("T")) {
        if (start === end) {
            return s.toLocaleDateString("pt-BR", dateOpts);
        }
        return `${s.toLocaleDateString("pt-BR", dateOpts)} — ${e.toLocaleDateString("pt-BR", dateOpts)}`;
    }

    return `${s.toLocaleDateString("pt-BR", dateOpts)} ${s.toLocaleTimeString("pt-BR", timeOpts)} — ${e.toLocaleTimeString("pt-BR", timeOpts)}`;
}

function InfoCard({
    icon,
    label,
    value,
}: {
    icon: React.ReactNode;
    label: string;
    value: string;
}) {
    return (
        <div className="bg-[#F7F7F5] dark:bg-[#0f1829]/60 rounded-xl p-3 border border-[#C7D2FE] dark:border-[#3d4a60]/50">
            <div className="flex items-center gap-1.5 mb-1">
                {icon}
                <span className="text-[10px] font-semibold text-[#6366F1] dark:text-[#94a3b8] uppercase tracking-wider">
                    {label}
                </span>
            </div>
            <p className="text-sm font-medium text-[#191918] dark:text-white truncate">{value}</p>
        </div>
    );
}
