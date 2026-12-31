"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragOverEvent, type DragStartEvent } from "@dnd-kit/core";
import { AlertCircle, Check, CheckCircle2, List, Plus, Search, X, Kanban as IconeQuadro } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMidia } from "@/hooks/useMidia";
import { FOCO } from "@/components/ui/janela";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Escolha } from "@/components/conversas/ficha/escolha";
import type { Aviso } from "@/components/conversas/ficha/partes";
import { ignorarSeForPortalDeEmail } from "@/components/emails/portal-guards";
import { isGooglePickerOpen } from "@/components/emails/drive-picker-button";
import { getEncerrados, moverLead } from "@/lib/actions/kanban";
import { getUsersList } from "@/lib/actions/tasks";
import type { TaskItem } from "@/lib/ficha";
import { nomeDaEtapa } from "@/lib/previa-conversa";
import { buscaNoQuadro, corDaFase, DIAS_LIMITE_PADRAO, FASES, ordemDoQuadro, passaNoFiltro, type EtapaDoQuadro, type FaseId, type FiltroDoQuadro, type LeadDoQuadro, type Motivo } from "@/lib/quadro";
import { Balao, Doca } from "@/components/assistente/doca";
import { PainelDoAssistente } from "@/components/assistente/painel";
import { useAssistente } from "@/components/assistente/use-assistente";
import { Cartao, type Pessoa } from "./cartao";
import { confete } from "./confete";
import { Etapa } from "./etapa";
import { EncerrarJanela, EtapaJanela, MoverJanela, PassoJanela } from "./janelas";
import { Lista } from "./lista";
import { PainelLead } from "./painel-lead";
import { Resumo } from "./resumo";
import { nomeDoLead, SEM_REDE, useQuadro } from "./use-quadro";

type Vista = "quadro" | "lista" | "encerrados";
type Janela = { tipo: "passo" | "mover" | "encerrar" | "perdeu"; leadId: string } | { tipo: "etapa"; etapa: EtapaDoQuadro | null } | null;
const TODOS = "todos";
const VAZIO: LeadDoQuadro[] = [];
const FILTROS: FiltroDoQuadro[] = ["espera", "esfriando", "sem-passo", "atrasada"];

/**
 * Quem está embaixo do ponteiro, medido na hora. As medidas que o dnd-kit
 * guarda ficam velhas quando a etapa vazia alarga e empurra as vizinhas.
 */
const embaixo: CollisionDetection = ({ pointerCoordinates: p, droppableContainers }) => {
    if (!p) return [];
    const alvo = document.elementsFromPoint(p.x, p.y).map((e) => e.closest<HTMLElement>("[data-solta]")).find(Boolean)?.dataset.solta;
    const c = droppableContainers.find((d) => d.id === alvo);
    return c ? [{ id: c.id, data: { droppableContainer: c, value: 1 } }] : [];
};

/** O dnd-kit só aceita soltar em área registrada; a posição quem dá é `embaixo`. */
function Area({ id }: { id: string }) {
    const { setNodeRef } = useDroppable({ id });
    return <span ref={setNodeRef} hidden />;
}

