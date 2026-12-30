"use client";

import { ArrowRight, Bell, Clock, Snowflake, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { FASES, reais, somaDosPasseios, type EtapaDoQuadro, type FaseId, type FiltroDoQuadro, type LeadDoQuadro } from "@/lib/quadro";

const ALERTAS: { filtro: FiltroDoQuadro; nome: string; icone: LucideIcon }[] = [
    { filtro: "espera", nome: "Esperando resposta", icone: Clock },
    { filtro: "esfriando", nome: "Esfriando", icone: Snowflake },
    { filtro: "sem-passo", nome: "Sem próximo passo", icone: ArrowRight },
    { filtro: "atrasada", nome: "Tarefa atrasada", icone: Bell },
];

/** O funil em uma linha: quanto vale, em que fase está e o que pede atenção. */
export function Resumo({ leads, etapas, contas, filtro, onFiltro, onFase, estreito }: {
    leads: LeadDoQuadro[];
    etapas: EtapaDoQuadro[];
    contas: Record<FiltroDoQuadro, number>;
    filtro: FiltroDoQuadro | null;
    onFiltro: (f: FiltroDoQuadro | null) => void;
    onFase: (f: FaseId) => void;
    /** Com a ficha aberta ao lado sobra menos largura. */
    estreito: boolean;
}) {
    const total = somaDosPasseios(leads);
    const fases = FASES.map((f) => {
        const ids = new Set(etapas.filter((e) => e.fase === f.id).map((e) => e.id));
        const daFase = leads.filter((l) => ids.has(l.etapaId));
        return { ...f, existe: ids.size > 0, quantos: daFase.length, valor: somaDosPasseios(daFase) };
    }).filter((f) => f.existe);
    // Sem nenhum valor cadastrado, a barra mostra onde os leads estão.
    const peso = (f: (typeof fases)[number]) => Math.max(total > 0 ? f.valor / total : leads.length ? f.quantos / leads.length : 0, 0.24);

    return (
        <section aria-label="Resumo do funil" className="-mx-3.5 flex shrink-0 gap-2 overflow-x-auto px-3.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:gap-2.5 md:overflow-visible md:px-0 xl:flex-nowrap">
            <div className="flex w-[180px] shrink-0 items-center gap-6 rounded-[22px] bg-[#171614] px-4 py-3 text-white dark:bg-[#0c1220] md:w-full md:rounded-[26px] md:px-5 md:py-4 xl:w-auto xl:min-w-0 xl:flex-1">
                <div>
                    <p className="whitespace-nowrap text-[12.5px] text-[#C9C1B3]">{total > 0 ? "Valor no quadro" : "Leads no quadro"}</p>
                    <p className="mt-0.5 whitespace-nowrap font-titulo text-[21px] font-semibold tabular-nums leading-tight tracking-[-0.02em] md:text-[30px]">{total > 0 ? reais(total) : leads.length.toLocaleString("pt-BR")}</p>
                </div>
                <div className="hidden min-w-0 flex-1 gap-1 md:flex">
                    {fases.map((f) => (
                        <button key={f.id} type="button" onClick={() => onFase(f.id)} style={{ flexGrow: peso(f) }} title={`${f.nome}: ${f.quantos} ${f.quantos === 1 ? "lead" : "leads"}${f.valor > 0 ? `, ${reais(f.valor)}` : ""}`} aria-label={`Ir para ${f.nome}, ${f.quantos} ${f.quantos === 1 ? "lead" : "leads"}`} className={cn("group/fase min-w-0 basis-0 rounded-[10px] text-left text-[12.5px] font-semibold transition-[flex-grow] duration-500 motion-reduce:transition-none", FOCO)}>
                            <span className={cn("block rounded-[10px] transition-[filter] group-hover/fase:brightness-110", estreito ? "h-12" : "h-[30px]")} style={{ backgroundColor: f.cor }} />
                            {!estreito && <span className="mt-1.5 flex gap-1.5 whitespace-nowrap"><span className="truncate">{f.nome}</span><span className="tabular-nums text-[#C9C1B3]">{f.quantos}</span></span>}
                        </button>
                    ))}
                </div>
            </div>
            {ALERTAS.map(({ filtro: f, nome, icone: Icone }) => {
                const ligado = filtro === f;
                return (
                    <button key={f} type="button" aria-pressed={ligado} onClick={() => onFiltro(ligado ? null : f)} aria-label={`${nome}, ${contas[f]}`} className={cn("flex w-[118px] shrink-0 flex-col justify-between gap-1 rounded-[22px] px-3.5 py-2.5 text-left transition-[background-color,transform] duration-150 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 md:w-auto md:min-w-[110px] md:flex-1 md:rounded-[24px] md:px-4 md:py-3.5 xl:flex-none", estreito ? "xl:w-[116px]" : "xl:w-[138px]", FOCO,
                        ligado ? "bg-[#FF6B2C] text-[#171614]" : "bg-white text-[#171614] dark:bg-[#1e2536] dark:text-white")}>
                        <span className="flex items-center justify-between">
                            <span className="font-titulo text-[21px] font-semibold tabular-nums leading-none tracking-[-0.02em] md:text-[28px]">{contas[f]}</span>
                            <Icone className={cn("h-[18px] w-[18px]", !ligado && "text-[#676057] dark:text-[#a3b0c4]")} />
                        </span>
                        <span className={cn("text-[12.5px] font-semibold leading-[16px]", !ligado && "text-[#676057] dark:text-[#a3b0c4]")}>{nome}</span>
                    </button>
                );
            })}
        </section>
    );
}
