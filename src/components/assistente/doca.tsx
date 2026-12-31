"use client";

import { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";

/** A barra que chama o assistente. No celular vira um botão só. */
export function Doca({ onAbrir, onOrganizar }: { onAbrir: () => void; onOrganizar: () => void }) {
    return (
        <div className="absolute bottom-3 right-3 z-30 flex gap-2 rounded-[30px] bg-[#171614] text-white shadow-[0_16px_46px_rgba(23,22,20,0.3)] animate-in fade-in slide-in-from-bottom-4 duration-300 motion-reduce:animate-none dark:bg-[#0c1220] dark:ring-1 dark:ring-[#3d4a60] md:bottom-5 md:left-1/2 md:right-auto md:-translate-x-1/2 md:p-2">
            <button type="button" onClick={onAbrir} aria-label="Perguntar ao assistente" aria-keyshortcuts="Control+K" className={cn("flex h-14 items-center gap-2.5 rounded-full px-5 text-[14px] font-bold transition-colors hover:bg-[#26231F] dark:hover:bg-[#1e2536] md:h-12 md:pl-4 md:pr-2 md:font-medium md:text-[#C9C1B3] lg:w-[360px]", FOCO)}>
                <Sparkles aria-hidden className="h-[18px] w-[18px] shrink-0 text-[#FF6B2C]" />
                <span className="md:hidden">Perguntar</span>
                <span className="hidden flex-1 truncate text-left md:block">Pergunte sobre o quadro ou um lead</span>
                <kbd className="hidden rounded-[8px] bg-white/10 px-2 py-1 font-sans text-[12px] font-bold text-white lg:block">Ctrl K</kbd>
            </button>
            <button type="button" onClick={onOrganizar} className={cn("hidden h-12 shrink-0 items-center rounded-full bg-[#FF6B2C] px-5 text-[13.5px] font-bold text-[#171614] transition-colors hover:bg-[#FF8350] md:flex", FOCO)}>Organizar quadro</button>
        </div>
    );
}

const CHAVE = "crm_ia_balao";
/**
 * Convite de uma vez por dia. A conta é a mesma dos alertas do quadro: não
 * chama a IA, então não gasta nada até a pessoa clicar.
 */
export function Balao({ quantos, onVer }: { quantos: number; onVer: () => void }) {
    const [aberto, setAberto] = useState(false);
    const vale = quantos >= 3;
    useEffect(() => {
        if (!vale) return;
        let visto: string | null = null;
        try { visto = localStorage.getItem(CHAVE); } catch { return; }
        if (visto === diaEmSaoPaulo(new Date())) return;
        const t = setTimeout(() => setAberto(true), 4000);
        return () => clearTimeout(t);
    }, [vale]);
    function fechar() {
        setAberto(false);
        try { localStorage.setItem(CHAVE, diaEmSaoPaulo(new Date())); } catch { /* sem armazenamento, aparece de novo amanhã ou depois */ }
    }
    if (!aberto || !vale) return null;
    return (
        <div role="status" className="absolute bottom-5 right-5 z-30 hidden w-[286px] rounded-[22px] bg-white p-3.5 text-[#171614] shadow-[0_18px_50px_rgba(23,22,20,0.2)] animate-in fade-in zoom-in-90 slide-in-from-bottom-4 duration-300 motion-reduce:animate-none dark:bg-[#1e2536] dark:text-white dark:ring-1 dark:ring-[#3d4a60] min-[1360px]:block">
            <div className="flex items-start gap-2">
                <Sparkles aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#FF6B2C]" />
                <p className="min-w-0 flex-1 font-titulo text-[14.5px] font-semibold leading-[20px]">{quantos} leads pedem atenção</p>
                <button type="button" onClick={fechar} aria-label="Fechar o convite" className={cn("-mr-1.5 -mt-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] text-[#676057] hover:bg-[#EFE8DB] dark:text-[#a3b0c4] dark:hover:bg-[#2d3347] [@media(hover:none)]:h-10 [@media(hover:none)]:w-10", FOCO)}><X className="h-4 w-4" /></button>
            </div>
            <p className="mb-3 mt-1 text-[13px] leading-[18px] text-[#676057] dark:text-[#a3b0c4]">Leio as conversas e mostro quem já pode mudar de etapa. Você confere antes.</p>
            <button type="button" onClick={() => { fechar(); onVer(); }} className={cn("h-10 w-full rounded-full bg-[#FF6B2C] text-[13.5px] font-bold text-[#171614] transition-colors hover:bg-[#FF8350]", FOCO)}>Ver sugestões</button>
        </div>
    );
}
