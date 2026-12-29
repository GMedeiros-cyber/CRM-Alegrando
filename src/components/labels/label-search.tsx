"use client";

import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Busca das tags: um componente só, usado no filtro da lista de conversas e
 * no picker do lead. São 17 tags em popover de altura fixa, com nomes longos
 * e parecidos ("MAIRIPORÃ - PÚBLICA", "MAIRIPORÃ - PARTICULAR") — rolar e ler
 * era o jeito de achar.
 *
 * Filtragem no cliente (`filtrarLabels`): as tags já estão todas em memória,
 * ir ao servidor para 17 linhas seria viagem perdida.
 *
 * Esc NÃO é tratado aqui: medido, o listener de `document` do popover pai
 * vence de todo jeito, e fechar no Esc é o idioma do app (menu, picker e
 * modal fazem isso). Quem limpa a busca é o X. Quem reabre começa limpo.
 */
export function LabelSearch({ value, onChange, className, autoFocus }: {
    value: string;
    onChange: (v: string) => void;
    className?: string;
    autoFocus?: boolean;
}) {
    return (
        <div className={cn("relative px-2 pb-1.5", className)}>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 -mt-0.5 w-3 h-3 text-[#676057] dark:text-[#94a3b8] pointer-events-none" />
            <input
                type="text"
                value={value}
                autoFocus={autoFocus}
                onChange={(e) => onChange(e.target.value)}
                placeholder="Buscar tag..."
                aria-label="Buscar tag"
                className="w-full pl-7 pr-7 h-10 rounded-xl text-[13px] [@media(hover:none)]:text-[16px] bg-[#F6F1E7] dark:bg-[#0f1829] border border-[#E6DDCD] dark:border-[#4a5568] text-[#191918] dark:text-white placeholder:text-[#676057] dark:placeholder:text-[#94a3b8] focus:ring-[3px] focus:ring-[#6D8BD9] outline-none"
            />
            {value && (
                <button
                    type="button"
                    onClick={() => onChange("")}
                    aria-label="Limpar busca"
                    className="absolute right-2 top-1/2 -translate-y-1/2 -mt-0.5 p-0.5 rounded text-[#676057] dark:text-[#94a3b8] hover:text-[#191918] dark:hover:text-white"
                >
                    <X className="w-3 h-3" />
                </button>
            )}
        </div>
    );
}
