"use client";

import { useState } from "react";
import { AlertTriangle, Check, Loader2, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import type { Acao } from "@/lib/ia/eventos";

/** O que o assistente quer mudar. Nada aqui rodou: quem roda é o botão. */

export const BOTAO_IA = cn("inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-[18px] text-[13px] font-bold transition-colors disabled:opacity-55", FOCO);
export const PRINCIPAL = "bg-[#FF6B2C] text-[#171614] hover:bg-[#FF8350] disabled:hover:bg-[#FF6B2C]";
export const NEUTRO = "bg-white/10 text-white hover:bg-white/20";

const rotuloDoSim = (a: Acao) => (a.ferramenta.startsWith("enviar_") ? "Enviar ao cliente" : a.ferramenta.startsWith("apagar_") ? "Apagar" : "Confirmar");

function Resultado({ a }: { a: Acao }) {
    const [icone, texto, cor] = a.situacao === "feita" ? [<Check key="i" className="h-4 w-4" strokeWidth={3} />, "Feito", "text-[#7BD1A0]"]
        : a.situacao === "desfeita" ? [<Undo2 key="i" className="h-4 w-4" />, "Desfeito", "text-[#C9C1B3]"]
            : a.situacao === "recusada" ? [<X key="i" className="h-4 w-4" />, "Não mudei", "text-[#C9C1B3]"]
                : a.situacao === "falhou" ? [<AlertTriangle key="i" className="h-4 w-4" />, "Não deu certo", "text-[#FFB4AC]"]
                    : [<Loader2 key="i" className="h-4 w-4 animate-spin motion-reduce:animate-none" />, "Mudando", "text-[#C9C1B3]"];
    return <p className={cn("flex items-center gap-1.5 text-[12.5px] font-bold", cor)}>{icone}{texto}</p>;
}

function Conteudo({ a }: { a: Acao }) {
    return (
        <span className="block min-w-0 flex-1 break-words">
            {/* Cor dita aqui: o tema pinta todo <label> de tinta escura. */}
            <span className="block text-[14px] font-bold leading-[19px] text-white">{a.alvo}</span>
            <span className="mt-0.5 block whitespace-pre-wrap text-[13.5px] font-semibold leading-[19px] text-[#FFB595]">{a.resumo}</span>
            {a.porque && <span className="mt-0.5 block text-[13px] leading-[18px] text-[#C9C1B3]">{a.porque}</span>}
            {a.aviso && <span className="mt-1.5 flex gap-1.5 text-[13px] font-semibold leading-[18px] text-[#F6D089]"><AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />{a.aviso}</span>}
            {a.erro && <span className="mt-1 block text-[13px] leading-[18px] text-[#FFB4AC]">{a.erro}</span>}
        </span>
    );
}

export function Pedidos({ acoes, travado, onDecidir, onDesfazer }: {
    acoes: Acao[];
    /** Resposta ainda chegando ou outra decisão em andamento. */
    travado: boolean;
    onDecidir: (sim: Acao[], nao: Acao[]) => void;
    onDesfazer: (ids: string[]) => void;
}) {
    const [fora, setFora] = useState<ReadonlySet<string>>(new Set());
    const comuns = acoes.filter((a) => !a.cuidado), cuidado = acoes.filter((a) => a.cuidado);
    const pendentes = comuns.filter((a) => a.situacao === "pendente"), marcadas = pendentes.filter((a) => !fora.has(a.id));
    const voltam = comuns.filter((a) => a.situacao === "feita" && a.temVolta);

    return (
        <div className="space-y-2.5">
            {comuns.length > 0 && (
                <section aria-label="Mudanças para conferir" className="rounded-[22px] bg-[#26231F] p-3.5 dark:bg-[#1e2536]">
                    <ul className="divide-y divide-white/10">
                        {comuns.map((a) => (
                            <li key={a.id} className="py-2.5 first:pt-0">
                                {a.situacao === "pendente" ? (
                                    <label className={cn("flex min-h-10 cursor-pointer gap-3", fora.has(a.id) && "opacity-60")}>
                                        <input type="checkbox" checked={!fora.has(a.id)} disabled={travado} onChange={(e) => setFora((s) => { const n = new Set(s); if (e.target.checked) n.delete(a.id); else n.add(a.id); return n; })} className={cn("mt-px h-5 w-5 shrink-0 cursor-pointer rounded-[6px] accent-[#FF6B2C]", FOCO)} />
                                        <Conteudo a={a} />
                                    </label>
                                ) : <div className="flex flex-col gap-1.5"><Conteudo a={a} /><Resultado a={a} /></div>}
                            </li>
                        ))}
                    </ul>
                    {pendentes.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                            <button type="button" disabled={travado || !marcadas.length} onClick={() => onDecidir(marcadas, pendentes.filter((a) => fora.has(a.id)))} className={cn(BOTAO_IA, PRINCIPAL)}>
                                {marcadas.length === 1 ? "Aplicar mudança" : `Aplicar ${marcadas.length} mudanças`}
                            </button>
                            <button type="button" disabled={travado} onClick={() => onDecidir([], pendentes)} className={cn(BOTAO_IA, NEUTRO)}>Agora não</button>
                        </div>
                    )}
                    {!pendentes.length && voltam.length > 0 && <button type="button" disabled={travado} onClick={() => onDesfazer(voltam.map((a) => a.id))} className={cn(BOTAO_IA, NEUTRO, "mt-2")}><Undo2 className="h-4 w-4" />{voltam.length === 1 ? "Desfazer" : `Desfazer ${voltam.length}`}</button>}
                </section>
            )}
            {cuidado.map((a) => (
                <section key={a.id} aria-label={`Conferir com cuidado: ${a.alvo}`} className="rounded-[22px] bg-[#26231F] p-3.5 ring-1 ring-inset ring-[#F6D089]/50 dark:bg-[#1e2536]">
                    <Conteudo a={a} />
                    {a.situacao === "pendente" ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                            <button type="button" disabled={travado} onClick={() => onDecidir([a], [])} className={cn(BOTAO_IA, PRINCIPAL)}>{rotuloDoSim(a)}</button>
                            <button type="button" disabled={travado} onClick={() => onDecidir([], [a])} className={cn(BOTAO_IA, NEUTRO)}>Agora não</button>
                        </div>
                    ) : (
                        <div className="mt-2 flex items-center justify-between gap-2">
                            <Resultado a={a} />
                            {a.situacao === "feita" && a.temVolta && <button type="button" disabled={travado} onClick={() => onDesfazer([a.id])} className={cn(BOTAO_IA, NEUTRO)}><Undo2 className="h-4 w-4" />Desfazer</button>}
                        </div>
                    )}
                </section>
            ))}
        </div>
    );
}
