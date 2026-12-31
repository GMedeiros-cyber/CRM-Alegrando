"use client";

import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { corDoGrupo, DIAS_CURTOS, diaDaSemana, diasDoMes, feriadoEm, maiuscula, numeroDoDia, porExtenso } from "@/lib/agenda";
import { Arrastavel, MUDO, Pilula, type EventoNaTela } from "./partes";

export type NoCalendario = {
    /** Um dia qualquer do período à vista. */ dia: string; hoje: string; itens: (dia: string) => EventoNaTela[];
    /** Dia aberto ao lado ou escolhido no formulário. */ marcado: string | null; /** Dia embaixo do evento que está sendo arrastado. */ alvo: string | null;
    livres: ReadonlySet<string>; foraDoFiltro: (i: EventoNaTela) => boolean; /** Evento que acabou de chegar ou mudar de dia. */ novo: string | null;
    /** O agendamento que está sendo escrito, já no lugar dele. */ rascunho: { dia: string; titulo: string } | null;
    onDia: (dia: string) => void; onEvento: (id: string) => void;
};
const quantos = (n: number) => (n === 0 ? "" : n === 1 ? ", 1 evento" : `, ${n} eventos`);
export const rotuloDoDia = (dia: string, n: number, livre: boolean) => `${maiuscula(porExtenso(dia))}${feriadoEm(dia) ? `, ${feriadoEm(dia)}` : ""}${quantos(n)}${livre ? ", livre" : ""}`;
const Cabecalho = ({ curto }: { curto?: boolean }) => (
    <div aria-hidden className={cn("mb-1.5 grid grid-cols-7 text-[12.5px] font-bold", MUDO, curto ? "gap-[3px] text-center" : "gap-1.5")}>{DIAS_CURTOS.map((d) => <span key={d} className={curto ? undefined : "pl-3"}>{d}</span>)}</div>
);

