"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { buscarEscolas, type EscolaAchada } from "@/lib/actions/agenda";
import { numeroDoDia } from "@/lib/agenda";
import { MUDO } from "./partes";
import type { Escola } from "./use-agenda";

export const CAMPO = cn("h-[46px] w-full min-w-0 rounded-[16px] border-0 bg-[#EFE8DB] px-3.5 text-[15px] font-semibold text-[#171614] placeholder:font-medium placeholder:text-[#676057] dark:bg-[#1e2536] dark:text-white dark:placeholder:text-[#a3b0c4] [@media(hover:none)]:text-[16px]", FOCO);

/** Procura pelo nome ou telefone. Escolher traz o passeio e os alunos do contrato. */
export function CampoEscola({ escola, opcional, focar, onEscolher }: { escola: Escola | null; opcional?: boolean; focar?: boolean; onEscolher: (e: (Escola & Partial<Pick<EscolaAchada, "contrato">>) | null) => void }) {
    const id = useId(), [termo, setTermo] = useState(""), [achadas, setAchadas] = useState<{ termo: string; escolas: EscolaAchada[] } | "erro" | null>(null), [naVez, setNaVez] = useState(0), vez = useRef(0), campo = useRef<HTMLInputElement>(null);
    const procura = termo.trim();
    useEffect(() => {
        if (procura.length < 2) return;
        const minha = ++vez.current, t = setTimeout(() => void buscarEscolas(procura).then((r) => { if (vez.current === minha) { setAchadas(r.ok ? { termo: procura, escolas: r.escolas } : "erro"); setNaVez(0); } }, () => { if (vez.current === minha) setAchadas("erro"); }), 250);
        return () => clearTimeout(t);
    }, [procura]);
    if (escola) return (
        <div>
            <span className="mb-1.5 ml-1 block text-[13px] font-bold">Escola</span>
            <div className={cn(CAMPO, "flex items-center gap-2 pr-1")}><span className="min-w-0 flex-1 truncate">{escola.nome}</span><button type="button" onClick={() => { onEscolher(null); setTermo(""); setAchadas(null); requestAnimationFrame(() => campo.current?.focus()); }} aria-label={`Trocar a escola, agora ${escola.nome}`} title="Trocar" className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]", FOCO)}><X className="h-4 w-4" /></button></div>
        </div>
    );
    const aberta = procura.length >= 2 && achadas !== null, escolas = aberta && achadas !== "erro" ? achadas.escolas : [];
    const escolher = (e: EscolaAchada) => { onEscolher(e); setAchadas(null); };
    return (
        <div>
            <label htmlFor={id} className="mb-1.5 ml-1 block text-[13px] font-bold">Escola{opcional && <span className={cn("font-medium", MUDO)}> (se tiver)</span>}</label>
            <input
                ref={campo} id={id} value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Nome ou telefone" autoComplete="off" autoFocus={focar} className={CAMPO}
                role="combobox" aria-expanded={aberta} aria-controls={`${id}-lista`} aria-autocomplete="list" aria-activedescendant={escolas[naVez] ? `${id}-${naVez}` : undefined}
                onKeyDown={(e) => {
                    // Enter antes de a busca responder não pode guardar o evento sem a escola, nem escolher a da busca anterior.
                    if (e.key === "Enter" && procura) { e.preventDefault(); if (escolas[naVez] && achadas !== "erro" && achadas?.termo === procura) escolher(escolas[naVez]); }
                    else if (escolas.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); setNaVez((n) => (n + (e.key === "ArrowDown" ? 1 : escolas.length - 1)) % escolas.length); }
                }}
            />
            {aberta && (
                <div id={`${id}-lista`} role="listbox" aria-label="Escolas" className="mt-1.5 rounded-[18px] bg-[#EFE8DB] p-1 dark:bg-[#1e2536]">
                    {achadas === "erro" ? <p role="alert" className="px-3 py-2.5 text-[13px] font-semibold">Não deu para buscar. Tente de novo.</p> : !escolas.length ? <p className={cn("px-3 py-2.5 text-[13px]", MUDO)}>Nenhuma escola com este nome.</p> : escolas.map((e, i) => (
                        <button key={e.id} id={`${id}-${i}`} type="button" role="option" aria-selected={i === naVez} tabIndex={-1} onClick={() => escolher(e)} className={cn("block min-h-11 w-full rounded-[14px] px-3 py-2 text-left transition-colors hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]", i === naVez && "bg-[#E6DDCD] dark:bg-[#2d3347]")}>
                            <span className="block truncate text-[14px] font-bold leading-5">{e.nome}</span>
                            <span className={cn("block truncate text-[13px] leading-[18px]", MUDO)}>{e.contrato ? ["Contrato", e.contrato.destino, e.contrato.alunos && `${e.contrato.alunos} alunos`, e.contrato.dia && `${numeroDoDia(e.contrato.dia)}/${e.contrato.dia.slice(5, 7)}`].filter(Boolean).join(", ") : "Sem contrato"}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
