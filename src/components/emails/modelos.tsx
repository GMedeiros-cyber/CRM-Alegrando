"use client";

import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { MUDO, REDONDO } from "@/components/agenda/partes";
import { FOCO } from "@/components/ui/janela";
import type { Modelo } from "@/lib/actions/correio";
import { contar, type Envio } from "@/lib/email/correio";
import { montarEmail } from "@/lib/email/montar";
import { Papel, plural } from "./partes";

const ENTRA = "duration-300 animate-in fade-in slide-in-from-bottom-2 fill-mode-both motion-reduce:animate-none";
/** Quanto já foi usado e quantos responderam, contado dos envios de verdade. */
function uso(m: Modelo, envios: Envio[]): string {
    const dele = envios.filter((e) => e.modeloId === m.id), foram = dele.reduce((n, e) => n + contar(e.pontos, "respondeu") + contar(e.pontos, "chegou"), 0), sim = dele.reduce((n, e) => n + contar(e.pontos, "respondeu"), 0);
    if (!dele.length) return "Ainda não foi usado";
    return `Usado ${plural(dele.length, "vez", "vezes")}${foram ? `, ${sim} de ${foram} ${sim === 1 ? "respondeu" : "responderam"}` : ""}`;
}
export function Modelos({ modelos, envios, onUsar, onNovo, onTirar }: { modelos: Modelo[]; envios: Envio[]; onUsar: (m: Modelo) => void; onNovo: () => void; onTirar: (m: Modelo) => void }) {
    return (
        <ul aria-label="Modelos" className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] gap-3">
            {modelos.map((m, i) => (
                <li key={m.id} style={{ animationDelay: `${Math.min(i * 45, 400)}ms` }} className={cn("group/mo relative rounded-[26px] bg-white p-2.5 pb-3.5 transition-[transform,box-shadow] duration-300 motion-safe:hover:-translate-y-1 hover:shadow-[0_16px_34px_rgba(23,22,20,0.12)] dark:bg-[#192131]", ENTRA)}>
                    <div aria-hidden className="relative h-[210px] overflow-hidden rounded-[19px] bg-[#EFE8DB] dark:bg-[#1e2536]"><div className="absolute left-1/2 top-3.5 w-[440px] origin-top -translate-x-1/2 scale-[0.46] transition-transform duration-500 motion-safe:group-hover/mo:-translate-y-12"><Papel mudo titulo="" html={montarEmail(m.conteudo, { nome: "Colégio Exemplo", base: "", sair: "#" })} /></div></div>
                    <h2 className="mx-2 mt-3 break-words pr-10 font-titulo text-[16px] font-semibold leading-[22px]">{m.nome}</h2>
                    <p className={cn("mx-2 pr-10 text-[13.5px] leading-5", MUDO)}>{uso(m, envios)}</p>
                    <button type="button" onClick={() => onUsar(m)} aria-label={`Usar o modelo ${m.nome}`} className={cn("absolute inset-0 rounded-[26px]", FOCO)} />
                    <button type="button" onClick={() => onTirar(m)} aria-label={`Excluir o modelo ${m.nome}`} title="Excluir" className={cn(REDONDO, "absolute bottom-3 right-3 bg-transparent dark:bg-transparent")}><Trash2 className="h-4 w-4" /></button>
                </li>
            ))}
            <li className={cn("min-h-[270px]", ENTRA)}><button type="button" onClick={onNovo} className={cn("grid h-full min-h-[270px] w-full place-content-center justify-items-center gap-2.5 rounded-[26px] text-[14px] font-bold ring-2 ring-inset ring-[#E6DDCD] transition-colors hover:bg-white/60 dark:ring-[#2d3347] dark:hover:bg-[#192131]", FOCO)}><span className="grid size-[54px] place-items-center rounded-full bg-[#FF6B2C] text-[#171614]"><Plus className="h-6 w-6" /></span>Novo modelo</button></li>
        </ul>
    );
}