/** O mês em quadros. Cada dia aceita um evento arrastado. */
export function Mes({ dia, hoje, itens, marcado, alvo, livres, foraDoFiltro, novo, rascunho, onDia, onEvento }: NoCalendario) {
    const dias = diasDoMes(dia);
    let ordemDosLivres = 0;
    return (
        <div className="@container">
            <Cabecalho />
            <div className="grid min-h-[calc(100dvh-204px)] grid-cols-7 gap-1.5 [grid-auto-rows:minmax(96px,1fr)]">
                {dias.map((d, i) => {
                    const lista = itens(d), fora = d.slice(0, 7) !== dia.slice(0, 7), feriado = feriadoEm(d), livre = livres.has(d), escreve = rascunho?.dia === d, cabem = lista.length + (escreve ? 1 : 0) > 2 ? 1 : 2, n = numeroDoDia(d);
                    return (
                        <div
                            key={d}
                            data-solta={`dia:${d}`}
                            onClick={() => onDia(d)}
                            style={{ animationDelay: `${livre ? ordemDosLivres++ * 45 : i * 9}ms` }}
                            className={cn(
                                "flex min-w-0 cursor-pointer flex-col gap-[3px] rounded-[19px] px-1.5 py-[5px] transition-[background-color,box-shadow] duration-200 hover:ring-2 hover:ring-inset hover:ring-[#DDD2C0] dark:hover:ring-[#3d4a60]",
                                livre ? "bg-[#FFE7DB] motion-safe:animate-[agenda-pisca_.7s_both] dark:bg-[#4d3024]" : cn("duration-500 animate-in fade-in zoom-in-95 fill-mode-both motion-reduce:animate-none", fora ? "bg-transparent ring-[1.5px] ring-inset ring-[#E6DDCD] dark:ring-[#2d3347]" : diaDaSemana(d) % 6 === 0 ? "bg-[#EFE8DB] dark:bg-[#1e2536]" : "bg-white dark:bg-[#192131]"),
                                (marcado === d || alvo === d) && "ring-[2.5px] ring-inset ring-[#FF6B2C] hover:ring-[2.5px] hover:ring-[#FF6B2C] dark:ring-[#FF6B2C] dark:hover:ring-[#FF6B2C]", alvo === d && "bg-[#FFE7DB] dark:bg-[#4d3024]",
                            )}
                        >
                            <div className="flex h-[25px] shrink-0 items-center gap-1.5">
                                <button type="button" onClick={(x) => { x.stopPropagation(); onDia(d); }} aria-label={rotuloDoDia(d, lista.length, livre)} aria-current={d === hoje ? "date" : undefined} className={cn("flex h-[25px] min-w-[25px] shrink-0 items-center justify-center rounded-full px-1 text-[14px] font-bold tabular-nums", FOCO, d === hoje ? "bg-[#FF6B2C] text-[#171614]" : (fora || d < hoje) && MUDO)}>{n}</button>
                                {feriado && <span aria-hidden title={feriado} className="truncate text-[12px] font-semibold text-[#B23C0C] dark:text-[#FFB595]">{feriado}</span>}
                            </div>
                            {lista.slice(0, cabem).map((x) => (
                                <Arrastavel key={x.e.id} id={x.e.id} chave={`${x.e.id}|${d}`} parado={x.e.dia < hoje}>
                                    <Pilula item={x} onAbrir={onEvento} apagada={foraDoFiltro(x)} passou={x.e.ate < hoje} nova={novo === x.e.id} />
                                </Arrastavel>
                            ))}
                            {lista.length > cabem && <span aria-hidden className={cn("px-2.5 text-[12.5px] font-bold leading-[18px]", MUDO)}>mais {lista.length - cabem}</span>}
                            {escreve && <span aria-hidden className="flex min-h-[29px] items-center truncate rounded-[12px] px-2.5 text-[13px] font-bold text-[#B23C0C] ring-2 ring-inset ring-[#FF6B2C] dark:text-[#FFB595]"><span className="truncate">{rascunho.titulo || "Novo"}</span></span>}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

/** No celular: número e pontinhos. Os eventos do dia tocado aparecem logo embaixo. */
export function MesCompacto({ dia, hoje, itens, marcado, livres, foraDoFiltro, onDia }: NoCalendario) {
    return (
        <div>
            <Cabecalho curto />
            <div className="grid grid-cols-7 gap-[3px]">
                {diasDoMes(dia).map((d, i) => {
                    const lista = itens(d), fora = d.slice(0, 7) !== dia.slice(0, 7), livre = livres.has(d);
                    return (
                        <button
                            key={d}
                            type="button"
                            onClick={() => onDia(d)}
                            aria-label={rotuloDoDia(d, lista.length, livre)}
                            aria-pressed={marcado === d}
                            aria-current={d === hoje ? "date" : undefined}
                            style={{ animationDelay: `${i * 7}ms` }}
                            className={cn(
                                "flex h-[52px] flex-col items-center justify-center gap-1 rounded-[15px] duration-300 animate-in fade-in fill-mode-both motion-reduce:animate-none", FOCO,
                                livre ? "bg-[#FFE7DB] dark:bg-[#4d3024]" : fora ? "ring-[1.5px] ring-inset ring-[#E6DDCD] dark:ring-[#2d3347]" : diaDaSemana(d) % 6 === 0 ? "bg-[#EFE8DB] dark:bg-[#1e2536]" : "bg-white dark:bg-[#192131]", marcado === d && "ring-[2.5px] ring-inset ring-[#FF6B2C] dark:ring-[#FF6B2C]",
                            )}
                        >
                            <span className={cn("flex h-[25px] min-w-[25px] items-center justify-center rounded-full text-[14px] font-bold tabular-nums", d === hoje ? "bg-[#FF6B2C] text-[#171614]" : feriadoEm(d) ? "text-[#B23C0C] dark:text-[#FFB595]" : (fora || d < hoje) && MUDO)}>{numeroDoDia(d)}</span>
                            <span aria-hidden className="flex h-1.5 gap-[3px]">{lista.slice(0, 4).map((x) => <span key={x.e.id} style={{ backgroundColor: corDoGrupo(x.grupo) ?? undefined }} className={cn("h-1.5 w-1.5 rounded-full", !corDoGrupo(x.grupo) && "bg-[#A89C86] dark:bg-[#64748b]", foraDoFiltro(x) && "opacity-20")} />)}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
