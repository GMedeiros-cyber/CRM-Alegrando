"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDevolverFoco } from "@/hooks/useDevolverFoco";
import { useMidia } from "@/hooks/useMidia";
import { CARTAO, MUDO } from "@/components/agenda/partes";
import { PergunteAqui } from "@/components/assistente/pergunte";
import { useIa, useTelaDoAssistente, VOLTAR_PARA_AS_TAREFAS } from "@/components/assistente/provedor";
import { confete } from "@/components/kanban/confete";
import { Aviso } from "@/components/ui/aviso";
import { FOCO } from "@/components/ui/janela";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { telefoneDoLead } from "@/lib/actions/ia";
import type { NovaTarefa } from "@/lib/actions/tarefas";
import { CANAL_ATIVO } from "@/lib/canal";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { montarGrade, nomeDaSituacao, primeiroNome, quando, type EscolaDaTarefa, type Lista, type Passeio, type Passo, type Situacao, type Tarefa } from "@/lib/tarefas";
import { ehDe, NINGUEM } from "./contas";
import { Escolas } from "./escolas";
import { Escrever, type Caneta } from "./escrever";
import { Fazer } from "./fazer";
import { JanelaColuna } from "./janela-coluna";
import { DaEscola, DaTarefa, DoRoteiro, Resumo } from "./lado";
import { comCores, plural, Rosto, type PessoaNaTela } from "./partes";
import { Quadro } from "./quadro";
import { useTarefas } from "./use-tarefas";

type Vista = "fazer" | "quadro" | "escolas";
/** `daIa`: aberto por algo citado na conversa. A seta volta para o assistente. */
type Aberto = { tipo: "tarefa"; id: string; daIa?: boolean } | { tipo: "escola"; id: string; daIa?: boolean } | { tipo: "roteiro"; daIa?: false };
const VISTAS: [Vista, string][] = [["fazer", "Fazer"], ["quadro", "Quadro"], ["escolas", "Escolas"]];
const NADA: Tarefa[] = [], SEM_PASSOS: ReadonlySet<string> = new Set(), SEM_SAINDO: ReadonlyMap<string, Tarefa> = new Map(), SAI_MS = 720;

