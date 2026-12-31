"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { CalendarDays, Loader2, Plus, School, UserRound, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMidia } from "@/hooks/useMidia";
import { CampoEscola } from "@/components/agenda/campo-escola";
import { MUDO } from "@/components/agenda/partes";
import { BOTAO_PRINCIPAL, FOCO } from "@/components/ui/janela";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { NovaTarefa } from "@/lib/actions/tarefas";
import { entender, primeiroNome, quando, type EscolaDaTarefa } from "@/lib/tarefas";
import { EscolherDia, OPCAO, Rosto, type PessoaNaTela } from "./partes";

type Parte = "dia" | "quem" | "escola";
type Escolhas = { dia?: string; quem?: string; escola?: EscolaDaTarefa };
export type Caneta = { /** Já com a escola escolhida e o cursor no lugar. */ comEscola: (e: EscolaDaTarefa) => void };
const NADA: ReadonlySet<Parte> = new Set(), TROCA_MS = 4200;
const CHIP = "flex h-9 min-w-0 max-w-full items-center gap-1.5 rounded-full bg-[#FFE7DB] pl-2.5 text-[13.5px] font-bold text-[#B23C0C] duration-300 animate-in zoom-in-50 fade-in motion-reduce:animate-none dark:bg-[#4d3024] dark:text-[#FFB595]";
const FALTA = cn(OPCAO, "min-h-9 bg-transparent px-3 ring-[1.5px] ring-inset ring-[#DDD2C0] hover:bg-[#EFE8DB] dark:ring-[#3d4a60] dark:hover:bg-[#1e2536]", MUDO);
const CAIXA = "w-[300px] max-w-[calc(100vw-28px)] rounded-[22px] border-0 bg-white p-3 text-[#171614] shadow-[0_14px_40px_rgba(23,22,20,0.22)] dark:bg-[#192131] dark:text-white dark:ring-1 dark:ring-[#3d4a60]";

