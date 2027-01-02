"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Plus, Search, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MUDO } from "@/components/agenda/partes";
import { PergunteAqui } from "@/components/assistente/pergunte";
import type { Sugestao } from "@/components/assistente/sugestoes";
import { LARANJA } from "@/components/emails/partes";
import { Aviso, type AvisoDaTela } from "@/components/ui/aviso";
import { FOCO } from "@/components/ui/janela";

/** A moldura de Modelos e de Configurações: título, abas, pergunta ao assistente e o aviso com Desfazer. */
export function Moldura<V extends string>({ titulo, vistas, vista, onVista, vivas, botao, aviso, children }: { titulo: string; vistas: readonly (readonly [V, string])[]; vista: V; onVista: (v: V) => void; vivas?: Sugestao[]; botao?: { texto: string; onClick: () => void }; aviso: AvisoDaTela | null; children: ReactNode }) {
    return (
        <div data-tela-cheia className="min-h-[calc(100dvh-var(--menu-baixo))] overflow-x-clip bg-[#F6F1E7] text-[#171614] dark:bg-[#141c2c] dark:text-white">
            <Aviso aviso={aviso} />
            <div className="@container mx-auto flex max-w-[1640px] flex-col px-3.5 pb-6 pt-4 md:pl-1 md:pr-5">
                <header className="mb-3 flex flex-wrap items-center gap-2.5">
                    <h1 className="mr-auto font-titulo text-[26px] font-semibold leading-[34px] tracking-[-0.03em] max-md:flex max-md:min-h-[46px] max-md:flex-1 max-md:items-center min-[880px]:text-[30px] min-[880px]:leading-[38px]">{titulo}</h1>
                    <div role="group" aria-label="Ver" className="flex gap-[3px] rounded-[16px] bg-[#EFE8DB] p-[3px] max-md:order-last max-md:w-full dark:bg-[#192131]">
                        {vistas.map(([v, nome]) => <button key={v} type="button" aria-pressed={vista === v} onClick={() => onVista(v)} className={cn("h-10 rounded-[13px] px-3.5 text-[13.5px] font-bold whitespace-nowrap transition-colors max-md:flex-1 max-md:px-1 max-md:text-[13px] max-md:tracking-[-0.01em]", FOCO, vista === v ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]")}>{nome}</button>)}
                    </div>
                    <PergunteAqui vivas={vivas} className="hidden min-w-11 max-w-[300px] grow basis-0 md:block" />
                    {botao && <button type="button" onClick={botao.onClick} aria-label={botao.texto} className={cn("flex h-[46px] shrink-0 items-center gap-2.5 rounded-full bg-[#171614] text-[14px] font-bold text-white transition-colors hover:bg-[#2E2B27] max-[899px]:w-[46px] max-[899px]:justify-center min-[900px]:px-[18px] dark:bg-white dark:text-[#171614] dark:hover:bg-[#EFE8DB]", FOCO)}><Plus aria-hidden className="h-5 w-5" /><span className="max-[899px]:hidden">{botao.texto}</span></button>}
                </header>
                {children}
            </div>
        </div>
    );
}

export const Falhou = ({ texto, onDeNovo }: { texto: string; onDeNovo: () => void }) => (
    <div role="alert" className="mx-auto max-w-sm px-6 py-24 text-center"><p className="font-titulo text-[18px] font-semibold">{texto}</p><p className={cn("mt-1 text-[14px]", MUDO)}>Nada foi perdido. Confira a internet e tente de novo.</p><button type="button" onClick={onDeNovo} className={cn(LARANJA, "mx-auto mt-4")}>Tentar de novo</button></div>
);
export const Esqueleto = ({ rotulo, altos }: { rotulo: string; altos: string[] }) => <div role="status" aria-label={rotulo} className="grid animate-pulse gap-3.5 motion-reduce:animate-none">{altos.map((h, i) => <div key={i} style={{ height: h }} className="rounded-[28px] bg-white dark:bg-[#192131]" />)}</div>;

/** O aviso do alto da tela. O de Desfazer fica o bastante para a pessoa se arrepender. */
export function useAviso() {
    const [aviso, setAviso] = useState<AvisoDaTela | null>(null);
    useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso((a) => (a === aviso ? null : a)), aviso.desfazer ? 6000 : aviso.tipo === "erro" ? 7000 : 3000); return () => clearTimeout(t); }, [aviso]);
    const certo = useCallback((texto: string, desfazer?: () => void) => setAviso({ tipo: "certo", texto, ...(desfazer && { desfazer: () => { setAviso(null); desfazer(); } }) }), []);
    const errado = useCallback((texto: string) => setAviso({ tipo: "erro", texto }), []);
    return { aviso, certo, errado };
}
export const SEM_REDE = "Não deu certo agora. Confira a internet e tente de novo.";
/** A resposta de uma ação. Sem internet, vira a mesma recusa que o servidor daria. */
export const tentar = <T extends { ok: boolean }>(p: Promise<T>): Promise<T | { ok: false; error: string }> => p.catch(() => ({ ok: false as const, error: SEM_REDE }));

