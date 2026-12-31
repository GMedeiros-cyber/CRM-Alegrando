"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { ENTRA, MUDO } from "@/components/agenda/partes";
import { FOCO } from "@/components/ui/janela";
import { agrupar, quando, type GrupoDeTarefas, type Passeio, type Tarefa } from "@/lib/tarefas";
import { feitasNoDia } from "./contas";
import { Bola, embaixoDe, plural, Rostos, type PessoaNaTela } from "./partes";

/** Quantas aparecem antes do "Ver as outras". As urgentes vêm sempre inteiras. */
const LIMITE: Partial<Record<GrupoDeTarefas["id"], number>> = { depois: 5, "sem-dia": 6 };
type NaLista = { pessoas: ReadonlyMap<string, PessoaNaTela>; passeioDe: (t: Tarefa) => Passeio | undefined; hoje: string; aberta: string | null; onAbrir: (id: string) => void; onMarcar: (t: Tarefa, onde: HTMLElement) => void };

export function Fazer({ tarefas, passeios, saindo, nasceu, nome, ...linha }: NaLista & {
    tarefas: Tarefa[]; passeios: ReadonlyMap<string, Passeio>;
    /** Acabaram de ser marcadas: riscam e saem, em vez de sumir de repente. */ saindo: ReadonlyMap<string, Tarefa>;
    nasceu: string | null; /** De quem é a lista, com o filtro ligado. */ nome: string | null;
}) {
    const { hoje } = linha, [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set()), [verFeitas, setVerFeitas] = useState(false);
    const grupos = useMemo(() => agrupar(tarefas.map((t) => saindo.get(t.id) ?? t), hoje, passeios), [tarefas, saindo, hoje, passeios]);
    const feitas = useMemo(() => feitasNoDia(tarefas, hoje).filter((t) => !saindo.has(t.id)), [tarefas, saindo, hoje]);
    const emDia = !grupos.some((g) => g.id === "atrasadas" || g.id === "hoje");
    return (
        <>
            {!grupos.length && !feitas.length ? (
                <div className="px-6 py-16 text-center"><p className="font-titulo text-[20px] font-semibold leading-7">{nome ? `${nome} não tem tarefa aberta` : "Nenhuma tarefa aberta"}</p><p className={cn("mt-1 text-[14px]", MUDO)}>Escreva a próxima ali em cima.</p></div>
            ) : emDia && (
                <div className={cn("mb-[18px] rounded-[26px] bg-[#9AD4B4] px-6 py-[26px] text-[#171614]", ENTRA)}><p className="font-titulo text-[24px] font-semibold leading-[30px] tracking-[-0.02em]">Dia em dia</p><p className="text-[15px] font-medium">Nada atrasado e nada para hoje{nome ? ` para ${nome}` : ""}.</p></div>
            )}
            {grupos.map((g) => {
                const limite = LIMITE[g.id] ?? Infinity, todas = abertos.has(g.id) || g.tarefas.length <= limite + 1, visiveis = todas ? g.tarefas : g.tarefas.filter((t, i) => i < limite || t.id === nasceu);
                return (
                    <section key={g.id} aria-label={g.nome} className="mb-[18px]">
                        <h2 className={cn("mx-1.5 mb-2 flex gap-2 font-titulo text-[16px] font-semibold leading-6", g.id === "atrasadas" && "text-[#B23C0C] dark:text-[#FFB595]")}>{g.nome}<span className={cn("tabular-nums", g.id !== "atrasadas" && MUDO)}>{g.tarefas.length}</span></h2>
                        <ul>{visiveis.map((t, i) => <Linha key={t.id} t={t} vez={i} urgente={g.id === "atrasadas"} saindo={saindo.has(t.id)} nasceu={nasceu === t.id} {...linha} aberta={linha.aberta === t.id ? t.id : null} />)}</ul>
                        {!todas && <button type="button" onClick={() => setAbertos((a) => new Set([...a, g.id]))} className={cn("mt-0.5 min-h-11 rounded-full px-3.5 text-[14px] font-bold transition-colors hover:bg-[#EFE8DB] dark:hover:bg-[#1e2536]", MUDO, FOCO)}>Ver as outras {g.tarefas.length - visiveis.length}</button>}
                    </section>
                );
            })}
            {feitas.length > 0 && (
                <>
                    <button type="button" aria-expanded={verFeitas} onClick={() => setVerFeitas(!verFeitas)} className={cn("flex min-h-11 items-center gap-2 rounded-full pl-2 pr-3.5 text-[14px] font-bold transition-colors hover:bg-[#EFE8DB] dark:hover:bg-[#1e2536]", MUDO, FOCO)}><ChevronRight className={cn("h-[18px] w-[18px] transition-transform", verFeitas && "rotate-90")} />{plural(feitas.length, "feita hoje", "feitas hoje")}</button>
                    {verFeitas && <ul aria-label="Feitas hoje" className="mt-2">{feitas.map((t, i) => <Linha key={t.id} t={t} vez={i} {...linha} aberta={linha.aberta === t.id ? t.id : null} />)}</ul>}
                </>
            )}
        </>
    );
}

