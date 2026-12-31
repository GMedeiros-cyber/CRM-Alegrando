"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";

export type AvisoDaTela = { tipo: "certo" | "erro"; texto: string; desfazer?: () => void };

/** O que acabou de acontecer, no alto da tela, com Desfazer. A região fica sempre montada: só assim o leitor de tela lê o aviso novo. */
export function Aviso({ aviso, className = "z-[70]" }: { aviso: AvisoDaTela | null; className?: string }) {
    return (
        <div role="status" className={cn("pointer-events-none fixed inset-x-4 top-4 flex justify-center", className)}>
            {aviso && (
                <div className="pointer-events-auto flex max-w-lg items-center gap-2.5 rounded-[24px] bg-[#171614] py-2 pl-4 pr-2 text-[13.5px] font-semibold text-white shadow-xl shadow-black/20 animate-in fade-in slide-in-from-top-3 motion-reduce:animate-none dark:bg-white dark:text-[#171614]">
                    {aviso.tipo === "certo" ? <CheckCircle2 className="h-[18px] w-[18px] shrink-0 text-[#7BD1A0] dark:text-[#2F7D55]" /> : <AlertCircle className="h-[18px] w-[18px] shrink-0 text-[#FF9A6E] dark:text-[#B3261E]" />}
                    <span className="min-w-0 py-1.5 pr-2">{aviso.texto}</span>
                    {aviso.desfazer && <button type="button" onClick={aviso.desfazer} className={cn("h-9 shrink-0 rounded-full bg-white px-4 text-[13px] font-bold text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#171614] dark:text-white dark:hover:bg-[#2E2B27] [@media(hover:none)]:h-10", FOCO)}>Desfazer</button>}
                </div>
            )}
        </div>
    );
}