export function Quadro() {
    const raiz = useRef<HTMLDivElement>(null);
    const quadroRef = useRef<HTMLDivElement>(null);

    // Os cartões deslizam do lugar antigo para o novo. `fotografar` guarda onde
    // estavam; o desenho seguinte compara e anima só quem está à vista.
    const foto = useRef<Map<string, DOMRect> | null>(null);
    const soltoEm = useRef<{ id: string; onde: DOMRect } | null>(null);
    const fotografar = useCallback(() => {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        foto.current = new Map([...(raiz.current?.querySelectorAll<HTMLElement>("[data-cartao]") ?? [])].map((e) => [e.dataset.cartao!, e.getBoundingClientRect()]));
        if (soltoEm.current) foto.current.set(soltoEm.current.id, soltoEm.current.onde);
        soltoEm.current = null;
    }, []);
    useLayoutEffect(() => {
        const antes = foto.current;
        foto.current = null;
        if (!antes) return;
        for (const e of raiz.current?.querySelectorAll<HTMLElement>("[data-cartao]") ?? []) {
            const a = antes.get(e.dataset.cartao!), b = e.getBoundingClientRect();
            if (!a?.width || !b.width || (Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2)) continue;
            if (Math.min(a.right, b.right) < -400 || Math.max(a.left, b.left) > innerWidth + 400) continue;
            e.animate([{ transform: `translate(${a.x - b.x}px,${a.y - b.y}px)`, zIndex: 5 }, { transform: "none", zIndex: 5 }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
        }
    });

    const uso = useQuadro({ antesDeMudar: fotografar });
    const { quadro, erro, aviso, setAviso, agendarReleitura } = uso;
    const larga = useMidia("(min-width: 1280px)"), celular = useMidia("(max-width: 767px)");

    // O "há 5min" anda sozinho.
    const [agora, setAgora] = useState(() => Date.now());
    useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 30_000); return () => clearInterval(t); }, []);
    const [equipe, setEquipe] = useState<Pessoa[]>([]);
    useEffect(() => { getUsersList().then((l) => setEquipe(l.map((u) => ({ id: u.id, nome: u.name }))), () => { /* sem a lista, some só a escolha de quem atende */ }); }, []);

    const [vista, setVista] = useState<Vista>("quadro");
    const [busca, setBusca] = useState("");
    const [filtro, setFiltro] = useState<FiltroDoQuadro | null>(null);
    const [quem, setQuem] = useState(TODOS);
    const [etapaAtual, setEtapaAtual] = useState<string | null>(null);
    const [abertoId, setAbertoId] = useState<string | null>(null);
    // Ficha e assistente dividem o mesmo lugar: abrir um fecha o outro.
    const [iaAberta, setIaAberta] = useState(false);
    const [janela, setJanela] = useState<Janela>(null);
    const [encerrados, setEncerrados] = useState<LeadDoQuadro[] | "erro" | null>(null);
    const [arrasto, setArrasto] = useState<{ tipo: "cartao" | "etapa"; id: string; sobre: string | null } | null>(null);

    const etapas = useMemo(() => quadro?.etapas ?? [], [quadro]);
    const etapaPor = useMemo(() => new Map(etapas.map((e) => [e.id, e])), [etapas]);
    const pessoas = useMemo(() => new Map(equipe.map((p) => [p.id, p])), [equipe]);
    const limite = useCallback((l: LeadDoQuadro) => etapaPor.get(l.etapaId)?.diasLimite ?? DIAS_LIMITE_PADRAO, [etapaPor]);
    // A busca e a pessoa mudam os números de cima; o alerta ligado, não: ele só recorta.
    const base = useMemo(() => (quadro?.leads ?? VAZIO).filter((l) => buscaNoQuadro(l, busca) && (quem === TODOS || l.atendenteId === quem)), [quadro, busca, quem]);
    const contas = useMemo(() => Object.fromEntries(FILTROS.map((f) => [f, base.filter((l) => passaNoFiltro(l, f, limite(l), agora)).length])) as Record<FiltroDoQuadro, number>, [base, limite, agora]);
    const visiveis = useMemo(() => base.filter((l) => !filtro || passaNoFiltro(l, filtro, limite(l), agora)).sort(ordemDoQuadro(agora)), [base, filtro, limite, agora]);
    const porEtapa = useMemo(() => {
        const m = new Map<string, LeadDoQuadro[]>();
        for (const l of visiveis) m.set(l.etapaId, [...(m.get(l.etapaId) ?? []), l]);
        return m;
    }, [visiveis]);
    const totais = useMemo(() => {
        const m = new Map<string, number>();
        for (const l of quadro?.leads ?? VAZIO) m.set(l.etapaId, (m.get(l.etapaId) ?? 0) + 1);
        return m;
    }, [quadro]);
    const daVez = etapaPor.get(etapaAtual ?? "") ?? etapas[0];

    const listaDeEncerrados = Array.isArray(encerrados) ? encerrados : VAZIO;
    const aberto = quadro?.leads.find((l) => l.id === abertoId) ?? listaDeEncerrados.find((l) => l.id === abertoId) ?? null;
    const leadDaJanela = janela && "leadId" in janela ? quadro?.leads.find((l) => l.id === janela.leadId) : undefined;

    const carregarEncerrados = useCallback(() => {
        setEncerrados(null);
        getEncerrados().then((r) => setEncerrados(r.ok ? r.leads : "erro"), () => setEncerrados("erro"));
    }, []);
    function verVista(v: Vista) {
        setVista(v);
        if (v === "encerrados") carregarEncerrados();
    }

    const { mover: moverUso, encerrar: encerrarUso, concluirTarefa } = uso;
    const acoes = useRef({ moverUso, encerrarUso, concluirTarefa });
    useEffect(() => { acoes.current = { moverUso, encerrarUso, concluirTarefa }; });

    /** Festa só quando o banco aceitou, e no lugar onde o cartão ficou. */
    const mover = useCallback(async (id: string, etapaId: string) => {
        const festa = /confirmad/i.test(etapaPor.get(etapaId)?.nome ?? "");
        if (!(await acoes.current.moverUso(id, etapaId)) || !festa) return;
        const r = raiz.current?.querySelector(`[data-cartao="${id}"]`)?.getBoundingClientRect();
        if (r) confete(r.x + r.width / 2, r.y + 40);
        else confete(innerWidth / 2, innerHeight / 3);
    }, [etapaPor]);
    const encerrar = useCallback((id: string, m: Motivo) => {
        setAbertoId((a) => (a === id ? null : a));
        void acoes.current.encerrarUso(id, m);
    }, []);
    const onAbrir = useCallback((id: string) => { setIaAberta(false); setAbertoId((a) => (a === id ? null : id)); }, []);
    const onPasso = useCallback((id: string) => setJanela({ tipo: "passo", leadId: id }), []);
    const onFeito = useCallback((id: string, t: TaskItem) => void acoes.current.concluirTarefa(id, t), []);
    const onMover = useCallback((id: string) => setJanela({ tipo: "mover", leadId: id }), []);
    const onOpcoes = useCallback((e: EtapaDoQuadro) => setJanela({ tipo: "etapa", etapa: e }), []);

    const sensores = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        // No tablet é preciso segurar: rolar a coluna não pode arrastar cartão.
        useSensor(TouchSensor, { activationConstraint: { delay: 260, tolerance: 8 } }),
    );
    function comecou({ active }: DragStartEvent) {
        const tipo = active.data.current?.tipo as "cartao" | "etapa";
        setArrasto({ tipo, id: String(active.id).replace(/^etapa:/, ""), sobre: null });
    }
    function passou({ over }: DragOverEvent) {
        setArrasto((a) => a && { ...a, sobre: over ? String(over.id) : null });
    }
    function soltou({ active, over }: DragEndEvent) {
        const a = arrasto;
        setArrasto(null);
        if (!a || !over) return;
        const alvo = String(over.id), etapaId = alvo.startsWith("etapa:") ? alvo.slice(6) : null;
        if (a.tipo === "etapa") {
            if (!etapaId || etapaId === a.id) return;
            // Solta em cima da vizinha da direita passa para depois dela; da esquerda, para antes.
            const ids = etapas.map((e) => e.id), de = ids.indexOf(a.id), para = ids.indexOf(etapaId);
            void uso.porEtapaDepoisDe(a.id, para > de ? etapaId : (ids[para - 1] ?? null));
            return;
        }
        const r = active.rect.current.translated;
        if (r) soltoEm.current = { id: a.id, onde: new DOMRect(r.left, r.top, r.width, r.height) };
        if (etapaId) void mover(a.id, etapaId);
        else if (alvo === "zona:concluido") encerrar(a.id, "concluido");
        else if (alvo === "zona:perdeu") setJanela({ tipo: "perdeu", leadId: a.id });
        soltoEm.current = null;
    }

    function irParaFase(f: FaseId) {
        setVista("quadro");
        const e = etapas.find((x) => x.fase === f);
        if (!e) return;
        setEtapaAtual(e.id);
        requestAnimationFrame(() => {
            const q = quadroRef.current, alvo = q?.querySelector<HTMLElement>(`[data-solta="etapa:${e.id}"]`);
            if (q && alvo) q.scrollTo({ left: alvo.offsetLeft - q.offsetLeft, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        });
    }
    // A aba da etapa escolhida fica sempre à vista no celular.
    const abas = useRef<HTMLDivElement>(null);
    useEffect(() => { abas.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ inline: "center", block: "nearest" }); }, [daVez?.id, celular, vista]);

    async function trazerDeVolta(l: LeadDoQuadro) {
        const destino = etapaPor.get(l.etapaId) ?? etapas[0];
        const r = destino ? await moverLead(l.id, destino.id).catch(() => ({ ok: false as const, error: `Não deu para trazer de volta. ${SEM_REDE}` })) : { ok: false as const, error: "Crie uma etapa primeiro." };
        if (!r.ok) { setAviso({ tipo: "erro", texto: r.error }); return; }
        setEncerrados((x) => (Array.isArray(x) ? x.filter((y) => y.id !== l.id) : x));
        setAbertoId(null);
        setAviso({ tipo: "certo", texto: `${nomeDoLead(l)} voltou para ${nomeDaEtapa(destino!.nome)}` });
        agendarReleitura();
    }

    const avisarFicha = useCallback((a: Aviso) => setAviso({ tipo: a.type === "error" ? "erro" : "certo", texto: a.text }), [setAviso]);
    const fecharPainel = useCallback(() => { setAbertoId(null); agendarReleitura(); }, [agendarReleitura]);
    const painel = (modo: "coluna" | "folha") => aberto && (
        <PainelLead
            key={aberto.id}
            lead={aberto}
            etapas={etapas}
            pessoas={equipe}
            modo={modo}
            onFechar={fecharPainel}
            onAtendente={(p) => void uso.atender(aberto.id, p)}
            onMudou={agendarReleitura}
            onExcluido={fecharPainel}
            onVoltar={() => void trazerDeVolta(aberto)}
            onAviso={avisarFicha}
            onPerguntar={() => abrirIa(aberto)}
        />
    );

    const assistente = useAssistente({
        secao: "kanban",
        onMudou: agendarReleitura,
        onFeito: useCallback((texto: string, desfazer?: () => void) => setAviso({ tipo: "certo", texto, desfazer: desfazer && (() => { setAviso(null); desfazer(); }) }), [setAviso]),
    });
    const { setLead: leadDaIa, perguntar: perguntarIa, sugeridos } = assistente;
    const abrirIa = useCallback((sobre?: LeadDoQuadro | null) => {
        setAbertoId(null);
        if (sobre !== undefined) leadDaIa(sobre && { id: sobre.id, nome: nomeDoLead(sobre) });
        setIaAberta(true);
    }, [leadDaIa]);
    const sobreLead = useRef<(id: string) => void>(() => {});
    useEffect(() => { sobreLead.current = (id) => { const l = quadro?.leads.find((x) => x.id === id); if (l) abrirIa(l); }; });
    const onPerguntar = useCallback((id: string) => sobreLead.current(id), []);
    const organizar = () => { abrirIa(null); void perguntarIa("Organizar meu quadro", null); };
    useEffect(() => {
        const tecla = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); abrirIa(); } };
        document.addEventListener("keydown", tecla);
        return () => document.removeEventListener("keydown", tecla);
    }, [abrirIa]);
    /** Lead citado na conversa: pode estar fora do que a tela carregou. */
    function abrirCitado(id: string) {
        if (!quadro?.leads.some((l) => l.id === id) && !listaDeEncerrados.some((l) => l.id === id)) { setAviso({ tipo: "erro", texto: "Este lead está fora do quadro agora. Procure em Encerrados ou nos parados." }); return; }
        setIaAberta(false);
        setAbertoId(id);
    }
    const pedemAtencao = useMemo(() => (quadro?.leads ?? VAZIO).filter((l) => (["espera", "esfriando", "atrasada"] as const).some((f) => passaNoFiltro(l, f, limite(l), agora))).length, [quadro, limite, agora]);
    const lado = (!!aberto || iaAberta) && larga;
    const painelIa = <PainelDoAssistente uso={assistente} focar={!celular} onFechar={() => setIaAberta(false)} onLead={abrirCitado} />;

    const lateral = "md:pr-5";
    const vazio = busca || filtro || quem !== TODOS ? "Nenhum lead com este filtro." : "Nenhum lead no quadro ainda.";
    const primeiraId = etapas[0]?.id;
    const rodapeDaPrimeira = quadro && (quadro.parados > 0 || quadro.outros > 0) && !busca && !filtro && quem === TODOS && (
        <div className="px-2 pb-1 text-center">
            {quadro.parados > 0 && <button type="button" onClick={() => void uso.mostrarParados(!uso.comParados)} className={cn("min-h-10 w-full rounded-[14px] text-[12.5px] font-bold text-[#676057] transition-colors hover:bg-white dark:text-[#a3b0c4] dark:hover:bg-[#1e2536]", FOCO)}>{uso.comParados ? "Esconder" : "Ver"} {quadro.parados} {quadro.parados === 1 ? "parado" : "parados"} há mais de 90 dias</button>}
            {quadro.outros > 0 && <p className="mt-1 text-[12px] leading-4 text-[#676057] dark:text-[#a3b0c4]">{quadro.outros} {quadro.outros === 1 ? "transportador ou parceiro fica" : "transportadores e parceiros ficam"} só em Conversas.</p>}
        </div>
    );
    const cartaoSolto = arrasto?.tipo === "cartao" ? quadro?.leads.find((l) => l.id === arrasto.id) : undefined;
    const alvoDe = (e: EtapaDoQuadro) => (arrasto && arrasto.sobre === `etapa:${e.id}` && arrasto.id !== e.id ? arrasto.tipo : null);

    return (
        // `data-tela-cheia` tira a margem e o teto de largura do layout do app.
        <div ref={raiz} data-tela-cheia className="flex h-[calc(100dvh-var(--menu-baixo))] overflow-hidden bg-[#F6F1E7] text-[#171614] dark:bg-[#141c2c] dark:text-white">
            <div role="status" className="pointer-events-none fixed inset-x-4 top-4 z-[70] flex justify-center">
                {aviso && (
                    <div className="pointer-events-auto flex max-w-lg items-center gap-2.5 rounded-[24px] bg-[#171614] py-2 pl-4 pr-2 text-[13.5px] font-semibold text-white shadow-xl shadow-black/20 animate-in fade-in slide-in-from-top-3 motion-reduce:animate-none dark:bg-white dark:text-[#171614]">
                        {aviso.tipo === "certo" ? <CheckCircle2 className="h-[18px] w-[18px] shrink-0 text-[#7BD1A0] dark:text-[#2F7D55]" /> : <AlertCircle className="h-[18px] w-[18px] shrink-0 text-[#FF9A6E] dark:text-[#B3261E]" />}
                        <span className="min-w-0 py-1.5 pr-2">{aviso.texto}</span>
                        {aviso.desfazer && <button type="button" onClick={aviso.desfazer} className={cn("h-9 shrink-0 rounded-full bg-white px-4 text-[13px] font-bold text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#171614] dark:text-white dark:hover:bg-[#2E2B27] [@media(hover:none)]:h-10", FOCO)}>Desfazer</button>}
                    </div>
                )}
            </div>

            <div className="relative flex min-w-0 flex-1 flex-col gap-2.5 pt-3 md:gap-3.5 md:pl-1 md:pt-4">
                <header className={cn("flex shrink-0 flex-wrap items-center gap-2 px-3.5 md:gap-2.5 md:pl-0", lateral)}>
                    <h1 className="mr-auto font-titulo text-[22px] font-semibold tracking-[-0.02em] md:mr-1 md:text-[24px]">Kanban</h1>
                    <div role="group" aria-label="Como ver" className="flex rounded-[15px] bg-[#EFE8DB] p-1 dark:bg-[#192131]">
                        {([["quadro", "Quadro", IconeQuadro], ["lista", "Lista", List], ["encerrados", "Encerrados", Check]] as const).map(([v, nome, Icone]) => (
                            <button key={v} type="button" aria-pressed={vista === v} aria-label={nome} title={nome} onClick={() => verVista(v)} className={cn("flex h-9 items-center gap-1.5 rounded-[11px] px-3 text-[13px] font-semibold transition-colors [@media(hover:none)]:h-10", FOCO, vista === v ? "bg-white shadow-sm dark:bg-[#3d4a60]" : "text-[#676057] hover:text-[#171614] dark:text-[#a3b0c4] dark:hover:text-white")}>
                                <Icone className="h-4 w-4" /><span className={cn("hidden", !lado ? "lg:inline" : "min-[1600px]:inline")}>{nome}</span>
                            </button>
                        ))}
                    </div>
                    <button type="button" onClick={() => setJanela({ tipo: "etapa", etapa: null })} aria-label="Nova etapa" title="Nova etapa" className={cn("flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#171614] text-[13.5px] font-bold text-white transition-colors hover:bg-[#2E2B27] dark:bg-white dark:text-[#171614] md:order-last", FOCO, !lado && "lg:w-auto lg:px-5")}>
                        <Plus className="h-4 w-4" /><span className={cn("hidden", !lado && "lg:inline")}>Nova etapa</span>
                    </button>
                    <div className="relative min-w-0 flex-1 basis-[130px] max-md:order-last md:max-w-[260px]">
                        <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-[#676057] dark:text-[#a3b0c4]" />
                        <input type="text" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setBusca(""); }} placeholder="Buscar lead" aria-label="Buscar no quadro" className={cn("h-11 w-full rounded-[15px] border border-transparent bg-white pl-10 pr-10 text-[14px] text-[#171614] placeholder:text-[#676057] dark:bg-[#1e2536] dark:text-white dark:placeholder:text-[#a3b0c4] [@media(hover:none)]:text-[16px]", FOCO)} />
                        {busca && <button type="button" onClick={() => setBusca("")} aria-label="Limpar busca" className={cn("absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-[11px] text-[#676057] hover:text-[#171614] dark:text-[#a3b0c4] dark:hover:text-white", FOCO)}><X className="h-4 w-4" /></button>}
                    </div>
                    {equipe.length > 1 && (
                        <div className="max-w-[45%] max-md:order-last md:max-w-[190px]">
                            <Escolha rotulo="Filtrar por quem atende" valor={quem} onEscolher={setQuem} opcoes={[{ valor: TODOS, rotulo: "Toda a equipe" }, ...equipe.map((p) => ({ valor: p.id, rotulo: p.nome }))]} className="h-11 rounded-[15px] bg-white px-3.5 text-[13px] font-semibold hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:hover:bg-[#2d3347] [@media(hover:none)]:h-11" />
                        </div>
                    )}
                    <span className="hidden flex-1 md:block" />
                </header>

                {erro && !quadro ? (
                    <div role="alert" className="m-auto max-w-sm px-6 text-center">
                        <p className="font-titulo text-[18px] font-semibold">Não deu para carregar o quadro</p>
                        <p className="mt-1 text-[13.5px] text-[#676057] dark:text-[#a3b0c4]">Nada foi perdido. {SEM_REDE}</p>
                        <button type="button" onClick={uso.tentarDeNovo} className={cn("mt-4 h-11 rounded-full bg-[#FF6B2C] px-6 text-[14px] font-bold text-[#171614] hover:bg-[#FF8350]", FOCO)}>Tentar de novo</button>
                    </div>
                ) : !quadro ? <Esqueleto /> : (
                    <>
                        {vista !== "encerrados" && (
                            <div className={cn("shrink-0 px-3.5 md:px-0", lateral)}>
                                <Resumo leads={base} etapas={etapas} contas={contas} filtro={filtro} onFiltro={(f) => { fotografar(); setFiltro(f); }} onFase={irParaFase} estreito={lado} />
                            </div>
                        )}
                        {!quadro.completo && <p role="status" className="mx-3.5 rounded-[14px] bg-[#FFE7DB] px-3.5 py-2 text-[12.5px] font-semibold text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595] md:ml-0">O banco ainda não recebeu a atualização do Kanban: última mensagem, prazos e encerrados não aparecem.</p>}

                        {vista === "encerrados" ? (
                            <div className={cn("flex min-h-0 flex-1 flex-col md:pb-4", lateral)}>
                                {encerrados === "erro" ? (
                                    <div className="m-auto text-center text-[13.5px]"><p>Não deu para carregar. {SEM_REDE}</p><button type="button" onClick={carregarEncerrados} className={cn("mt-3 h-10 rounded-full bg-white px-5 font-bold dark:bg-[#1e2536]", FOCO)}>Tentar de novo</button></div>
                                ) : encerrados === null ? <p role="status" className="m-auto text-[13.5px] text-[#676057] dark:text-[#a3b0c4]">Carregando os encerrados</p> : (
                                    <Lista leads={listaDeEncerrados.filter((l) => buscaNoQuadro(l, busca))} etapas={etapaPor} pessoas={pessoas} agora={agora} aberto={abertoId} celular={celular} encerrados vazio={busca ? "Nenhum encerrado com este nome." : "Quem sair do quadro aparece aqui."} onAbrir={onAbrir} onPasso={onAbrir} onFeito={onFeito} />
                                )}
                            </div>
                        ) : vista === "lista" ? (
                            <div className={cn("flex min-h-0 flex-1 flex-col md:pb-4", lateral)}>
                                <Lista leads={visiveis} etapas={etapaPor} pessoas={pessoas} agora={agora} aberto={abertoId} celular={celular} encerrados={false} vazio={vazio} onAbrir={onAbrir} onPasso={onPasso} onFeito={onFeito} onMover={onMover} />
                            </div>
                        ) : celular ? daVez && (
                            <>
                                <div ref={abas} role="tablist" aria-label="Etapas" className="flex shrink-0 gap-4 overflow-x-auto border-b border-[#E6DDCD] px-3.5 [scrollbar-width:none] dark:border-[#2d3347]">
                                    {etapas.map((e) => (
                                        <button key={e.id} type="button" role="tab" aria-selected={e.id === daVez.id} onClick={() => setEtapaAtual(e.id)} className={cn("flex h-11 shrink-0 items-center gap-1.5 border-b-[3px] text-[13.5px] font-semibold", FOCO, e.id === daVez.id ? "border-[#FF6B2C]" : "border-transparent text-[#676057] dark:text-[#a3b0c4]")}>
                                            <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: corDaFase(e.fase) }} />{nomeDaEtapa(e.nome)}{(porEtapa.get(e.id)?.length ?? 0) > 0 && <span className="text-[12px] tabular-nums">{porEtapa.get(e.id)!.length}</span>}
                                        </button>
                                    ))}
                                </div>
                                <Etapa sozinha key={daVez.id} etapa={daVez} leads={porEtapa.get(daVez.id) ?? VAZIO} total={totais.get(daVez.id) ?? 0} pessoas={pessoas} agora={agora} aberto={abertoId} sugeridos={sugeridos} alvo={null} onOpcoes={onOpcoes} onAbrir={onAbrir} onPasso={onPasso} onFeito={onFeito} onPerguntar={onPerguntar} onMover={onMover}>
                                    {daVez.id === primeiraId && rodapeDaPrimeira}
                                    <button type="button" onClick={() => onOpcoes(daVez)} className={cn("min-h-11 text-[12.5px] font-bold text-[#676057] dark:text-[#a3b0c4]", FOCO)}>Opções desta etapa</button>
                                </Etapa>
                            </>
                        ) : (
                            <DndContext sensors={sensores} collisionDetection={embaixo} autoScroll={{ threshold: { x: 0.12, y: 0.1 }, layoutShiftCompensation: false }} onDragStart={comecou} onDragOver={passou} onDragEnd={soltou} onDragCancel={() => setArrasto(null)}>
                                {etapas.map((e) => <Area key={e.id} id={`etapa:${e.id}`} />)}
                                <Area id="zona:concluido" /><Area id="zona:perdeu" />
                                <div ref={quadroRef} className="flex min-h-0 flex-1 gap-2.5 overflow-x-auto overscroll-x-contain pb-4 pr-5 [scrollbar-color:#D9CFBD_transparent] [scrollbar-width:thin] dark:[scrollbar-color:#3d4a60_transparent]">
                                    {etapas.map((e) => (
                                        <Etapa key={e.id} etapa={e} leads={porEtapa.get(e.id) ?? VAZIO} total={totais.get(e.id) ?? 0} pessoas={pessoas} agora={agora} aberto={abertoId} sugeridos={sugeridos} alvo={alvoDe(e)} onOpcoes={onOpcoes} onAbrir={onAbrir} onPasso={onPasso} onFeito={onFeito} onPerguntar={onPerguntar}>
                                            {e.id === primeiraId && rodapeDaPrimeira}
                                        </Etapa>
                                    ))}
                                </div>
                                {arrasto?.tipo === "cartao" && (
                                    <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 gap-2 rounded-[32px] bg-[#171614] p-2 text-white shadow-[0_16px_46px_rgba(23,22,20,0.3)] animate-in fade-in duration-200 motion-reduce:animate-none dark:bg-[#0c1220]">
                                        {([["zona:concluido", "Passeio concluído", Check, "border-[#A9DDB0] bg-[#A9DDB0] text-[#171614]"], ["zona:perdeu", "Não fechou", X, "border-[#FBE3E0] bg-[#FBE3E0] text-[#A3231A]"]] as const).map(([id, nome, Icone, ligada]) => (
                                            <div key={id} data-solta={id} className={cn("flex h-[60px] w-[200px] items-center justify-center gap-2 rounded-[26px] border-2 border-dashed text-[14px] font-bold transition-colors", arrasto.sobre === id ? ligada : "border-white/25")}><Icone className="h-[18px] w-[18px]" strokeWidth={2.5} />{nome}</div>
                                        ))}
                                    </div>
                                )}
                                <DragOverlay dropAnimation={null} zIndex={60}>
                                    {cartaoSolto && <Cartao solto lead={cartaoSolto} diasLimite={limite(cartaoSolto)} agora={agora} atendente={pessoas.get(cartaoSolto.atendenteId ?? "")} onAbrir={onAbrir} onPasso={onPasso} onFeito={onFeito} />}
                                    {arrasto?.tipo === "etapa" && <div className="flex h-12 w-[240px] items-center rounded-[18px] bg-[#171614] px-5 font-titulo text-[14.5px] font-semibold text-white shadow-xl">{nomeDaEtapa(etapaPor.get(arrasto.id)?.nome ?? "")}</div>}
                                </DragOverlay>
                            </DndContext>
                        )}
                    </>
                )}
                {quadro && !iaAberta && !arrasto && <Doca onAbrir={() => abrirIa()} onOrganizar={organizar} />}
                {quadro && !iaAberta && !aberto && !arrasto && <Balao quantos={pedemAtencao} onVer={organizar} />}
            </div>

            {larga && iaAberta && (
                <aside aria-label="Assistente" className="w-[412px] shrink-0 p-3.5 pl-0 animate-in slide-in-from-right-8 fade-in duration-300 motion-reduce:animate-none"><div className="h-full overflow-hidden rounded-[28px] dark:ring-1 dark:ring-[#3d4a60]">{painelIa}</div></aside>
            )}
            <Sheet open={iaAberta && !larga} onOpenChange={setIaAberta}>
                <SheetContent side={celular ? "bottom" : "right"} showCloseButton={false} aria-describedby={undefined} className={cn("gap-0 overflow-hidden border-0 bg-[#171614] p-0 dark:bg-[#0c1220]", celular ? "h-[calc(100dvh-48px)] rounded-t-[26px]" : "w-[400px] max-w-[92vw] sm:max-w-[400px]")}>
                    <SheetTitle className="sr-only">Assistente</SheetTitle>
                    {painelIa}
                </SheetContent>
            </Sheet>
            {larga && aberto && (
                <aside aria-label="Ficha do lead" className="w-[372px] shrink-0 overflow-hidden border-l border-[#E6DDCD] animate-in slide-in-from-right-8 fade-in duration-300 motion-reduce:animate-none dark:border-[#2d3347]">{painel("coluna")}</aside>
            )}
            <Sheet open={!!aberto && !larga} onOpenChange={(v) => { if (!v) fecharPainel(); }}>
                {/* Guardas do campo de e-mail que mora na ficha: ver portal-guards.ts. */}
                <SheetContent
                    side={celular ? "bottom" : "right"}
                    showCloseButton={false}
                    aria-describedby={undefined}
                    className={cn("gap-0 overflow-hidden border-0 bg-[#F6F1E7] p-0 dark:bg-[#141c2c]", celular ? "h-[calc(100dvh-48px)] rounded-t-[26px]" : "w-[400px] max-w-[92vw] sm:max-w-[400px]")}
                    onPointerDownOutside={ignorarSeForPortalDeEmail}
                    onInteractOutside={ignorarSeForPortalDeEmail}
                    onFocusOutside={ignorarSeForPortalDeEmail}
                    onEscapeKeyDown={(e) => { if (isGooglePickerOpen()) e.preventDefault(); }}
                >
                    <SheetTitle className="sr-only">Ficha do lead</SheetTitle>
                    {painel("folha")}
                </SheetContent>
            </Sheet>

            {janela?.tipo === "passo" && leadDaJanela && <PassoJanela nome={nomeDoLead(leadDaJanela)} onFechar={() => setJanela(null)} onCriar={(t, p) => { setJanela(null); void uso.criarTarefa(leadDaJanela.id, t, p); }} />}
            {janela?.tipo === "mover" && leadDaJanela && <MoverJanela nome={nomeDoLead(leadDaJanela)} etapaId={leadDaJanela.etapaId} etapas={etapas} contas={totais} onFechar={() => setJanela(null)} onMover={(e) => { setJanela(null); void mover(leadDaJanela.id, e); }} onEncerrar={() => setJanela({ tipo: "encerrar", leadId: leadDaJanela.id })} />}
            {(janela?.tipo === "encerrar" || janela?.tipo === "perdeu") && leadDaJanela && <EncerrarJanela nome={nomeDoLead(leadDaJanela)} comConcluido={janela.tipo === "encerrar"} onFechar={() => setJanela(null)} onEscolher={(m) => { setJanela(null); encerrar(leadDaJanela.id, m); }} />}
            {janela?.tipo === "etapa" && (
                <EtapaJanela
                    etapa={janela.etapa}
                    etapas={etapas}
                    quantos={janela.etapa ? (totais.get(janela.etapa.id) ?? 0) + (janela.etapa.id === primeiraId && !uso.comParados ? quadro?.parados ?? 0 : 0) : 0}
                    onFechar={() => setJanela(null)}
                    onSalvar={(c, depoisDe) => uso.gravarEtapa(janela.etapa?.id ?? null, c, depoisDe)}
                    onApagar={(destino) => uso.excluirEtapa(janela.etapa!, destino)}
                />
            )}
        </div>
    );
}

function Esqueleto() {
    return (
        <div role="status" aria-label="Carregando o quadro" className="flex min-h-0 flex-1 animate-pulse flex-col gap-3.5 px-3.5 pb-4 motion-reduce:animate-none md:px-0 md:pr-5">
            <div className="h-[78px] shrink-0 rounded-[26px] bg-[#EFE8DB] dark:bg-[#192131] md:h-[95px]" />
            <div className="flex min-h-0 flex-1 gap-2.5 overflow-hidden">{FASES.map((f, i) => <div key={f.id} className={cn("w-full shrink-0 rounded-[26px] bg-[#EFE8DB] dark:bg-[#192131] md:w-[276px]", i > 0 && "hidden md:block")} />)}</div>
        </div>
    );
}
