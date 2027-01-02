"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { PRETO, TITULO } from "@/components/agenda/partes";
import { FOCO } from "@/components/ui/janela";

export type Parada = { id: string; nome: string; quando: string; ligada: boolean; comErro: boolean };

const Onibus = () => (
    <svg viewBox="0 0 92 46" aria-hidden className="block w-full overflow-visible">
        <g className="group-data-[anda]/rua:motion-safe:animate-[bus-treme_.22s_infinite_alternate]">
            <rect x="2" y="4" width="86" height="33" rx="9" fill="#FF6B2C" /><path d="M2 24h86v6H2z" fill="#FFCDB3" />
            {[9, 27, 45].map((x) => <rect key={x} x={x} y="10" width="14" height="11" rx="3" fill="#F6F1E7" />)}<path d="M64 10h15q5 0 5 5v9H64z" fill="#F6F1E7" />
            {([[16, "#8FA8EE"], [34, "#E9C46A"], [52, "#9AD4B4"]] as const).map(([x, c]) => <circle key={x} cx={x} cy="16" r="3.4" fill={c} />)}
        </g>
        {[22, 69].map((x) => <g key={x} className="origin-center [transform-box:fill-box] group-data-[anda]/rua:motion-safe:animate-[bus-roda_.5s_linear_infinite]"><circle cx={x} cy="38" r="7" fill="#171614" stroke="#F6F1E7" strokeWidth="2.5" /><path d={`M${x} 34v8`} stroke="#F6F1E7" strokeWidth="2" /></g>)}
    </svg>
);

/** A rua do passeio. Cada parada é uma mensagem, e o ônibus vai até a que está aberta. No celular ela desce. */
export function Estrada({ paradas, aberta, onAbrir }: { paradas: Parada[]; aberta: string; onAbrir: (id: string) => void }) {
    const [anda, setAnda] = useState(false), rua = useRef<HTMLDivElement>(null), relogio = useRef<ReturnType<typeof setTimeout>>(undefined), k = paradas.findIndex((p) => p.id === aberta);
    useEffect(() => () => clearTimeout(relogio.current), []);
    // Na rua que desce, a altura de cada parada depende do texto: mede em vez de adivinhar.
    useEffect(() => {
        const r = rua.current;
        if (!r) return;
        const medir = () => { const b = r.querySelector<HTMLElement>(`[data-parada="${aberta}"]`); if (b) r.style.setProperty("--y", `${b.offsetTop + b.offsetHeight / 2 - 15}px`); }, olho = new ResizeObserver(medir);
        olho.observe(r);
        medir();
        return () => olho.disconnect();
    }, [aberta, paradas]);
    function ir(id: string) {
        if (id === aberta) return;
        setAnda(true);
        clearTimeout(relogio.current);
        relogio.current = setTimeout(() => setAnda(false), 950);
        onAbrir(id);
    }
    return (
        <section aria-label="Depois do passeio" className={cn(PRETO, "mb-3.5 overflow-hidden @min-[760px]:px-[22px] @min-[760px]:pt-5")}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3"><h2 className={TITULO}>Depois do passeio</h2><p className="text-[13.5px] leading-5 text-[#C9C0B2]">Cada parada é uma mensagem que o CRM manda no WhatsApp.</p></div>
            <div
                ref={rua} data-anda={anda || undefined}
                className={cn(
                    "group/rua relative mt-4 grid gap-0.5 pl-[34px] @min-[760px]:mt-[58px] @min-[760px]:grid-cols-5 @min-[760px]:items-start @min-[760px]:gap-0 @min-[760px]:pl-0",
                    "before:absolute before:inset-y-0 before:left-0 before:w-[30px] before:rounded-[15px] before:bg-[#2A2723] @min-[760px]:before:inset-x-0 @min-[760px]:before:bottom-auto @min-[760px]:before:top-[-3px] @min-[760px]:before:h-[30px] @min-[760px]:before:w-auto dark:before:bg-[#1e2536]",
                    "after:absolute after:bottom-3 after:left-[13px] after:top-3 after:w-1 after:bg-[repeating-linear-gradient(#F6F1E7_0_16px,transparent_16px_34px)] after:opacity-50 @min-[760px]:after:inset-x-3.5 @min-[760px]:after:bottom-auto @min-[760px]:after:top-2.5 @min-[760px]:after:h-1 @min-[760px]:after:w-auto @min-[760px]:after:bg-[repeating-linear-gradient(90deg,#F6F1E7_0_16px,transparent_16px_34px)]",
                    anda && "motion-safe:after:animate-[rua-desce_1.4s_linear_infinite] @min-[760px]:motion-safe:after:animate-[rua-anda_1.4s_linear_infinite]",
                )}
            >
                <span aria-hidden style={{ "--x": `${(k + 1) * 20 + 10}%` } as React.CSSProperties} className="pointer-events-none absolute left-[15px] top-[var(--y,20px)] z-[2] -ml-[26px] w-[52px] transition-[left,top] duration-900 ease-[cubic-bezier(.45,.05,.25,1)] motion-reduce:transition-none @min-[760px]:left-[var(--x)] @min-[760px]:top-[-42px] @min-[760px]:-ml-[46px] @min-[760px]:w-[92px]"><Onibus /></span>
                <div className={cn(LUGAR, "hidden text-[#C9C0B2] before:bg-[#F6F1E7] @min-[760px]:block")}><b className="block font-titulo text-[15px] font-semibold leading-5">Dia do passeio</b><span className="block text-[13px] leading-[18px]">Tudo começa aqui</span></div>
                {paradas.map((p) => (
                    <button
                        key={p.id} type="button" data-parada={p.id} aria-pressed={p.id === aberta} onClick={() => ir(p.id)}
                        className={cn(LUGAR, FOCO, "grid min-h-[58px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 transition-colors hover:bg-white/5 @min-[760px]:block", p.id === aberta ? "before:bg-[#FF6B2C]" : p.ligada ? "before:bg-[#F6F1E7]" : "before:bg-[#2A2723] before:shadow-[inset_0_0_0_2.5px_#8A8174,0_0_0_5px_#2A2723] dark:before:bg-[#1e2536]")}
                    >
                        <b className={cn("block font-titulo text-[15px] font-semibold leading-5 tracking-[-0.01em]", p.id === aberta && "text-[#FF8350]")}>{p.nome}</b>
                        <span className={cn("block text-[13px] leading-[18px] text-[#C9C0B2]", p.comErro && "col-start-1")}>{p.quando}</span>
                        {p.comErro && <span className="inline-block rounded-[10px] bg-[#FF6B2C] px-[9px] py-0.5 text-[12.5px] font-bold text-[#171614] col-start-2 row-span-2 row-start-1 @min-[760px]:mt-[5px]">Com erro</span>}
                    </button>
                ))}
            </div>
        </section>
    );
}
/** Uma parada: a bolinha na rua e o nome ao lado ou embaixo. */
const LUGAR = "relative min-w-0 rounded-[18px] py-[9px] pl-[22px] pr-3 text-left before:absolute before:left-[-26px] before:top-1/2 before:z-[1] before:-mt-[7px] before:size-3.5 before:rounded-full before:shadow-[0_0_0_5px_#2A2723] before:transition-colors before:duration-300 @min-[760px]:px-1.5 @min-[760px]:pb-1 @min-[760px]:pt-[38px] @min-[760px]:text-center @min-[760px]:before:left-1/2 @min-[760px]:before:top-[5px] @min-[760px]:before:-ml-[7px] @min-[760px]:before:mt-0 dark:before:shadow-[0_0_0_5px_#1e2536]";