const Linha = memo(function Linha({ t, vez, urgente, saindo, nasceu, pessoas, passeioDe, hoje, aberta, onAbrir, onMarcar }: NaLista & { t: Tarefa; vez: number; urgente?: boolean; saindo?: boolean; nasceu?: boolean }) {
    const feita = saindo || t.situacao === "feito", li = useRef<HTMLLIElement>(null);
    useEffect(() => { if (nasceu) li.current?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [nasceu]);
    return (
        <li ref={li} data-tarefa={t.id} className={cn("grid grid-rows-[1fr]", saindo && "motion-safe:animate-[tarefa-sai_.28s_.42s_both]")}>
            {/* O corte só enquanto ela encolhe: sempre ligado, comeria a borda de quem desliza sob o ponteiro. */}
            <div className={cn("min-h-0 pb-1.5", saindo && "overflow-hidden")}>
                <div
                    onClick={() => onAbrir(t.id)}
                    style={{ animationDelay: nasceu ? undefined : `${Math.min(vez, 14) * 28}ms` }}
                    className={cn(
                        "grid min-h-[60px] cursor-pointer grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-[20px] bg-white py-[7px] pl-[7px] pr-3.5 transition-[transform,box-shadow] duration-200 fill-mode-both motion-safe:hover:translate-x-[3px] motion-reduce:animate-none md:grid-cols-[44px_minmax(0,1fr)_auto_auto] dark:bg-[#192131]",
                        nasceu ? "motion-safe:animate-[tarefa-cai_.6s_cubic-bezier(.2,1.3,.4,1)]" : "duration-300 animate-in fade-in slide-in-from-bottom-2", aberta && "shadow-[inset_0_0_0_2.5px_#FF6B2C]",
                    )}
                >
                    <Bola feita={feita} urgente={urgente} texto={t.texto} onMarcar={(e) => onMarcar(t, e.currentTarget)} />
                    <button type="button" data-abre-tarefa={t.id} onClick={(e) => { e.stopPropagation(); onAbrir(t.id); }} className={cn("min-w-0 rounded-[10px] text-left", FOCO, feita && MUDO)}>
                        <span className={cn("relative block w-fit max-w-full break-words text-[15px] font-bold leading-[21px] md:truncate", feita && "max-md:line-through")}>{t.texto}<span aria-hidden className={cn("absolute inset-x-0 top-1/2 hidden h-0.5 origin-left bg-current md:block transition-transform duration-300 ease-out", feita ? "scale-x-100" : "scale-x-0")} /></span>
                        <span className={cn("block truncate text-[13.5px] leading-[19px]", MUDO)}>{embaixoDe(t, passeioDe(t), hoje)}</span>
                    </button>
                    <span className={cn("whitespace-nowrap text-[13.5px] font-bold", urgente && !feita ? "text-[#B23C0C] dark:text-[#FFB595]" : MUDO)}>{t.prazo && !(feita && !saindo) ? quando(t.prazo, hoje) : ""}</span>
                    <Rostos quem={t.quem} pessoas={pessoas} className="max-md:hidden" />
                </div>
            </div>
        </li>
    );
});
