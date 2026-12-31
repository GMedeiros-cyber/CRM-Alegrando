"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { ArrowLeft, ArrowRight, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDevolverFoco } from "@/hooks/useDevolverFoco";
import { useMidia } from "@/hooks/useMidia";
import { PergunteAqui } from "@/components/assistente/pergunte";
import { useIa, useTelaDoAssistente, VOLTAR_PARA_A_AGENDA } from "@/components/assistente/provedor";
import { Aviso } from "@/components/ui/aviso";
import { FOCO } from "@/components/ui/janela";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Area, embaixo } from "@/components/ui/soltar";
import { buscarEscolas } from "@/lib/actions/agenda";
import { telefoneDoLead } from "@/lib/actions/ia";
import { alunosDe, andamento, contratosSemDia, corDoGrupo, diaDoContrato, diaDaSemana, diasDoMes, diasEntre, grupoDe, GRUPOS, maiuscula, mesDe, noDia, numeroDoDia, ordemNoDia, outroMes, porExtenso, semanaDe, type ContratoComData, type EventoDaAgenda, type Grupo } from "@/lib/agenda";
import { CANAL_ATIVO } from "@/lib/canal";
import { diaEmSaoPaulo, minutosEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { somarDias } from "@/lib/quadro";
import { Formulario, rascunhoVazio, type Rascunho } from "./formulario";
import { DoDia, DoEvento, Proximos } from "./lado";
import { Lista } from "./lista";
import { Mes, MesCompacto, type NoCalendario } from "./mes";
import { CARTAO, MUDO, Pilula, type EventoNaTela } from "./partes";
import { Semana } from "./semana";
import { dadosDe, useAgenda } from "./use-agenda";

type Vista = "mes" | "semana" | "lista";
type Aberto = { tipo: "dia"; dia: string } | { tipo: "evento"; id: string; /** Aberto por um lead citado na conversa: a seta volta para o assistente. */ daIa?: boolean } | { tipo: "form" };
const NADA: EventoDaAgenda[] = [], SEM_DIAS: ReadonlySet<string> = new Set();
const VISTAS: [Vista, string][] = [["mes", "Mês"], ["semana", "Semana"], ["lista", "Lista"]];
const quantosPasseios = (n: number) => `${n} ${n === 1 ? "passeio" : "passeios"}`;

export function Agenda() {
    const uso = useAgenda(), { dados, erro, aviso, setAviso, reler } = uso, router = useRouter(), pedido = useSearchParams();
    const larga = useMidia("(min-width: 1280px)"), celular = useMidia("(max-width: 767px)");
    const [agora, setAgora] = useState(() => new Date());
    useEffect(() => { const t = setInterval(() => setAgora(new Date()), 30_000); return () => clearInterval(t); }, []);
    const hoje = diaEmSaoPaulo(agora);

    const [vista, setVista] = useState<Vista>("mes");
    const [dia, setDia] = useState(hoje);
    const [filtro, setFiltro] = useState<Grupo | null>(null);
    const [livres, setLivres] = useState<ReadonlySet<string>>(SEM_DIAS);
    const [novo, setNovo] = useState<string | null>(null);
    const [arrasto, setArrasto] = useState<{ id: string; sobre: string | null } | null>(null);
    /** O que está aberto ao lado, por cima do que estava antes: a seta volta um passo. */
    const [pilha, setPilha] = useState<Aberto[]>([]);
    const [rascunho, setRascunho] = useState<Rascunho | null>(null);
    const aberto = pilha.at(-1) ?? null, escrevendo = aberto?.tipo === "form" && rascunho ? rascunho : null;
    const comTexto = !!escrevendo && !!(escrevendo.id || escrevendo.dados.titulo.trim() || escrevendo.dados.observacao.trim() || escrevendo.escola);
    const { aberta: iaAberta, abrir: abrirIa, fechar: fecharIa } = useIa();

    const eventos = dados?.eventos ?? NADA, etapas = useMemo(() => dados?.etapas ?? [], [dados]);
    const naTela = useMemo(() => new Map(eventos.map((e): [string, EventoNaTela] => [e.id, { e, grupo: grupoDe(e, etapas), pe: e.tipo === "passeio" ? andamento(e.lead, etapas) : null }])), [eventos, etapas]);
    const itens = useCallback((d: string) => noDia(eventos, d).map((e) => naTela.get(e.id)!), [eventos, naTela]);
    const proximos = useMemo(() => eventos.filter((e) => e.ate >= hoje).sort(ordemNoDia).map((e) => naTela.get(e.id)!), [eventos, naTela, hoje]);
    const contratos = useMemo(() => contratosSemDia(dados?.contratos ?? [], eventos, hoje), [dados, eventos, hoje]);
    const eventoAberto = aberto?.tipo === "evento" ? (naTela.get(aberto.id) ?? null) : null;

    const [de, ate] = vista === "mes" ? [`${dia.slice(0, 7)}-01`, somarDias(outroMes(dia, 1), -1)] : vista === "semana" ? [semanaDe(dia)[0], semanaDe(dia)[6]] : [hoje, "9999-12-31"];
    const doPeriodo = useMemo(() => eventos.filter((e) => e.ate >= de && e.dia <= ate).map((e) => naTela.get(e.id)!), [eventos, naTela, de, ate]);
    const contas = useMemo(() => { const m = new Map<Grupo, number>(); for (const x of doPeriodo) m.set(x.grupo, (m.get(x.grupo) ?? 0) + 1); return m; }, [doPeriodo]);
    const passeios = doPeriodo.filter((x) => x.e.tipo === "passeio").map((x) => x.e);

    // ------------------------------------------------------------ o que abre
    const { guardar: guardarFoco, devolver: devolverFoco } = useDevolverFoco();
    function abrir(a: Aberto, limpa = false) {
        if (iaAberta && a.tipo !== "form") fecharIa(false);
        if (!pilha.length) guardarFoco();
        setPilha((p) => (limpa ? [a] : [...p.filter((x) => x.tipo !== a.tipo || a.tipo === "dia"), a]));
    }
    function fecharTudo() { setPilha([]); setRascunho(null); devolverFoco(); }
    function voltar() {
        if (aberto?.tipo === "form") setRascunho(null);
        if (aberto?.tipo === "evento" && aberto.daIa) abrirIa();
        if (pilha.length <= 1) return fecharTudo();
        setPilha((p) => p.slice(0, -1));
    }
    const verEvento = (id: string) => { if (aberto?.tipo === "evento") setPilha((p) => [...p.slice(0, -1), { tipo: "evento", id }]); else abrir({ tipo: "evento", id }); };
    function escrever(r: Rascunho) { setRascunho(r); setVista((v) => (v === "lista" && !celular ? "mes" : v)); irPara(r.dados.dia); abrir({ tipo: "form" }); }
    const agendar = (d?: string) => { const escolhido = d ?? (aberto?.tipo === "dia" ? aberto.dia : celular && vista === "mes" ? dia : hoje); escrever(rascunhoVazio(escolhido < hoje ? hoje : escolhido)); };
    const editar = (e: EventoDaAgenda) => escrever({ id: e.id, dados: dadosDe(e), escola: e.lead });

    // ------------------------------------------------------------ o período
    const [sentido, setSentido] = useState(0);
    function irPara(d: string) { setSentido(Math.sign(diasEntre(dia, d))); setDia(d); }
    function andar(n: number) {
        setLivres(SEM_DIAS);
        const d = vista === "mes" ? outroMes(dia, n) : somarDias(dia, 7 * n);
        irPara(d.slice(0, 7) === hoje.slice(0, 7) && vista === "mes" ? hoje : d);
    }
    const podeAndar = (n: number) => { if (!dados) return false; const alvo = vista === "mes" ? outroMes(dia, n) : semanaDe(somarDias(dia, 7 * n))[0]; return alvo >= dados.de && alvo < dados.ate; };
    function tocarNoDia(d: string) {
        if (escrevendo) {
            if (d < hoje && !escrevendo.id) return setAviso({ tipo: "erro", texto: "Este dia já passou." });
            const { dados: x } = escrevendo;
            setRascunho({ ...escrevendo, dados: { ...x, dia: d, ate: somarDias(d, diasEntre(x.dia, x.ate)) } });
            return;
        }
        if (celular && vista === "mes") { setDia(d); return; }
        abrir({ tipo: "dia", dia: d }, true);
    }

    // ------------------------------------------------------------ mudanças
    const destacar = (id: string) => { setNovo(id); setTimeout(() => setNovo((n) => (n === id ? null : n)), 1200); };
    const fraseDoDia = (e: EventoDaAgenda) => (d: string) => `${e.titulo} foi para ${numeroDoDia(d)} de ${mesDe(d)}${e.convidado ? ". Muda também na agenda da escola" : ""}`;
    function mudarDeDia(e: EventoDaAgenda, d: string) {
        if (d === e.dia) return;
        if (d < hoje) return setAviso({ tipo: "erro", texto: "Este dia já passou." });
        destacar(e.id);
        void uso.mudarDia(e.id, d, somarDias(d, diasEntre(e.dia, e.ate)), fraseDoDia(e));
    }
    async function salvar() {
        if (!rascunho) return;
        const { id, dados: d, escola } = rascunho, salvo = await uso.salvar(id, { ...d, titulo: d.titulo.trim() }, escola, id ? "Guardado" : `${d.titulo.trim()} está na agenda`);
        if (!salvo) return;
        destacar(salvo);
        if (d.dia.slice(0, 7) !== dia.slice(0, 7) || vista !== "mes" || celular) irPara(d.dia);
        setRascunho(null);
        const resto = pilha.slice(0, -1);
        if (resto.length) setPilha(resto); else fecharTudo();
    }
    async function porContrato(c: ContratoComData) {
        const id = await uso.salvar(null, { tipo: "passeio", titulo: c.destino?.trim() || "Passeio", dia: c.dia, ate: c.dia, sai: null, volta: null, alunos: c.alunos, observacao: "", telefone: c.telefone, convidar: false }, { id: c.leadId, telefone: c.telefone, nome: c.escola, email: null }, `${c.destino?.trim() || "Passeio"} está na agenda. Falta o horário`);
        if (id) { destacar(id); if (vista === "lista") return; irPara(c.dia); }
    }
    async function apagar(e: EventoDaAgenda) { const ok = await uso.apagar(e); if (ok) voltar(); return ok; }

    const sensores = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 260, tolerance: 8 } }));
    function soltou({ active, over }: DragEndEvent) {
        setArrasto(null);
        const e = eventos.find((x) => x.id === active.data.current?.evento), alvo = String(over?.id ?? "").replace(/^dia:/, ""), pego = String(active.id).split("|")[1];
        // De um evento de vários dias, quem anda é o dia que a pessoa pegou.
        if (e && alvo) mudarDeDia(e, somarDias(e.dia, diasEntre(pego, alvo)));
    }

    // ------------------------------------------------------------ links e assistente
    const chegou = useRef(false);
    useEffect(() => {
        if (!dados || chegou.current) return;
        chegou.current = true;
        requestAnimationFrame(() => {
            const id = pedido.get("eventId"), telefone = pedido.get("agendar");
            const e = id ? dados.eventos.find((x) => x.id === id) : undefined;
            if (e) { setDia(e.dia); setPilha([{ tipo: "evento", id: e.id }]); }
            else if (id) setAviso({ tipo: "erro", texto: "Este evento não está mais na agenda." });
            else if (telefone) void buscarEscolas(telefone).then((r) => {
                const escola = r.ok ? r.escolas.find((x) => x.telefone === telefone) : undefined, base = rascunhoVazio(escola?.contrato?.dia ?? hoje);
                setRascunho(escola ? { ...base, escola, diaDoContrato: escola.contrato?.dia ?? null, dados: { ...base.dados, telefone, titulo: escola.contrato?.destino ?? "", alunos: escola.contrato?.alunos ?? null } } : base);
                setDia(base.dados.dia);
                setPilha([{ tipo: "form" }]);
            }, () => {});
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- só na chegada: depois quem manda é a pessoa
    }, [dados]);

    /** Escola citada na conversa: abre o passeio dela, ou a conversa se não houver nenhum. */
    async function abrirCitado(leadId: string) {
        const dela = proximos.find((x) => x.e.lead?.id === leadId && x.e.tipo === "passeio") ?? [...eventos].reverse().map((e) => naTela.get(e.id)!).find((x) => x.e.lead?.id === leadId);
        if (dela) { irPara(dela.e.dia); fecharIa(false); setPilha([{ tipo: "evento", id: dela.e.id, daIa: true }]); return; }
        const r = await telefoneDoLead(leadId).catch(() => null);
        if (r?.ok) router.push(`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(r.telefone)}`);
        else setAviso({ tipo: "erro", texto: r?.error ?? "Não deu para abrir esta escola. Confira a internet." });
    }
    /** O assistente marcou ou mudou algo: o calendário vai até lá, senão a pessoa não vê o que confirmou. */
    async function mostrarMudanca() {
        const jeito = (e: EventoDaAgenda) => `${e.dia}|${e.ate}|${e.sai}|${e.volta}`, antes = new Map(eventos.map((e) => [e.id, jeito(e)])), mexido = (await reler())?.eventos.filter((e) => antes.get(e.id) !== jeito(e)).sort(ordemNoDia)[0];
        if (mexido) { destacar(mexido.id); irPara(mexido.dia); }
    }
    useTelaDoAssistente({
        lead: eventoAberto?.e.lead ? { id: eventoAberto.e.lead.id, nome: eventoAberto.e.lead.nome } : null,
        volta: aberto ? VOLTAR_PARA_A_AGENDA : null,
        mes: vista === "lista" ? undefined : dia.slice(0, 7),
        onMudou: () => void mostrarMudanca(),
        onLead: (id) => void abrirCitado(id),
        onDias: (dias) => { if (!dias.length) return setLivres(SEM_DIAS); setLivres(new Set(dias)); setFiltro(null); setVista("mes"); irPara(dias[0]); },
    });
    const vivas = useMemo(() => {
        const faltando = proximos.filter((x) => x.pe && !x.pe.pronto && x.e.dia <= somarDias(hoje, 30)).length;
        return [
            ...(faltando ? [{ rotulo: `${quantosPasseios(faltando)} com algo faltando`, pergunta: "O que falta para os próximos passeios?" }] : []),
            ...(contratos.length ? [{ rotulo: contratos.length === 1 ? "1 contrato fora da agenda" : `${contratos.length} contratos fora da agenda`, pergunta: "Quais contratos têm data e não estão na agenda?" }] : []),
        ];
    }, [proximos, contratos, hoje]);

    // ------------------------------------------------------------ desenho
    const marcado = escrevendo ? escrevendo.dados.dia : aberto?.tipo === "dia" ? aberto.dia : celular && vista === "mes" ? dia : null;
    const calendario: NoCalendario = {
        dia, hoje, itens, marcado, alvo: arrasto?.sobre ?? null, livres, novo, foraDoFiltro: (x) => filtro !== null && x.grupo !== filtro, onDia: tocarNoDia, onEvento: verEvento,
        rascunho: escrevendo && !escrevendo.id ? { dia: escrevendo.dados.dia, titulo: escrevendo.dados.titulo } : null,
    };
    const semana = semanaDe(dia), titulo = vista === "lista" ? "Próximos" : vista === "mes" ? maiuscula(mesDe(dia)) : `${numeroDoDia(semana[0])}${semana[0].slice(5, 7) !== semana[6].slice(5, 7) ? ` ${mesDe(semana[0]).slice(0, 3)}` : ""} a ${numeroDoDia(semana[6])}`, complemento = vista === "mes" ? dia.slice(0, 4) : vista === "semana" ? mesDe(semana[6]).slice(0, 3) : "";
    const visiveis = (l: EventoNaTela[]) => l.filter((x) => !calendario.foraDoFiltro(x)), daVez = arrasto && naTela.get(arrasto.id), dias = vista === "mes" ? diasDoMes(dia) : semana;
    const conteudo = aberto && (
        <div key={aberto.tipo === "evento" ? aberto.id : aberto.tipo === "dia" ? aberto.dia : "form"} className="duration-300 animate-in fade-in slide-in-from-right-3 motion-reduce:animate-none">
            {aberto.tipo === "dia" ? <DoDia dia={aberto.dia} itens={itens(aberto.dia)} hoje={hoje} onVoltar={voltar} onEvento={verEvento} onAgendar={agendar} />
                : escrevendo ? <Formulario rascunho={escrevendo} onMudar={(r) => { if (r.dados.dia !== escrevendo.dados.dia) irPara(r.dados.dia); setRascunho(r); }} passeios={dados?.passeios ?? []} noDia={itens(escrevendo.dados.dia).filter((x) => x.e.tipo === "passeio" && x.e.id !== escrevendo.id).length} hoje={hoje} calendarioAoLado={larga} onVoltar={voltar} onSalvar={salvar} />
                    : eventoAberto ? <DoEvento item={eventoAberto} hoje={hoje} vizinhos={eventoAberto.e.tipo === "passeio" ? itens(eventoAberto.e.dia).filter((x) => x.e.tipo === "passeio" && x.e.id !== eventoAberto.e.id).length : 0} contrato={diaDoContrato(eventoAberto.e, dados?.contratos ?? [], hoje)} onVoltar={voltar} voltar={aberto.tipo === "evento" && aberto.daIa ? "Voltar para o assistente" : undefined} onEditar={() => editar(eventoAberto.e)} onApagar={apagar} onPerguntar={() => abrirIa()} onDia={(d) => { mudarDeDia(eventoAberto.e, d); irPara(d); }} />
                        : <div className="py-6 text-center"><p className="font-titulo text-[17px] font-semibold">Este evento saiu da agenda</p><button type="button" onClick={voltar} className={cn("mt-3 h-11 rounded-full bg-[#EFE8DB] px-5 text-[14px] font-bold dark:bg-[#2d3347]", FOCO)}>Voltar</button></div>}
        </div>
    );
    const vemAi = (classe: string) => <Proximos proximos={proximos} contratos={contratos} hoje={hoje} diaEscolhido={celular && vista === "mes" ? { dia, itens: itens(dia) } : undefined} onEvento={verEvento} onContrato={porContrato} onAgendar={agendar} className={classe} />;

    return (
        // `data-tela-cheia` tira a margem e pinta o fundo no layout do app.
        // Sem o corte na horizontal, o mês que entra deslizando empurra a página para o lado.
        <div data-tela-cheia className="min-h-[calc(100dvh-var(--menu-baixo))] overflow-x-clip bg-[#F6F1E7] text-[#171614] dark:bg-[#141c2c] dark:text-white">
            <Aviso aviso={aviso} />
            <div className="mx-auto max-w-[1640px] px-3.5 pb-6 pt-4 md:pl-1 md:pr-5">
                <header className="mb-2.5 flex flex-wrap items-center gap-2.5">
                    <div className="mr-auto flex min-w-0 items-center gap-2 max-md:w-full">
                        <h1 className="min-w-0 truncate font-titulo text-[25px] font-semibold leading-[34px] tracking-[-0.03em] max-md:mr-auto max-[359px]:text-[23px] md:min-w-[126px] min-[880px]:min-w-[190px] min-[880px]:text-[30px] min-[880px]:leading-[38px]"><span className="sr-only">Agenda: </span>{titulo}{complemento && <span className={cn("ml-2", MUDO, vista === "mes" && "max-[359px]:sr-only md:max-[879px]:sr-only")}>{complemento}</span>}</h1>
                        {vista !== "lista" && (
                            <>
                                {([[-1, vista === "mes" ? "Mês anterior" : "Semana anterior", ArrowLeft], [1, vista === "mes" ? "Próximo mês" : "Próxima semana", ArrowRight]] as const).map(([n, nome, Icone]) => <button key={n} type="button" disabled={!podeAndar(n)} onClick={() => andar(n)} aria-label={nome} title={nome} className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white transition-colors hover:bg-[#E6DDCD] disabled:opacity-40 dark:bg-[#1e2536] dark:hover:bg-[#2d3347]", FOCO)}><Icone className="h-4 w-4" /></button>)}
                                <button type="button" onClick={() => { setLivres(SEM_DIAS); irPara(hoje); }} className={cn("h-10 shrink-0 rounded-full bg-white px-4 text-[13.5px] font-bold transition-colors hover:bg-[#E6DDCD] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]", FOCO)}>Hoje</button>
                            </>
                        )}
                    </div>
                    <div role="group" aria-label="Ver por" className="flex gap-[3px] rounded-[16px] bg-[#EFE8DB] p-[3px] max-md:flex-1 dark:bg-[#192131]">
                        {VISTAS.map(([v, nome]) => <button key={v} type="button" aria-pressed={vista === v} onClick={() => { setSentido(0); setVista(v); }} className={cn("h-10 rounded-[13px] px-3.5 text-[13.5px] font-bold transition-colors max-md:flex-1 md:max-[879px]:px-2.5", FOCO, vista === v ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]")}>{nome}</button>)}
                    </div>
                    <PergunteAqui vivas={vivas} className="hidden min-w-11 max-w-[320px] grow basis-0 md:block" />
                    <button type="button" onClick={() => agendar()} disabled={!dados} aria-label="Agendar" className={cn("flex h-[46px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#171614] font-bold text-white transition-colors hover:bg-[#FF6B2C] hover:text-[#171614] disabled:opacity-40 max-lg:w-[46px] lg:pl-4 lg:pr-5 dark:bg-white dark:text-[#171614] dark:hover:bg-[#FF6B2C]", FOCO)}><Plus className="h-[18px] w-[18px]" /><span className="hidden text-[14px] lg:inline">Agendar</span></button>
                </header>

                {erro && !dados ? (
                    <div role="alert" className="mx-auto max-w-sm px-6 py-24 text-center">
                        <p className="font-titulo text-[18px] font-semibold">{erro}</p>
                        <p className={cn("mt-1 text-[14px]", MUDO)}>Nada foi perdido. Confira a internet e tente de novo.</p>
                        <button type="button" onClick={uso.tentarDeNovo} className={cn("mt-4 h-11 rounded-full bg-[#FF6B2C] px-6 text-[14px] font-bold text-[#171614] hover:bg-[#FF8350]", FOCO)}>Tentar de novo</button>
                    </div>
                ) : !dados ? <Esqueleto /> : (
                    <>
                        <div data-corre className="mb-2.5 flex items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none]">
                            <p className={cn("mr-auto hidden whitespace-nowrap pr-4 text-[14px] font-semibold md:block", MUDO)}><b className="text-[#171614] dark:text-white">{quantosPasseios(passeios.length)}</b>{alunosDe(passeios) > 0 && `, ${alunosDe(passeios).toLocaleString("pt-BR")} alunos`}</p>
                            {livres.size > 0 && <button type="button" onClick={() => setLivres(SEM_DIAS)} aria-label={`Tirar a marca dos ${livres.size} dias livres`} className={cn("flex h-10 shrink-0 items-center gap-2 rounded-full bg-[#FFE7DB] pl-4 pr-3 text-[13.5px] font-bold text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595]", FOCO)}>{livres.size === 1 ? "1 dia livre" : `${livres.size} dias livres`}<X className="h-4 w-4" /></button>}
                            {GRUPOS.filter((g) => contas.get(g.id) || filtro === g.id || !["vender", "sem-escola"].includes(g.id)).map((g) => {
                                const cor = corDoGrupo(g.id), ligado = filtro === g.id;
                                return <button key={g.id} type="button" aria-pressed={ligado} onClick={() => setFiltro(ligado ? null : g.id)} className={cn("flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-[13.5px] font-bold transition-colors", FOCO, ligado ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "hover:bg-[#EFE8DB] dark:hover:bg-[#1e2536]")}><span aria-hidden style={{ backgroundColor: cor ?? undefined }} className={cn("h-2.5 w-2.5 rounded-full", !cor && (g.id === "compromisso" ? "bg-[#C9BFAD] dark:bg-[#64748b]" : "ring-[1.5px] ring-inset ring-[#8F8573]"))} />{g.nome} <span className={cn("tabular-nums", !ligado && MUDO)}>{contas.get(g.id) ?? 0}</span></button>;
                            })}
                        </div>

                        <div className={cn("grid items-start gap-3.5", larga && !iaAberta && "grid-cols-[minmax(0,1fr)_356px]")}>
                            <section aria-label={vista === "lista" ? "Próximos eventos" : `${titulo} ${complemento}`} className="min-w-0">
                                {vista === "lista" ? <Lista itens={visiveis(proximos)} hoje={hoje} porMes vazio={filtro ? "Nenhum evento com este filtro." : "Nenhum evento marcado daqui para a frente."} onEvento={verEvento} />
                                    : celular ? (vista === "mes" ? <MesCompacto key={dia.slice(0, 7)} {...calendario} /> : <Lista itens={visiveis(semana.flatMap((d) => itens(d).filter((x) => x.e.dia === d || d === semana[0])))} hoje={hoje} vazio="Nada marcado nesta semana." onEvento={verEvento} />)
                                        : (
                                            <DndContext id="agenda" sensors={sensores} collisionDetection={embaixo} onDragStart={({ active }) => setArrasto({ id: String(active.data.current?.evento), sobre: null })} onDragOver={({ over }) => setArrasto((a) => a && { ...a, sobre: over ? String(over.id).replace(/^dia:/, "") : null })} onDragEnd={soltou} onDragCancel={() => setArrasto(null)}>
                                                {dias.map((d) => <Area key={d} id={`dia:${d}`} />)}
                                                <div key={vista === "mes" ? dia.slice(0, 7) : semana[0]} className={cn("duration-300 motion-reduce:animate-none", sentido !== 0 && "animate-in", sentido > 0 ? "slide-in-from-right-6" : sentido < 0 && "slide-in-from-left-6")}>
                                                    {vista === "mes" ? <Mes {...calendario} /> : <Semana {...calendario} minuto={minutosEmSaoPaulo(agora)} />}
                                                </div>
                                                <DragOverlay dropAnimation={null} zIndex={60}>{daVez && <div className="w-[170px]"><Pilula item={daVez} solta /></div>}</DragOverlay>
                                            </DndContext>
                                        )}
                            </section>
                            {larga ? (
                                <aside aria-label={aberto ? "Aberto agora" : "O que vem por aí"} hidden={iaAberta} onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented && aberto && !comTexto) voltar(); }} className={cn("min-w-0 rounded-[28px]", aberto && "sticky top-4 max-h-[calc(100dvh-138px)] overflow-y-auto [scrollbar-width:none]")}>
                                    {aberto ? <div className={CARTAO}>{conteudo}</div> : vemAi("flex flex-col")}
                                </aside>
                            ) : vemAi("grid items-start sm:grid-cols-2")}
                        </div>
                    </>
                )}
            </div>

            <Sheet open={!!aberto && !larga} onOpenChange={(v) => { if (!v) fecharTudo(); }}>
                <SheetContent
                    side={celular ? "bottom" : "right"}
                    showCloseButton={false}
                    aria-describedby={undefined}
                    onCloseAutoFocus={(e) => e.preventDefault()}
                    // Um toque fora, ou um Esc sem querer, não pode jogar fora o que a pessoa escreveu.
                    onInteractOutside={(e) => { if (comTexto) e.preventDefault(); }}
                    onEscapeKeyDown={(e) => { if (comTexto) e.preventDefault(); }}
                    className={cn("gap-0 overflow-hidden border-0 bg-white p-0 text-[#171614] dark:bg-[#192131] dark:text-white", celular ? "max-h-[calc(100dvh-48px)] rounded-t-[26px]" : "w-[400px] max-w-[92vw] sm:max-w-[400px]")}
                >
                    <SheetTitle className="sr-only">{aberto?.tipo === "dia" ? maiuscula(porExtenso(aberto.dia)) : aberto?.tipo === "form" ? "Agendar" : "Evento"}</SheetTitle>
                    {/* A folga de baixo fica por dentro: no próprio rolo, o botão de guardar grudaria acima dela. */}
                    <div className="min-h-0 flex-1 overflow-y-auto"><div className="p-[18px] pb-[calc(18px+env(safe-area-inset-bottom))]">{conteudo}</div></div>
                </SheetContent>
            </Sheet>
        </div>
    );
}

function Esqueleto() {
    return (
        <div role="status" aria-label="Carregando a Agenda" className="grid animate-pulse grid-cols-7 gap-1.5 pt-[52px] motion-reduce:animate-none max-md:gap-[3px]">
            {Array.from({ length: 35 }, (_, i) => <div key={i} className={cn("h-[96px] rounded-[19px] max-md:h-[52px] max-md:rounded-[15px]", diaDaSemana(somarDias("2027-01-03", i)) % 6 === 0 ? "bg-[#EFE8DB] dark:bg-[#1e2536]" : "bg-white dark:bg-[#192131]")} />)}
        </div>
    );
}
