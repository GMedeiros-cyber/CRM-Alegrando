"use client";

import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/**
 * Moldura única das janelas do CRM. No celular ocupa a base da tela, ao alcance
 * do polegar; no computador, o centro. Foco preso, Esc e clique fora vêm do
 * Dialog do Radix: as janelas antigas, feitas à mão, não tinham nada disso.
 */
export function Janela({ titulo, texto, onFechar, travada, largura = "sm:max-w-[420px]", rodape, guardas, children }: {
    titulo: string;
    texto?: string;
    onFechar: () => void;
    /** Com algo sendo gravado, fechar perderia o resultado. */
    travada?: boolean;
    largura?: string;
    rodape?: React.ReactNode;
    /** Cliques e Esc que não são "fora": peças do editor que moram no body. */
    guardas?: Pick<React.ComponentProps<typeof DialogContent>, "onPointerDownOutside" | "onInteractOutside" | "onFocusOutside" | "onEscapeKeyDown">;
    children: React.ReactNode;
}) {
    return (
        <Dialog open onOpenChange={(v) => { if (!v && !travada) onFechar(); }}>
            <DialogContent
                showCloseButton={false}
                {...(texto ? {} : { "aria-describedby": undefined })}
                {...guardas}
                className={cn(
                    "flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-[28px] border-[#E6DDCD] bg-[#F6F1E7] p-0 dark:border-[#3d4a60] dark:bg-[#141c2c]",
                    "max-sm:bottom-0 max-sm:top-auto max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0",
                    largura,
                )}
            >
                <div className="flex shrink-0 items-start gap-3 px-5 pb-4 pt-5">
                    <div className="min-w-0 flex-1">
                        <DialogTitle className="font-titulo text-[20px] font-semibold leading-7 tracking-[-0.01em] text-[#171614] dark:text-white">{titulo}</DialogTitle>
                        {texto && <DialogDescription className="mt-0.5 text-[13px] leading-5 text-[#676057] dark:text-[#94a3b8]">{texto}</DialogDescription>}
                    </div>
                    <button type="button" onClick={onFechar} disabled={travada} aria-label="Fechar" className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-white text-[#171614] transition-colors hover:bg-[#EFE8DB] disabled:opacity-40 dark:bg-[#1e2536] dark:text-white dark:hover:bg-[#2d3347]", FOCO)}>
                        <X className="h-[18px] w-[18px]" />
                    </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
                {rodape && <div className="flex shrink-0 gap-2 border-t border-[#E6DDCD] bg-white px-5 py-3.5 dark:border-[#3d4a60] dark:bg-[#1e2536]">{rodape}</div>}
            </DialogContent>
        </Dialog>
    );
}

export const FOCO = "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]";
export const CAMPO = cn("w-full rounded-[14px] border border-transparent bg-white px-3.5 text-[14px] text-[#171614] placeholder:text-[#8F8573] dark:bg-[#1e2536] dark:text-white dark:placeholder:text-[#64748b] [@media(hover:none)]:text-[16px]", FOCO);
const BASE = cn("flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[14px] font-bold transition-colors disabled:cursor-not-allowed", FOCO);
export const BOTAO_PRINCIPAL = cn(BASE, "bg-[#FF6B2C] text-[#171614] hover:bg-[#FF8350] disabled:bg-[#E6DDCD] disabled:text-[#676057] dark:disabled:bg-[#2d3347] dark:disabled:text-[#94a3b8]");
export const BOTAO_ESCURO = cn(BASE, "bg-[#171614] text-white hover:bg-[#2E2B27] disabled:opacity-40 dark:bg-white dark:text-[#171614]");
export const BOTAO_NEUTRO = cn(BASE, "bg-[#EFE8DB] text-[#171614] hover:bg-[#E6DDCD] disabled:opacity-40 dark:bg-[#2d3347] dark:text-white dark:hover:bg-[#3d4a60]");

export function Rotulo({ children, ajuda, htmlFor }: { children: React.ReactNode; ajuda?: string; htmlFor?: string }) {
    return (
        <label htmlFor={htmlFor} className="mb-1.5 block text-[12.5px] font-semibold text-[#171614] dark:text-white">
            {children}
            {ajuda && <span className="ml-1.5 font-normal text-[#676057] dark:text-[#94a3b8]">{ajuda}</span>}
        </label>
    );
}
