"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import type { Situacao } from "@/lib/email/correio";

/** Peças de E-mails. As de cartão e painel são as da Agenda. */
const CORES = ["#E9C46A", "#8FA8EE", "#9AD4B4", "#FFCDB3", "#E5CCEE", "#C5E3EA"];
/** A mesma escola tem sempre a mesma cor, em qualquer lista. */
export const corDe = (nome: string) => CORES[[...nome].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % CORES.length];
export function iniciais(nome: string): string {
    if (nome.includes("@")) return nome.slice(0, 2).toLocaleUpperCase("pt-BR");
    const p = nome.replace(/^(col[eé]gio|escola|cei|emei|emef|e\.?\s?e\.?|centro|transportes?|tio|tia)\s+/i, "").split(/\s+/).filter((x) => /^[\p{L}\d]/u.test(x) && !/^(d[aeo]s?|e)$/i.test(x));
    return ((p[0]?.[0] ?? nome[0] ?? "?") + (p[1]?.[0] ?? p[0]?.[1] ?? "")).toLocaleUpperCase("pt-BR");
}
export const Sigla = ({ nome, pequena, className }: { nome: string; pequena?: boolean; className?: string }) => <span aria-hidden style={{ backgroundColor: corDe(nome) }} className={cn("grid shrink-0 place-items-center font-titulo font-semibold text-[#171614]", pequena ? "h-9 w-9 rounded-[12px] text-[13px]" : "h-11 w-11 rounded-[15px] text-[15px]", className)}>{iniciais(nome)}</span>;
export const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

export const PILULA = cn("flex min-h-[42px] items-center gap-2 rounded-full px-[15px] text-[13.5px] font-bold transition-[background-color,color,transform] motion-safe:active:scale-[0.96]", FOCO);
export const pilula = (ligada: boolean) => cn(PILULA, ligada ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "bg-[#EFE8DB] hover:bg-[#E6DDCD] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]");
export const LARANJA = cn("flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#FF6B2C] px-5 text-[14px] font-bold text-[#171614] transition-colors hover:bg-[#FF8350] disabled:bg-[#E6DDCD] disabled:text-[#676057] dark:disabled:bg-[#2d3347] dark:disabled:text-[#a3b0c4]", FOCO);
export const CLARO = cn("flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#EFE8DB] px-5 text-[14px] font-bold transition-colors hover:bg-[#E6DDCD] disabled:opacity-50 dark:bg-[#1e2536] dark:hover:bg-[#2d3347]", FOCO);
export const CAMPO_E = cn("block w-full rounded-[18px] bg-[#EFE8DB] px-[15px] py-3 text-[15px] leading-[22px] placeholder:font-medium placeholder:text-[#676057] dark:bg-[#1e2536] dark:placeholder:text-[#a3b0c4] [@media(hover:none)]:text-[16px]", FOCO);