/** A aba escolhida vai para o endereço: recarregar ou mandar o link abre no mesmo lugar. */
export const porAbaNoEndereco = (v: string) => window.history.replaceState(null, "", `?aba=${v}`);

/** O que a IA notou, com um botão que resolve. */
export function Recado({ children, botao, onBotao, ocupado, onFechar, className }: { children: ReactNode; botao?: string; onBotao?: () => void; ocupado?: boolean; onFechar?: () => void; className?: string }) {
    return (
        <div className={cn("flex items-start gap-3 rounded-[20px] bg-[#FFE7DB] px-[15px] py-[13px] duration-300 animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none dark:bg-[#4d3024]", className)}>
            <Sparkles aria-hidden className="mt-px h-5 w-5 shrink-0 text-[#B23C0C] dark:text-[#FFB595]" />
            <div className="min-w-0 flex-1"><p className="break-words text-[14px] font-semibold leading-[21px]">{children}</p>{botao && <button type="button" onClick={onBotao} disabled={ocupado} className={cn(LARANJA, "mt-2.5 min-h-10 px-4 text-[13.5px]")}>{botao}</button>}</div>
            {onFechar && <button type="button" onClick={onFechar} aria-label="Deixar assim" title="Deixar assim" className={cn("-mr-1.5 -mt-1.5 grid size-10 shrink-0 place-items-center rounded-full transition-colors hover:bg-white/50 dark:hover:bg-black/20", FOCO)}><X aria-hidden className="h-[18px] w-[18px]" /></button>}
        </div>
    );
}
export const Busca = ({ valor, onMudar, rotulo }: { valor: string; onMudar: (v: string) => void; rotulo: string }) => (
    <label className="mb-3 flex h-[46px] items-center gap-2.5 rounded-full bg-white px-4 focus-within:ring-[2.5px] focus-within:ring-[#FF6B2C] dark:bg-[#192131]">
        <Search aria-hidden className={cn("h-[18px] w-[18px] shrink-0", MUDO)} />
        <input type="search" value={valor} onChange={(e) => onMudar(e.target.value)} placeholder={rotulo} aria-label={rotulo} className="h-full min-w-0 flex-1 bg-transparent text-[14.5px] font-semibold outline-none placeholder:font-medium placeholder:text-[#676057] dark:placeholder:text-[#a3b0c4] [@media(hover:none)]:text-[16px]" />
    </label>
);
export const CHIP_M = cn("flex min-h-10 items-center gap-1.5 rounded-full bg-[#EFE8DB] px-3.5 text-[13.5px] font-bold transition-colors hover:bg-[#E6DDCD] disabled:opacity-50 dark:bg-[#1e2536] dark:hover:bg-[#2d3347]", FOCO);
export const ESCOLHE = cn("com-seta h-10 max-w-full cursor-pointer appearance-none truncate rounded-full bg-[#EFE8DB] pl-3.5 pr-9 text-[13.5px] font-bold transition-colors hover:bg-[#E6DDCD] disabled:opacity-60 dark:bg-[#1e2536] dark:hover:bg-[#2d3347] [&>option]:bg-white [&>option]:text-[#171614] dark:[&>option]:bg-[#1e2536] dark:[&>option]:text-white [@media(hover:none)]:text-[16px]", FOCO);

/** Uma área que aceita arquivo solto ou escolhido. */
export function Solta({ titulo, texto, aceita, ocupado, onArquivo }: { titulo: string; texto: string; aceita: string; ocupado?: boolean; onArquivo: (f: File) => void }) {
    const [em, setEm] = useState(false);
    return (
        <label
            onDragOver={(e) => { e.preventDefault(); setEm(true); }} onDragLeave={() => setEm(false)}
            onDrop={(e) => { e.preventDefault(); setEm(false); const f = e.dataTransfer.files[0]; if (f && !ocupado) onArquivo(f); }}
            className={cn("grid w-full cursor-pointer justify-items-center gap-2 rounded-[22px] px-4 py-[22px] text-center text-[14px] font-bold ring-2 ring-inset ring-[#DDD2C0] transition-[background-color,box-shadow] focus-within:ring-[3px] focus-within:ring-[#6D8BD9] hover:bg-[#FFE7DB] hover:ring-[#FF6B2C] dark:ring-[#3d4a60] dark:hover:bg-[#4d3024]", em && "bg-[#FFE7DB] ring-[#FF6B2C] dark:bg-[#4d3024]", ocupado && "pointer-events-none opacity-60")}
        >
            <input type="file" accept={aceita} disabled={ocupado} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onArquivo(f); }} />
            <span aria-hidden className="grid size-[50px] place-items-center rounded-full bg-[#FF6B2C] text-[#171614]"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-[22px] w-[22px]"><path d="M12 16V4m0 0L7 9m5-5 5 5M5 20h14" /></svg></span>
            {titulo}
            <small className={cn("text-[13px] font-semibold", MUDO)}>{texto}</small>
        </label>
    );
}
