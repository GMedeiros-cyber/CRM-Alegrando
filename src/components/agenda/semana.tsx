"use client";

import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { DIAS_CURTOS, diaDaSemana, feriadoEm, horario, lugares, numeroDoDia, semanaDe } from "@/lib/agenda";
import { Arrastavel, MUDO, Pilula } from "./partes";
import { rotuloDoDia, type NoCalendario } from "./mes";

/** A semana por hora. Evento de dia inteiro, ou de mais de um dia, fica na faixa de cima. */
export function Semana({ dia, hoje, minuto, itens, marcado, alvo, livres, foraDoFiltro, novo, rascunho, onDia, onEvento }: NoCalendario & { /** Agora, em minutos. */ minuto: number }) {
    const dias = semanaDe(dia), porDia = dias.map((d) => itens(d)), comHora = porDia.map((l) => l.filter((x) => x.e.sai !== null && x.e.dia === x.e.ate)), emCima = porDia.map((l) => l.filter((x) => x.e.sai === null || x.e.dia !== x.e.ate));
    // Das 6h às 20h, e mais se algum evento sair disso.
    const todos = comHora.flat(), de = Math.min(6, ...todos.map((x) => Math.floor(x.e.sai! / 60))), ate = Math.max(20, ...todos.map((x) => Math.ceil(x.e.volta! / 60))), horas = ate - de;
    const y = (min: number) => `calc(${(min / 60 - de).toFixed(3)} * var(--h))`, faixa = emCima.some((l) => l.length) || dias.some((d) => d === rascunho?.dia);
    return (
        <div style={{ "--h": `max(34px, calc((100dvh - ${faixa ? 330 : 290}px) / ${horas}))` } as React.CSSProperties} className="@container rounded-[26px] bg-white pb-3.5 pl-2 pr-3 pt-3 duration-500 animate-in fade-in fill-mode-both motion-reduce:animate-none dark:bg-[#192131]">
            <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] gap-x-1.5">
                <span />
                {dias.map((d, i) => (
                    <button key={d} type="button" onClick={() => onDia(d)} aria-label={rotuloDoDia(d, porDia[i].length, livres.has(d))} aria-current={d === hoje ? "date" : undefined} className={cn("mb-2 flex min-w-0 flex-col items-center rounded-[16px] pb-1.5 pt-1 text-[12.5px] font-bold transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#141c2c]", MUDO, FOCO, livres.has(d) && "bg-[#FFE7DB] dark:bg-[#4d3024]", marcado === d && "ring-[2.5px] ring-inset ring-[#FF6B2C]")}>
                        {DIAS_CURTOS[diaDaSemana(d)]}
                        <span className={cn("flex h-9 min-w-9 items-center justify-center rounded-full font-titulo text-[20px] font-semibold tabular-nums", d === hoje ? "bg-[#FF6B2C] text-[#171614]" : "text-[#171614] dark:text-white")}>{numeroDoDia(d)}</span>
                        {feriadoEm(d) && <span className="max-w-full truncate px-1 text-[12px] text-[#B23C0C] dark:text-[#FFB595]">{feriadoEm(d)}</span>}
                    </button>
                ))}
                {faixa && <><span className={cn("self-center pr-1 text-right text-[12px] font-semibold leading-[14px]", MUDO)}>dia todo</span>{dias.map((d, i) => (
                    <div key={d} data-solta={`dia:${d}`} className={cn("mb-2 min-h-[33px] min-w-0 space-y-1 rounded-[14px] bg-[#F6F1E7] p-0.5 dark:bg-[#141c2c]", alvo === d && "ring-2 ring-[#FF6B2C]")}>
                        {emCima[i].map((x) => <Arrastavel key={x.e.id} id={x.e.id} chave={`${x.e.id}|${d}`} parado={x.e.dia < hoje}><Pilula item={x} onAbrir={onEvento} apagada={foraDoFiltro(x)} passou={x.e.ate < hoje} nova={novo === x.e.id} /></Arrastavel>)}
                        {rascunho?.dia === d && <span aria-hidden className="flex min-h-[29px] items-center rounded-[12px] px-2.5 text-[13px] font-bold text-[#B23C0C] ring-2 ring-inset ring-[#FF6B2C] dark:text-[#FFB595]"><span className="truncate">{rascunho.titulo || "Novo"}</span></span>}
                    </div>
                ))}</>}
                <div aria-hidden style={{ height: `calc(${horas} * var(--h))` }} className="relative">{Array.from({ length: horas - 1 }, (_, i) => <span key={i} style={{ top: y((de + i + 1) * 60) }} className={cn("absolute right-1 -translate-y-1/2 text-[12px] font-semibold", MUDO)}>{de + i + 1}h</span>)}</div>
                {dias.map((d, i) => {
                    const onde = lugares(comHora[i].map((x) => x.e));
                    return (
                        <div key={d} data-solta={`dia:${d}`} onClick={() => onDia(d)} style={{ height: `calc(${horas} * var(--h))` }} className={cn("relative min-w-0 cursor-pointer rounded-[4px] transition-colors [background-image:repeating-linear-gradient(to_bottom,#E6DDCD_0_1px,transparent_1px_var(--h))] hover:bg-[#F6F1E7]/60 dark:[background-image:repeating-linear-gradient(to_bottom,#2d3347_0_1px,transparent_1px_var(--h))] dark:hover:bg-[#141c2c]/60", alvo === d && "bg-[#FFE7DB] dark:bg-[#4d3024]")}>
                            {d === hoje && minuto >= de * 60 && minuto <= ate * 60 && <span aria-hidden style={{ top: y(minuto) }} className="absolute inset-x-0 z-[2] h-0.5 bg-[#FF6B2C] before:absolute before:-left-1 before:-top-1 before:h-2.5 before:w-2.5 before:rounded-full before:bg-[#FF6B2C]" />}
                            {comHora[i].map((x) => {
                                const l = onde.get(x.e.id)!, dura = Math.max(45, x.e.volta! - x.e.sai!), estreito = l.de > 1, emPe = dura > 90;
                                return (
                                    <Arrastavel key={x.e.id} id={x.e.id} chave={`${x.e.id}|${d}`} parado={x.e.dia < hoje} className="absolute @container/vaga pr-[3px]" style={{ top: y(x.e.sai!), height: `calc(${(dura / 60).toFixed(3)} * var(--h) - 3px)`, left: `${(l.coluna / l.de) * 100}%`, width: `${100 / l.de}%` }}>
                                        <Pilula item={x} onAbrir={onEvento} apagada={foraDoFiltro(x)} passou={x.e.ate < hoje} nova={novo === x.e.id} className={cn("h-full flex-col items-start justify-start gap-0 rounded-[16px]", emPe ? "pt-2" : "pt-1", estreito && "px-2 text-[12px]", emPe && "@max-[76px]/vaga:items-center @max-[76px]/vaga:rounded-[12px] @max-[76px]/vaga:px-0")}>
                                            {/* Sem largura para uma palavra inteira, o texto vai em pé: quebrado letra a letra ninguém lê. */}
                                            {emPe && <span className="hidden min-h-0 flex-1 truncate leading-[17px] [writing-mode:vertical-rl] @max-[76px]/vaga:block">{x.e.titulo}<span className="font-semibold">, {horario(x.e)}</span></span>}
                                            <span className={cn("w-full leading-[17px]", emPe ? "[overflow-wrap:anywhere] @max-[76px]/vaga:hidden" : "truncate")}>{x.e.titulo}</span>
                                            {emPe && <span className="w-full text-[12px] font-semibold leading-4 @max-[76px]/vaga:hidden">{horario(x.e)}</span>}
                                            {emPe && !estreito && x.e.alunos && <span className="w-full text-[12px] font-semibold leading-4 @max-[76px]/vaga:hidden">{x.e.alunos} alunos</span>}
                                        </Pilula>
                                    </Arrastavel>
                                );
                            })}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
