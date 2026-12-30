"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Checkbox com a cor da marca em todos os estados.
 *
 * O `<input type="checkbox">` nativo só aceita `accent-color`, que tinge
 * apenas o preenchimento quando marcado — a borda do estado desmarcado e o
 * anel de foco continuam sendo os do navegador (azul no Chrome, e ainda mais
 * evidente com `color-scheme: dark`). Por isso aqui o input recebe
 * `appearance-none` e a caixa é desenhada por nós.
 *
 * Continua sendo um input nativo: mantém semântica, teclado, `disabled` e
 * participação em formulário.
 */
export function Checkbox({
    className,
    ...props
}: React.ComponentProps<"input">) {
    return (
        <span className={cn("relative inline-flex shrink-0", className)}>
            <input
                type="checkbox"
                className={cn(
                    "peer h-5 w-5 cursor-pointer appearance-none rounded-[7px] border-2 transition-colors",
                    "border-[#C9BFAD] bg-white dark:border-[#64748b] dark:bg-[#1e2536]",
                    "checked:border-[#171614] checked:bg-[#171614] dark:checked:border-white dark:checked:bg-white",
                    "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]",
                    "disabled:cursor-not-allowed disabled:opacity-40",
                )}
                {...props}
            />
            <Check
                className="pointer-events-none absolute inset-0 m-auto h-3.5 w-3.5 text-white opacity-0 dark:text-[#171614] peer-checked:opacity-100"
                strokeWidth={3.5}
                aria-hidden
            />
        </span>
    );
}
