"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMidia } from "@/hooks/useMidia";
import { FOCO } from "@/components/ui/janela";
import { CANAL_ATIVO } from "@/lib/canal";

/** Peças dos cartões do Dashboard. */
export const MUDO = "text-[#676057] dark:text-[#a3b0c4]";
export const SEM_REDE = "Confira a internet e tente de novo.";
export const LINHA = cn("flex min-h-14 items-center gap-3 rounded-[18px] px-2.5 py-[7px] text-left transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#141c2c]", FOCO);
export const conversaDe = (telefone: string) => `/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(telefone)}`;
/** Cada dado do cartão: ainda vindo (`null`), falhou ou pronto. */
export type Estado<T> = T | "erro" | null;

const SETA = "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-[background-color,transform,color] duration-200 hover:-rotate-45 motion-reduce:hover:rotate-0";
const TOM = {
    claro: { cartao: "bg-white text-[#171614] dark:bg-[#192131] dark:text-white", seta: "bg-[#EFE8DB] hover:bg-[#FF6B2C] hover:text-[#171614] dark:bg-[#1e2536]" },
    preto: { cartao: "bg-[#171614] text-white dark:bg-[#0c1220]", seta: "bg-[#26231F] hover:bg-[#FF6B2C] hover:text-[#171614] dark:bg-[#1e2536]" },
    laranja: { cartao: "bg-[#FF6B2C] text-[#171614]", seta: "bg-[#171614]/10 hover:bg-[#171614] hover:text-white" },
} as const;

/** `ordem` escalona a entrada: os cartões chegam um depois do outro. */
export function Cartao({ titulo, conta, ir, tom = "claro", ordem, className, children }: { titulo: string; conta?: number; ir?: { rotulo: string; href: string }; tom?: keyof typeof TOM; ordem: number; className?: string; children: ReactNode }) {
    return (
        <section aria-label={titulo} style={{ animationDelay: `${ordem * 55}ms` }} className={cn("flex min-w-0 flex-col rounded-[28px] p-[18px] duration-500 animate-in fade-in slide-in-from-bottom-4 fill-mode-both motion-reduce:animate-none md:p-5", TOM[tom].cartao, className)}>
            <div className="mb-2 flex min-h-9 items-center gap-2.5">
                <h2 className="min-w-0 flex-1 font-titulo text-[16px] font-semibold leading-[22px] tracking-[-0.01em]">{titulo}{conta !== undefined && <span className={cn("ml-1.5 tabular-nums", tom === "claro" ? MUDO : "opacity-70")}>{conta.toLocaleString("pt-BR")}</span>}</h2>
                {ir && <Ir {...ir} tom={tom} />}
            </div>
            {children}
        </section>
    );
}
export const Ir = ({ rotulo, href, tom = "claro" }: { rotulo: string; href: string; tom?: keyof typeof TOM }) => (
    <Link href={href} aria-label={rotulo} title={rotulo} className={cn(SETA, FOCO, TOM[tom].seta, "-my-1 -mr-1.5")}><ArrowRight className="h-[18px] w-[18px]" /></Link>
);

export function Carregando({ linhas = 4, escuro }: { linhas?: number; escuro?: boolean }) {
    return <div role="status" aria-label="Carregando" className="flex flex-1 animate-pulse flex-col gap-2 motion-reduce:animate-none">{Array.from({ length: linhas }, (_, i) => <div key={i} className={cn("h-12 rounded-[16px]", escuro ? "bg-white/10" : "bg-[#EFE8DB] dark:bg-[#1e2536]")} />)}</div>;
}
export function NaoDeu({ texto, onTentar }: { texto: string; onTentar: () => void }) {
    return (
        <div role="alert" className="m-auto py-6 text-center">
            <p className="text-[13.5px] font-semibold">{texto}</p>
            <button type="button" onClick={onTentar} className={cn("mt-3 h-10 rounded-full bg-[#EFE8DB] px-5 text-[13px] font-bold text-[#171614] transition-colors hover:bg-[#E6DDCD] dark:bg-[#2d3347] dark:text-white dark:hover:bg-[#3d4a60]", FOCO)}>Tentar de novo</button>
        </div>
    );
}
export const Vazio = ({ titulo, children }: { titulo: string; children?: ReactNode }) => (
    <div className="m-auto px-3 py-6 text-center"><p className="font-titulo text-[17px] font-semibold leading-6">{titulo}</p>{children && <div className={cn("mt-0.5 text-[13.5px]", MUDO)}>{children}</div>}</div>
);

/** O número sobe até o valor. Quem usa leitor de tela, ou pede menos movimento, recebe só o final. */
export function Conta({ valor, sufixo = "" }: { valor: number; sufixo?: string }) {
    const parado = useMidia("(prefers-reduced-motion: reduce)");
    const [n, setN] = useState(0), daqui = useRef(0);
    useEffect(() => {
        if (parado) return;
        const de = daqui.current, t0 = performance.now();
        let quadro = requestAnimationFrame(function passo(t) {
            const k = Math.min(1, Math.max(0, (t - t0) / 800));
            daqui.current = Math.round(de + (valor - de) * (1 - (1 - k) ** 3));
            setN(daqui.current);
            if (k < 1) quadro = requestAnimationFrame(passo);
        });
        return () => cancelAnimationFrame(quadro);
    }, [valor, parado]);
    return <><span aria-hidden>{(parado ? valor : n).toLocaleString("pt-BR")}{sufixo}</span><span className="sr-only">{valor.toLocaleString("pt-BR")}{sufixo}</span></>;
}
/** `false` no primeiro desenho: as barras nascem do zero e a transição do CSS faz o resto. */
export function useEntrou(): boolean {
    const [entrou, setEntrou] = useState(false);
    useEffect(() => { const q = requestAnimationFrame(() => requestAnimationFrame(() => setEntrou(true))); return () => cancelAnimationFrame(q); }, []);
    return entrou;
}

/**
 * Dica que segue o ponteiro sobre qualquer `[data-dica]`, no formato "valor|do que".
 * Vai para o `body`: dentro do cartão animado, `fixed` deixaria de ser da tela.
 */
export function ComDica({ children, className }: { children: ReactNode; className?: string }) {
    const [dica, setDica] = useState<{ x: number; y: number; valor: string; texto: string } | null>(null);
    return (
        <div
            className={className}
            onPointerMove={(e) => {
                const alvo = (e.target as Element).closest<HTMLElement>("[data-dica]"), [valor, texto] = alvo?.dataset.dica?.split("|") ?? [];
                setDica(alvo ? { x: Math.min(innerWidth - 90, Math.max(90, e.clientX)), y: Math.max(64, e.clientY), valor, texto } : null);
            }}
            onPointerLeave={() => setDica(null)}
        >
            {children}
            {dica && createPortal(
                <div aria-hidden style={{ left: dica.x, top: dica.y }} className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-[calc(100%+12px)] whitespace-nowrap rounded-[12px] bg-[#171614] px-3 py-1.5 text-[13px] text-white shadow-lg shadow-black/25 dark:bg-white dark:text-[#171614]"><b className="block font-titulo text-[16px] font-semibold leading-5">{dica.valor}</b>{dica.texto}</div>,
                document.body,
            )}
        </div>
    );
}
