"use client";

import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { faltam, horario, maiuscula, mesDe, nomeDoEvento } from "@/lib/agenda";
import { BlocoDoDia, CARTAO, MUDO, rotuloDo, Trilha, type EventoNaTela } from "./partes";

/** Um evento por linha, com o que falta à vista. `porMes` separa com o nome do mês. */
export function Lista({ itens, hoje, porMes, vazio, onEvento }: { itens: EventoNaTela[]; hoje: string; porMes?: boolean; vazio: string; onEvento: (id: string) => void }) {
    if (!itens.length) return <div className={cn(CARTAO, "py-10 text-center")}><p className="font-titulo text-[18px] font-semibold">Nada por aqui</p><p className={cn("mt-0.5 text-[14px]", MUDO)}>{vazio}</p></div>;
    const grupos = new Map<string, EventoNaTela[]>();
    for (const i of itens) { const m = porMes ? i.e.dia.slice(0, 7) : ""; grupos.set(m, [...(grupos.get(m) ?? []), i]); }
    let n = 0;
    return (
        <div className="@container space-y-4">
            {[...grupos].map(([mes, lista]) => (
                <section key={mes} aria-label={mes ? `${maiuscula(mesDe(`${mes}-01`))} de ${mes.slice(0, 4)}` : "Eventos"}>
                    {mes && <h2 className="mb-2 ml-1 font-titulo text-[17px] font-semibold leading-6">{maiuscula(mesDe(`${mes}-01`))}{mes.slice(0, 4) !== hoje.slice(0, 4) && <span className={cn("ml-1.5", MUDO)}>{mes.slice(0, 4)}</span>}</h2>}
                    <ul className="space-y-1.5">
                        {lista.map((x) => {
                            const { e, pe } = x;
                            return (
                                <li key={e.id} style={{ animationDelay: `${Math.min(n++, 14) * 30}ms` }} className="duration-500 animate-in fade-in slide-in-from-bottom-2 fill-mode-both motion-reduce:animate-none">
                                    <button type="button" onClick={() => onEvento(e.id)} aria-label={rotuloDo(x)} className={cn("grid w-full grid-cols-[58px_minmax(0,1fr)] items-center gap-3.5 rounded-[22px] bg-white p-2.5 pr-4 text-left transition-[transform,box-shadow] hover:translate-x-1 hover:shadow-[0_6px_18px_rgba(23,22,20,0.07)] motion-reduce:hover:translate-x-0 dark:bg-[#192131] @min-[620px]:grid-cols-[58px_minmax(0,1.2fr)_minmax(0,1fr)] @min-[780px]:grid-cols-[58px_minmax(0,1.2fr)_minmax(0,1fr)_84px]", FOCO)}>
                                        <BlocoDoDia item={x} grande />
                                        <span className="min-w-0"><span className="block truncate text-[15px] font-bold leading-[22px]">{e.titulo}</span><span className={cn("block truncate text-[14px]", MUDO)}>{e.tipo === "compromisso" ? (nomeDoEvento(e) ?? "Compromisso") : [nomeDoEvento(e) ?? "Sem escola ligada", e.alunos && `${e.alunos} alunos`].filter(Boolean).join(", ")}</span></span>
                                        <span className="hidden min-w-0 @min-[620px]:block">{pe ? <><Trilha pe={pe} className="mb-1.5" /><span className="block truncate text-[13px] font-semibold">{pe.texto}</span></> : <span className={cn("text-[13px] font-semibold", MUDO)}>{horario(e)}</span>}</span>
                                        <span className={cn("hidden text-right text-[13px] font-bold @min-[780px]:block", MUDO)}>{faltam(e.dia, hoje)}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}
        </div>
    );
}