export function Tarefas() {
    const uso = useTarefas(), { dados, erro, aviso, setAviso, reler } = uso, router = useRouter(), pedido = useSearchParams();
    const larga = useMidia("(min-width: 1280px)"), celular = useMidia("(max-width: 767px)"), parado = useMidia("(prefers-reduced-motion: reduce)");
    const [agora, setAgora] = useState(() => new Date());
    useEffect(() => { const t = setInterval(() => setAgora(new Date()), 30_000); return () => clearInterval(t); }, []);
    const hoje = diaEmSaoPaulo(agora);

    const [vista, setVista] = useState<Vista>("fazer");
    const [pessoa, setPessoa] = useState<string | null>(null);
    /** O que está aberto ao lado, por cima do que estava antes: a seta volta um passo. */
    const [pilha, setPilha] = useState<Aberto[]>([]);
    const [nasceu, setNasceu] = useState<string | null>(null);
    const [mexeu, setMexeu] = useState<string | null>(null);
    const [saindo, setSaindo] = useState(SEM_SAINDO);
    const [olha, setOlha] = useState(SEM_PASSOS);
    const [coluna, setColuna] = useState<{ lista: Lista | null } | null>(null);
    const caneta = useRef<Caneta>(null), aberto = pilha.at(-1) ?? null;
    const { aberta: iaAberta, abrir: abrirIa, fechar: fecharIa } = useIa();

    // ------------------------------------------------------------ contas
    const tarefas = dados?.tarefas ?? NADA, etapas = useMemo(() => dados?.etapas ?? [], [dados?.etapas]), passos = useMemo(() => dados?.passos ?? [], [dados?.passos]);
    const pessoas = useMemo(() => comCores(dados?.pessoas ?? []), [dados?.pessoas]), porPessoa = useMemo(() => new Map<string, PessoaNaTela>(pessoas.map((p) => [p.id, p])), [pessoas]);
    const passeios = useMemo(() => new Map<string, Passeio>((dados?.passeios ?? []).map((p) => [p.eventoId, p])), [dados?.passeios]);
    /** O passeio da tarefa ou, se ela é só da escola, o próximo dela. */
    const proximoDa = useMemo(() => { const m = new Map<string, Passeio>(); for (const p of [...passeios.values()].sort((a, b) => a.dia.localeCompare(b.dia))) if (!m.has(p.escola.telefone)) m.set(p.escola.telefone, p); return m; }, [passeios]);
    const passeioDe = useCallback((t: Tarefa) => (t.eventoId ? passeios.get(t.eventoId) : undefined) ?? (t.escola ? proximoDa.get(t.escola.telefone) : undefined), [passeios, proximoDa]);
    const grade = useMemo(() => montarGrade([...passeios.values()], passos, tarefas), [passeios, passos, tarefas]);
    const visiveis = useMemo(() => (pessoa ? tarefas.filter((t) => ehDe(t, pessoa)) : tarefas), [tarefas, pessoa]);
    /** As que a barra reconhece pelo nome: as que já têm passeio ou tarefa. As outras, pelo botão Escola. */
    const escolas = useMemo(() => [...new Map<string, EscolaDaTarefa>([...[...passeios.values()].map((p) => p.escola), ...tarefas.flatMap((t) => t.escola ?? [])].map((e) => [e.telefone, e])).values()], [passeios, tarefas]);
    const listas = useMemo(() => [...(dados?.listas ?? [])].sort((a, b) => a.posicao - b.posicao), [dados?.listas]);
    const tarefaAberta = aberto?.tipo === "tarefa" ? tarefas.find((t) => t.id === aberto.id) : undefined, escolaAberta = aberto?.tipo === "escola" ? grade.find((l) => l.passeio.eventoId === aberto.id) : undefined;
    const nomeDoFiltro = pessoa === NINGUEM ? "Ninguém" : pessoa ? primeiroNome(porPessoa.get(pessoa)?.nome ?? "") : null;

    // ------------------------------------------------------------ o que abre
    const { guardar: guardarFoco, devolver: devolverFoco } = useDevolverFoco();
    function abrir(a: Aberto, limpa = false) {
        if (iaAberta) fecharIa(false);
        if (!pilha.length) guardarFoco();
        setPilha((p) => (limpa ? [a] : [...p.filter((x) => x.tipo !== a.tipo), a]));
    }
    function fecharTudo() { setPilha([]); devolverFoco(aberto?.tipo === "tarefa" ? `[data-abre-tarefa="${aberto.id}"]` : undefined); }
    function voltar() {
        if (aberto?.daIa) abrirIa();
        if (pilha.length <= 1) return fecharTudo();
        setPilha((p) => p.slice(0, -1));
    }
    // As linhas são guardadas (memo): o que elas chamam não pode mudar a cada desenho.
    const vivo = useRef({ abrir, marcar });
    useEffect(() => { vivo.current = { abrir, marcar }; });
    const verTarefa = useCallback((id: string) => vivo.current.abrir({ tipo: "tarefa", id }, true), []);
    const aoMarcar = useCallback((t: Tarefa, onde: HTMLElement) => vivo.current.marcar(t, onde), []);
    function trocarVista(v: Vista) { setVista(v); setOlha(SEM_PASSOS); }
    const filtrar = (id: string) => setPessoa((p) => (p === id ? null : id));

    // ------------------------------------------------------------ mudanças
    const depois = (ms: number, f: () => void) => void setTimeout(f, ms);
    function marcar(t: Tarefa, onde: HTMLElement) {
        // Já está saindo da lista: o segundo toque do duplo clique não desfaz o primeiro.
        if (saindo.has(t.id)) return;
        const vai = t.situacao !== "feito", l = t.eventoId && t.passoId ? grade.find((x) => x.passeio.eventoId === t.eventoId) : undefined, pronta = vai && !!l && l.total > 1 && l.feitas === l.total - 1;
        if (vai && vista === "fazer" && !parado) { setSaindo((m) => new Map(m).set(t.id, t)); depois(SAI_MS, () => setSaindo((m) => { const n = new Map(m); n.delete(t.id); return n; })); }
        if (vai) { setMexeu(t.id); depois(900, () => setMexeu((m) => (m === t.id ? null : m))); }
        if (pronta) { const r = onde.getBoundingClientRect(); confete(r.left + r.width / 2, r.top + r.height / 2); }
        void uso.situar(t, vai ? "feito" : "fazer", pronta ? `${l.passeio.escola.nome} está pronta para o passeio` : vai ? `${t.texto}: feita` : `${t.texto} voltou para a lista`);
    }
    function mover(t: Tarefa, s: Situacao, listaId: string | null) {
        if (t.origem === "escola" && s === t.situacao) return setAviso({ tipo: "erro", texto: "Tarefa de escola fica na primeira coluna de cada situação." });
        const nome = (listaId && listas.find((l) => l.id === listaId)?.nome) || nomeDaSituacao(s);
        void uso.situar(t, s, `${t.texto}: ${nome.toLocaleLowerCase("pt-BR")}`, listaId);
    }
    async function criar(n: NovaTarefa): Promise<boolean> {
        const t = await uso.criar(n, `${n.prazo ? quando(n.prazo, hoje) : "Sem dia"}: ${n.texto}`);
        if (!t) return false;
        // Com o filtro de outra pessoa ligado ela nasceria escondida.
        if (!ehDe(t, pessoa)) setPessoa(null);
        if (vista === "escolas") trocarVista("fazer");
        setNasceu(t.id);
        depois(1600, () => setNasceu((x) => (x === t.id ? null : x)));
        return true;
    }
    async function apagar(t: Tarefa) { if (await uso.apagar(t.id, t.passoId ? `${t.texto}: não precisa neste passeio` : `${t.texto}: excluída`)) voltar(); }
    function outraDa(e: EscolaDaTarefa) { fecharTudo(); caneta.current?.comEscola(e); }

    // ------------------------------------------------------------ links e assistente
    const chegou = useRef(false);
    useEffect(() => {
        if (!dados || chegou.current) return;
        chegou.current = true;
        const tarefa = pedido.get("tarefa"), passeio = pedido.get("passeio");
        if (!tarefa && !passeio) return;
        requestAnimationFrame(() => {
            if (tarefa && dados.tarefas.some((t) => t.id === tarefa)) setPilha([{ tipo: "tarefa", id: tarefa }]);
            else if (passeio && dados.passeios?.some((p) => p.eventoId === passeio)) { setVista("escolas"); setPilha([{ tipo: "escola", id: passeio }]); }
            else setAviso({ tipo: "erro", texto: tarefa ? "Esta tarefa não existe mais." : "Este passeio não está mais na agenda." });
        });
    }, [dados, pedido, setAviso]);
    /** Escola citada na conversa: o roteiro dela, uma tarefa ou, sem nada, a conversa. */
    async function abrirCitado(leadId: string) {
        const p = [...proximoDa.values()].find((x) => x.escola.leadId === leadId), t = tarefas.find((x) => x.escola?.leadId === leadId && x.situacao !== "feito");
        if (p || t) { fecharIa(false); setPilha([p ? { tipo: "escola", id: p.eventoId, daIa: true } : { tipo: "tarefa", id: t!.id, daIa: true }]); return; }
        const r = await telefoneDoLead(leadId).catch(() => null);
        if (r?.ok) router.push(`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(r.telefone)}`);
        else setAviso({ tipo: "erro", texto: r?.error ?? "Não deu para abrir esta escola. Confira a internet." });
    }
    const escolaNaFrente = tarefaAberta?.escola ?? escolaAberta?.passeio.escola;
    useTelaDoAssistente({
        lead: escolaNaFrente ? { id: escolaNaFrente.leadId, nome: escolaNaFrente.nome } : null,
        volta: aberto ? VOLTAR_PARA_AS_TAREFAS : null,
        onMudou: () => void reler(),
        onLead: (id) => void abrirCitado(id),
        onPassos: (ids) => { setOlha(ids.length ? new Set(ids) : SEM_PASSOS); if (ids.length) { setVista("escolas"); setPessoa(null); } },
    });
    const vivas = useMemo(() => {
        const n = tarefas.filter((t) => t.situacao !== "feito" && t.prazo && t.prazo < hoje).length;
        return n ? [{ rotulo: plural(n, "tarefa atrasada", "tarefas atrasadas"), pergunta: "O que está atrasado e por onde eu começo?" }] : [];
    }, [tarefas, hoje]);

    // ------------------------------------------------------------ desenho
    const seta = aberto?.daIa ? "Voltar para o assistente" : undefined;
    const conteudo = aberto && (
        <div key={`${aberto.tipo}${"id" in aberto ? aberto.id : ""}`} className="duration-300 animate-in fade-in slide-in-from-right-3 motion-reduce:animate-none">
            {aberto.tipo === "roteiro" ? <DoRoteiro passos={passos} pessoas={pessoas} onVoltar={voltar} onSalvar={uso.salvarPasso} onTirar={uso.tirarPasso} />
                : tarefaAberta ? <DaTarefa t={tarefaAberta} passo={passos.find((p) => p.id === tarefaAberta.passoId)} passeio={passeioDe(tarefaAberta)} pessoas={pessoas} etapas={etapas} hoje={hoje} voltar={seta} onVoltar={voltar} onMudar={(m, frase) => uso.mudar(tarefaAberta.id, m, frase)} onSituar={(s) => mover(tarefaAberta, s, null)} onMarcar={(onde) => marcar(tarefaAberta, onde)} onApagar={() => void apagar(tarefaAberta)} onEscola={(id) => abrir({ tipo: "escola", id })} onPerguntar={() => abrirIa()} />
                    : escolaAberta ? <DaEscola l={escolaAberta} soltas={tarefas.filter((t) => t.escola?.telefone === escolaAberta.passeio.escola.telefone && t.eventoId !== escolaAberta.passeio.eventoId && (t.situacao !== "feito" || !t.passoId)).slice(0, 12)} etapas={etapas} hoje={hoje} voltar={seta} onVoltar={voltar} onTarefa={(id) => abrir({ tipo: "tarefa", id })} onMarcar={marcar} onVarias={(ts) => void uso.marcarVarias(ts.map((t) => t.id), `${ts.length} passos feitos`)} onVoltarPasso={(p) => void uso.voltarPasso(escolaAberta.passeio.eventoId, p.id)} onOutra={() => outraDa(escolaAberta.passeio.escola)} onPerguntar={() => abrirIa()} />
                        : <div className="py-6 text-center"><p className="font-titulo text-[17px] font-semibold">{aberto.tipo === "tarefa" ? "Esta tarefa não existe mais" : "Este passeio saiu da agenda"}</p><button type="button" onClick={voltar} className={cn("mt-3 h-11 rounded-full bg-[#EFE8DB] px-5 text-[14px] font-bold dark:bg-[#2d3347]", FOCO)}>Voltar</button></div>}
        </div>
    );
    const resumo = (classe: string) => <Resumo tarefas={tarefas} grade={grade} pessoas={pessoas} pessoa={pessoa} etapas={etapas} hoje={hoje} onPessoa={filtrar} onEscola={(id) => abrir({ tipo: "escola", id }, true)} className={classe} />;
    const comLado = larga && !iaAberta && (vista === "fazer" || !!aberto), idAberta = aberto?.tipo === "tarefa" ? aberto.id : null;

    return (
        // `data-tela-cheia` tira a margem e pinta o fundo no layout do app.
        <div data-tela-cheia className="min-h-[calc(100dvh-var(--menu-baixo))] overflow-x-clip bg-[#F6F1E7] text-[#171614] dark:bg-[#141c2c] dark:text-white">
            <Aviso aviso={aviso} />
            <div className="mx-auto max-w-[1640px] px-3.5 pb-6 pt-4 md:pl-1 md:pr-5">
                <header className="mb-2.5 flex flex-wrap items-center gap-2.5">
                    <h1 className="mr-auto font-titulo text-[26px] font-semibold leading-[34px] tracking-[-0.03em] max-md:w-full min-[880px]:text-[30px] min-[880px]:leading-[38px]">Tarefas</h1>
                    {pessoas.length > 0 && (
                        <div role="group" aria-label="De quem" data-corre className="hidden min-w-0 gap-1 overflow-x-auto py-0.5 [scrollbar-width:none] min-[880px]:flex">
                            {pessoas.map((p) => <button key={p.id} type="button" aria-pressed={pessoa === p.id} aria-label={`Só ${p.nome}`} title={p.nome} onClick={() => filtrar(p.id)} className={cn("flex h-10 shrink-0 items-center gap-2 rounded-full pl-[5px] pr-[5px] text-[13.5px] font-bold transition-colors min-[1200px]:pr-3", FOCO, pessoa === p.id ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "hover:bg-[#EFE8DB] dark:hover:bg-[#1e2536]")}><Rosto pessoa={p} /><span className={cn(pessoa === p.id ? "pr-1.5" : "hidden min-[1200px]:inline")}>{primeiroNome(p.nome)}</span></button>)}
                        </div>
                    )}
                    <div role="group" aria-label="Ver por" className="flex gap-[3px] rounded-[16px] bg-[#EFE8DB] p-[3px] max-md:flex-1 dark:bg-[#192131]">
                        {VISTAS.map(([v, nome]) => <button key={v} type="button" aria-pressed={vista === v} onClick={() => trocarVista(v)} className={cn("h-10 rounded-[13px] px-3.5 text-[13.5px] font-bold transition-colors max-md:flex-1", FOCO, vista === v ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]")}>{nome}</button>)}
                    </div>
                    <PergunteAqui vivas={vivas} className="hidden min-w-11 max-w-[320px] grow basis-0 md:block" />
                </header>

                {erro && !dados ? (
                    <div role="alert" className="mx-auto max-w-sm px-6 py-24 text-center">
                        <p className="font-titulo text-[18px] font-semibold">{erro}</p>
                        <p className={cn("mt-1 text-[14px]", MUDO)}>Nada foi perdido. Confira a internet e tente de novo.</p>
                        <button type="button" onClick={uso.tentarDeNovo} className={cn("mt-4 h-11 rounded-full bg-[#FF6B2C] px-6 text-[14px] font-bold text-[#171614] hover:bg-[#FF8350]", FOCO)}>Tentar de novo</button>
                    </div>
                ) : !dados ? <Esqueleto /> : (
                    <>
                        <Escrever caneta={caneta} hoje={hoje} pessoas={pessoas} escolas={escolas} onCriar={criar} />
                        {/* Sem os rostos no alto, é aqui que se vê o filtro ligado, e como tirar. */}
                        {nomeDoFiltro && <button type="button" onClick={() => setPessoa(null)} aria-label={`Tirar o filtro: ${nomeDoFiltro}`} className={cn("mb-2.5 flex h-10 items-center gap-2 rounded-full bg-[#171614] pl-4 pr-3 text-[13.5px] font-bold text-white dark:bg-white dark:text-[#171614]", pessoa !== NINGUEM && "min-[880px]:hidden", FOCO)}>{pessoa === NINGUEM ? "Sem ninguém" : `Só ${nomeDoFiltro}`}<X className="h-4 w-4" /></button>}
                        <div className={cn("grid items-start gap-3.5", comLado && "grid-cols-[minmax(0,1fr)_356px]")}>
                            <section aria-label={VISTAS.find(([v]) => v === vista)![1]} className="min-w-0">
                                {vista === "fazer" ? <Fazer tarefas={visiveis} passeios={passeios} saindo={saindo} nasceu={nasceu} nome={pessoa === NINGUEM ? null : nomeDoFiltro} pessoas={porPessoa} passeioDe={passeioDe} hoje={hoje} aberta={idAberta} onAbrir={verTarefa} onMarcar={aoMarcar} />
                                    : vista === "quadro" ? <Quadro tarefas={visiveis} listas={listas} pessoas={porPessoa} hoje={hoje} aberta={idAberta} onAbrir={verTarefa} onSoltar={mover} onColuna={(lista) => setColuna({ lista })} onEscolas={() => trocarVista("escolas")} />
                                        : <Escolas grade={pessoa ? grade.filter((l) => l.casas.some((c) => c.tarefa && ehDe(c.tarefa, pessoa))) : grade} passos={passos} etapas={etapas} hoje={hoje} estado={!dados.completo ? "sem-roteiro" : dados.passeios ? "certo" : "sem-agenda"} olha={olha} onLimpar={() => setOlha(SEM_PASSOS)} aberta={aberto?.tipo === "escola" ? aberto.id : null} mexeu={mexeu} onEscola={(id) => abrir({ tipo: "escola", id }, true)} onMarcar={marcar} onVoltarPasso={(id, p: Passo) => void uso.voltarPasso(id, p.id)} onRoteiro={() => abrir({ tipo: "roteiro" }, true)} onTentar={() => void reler()} />}
                            </section>
                            {larga ? (
                                <aside aria-label={aberto ? "Aberto agora" : "Resumo"} hidden={!comLado} onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented && aberto) voltar(); }} className={cn("min-w-0 rounded-[28px]", aberto && "sticky top-4 max-h-[calc(100dvh-32px)] overflow-y-auto [scrollbar-width:none]")}>
                                    {aberto ? <div className={CARTAO}>{conteudo}</div> : vista === "fazer" && resumo("flex flex-col")}
                                </aside>
                            ) : vista === "fazer" && resumo("grid items-start sm:grid-cols-2")}
                        </div>
                    </>
                )}
            </div>

            <Sheet open={!!aberto && !larga} onOpenChange={(v) => { if (!v) fecharTudo(); }}>
                <SheetContent side={celular ? "bottom" : "right"} showCloseButton={false} aria-describedby={undefined} onCloseAutoFocus={(e) => e.preventDefault()} className={cn("gap-0 overflow-hidden border-0 bg-white p-0 text-[#171614] dark:bg-[#192131] dark:text-white", celular ? "max-h-[calc(100dvh-48px)] rounded-t-[26px]" : "w-[400px] max-w-[92vw] sm:max-w-[400px]")}>
                    <SheetTitle className="sr-only">{aberto?.tipo === "roteiro" ? "Roteiro do passeio" : aberto?.tipo === "escola" ? "Roteiro" : "Tarefa"}</SheetTitle>
                    <div className="min-h-0 flex-1 overflow-y-auto"><div className="p-[18px] pb-[calc(18px+env(safe-area-inset-bottom))]">{conteudo}</div></div>
                </SheetContent>
            </Sheet>
            {coluna && <JanelaColuna lista={coluna.lista} listas={listas} quantas={tarefas.filter((t) => t.listaId === coluna.lista?.id && !!t.listaId).length} onFechar={() => setColuna(null)} onSalvar={uso.salvarLista} onOrdenar={uso.ordenarListas} onApagar={uso.apagarLista} />}
        </div>
    );
}

function Esqueleto() {
    return <div role="status" aria-label="Carregando as tarefas" className="animate-pulse motion-reduce:animate-none"><div className="mb-6 h-[62px] rounded-[24px] bg-white dark:bg-[#192131]" />{Array.from({ length: 7 }, (_, i) => <div key={i} className="mb-1.5 h-[60px] rounded-[20px] bg-white dark:bg-[#192131]" />)}</div>;
}
