"use client";

import { AlertTriangle, CalendarClock } from "lucide-react";
import { cn } from "@/lib/utils";
import { MUDO } from "@/components/agenda/partes";
import { quandoFoi } from "@/components/assistente/partes";
import { FOCO } from "@/components/ui/janela";
import { GRUPOS, quandoSai, type Conversa, type Grupo } from "@/lib/email/correio";
import { Sigla } from "./partes";

const previa = (c: Conversa) => { const m = c.mensagens.at(-1); return `${m?.direcao === "enviado" ? "Você: " : ""}${(m?.devolucao ? "O endereço não recebeu" : (m?.bodyText ?? "")).replace(/\s+/g, " ").trim()}`; };

export function Lista({ conversas, filtro, onFiltro, aberta, subiu, agora, onAbrir }: { conversas: Conversa[]; filtro: Grupo | null; onFiltro: (g: Grupo | null) => void; aberta: string | null; /** Acabou de mudar de lugar. */ subiu: string | null; agora: Date; onAbrir: (id: string) => void }) {
    const visiveis = filtro ? conversas.filter((c) => c.grupo === filtro) : conversas;
    return (
        <>
            <div role="group" aria-label="Mostrar" data-corre className="-mx-3.5 mb-2.5 flex gap-1 overflow-x-auto px-3.5 py-0.5 [scrollbar-width:none] min-[900px]:mx-0 min-[900px]:flex-wrap min-[900px]:overflow-visible min-[900px]:px-0">
                {GRUPOS.map(([g, nome]) => { const n = conversas.filter((c) => c.grupo === g).length, ligado = filtro === g; return <button key={g} type="button" aria-pressed={ligado} onClick={() => onFiltro(ligado ? null : g)} className={cn("flex h-10 shrink-0 items-center gap-2 rounded-full px-3 text-[13.5px] font-bold transition-colors", FOCO, ligado ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "hover:bg-[#EFE8DB] dark:hover:bg-[#1e2536]")}>{nome}<span className={cn("tabular-nums", ligado ? "opacity-65" : MUDO)}>{n}</span></button>; })}
            </div>
            {visiveis.length === 0 ? <p className={cn("mx-auto max-w-[300px] py-16 text-center text-[14px]", MUDO)}><b className="mb-1 block font-titulo text-[20px] font-semibold leading-7 text-[#171614] dark:text-white">{filtro ? "Nada aqui" : "Nenhum e-mail ainda"}</b>{filtro === "responder" ? "Está tudo respondido. Quando uma escola escrever, aparece aqui na hora." : filtro ? "Nenhum e-mail neste filtro." : "Quando você mandar o primeiro, a conversa aparece aqui."}</p> : (
                <ul aria-label="E-mails" className="min-h-0 flex-1 space-y-1.5 min-[900px]:-mr-1 min-[900px]:overflow-y-auto min-[900px]:rounded-[22px] min-[900px]:pr-1 min-[900px]:[scrollbar-width:none]">
                    {visiveis.map((c, i) => {
                        const nova = c.naoLidas.length > 0, sel = aberta === c.id, claro = sel ? "text-[#C9C1B3] dark:text-[#4d463e]" : MUDO;
                        return (
                            <li key={c.id} style={{ animationDelay: `${Math.min(i * 30, 400)}ms` }} className={cn("duration-300 animate-in fade-in slide-in-from-bottom-2 fill-mode-both motion-reduce:animate-none", subiu === c.id && "motion-safe:animate-[tarefa-cai_.5s_both_cubic-bezier(.2,1.2,.4,1)]")}>
                                <button type="button" data-conversa={c.id} aria-current={sel || undefined} onClick={() => onAbrir(c.id)} className={cn("grid w-full grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-[22px] py-[11px] pl-[11px] pr-3.5 text-left transition-[background-color,color,transform] motion-safe:hover:translate-x-[3px]", FOCO, sel ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "bg-white dark:bg-[#192131]")}>
                                    <Sigla nome={c.nome} />
                                    <span className="min-w-0">
                                        <span className={cn("block truncate text-[14.5px] leading-5", nova ? "font-extrabold" : "font-semibold")}>{c.nome}</span>
                                        <span className={cn("block truncate text-[14px] leading-[19px]", nova ? "font-extrabold" : "font-semibold")}>{c.assunto}</span>
                                        <span className={cn("block truncate text-[13px] leading-[18px]", claro)}>{previa(c)}</span>
                                    </span>
                                    <span className={cn("flex flex-col items-end gap-[7px] self-start text-right text-[13px] font-semibold leading-5", claro)}>
                                        <span className="max-w-[92px] truncate first-letter:uppercase">{c.programadoPara ? quandoSai(c.programadoPara, agora).split(",")[0] : quandoFoi(c.em, agora)}</span>
                                        {nova ? <span role="img" aria-label="Não lida" className="size-[11px] rounded-full bg-[#FF6B2C]" /> : c.grupo === "voltou" ? <AlertTriangle aria-label="Não chegou" className={cn("h-[18px] w-[18px]", sel ? "text-[#FF9A6E] dark:text-[#B23C0C]" : "text-[#B23C0C] dark:text-[#FFB595]")} /> : c.grupo === "programado" && <CalendarClock aria-label="Programado" className={cn("h-[18px] w-[18px]", sel ? "text-[#FF9A6E] dark:text-[#B23C0C]" : "text-[#B23C0C] dark:text-[#FFB595]")} />}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </>
    );
}
