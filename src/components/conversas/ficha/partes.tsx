"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";

export type Aviso = { type: "success" | "error"; text: string };

/** Cartão branco da ficha. */
export function Bloco({ titulo, acao, children, className }: { titulo?: string; acao?: React.ReactNode; children?: React.ReactNode; className?: string }) {
    return (
        <section aria-label={titulo} className={cn("rounded-[20px] bg-white p-3.5 dark:bg-[#1e2536]", className)}>
            {(titulo || acao) && (
                <div className="flex min-h-8 items-center justify-between gap-2">
                    <h3 className="min-w-0 font-titulo text-[14px] font-semibold tracking-[-0.01em] text-[#171614] dark:text-white">{titulo}</h3>
                    {acao}
                </div>
            )}
            {children}
        </section>
    );
}

export const TEXTO_MUDO = "text-[12.5px] leading-[18px] text-[#676057] dark:text-[#94a3b8]";
export const CAMPO_FICHA = cn("w-full rounded-[12px] border border-transparent bg-[#F6F1E7] px-3 text-[13px] text-[#171614] placeholder:text-[#676057] dark:bg-[#141c2c] dark:text-white dark:placeholder:text-[#94a3b8] [@media(hover:none)]:text-[16px]", FOCO);
const BASE = cn("inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 [@media(hover:none)]:h-10", FOCO);
export const BOTAO = cn(BASE, "bg-[#EFE8DB] text-[#171614] hover:bg-[#E6DDCD] dark:bg-[#2d3347] dark:text-white dark:hover:bg-[#3d4a60]");
export const BOTAO_FORTE = cn(BASE, "bg-[#171614] text-white hover:bg-[#2E2B27] dark:bg-white dark:text-[#171614] dark:hover:bg-[#cbd5e1]");
export const BOTAO_PERIGO = cn(BASE, "bg-[#FBE3E0] text-[#A3231A] hover:bg-[#F6CFCA] dark:bg-[#4a2323] dark:text-[#FFB4AB] dark:hover:bg-[#5c2b2b]");
export const ICONE = cn("inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-[#676057] transition-colors hover:bg-[#F6F1E7] hover:text-[#171614] disabled:opacity-40 dark:text-[#94a3b8] dark:hover:bg-[#2d3347] dark:hover:text-white [@media(hover:none)]:h-10 [@media(hover:none)]:w-10", FOCO);

/**
 * Linha de dado editável: parece texto, vira campo ao tocar, grava ao sair.
 * O problema (e-mail incompleto) aparece embaixo e não impede de gravar: dado
 * pela metade é melhor do que perdido.
 */
export function Linha({ id, rotulo, valor, onMudar, onSair, vazio = "Adicionar", tipo, modo, problema, acao, travado, maximo }: {
    id?: string;
    rotulo: string;
    valor: string;
    onMudar?: (v: string) => void;
    onSair?: () => void;
    vazio?: string;
    tipo?: "email" | "tel" | "url";
    modo?: "numeric";
    problema?: string | null;
    acao?: React.ReactNode;
    travado?: boolean;
    maximo?: number;
}) {
    const gerado = useId();
    const campo = id ?? gerado;
    return (
        <div className="border-b border-[#EFE8DB] py-1.5 last:border-0 last:pb-0 dark:border-[#2d3347]">
            <label htmlFor={campo} className="block text-[12px] leading-4 text-[#676057] dark:text-[#94a3b8]">{rotulo}</label>
            <div className="flex items-center gap-1">
                <input
                    id={campo}
                    // `text` mesmo no e-mail: o navegador corta espaços e valida por conta própria.
                    type="text"
                    inputMode={modo ?? (tipo === "tel" ? "tel" : tipo === "email" ? "email" : tipo === "url" ? "url" : undefined)}
                    autoComplete="off"
                    spellCheck={tipo ? false : undefined}
                    value={valor}
                    maxLength={maximo}
                    readOnly={travado}
                    onChange={(e) => onMudar?.(e.target.value)}
                    onBlur={onSair}
                    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    placeholder={vazio}
                    aria-invalid={problema ? true : undefined}
                    aria-describedby={problema ? `${campo}-problema` : undefined}
                    className={cn("-mx-1.5 h-8 min-w-0 flex-1 text-ellipsis rounded-[9px] bg-transparent px-1.5 text-[13.5px] font-semibold text-[#171614] transition-colors placeholder:font-medium placeholder:text-[#676057] dark:text-white dark:placeholder:text-[#94a3b8] [@media(hover:none)]:h-10 [@media(hover:none)]:text-[16px]",
                        !travado && "hover:bg-[#F6F1E7] focus:bg-[#F6F1E7] dark:hover:bg-[#141c2c] dark:focus:bg-[#141c2c]", FOCO)}
                />
                {acao}
            </div>
            {problema && <p id={`${campo}-problema`} className="text-[12px] font-medium text-[#B3261E] dark:text-[#FFB4AB]">{problema}</p>}
        </div>
    );
}

/**
 * Pergunta antes do que não tem volta: apaga, ou manda mensagem para o cliente.
 * Entra no lugar do botão, para o segundo toque não cair no mesmo ponto.
 */
export function Confirmar({ pergunta, sim, perigo, onSim, onNao }: { pergunta: React.ReactNode; sim: string; perigo?: boolean; onSim: () => Promise<unknown> | unknown; onNao: () => void }) {
    const [indo, setIndo] = useState(false);
    return (
        <div role="alertdialog" aria-label={sim} className="mt-2.5 rounded-[14px] bg-[#F6F1E7] p-3 dark:bg-[#141c2c]">
            <p className="text-[13px] leading-[18px] text-[#171614] dark:text-white">{pergunta}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
                <button type="button" autoFocus onClick={onNao} disabled={indo} className={BOTAO}>Cancelar</button>
                <button type="button" disabled={indo} className={perigo ? BOTAO_PERIGO : BOTAO_FORTE} onClick={async () => { setIndo(true); try { await onSim(); } finally { setIndo(false); } }}>
                    {indo && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {sim}
                </button>
            </div>
        </div>
    );
}
