"use client";

import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { BOTAO_IA, NEUTRO } from "./pedidos";

/** Peças que o histórico e "O que eu sei" dividem. O painel é sempre escuro. */
export const ICONE_IA = cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] text-[#C9C1B3] transition-colors hover:bg-white/15 hover:text-white", FOCO);
export const CAMPO_IA = cn("w-full rounded-[16px] bg-[#26231F] px-3.5 text-[14px] text-white placeholder:text-[#C9C1B3] dark:bg-[#1e2536] [@media(hover:none)]:text-[16px]", FOCO);
export const CARTAO_IA = "rounded-[18px] bg-[#26231F] dark:bg-[#1e2536]";

/** "14h20" hoje, "Ontem", ou o dia. */
export function quandoFoi(iso: string, agora = new Date()): string {
    const d = new Date(iso), dia = diaEmSaoPaulo(d);
    if (dia === diaEmSaoPaulo(agora)) return d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).replace(":", "h");
    if (dia === diaEmSaoPaulo(new Date(agora.getTime() - 86_400_000))) return "ontem";
    return dia.split("-").reverse().slice(0, dia.slice(0, 4) === diaEmSaoPaulo(agora).slice(0, 4) ? 2 : 3).join("/");
}

export function Falhou({ texto, onTentar }: { texto: string; onTentar: () => void }) {
    return (
        <div role="alert" className="m-auto px-6 text-center">
            <AlertCircle aria-hidden className="mx-auto h-6 w-6 text-[#FFB4AC]" />
            <p className="mt-2 text-[14px] font-semibold">{texto}</p>
            <button type="button" onClick={onTentar} className={cn(BOTAO_IA, NEUTRO, "mt-3")}>Tentar de novo</button>
        </div>
    );
}

/** Excluir pede um segundo clique no mesmo lugar, sem abrir janela. O foco cai no Cancelar: Enter por engano não apaga. */
export function Confirma({ pergunta, sim, ocupado, onSim, onNao }: { pergunta: string; sim: string; ocupado?: boolean; onSim: () => void; onNao: () => void }) {
    return (
        <div role="group" aria-label={pergunta} className="rounded-[18px] bg-[#4d2a2c] p-2 pt-3 text-white animate-in fade-in duration-200 motion-reduce:animate-none">
            <p className="px-1.5 text-[13.5px] font-semibold leading-[18px]">{pergunta}</p>
            <div className="mt-2.5 flex justify-end gap-2">
                <button type="button" autoFocus disabled={ocupado} onClick={onNao} className={cn("h-10 rounded-full bg-white/10 px-4 text-[13px] font-bold hover:bg-white/20", FOCO)}>Cancelar</button>
                <button type="button" disabled={ocupado} onClick={onSim} className={cn("h-10 rounded-full bg-white px-4 text-[13px] font-bold text-[#8C1D18] hover:bg-[#FBE3E0] disabled:opacity-55", FOCO)}>{sim}</button>
            </div>
        </div>
    );
}