/** Escrever como se fala. O dia, a escola e a pessoa viram etiquetas; o X tira a que não era. */
export function Escrever({ caneta, hoje, pessoas, escolas, onCriar }: { caneta: Ref<Caneta>; hoje: string; pessoas: PessoaNaTela[]; escolas: EscolaDaTarefa[]; onCriar: (n: NovaTarefa) => Promise<boolean> }) {
    const [frase, setFrase] = useState(""), [ignorar, setIgnorar] = useState(NADA), [escolhas, setEscolhas] = useState<Escolhas>({}), [salvando, setSalvando] = useState(false), [caixa, setCaixa] = useState<Parte | null>(null), campo = useRef<HTMLInputElement>(null);
    const lido = useMemo(() => entender(frase, { hoje, pessoas, escolas, ignorar }), [frase, hoje, pessoas, escolas, ignorar]);
    const dia = escolhas.dia ?? lido.dia, escola = escolhas.escola ?? lido.escola, quem = pessoas.find((p) => p.id === (escolhas.quem ?? lido.quem)) ?? null, cheia = !!frase.trim(), pode = !!lido.texto && !salvando;
    useImperativeHandle(caneta, () => ({ comEscola: (e) => { setEscolhas((x) => ({ ...x, escola: e })); requestAnimationFrame(() => { campo.current?.focus({ preventScroll: true }); campo.current?.scrollIntoView({ block: "center" }); }); } }), []);
    const escolher = (e: Escolhas) => { setEscolhas((x) => ({ ...x, ...e })); setCaixa(null); };
    const tirar = (p: Parte) => { setEscolhas((x) => ({ ...x, [p]: undefined })); setIgnorar((i) => new Set([...i, p])); campo.current?.focus(); };
    async function incluir(e: React.FormEvent) {
        e.preventDefault();
        if (!pode) return;
        setSalvando(true);
        const foi = await onCriar({ texto: lido.texto, prazo: dia, quem: quem ? [quem.id] : [], telefone: escola?.telefone ?? null });
        setSalvando(false);
        // Se não salvou, o que a pessoa escreveu continua aqui.
        if (foi) { setFrase(""); setIgnorar(NADA); setEscolhas({}); }
    }
    return (
        <form onSubmit={(e) => void incluir(e)} aria-label="Nova tarefa" className="mb-3.5 flex min-h-[62px] flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-[24px] bg-white p-2 transition-shadow focus-within:shadow-[0_0_0_2.5px_#FF6B2C] dark:bg-[#192131]">
            <span aria-hidden className="group flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-[#FF6B2C] text-[#171614] transition-transform duration-300 ease-[cubic-bezier(.3,1.5,.4,1)] motion-safe:[form:focus-within>&]:rotate-90"><Plus className="h-5 w-5" /></span>
            <span className="relative h-[46px] min-w-[150px] flex-1 md:min-w-[260px]">
                <input ref={campo} value={frase} onChange={(e) => { setFrase(e.target.value); if (!e.target.value.trim()) setIgnorar(NADA); }} maxLength={500} autoComplete="off" enterKeyHint="done" aria-label="Nova tarefa. Pode escrever o dia, a escola e quem faz" className="absolute inset-0 h-full w-full border-0 bg-transparent px-1 text-[16px] font-semibold outline-none" />
                {!frase && <Exemplos escola={escolas[0]?.nome} pessoa={pessoas[0]?.nome} />}
            </span>
            {(cheia || dia || escola || quem) && (
                <span aria-live="polite" className="flex min-w-0 flex-wrap items-center gap-1.5 max-md:w-full max-md:px-1">
                    {dia && <span className={CHIP}><CalendarDays aria-hidden className="h-4 w-4 shrink-0" />{quando(dia, hoje)}<Tirar nome="o dia" onClick={() => tirar("dia")} /></span>}
                    {escola && <span className={CHIP}><School aria-hidden className="h-4 w-4 shrink-0" /><span className="max-w-[190px] truncate">{escola.nome}</span><Tirar nome="a escola" onClick={() => tirar("escola")} /></span>}
                    {quem && <span className={cn(CHIP, "pl-1")}><Rosto pessoa={quem} pequeno />{primeiroNome(quem.nome)}<Tirar nome="a pessoa" onClick={() => tirar("quem")} /></span>}
                    {!dia && <EscolherDia valor={null} rotulo="Escolher o dia" onEscolher={(d) => escolher({ dia: d })} className={FALTA}>Dia</EscolherDia>}
                    {!escola && (
                        <Popover open={caixa === "escola"} onOpenChange={(v) => setCaixa(v ? "escola" : null)}>
                            <PopoverTrigger className={FALTA}><School aria-hidden className="-ml-1 h-4 w-4" />Escola</PopoverTrigger>
                            <PopoverContent align="end" sideOffset={8} className={CAIXA}><CampoEscola escola={null} focar onEscolher={(e) => { if (e) escolher({ escola: { leadId: e.id, telefone: e.telefone, nome: e.nome } }); }} /></PopoverContent>
                        </Popover>
                    )}
                    {!quem && pessoas.length > 0 && (
                        <Popover open={caixa === "quem"} onOpenChange={(v) => setCaixa(v ? "quem" : null)}>
                            <PopoverTrigger className={FALTA}><UserRound aria-hidden className="-ml-1 h-4 w-4" />Quem</PopoverTrigger>
                            <PopoverContent align="end" sideOffset={8} className={cn(CAIXA, "w-[220px] p-1.5")}>{pessoas.map((p) => <button key={p.id} type="button" onClick={() => escolher({ quem: p.id })} className={cn("flex min-h-11 w-full items-center gap-2.5 rounded-[16px] px-2 text-left text-[14px] font-bold hover:bg-[#EFE8DB] dark:hover:bg-[#2d3347]", FOCO)}><Rosto pessoa={p} /><span className="min-w-0 truncate">{p.nome}</span></button>)}</PopoverContent>
                        </Popover>
                    )}
                </span>
            )}
            <button type="submit" disabled={!pode} className={cn(BOTAO_PRINCIPAL, "h-[46px]", cheia ? "max-md:w-full" : "max-md:hidden")}>{salvando && <Loader2 className="h-4 w-4 animate-spin" />}Incluir</button>
        </form>
    );
}

const Tirar = ({ nome, onClick }: { nome: string; onClick: () => void }) => <button type="button" onClick={onClick} aria-label={`Tirar ${nome}`} title="Tirar" className={cn("-ml-1 flex h-9 w-8 shrink-0 items-center justify-center rounded-full hover:bg-[#FFDBC8] dark:hover:bg-[#5a3a2c]", FOCO)}><X className="h-3.5 w-3.5" /></button>;

/** O que dá para escrever, um exemplo de cada vez. */
function Exemplos({ escola, pessoa }: { escola?: string; pessoa?: string }) {
    const parado = useMidia("(prefers-reduced-motion: reduce)"), [vez, setVez] = useState(0);
    const lista = [escola ? `Ligar para ${escola} amanhã` : "Ligar para a escola amanhã", "Comprar copos dia 20", pessoa ? `Conferir os ônibus sexta, ${primeiroNome(pessoa)}` : "Conferir os ônibus sexta"];
    useEffect(() => {
        if (parado) return;
        const t = setInterval(() => { if (!document.hidden) setVez((v) => v + 1); }, TROCA_MS);
        return () => clearInterval(t);
    }, [parado]);
    return (
        <span aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden px-1 text-[16px] font-medium leading-[46px]", MUDO)}>
            {vez > 0 && <span key={`s${vez}`} className="pergunta-sai absolute inset-x-1 truncate">{lista[(vez - 1) % lista.length]}</span>}
            <span key={`e${vez}`} className={cn("absolute inset-x-1 truncate", vez > 0 && "pergunta-entra")}>{lista[vez % lista.length]}</span>
        </span>
    );
}
