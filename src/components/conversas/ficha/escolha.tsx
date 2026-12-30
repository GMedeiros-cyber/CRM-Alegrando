"use client";

import { ChevronDown } from "lucide-react";
import { Select as Radix } from "radix-ui";
import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";

/** Pílula que abre uma lista curta: etapa do funil e situação do contrato. */
export function Escolha({ valor, opcoes, onEscolher, rotulo, vazio, className }: {
    valor: string;
    opcoes: { valor: string; rotulo: string }[];
    onEscolher: (v: string) => void;
    rotulo: string;
    vazio?: string;
    className?: string;
}) {
    return (
        <Select value={valor} onValueChange={onEscolher}>
            <Radix.Trigger aria-label={rotulo} title={rotulo} className={cn("inline-flex h-8 min-w-0 max-w-full items-center gap-1 rounded-full px-3 text-[12.5px] font-bold transition-colors [@media(hover:none)]:h-10", FOCO, className)}>
                <span className="min-w-0 truncate"><SelectValue placeholder={vazio} /></span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </Radix.Trigger>
            <SelectContent position="popper" className="max-w-[calc(100vw-24px)] rounded-[16px] border-[#E6DDCD] bg-white p-1 dark:border-[#3d4a60] dark:bg-[#1e2536]">
                {opcoes.map((o) => (
                    <SelectItem key={o.valor} value={o.valor} className="min-h-10 rounded-[11px] text-[13.5px] font-medium text-[#171614] focus:bg-[#F6F1E7] focus:text-[#171614] dark:text-white dark:focus:bg-[#2d3347] dark:focus:text-white">
                        {o.rotulo}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}
