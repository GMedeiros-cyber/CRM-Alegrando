"use client";

import { Fragment } from "react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";

/**
 * O texto do assistente: parágrafo, lista, negrito e lead clicável. Vira nó do
 * React, nunca HTML, porque pode repetir o que um cliente escreveu.
 */
const TRECHO = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((?:lead:)?([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\)/gi;

function Linha({ texto, onLead }: { texto: string; onLead: (id: string) => void }) {
    const nos: React.ReactNode[] = [];
    let ate = 0;
    for (const m of texto.matchAll(TRECHO)) {
        if (m.index > ate) nos.push(texto.slice(ate, m.index));
        nos.push(m[1] !== undefined
            ? <strong key={m.index} className="font-bold text-white">{m[1]}</strong>
            // Não é <button>: ele não quebra linha junto com a frase, e nome comprido deixava o ponto final sozinho.
            : <span key={m.index} role="button" tabIndex={0} title="Abrir a ficha" onClick={() => onLead(m[3])} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onLead(m[3]); } }} className={cn("cursor-pointer rounded-[8px] bg-white/10 box-decoration-clone px-1.5 py-0.5 font-bold text-[#FFB595] transition-colors hover:bg-white/20 [@media(hover:none)]:py-1.5", FOCO)}>{m[2]}</span>);
        ate = m.index + m[0].length;
    }
    if (ate < texto.length) nos.push(texto.slice(ate));
    return <>{nos.map((n, i) => <Fragment key={i}>{n}</Fragment>)}</>;
}

export function TextoDaIa({ texto, onLead }: { texto: string; onLead: (id: string) => void }) {
    const blocos: { lista: boolean; linhas: string[] }[] = [];
    for (const crua of texto.split("\n")) {
        const l = crua.trim();
        if (!l) { blocos.push({ lista: false, linhas: [] }); continue; }
        const item = /^(?:[-•*]|\d+[.)])\s+(.*)$/.exec(l);
        const ultimo = blocos.at(-1);
        if (item) { if (ultimo?.lista) ultimo.linhas.push(item[1]); else blocos.push({ lista: true, linhas: [item[1]] }); }
        else blocos.push({ lista: false, linhas: [l.replace(/^#+\s*/, "")] });
    }
    return (
        <div className="space-y-2 break-words text-[14px] leading-[23px] [@media(hover:none)]:leading-[30px]">
            {blocos.filter((b) => b.linhas.length).map((b, i) => b.lista
                ? <ul key={i} className="space-y-1.5">{b.linhas.map((l, j) => <li key={j} className="flex gap-2.5"><span aria-hidden className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF6B2C] [@media(hover:none)]:mt-[12px]" /><span className="min-w-0"><Linha texto={l} onLead={onLead} /></span></li>)}</ul>
                : <p key={i}><Linha texto={b.linhas[0]} onLead={onLead} /></p>)}
        </div>
    );
}