/** Sai do lugar como quem foi no correio. Enfeite: quem prefere menos movimento não vê. */
export function aviao(de: Element | null) {
    if (!de || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = de.getBoundingClientRect(), a = document.createElement("span");
    a.setAttribute("aria-hidden", "true");
    a.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 21.7a.5.5 0 0 0 .9 0l6.5-19a.5.5 0 0 0-.6-.6l-19 6.5a.5.5 0 0 0 0 .9l7.9 3.2a2 2 0 0 1 1.1 1.1zM21.8 2.1 10.9 13.1"/></svg>';
    a.style.cssText = `position:fixed;z-index:60;pointer-events:none;color:#FF6B2C;left:${r.right - 40}px;top:${r.top + 6}px`;
    document.body.append(a);
    a.animate([{ transform: "none", opacity: 1 }, { transform: "translate(-40px,14px) rotate(-14deg)", opacity: 1, offset: 0.22 }, { transform: `translate(${innerWidth * 0.16}px,${-innerHeight * 0.75}px) rotate(12deg) scale(.7)`, opacity: 0.1 }], { duration: 950, easing: "cubic-bezier(.5,0,.3,1)" }).onfinish = () => a.remove();
}
/** O papel dobra, vira envelope e voa até Envios. Sempre termina chamando `fim`. */
export function envelope(papel: Element | null, alvo: Element | null, fim: () => void) {
    const t = alvo?.getBoundingClientRect(), r = papel?.getBoundingClientRect();
    if (!r || !t?.width || r.bottom < 60 || r.top > innerHeight - 60 || matchMedia("(prefers-reduced-motion: reduce)").matches) return fim();
    const topo = Math.max(r.top, 16), h = Math.min(r.bottom, innerHeight - 16) - topo, w = r.width, meio = { x: r.left + w / 2, y: topo + h / 2 };
    const novo = (css: string, dentro: string) => { const d = document.createElement("div"); d.setAttribute("aria-hidden", "true"); d.style.cssText = `position:fixed;z-index:60;pointer-events:none;${css}`; d.innerHTML = dentro; document.body.append(d); return d; };
    const folha = novo(`left:${r.left}px;top:${topo}px;width:${w}px;height:${h}px;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 14px 40px rgba(23,22,20,.18)`, `<div style="margin:26px;height:22px;width:62%;border-radius:8px;background:#171614"></div>${[92, 84, 88].map((x) => `<div style="margin:12px 26px;height:9px;width:${x - 14}%;border-radius:5px;background:#E6DDCD"></div>`).join("")}<div style="margin:22px 26px;height:34%;border-radius:16px;background:#FFCDB3"></div>`);
    const carta = novo(`left:${meio.x - 110}px;top:${meio.y - 72}px;width:220px;height:144px;opacity:0`, '<svg viewBox="0 0 220 144" width="220" height="144"><rect width="220" height="144" rx="20" fill="#FF6B2C"/><path d="M8 14l92 66a17 17 0 0 0 20 0l92-66" fill="none" stroke="#171614" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>');
    folha.animate([{ transform: "none" }, { transform: "scale(1,.42)", offset: 0.55 }, { transform: "scale(.46,.16)", opacity: 0.2 }], { duration: 440, easing: "cubic-bezier(.6,0,.3,1)", fill: "forwards" }).onfinish = () => folha.remove();
    carta.animate([{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "scale(1.1)", offset: 0.6 }, { opacity: 1, transform: "none" }], { duration: 360, delay: 340, fill: "both", easing: "cubic-bezier(.3,1.4,.4,1)" });
    carta.animate([{ transform: "none" }, { transform: "translate(-46px,26px) rotate(-7deg)", offset: 0.3 }, { transform: `translate(${t.left + t.width / 2 - meio.x}px,${t.top + t.height / 2 - meio.y}px) scale(.1) rotate(9deg)`, opacity: 0.7 }], { duration: 620, delay: 720, easing: "cubic-bezier(.5,0,.3,1)", fill: "forwards" });
    setTimeout(() => { folha.remove(); carta.remove(); fim(); }, 1360);
}

/**
 * O e-mail do jeito que chega: o mesmo HTML que vai para o Gmail, num quadro
 * isolado, sem scripts. O conteúdo é trocado sem recarregar, para não piscar
 * enquanto a pessoa digita.
 */
export function Papel({ html, titulo, largura, mudo, className }: { html: string; titulo: string; /** Para ver como fica no celular. */ largura?: number; /** Miniatura: só para olhar. */ mudo?: boolean; className?: string }) {
    const quadro = useRef<HTMLIFrameElement>(null), [alto, setAlto] = useState(420), [pronto, setPronto] = useState(0);
    useEffect(() => {
        const d = quadro.current?.contentDocument;
        if (!d?.body) return;
        d.body.innerHTML = html;
        const medir = () => setAlto(Math.max(80, d.body.scrollHeight)), olho = new ResizeObserver(medir);
        olho.observe(d.body);
        medir();
        return () => olho.disconnect();
    }, [html, pronto]);
    return <iframe ref={quadro} title={titulo} aria-hidden={mudo || undefined} tabIndex={mudo ? -1 : undefined} sandbox="allow-same-origin" srcDoc={MOLDE} onLoad={() => setPronto((n) => n + 1)} style={{ height: alto, maxWidth: largura }} className={cn("mx-auto block w-full rounded-[20px] border-0 bg-white transition-[max-width] duration-500 motion-reduce:transition-none", mudo && "pointer-events-none", className)} />;
}
const MOLDE = '<!doctype html><html lang="pt-BR"><head><base target="_blank"><style>html,body{margin:0;background:#fff;color-scheme:light;overflow:hidden;overflow-wrap:anywhere}a{pointer-events:none}@keyframes n{from{opacity:0;transform:translateY(18px) scale(.95)}}@media(prefers-reduced-motion:no-preference){.nasce [data-quadro]{animation:n .6s both cubic-bezier(.2,1.1,.4,1)}}</style></head><body></body></html>';

const BOLINHA: Record<Situacao, string> = {
    respondeu: "rounded-full bg-[#FF6B2C]", chegou: "rounded-full bg-[#DDD2C0] dark:bg-[#56647f]", nao: "rounded-[5px] ring-[2.5px] ring-inset ring-[#B23C0C] dark:ring-[#FFB595]", fila: "rounded-full ring-2 ring-inset ring-[#DDD2C0] dark:ring-[#56647f]", parado: "rounded-full ring-2 ring-inset ring-[#DDD2C0] opacity-45 dark:ring-[#56647f]",
};
export const DIZ: Record<Situacao, string> = { respondeu: "respondeu", chegou: "recebeu", nao: "não recebeu", fila: "na fila", parado: "parado" };
/** Cada bolinha é uma pessoa. A que muda nasce de novo, com um pulo. */
export function Bolinhas({ pontos }: { pontos: { id: string; s: Situacao; nome: string }[] }) {
    return <div aria-hidden className="my-3.5 flex flex-wrap gap-[5px]">{pontos.map((p, i) => <i key={p.id + p.s} title={`${p.nome}: ${DIZ[p.s]}`} style={{ animationDelay: `${Math.min(i * 8, 700)}ms` }} className={cn("size-3 motion-safe:animate-[email-ponto_.4s_both_cubic-bezier(.3,1.7,.4,1)] sm:size-3.5", BOLINHA[p.s])} />)}</div>;
}
export const Legenda = ({ s, n, texto }: { s: Situacao; n: number; texto: string }) => <span className="flex items-center gap-[7px]"><i aria-hidden className={cn("size-[11px]", BOLINHA[s])} /><b className="tabular-nums text-[#171614] dark:text-white">{n}</b> {texto}</span>;

/** Conta até o número novo em vez de trocar de uma vez. */
export function useContagem(alvo: number): number {
    const [n, setN] = useState(alvo), de = useRef(alvo);
    useEffect(() => {
        const inicio = de.current, t0 = performance.now(), parado = matchMedia("(prefers-reduced-motion: reduce)").matches;
        let q = 0;
        const passo = (t: number) => { const p = parado ? 1 : Math.min(1, (t - t0) / 420); setN((de.current = Math.round(inicio + (alvo - inicio) * (1 - (1 - p) ** 3)))); if (p < 1) q = requestAnimationFrame(passo); };
        q = requestAnimationFrame(passo);
        return () => cancelAnimationFrame(q);
    }, [alvo]);
    return n;
}
/** O texto aparece sendo escrito. Devolve quem começa e quem para. */
export function useEscrita(ms = 14, porVez = 4) {
    const relogio = useRef<ReturnType<typeof setInterval>>(undefined);
    useEffect(() => () => clearInterval(relogio.current), []);
    return useMemo(() => ({
        parar: () => clearInterval(relogio.current),
        escrever: (texto: string, onPedaco: (ate: string, fim: boolean) => void) => {
            clearInterval(relogio.current);
            if (matchMedia("(prefers-reduced-motion: reduce)").matches) return onPedaco(texto, true);
            let k = 0;
            relogio.current = setInterval(() => { k = Math.min(texto.length, k + porVez); if (k >= texto.length) clearInterval(relogio.current); onPedaco(texto.slice(0, k), k >= texto.length); }, ms);
        },
    }), [ms, porVez]);
}
