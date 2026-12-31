"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowUp, Check, Copy, Plus, Sparkles, Square, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { CANAL_ATIVO } from "@/lib/canal";
import { guardarRascunhoDaIa } from "@/lib/rascunho-da-ia";
import { BOTAO_IA, NEUTRO, Pedidos, PRINCIPAL } from "./pedidos";
import { TextoDaIa } from "./texto";
import type { Rascunho, UsoDoAssistente } from "./use-assistente";

const DO_QUADRO = ["Organizar meu quadro", "O que fazer hoje?", "Quem está esfriando?", "Quanto vale o quadro?"];
const DO_LEAD = ["Resumir este lead", "O que falta para fechar?", "Escrever uma resposta"];
const QUADRADO = cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-white/10 text-white transition-colors hover:bg-white/20", FOCO);

export function PainelDoAssistente({ uso, focar, onFechar, onLead }: {
    uso: UsoDoAssistente;
    /** No celular o teclado cobriria as sugestões. */
    focar: boolean;
    onFechar: () => void;
    onLead: (id: string) => void;
}) {
    const { falas, lead, setLead, ocupado, decidindo, perguntar, parar, nova, decidir, desfazer } = uso;
    const [texto, setTexto] = useState("");
    const conversa = useRef<HTMLDivElement>(null), caixa = useRef<HTMLTextAreaElement>(null), colado = useRef(true);

    useEffect(() => { if (focar) caixa.current?.focus({ preventScroll: true }); }, [focar, lead?.id]);
    // Acompanha a resposta, a não ser que a pessoa tenha subido para reler.
    useEffect(() => { const c = conversa.current; if (c && colado.current) c.scrollTop = c.scrollHeight; }, [falas]);
    useEffect(() => { const c = caixa.current; if (c) { c.style.height = "auto"; c.style.height = `${Math.min(c.scrollHeight, 132)}px`; } }, [texto]);

    function mandar(t: string) {
        if (!t.trim() || ocupado) return;
        colado.current = true;
        setTexto("");
        void perguntar(t);
    }
    return (
        <div className="flex h-full min-h-0 flex-col bg-[#171614] text-white dark:bg-[#0c1220]">
            <div className="flex shrink-0 items-center gap-2 pb-2.5 pl-[18px] pr-3.5 pt-3.5">
                <Sparkles aria-hidden className="h-5 w-5 text-[#FF6B2C]" />
                <h2 className="flex-1 font-titulo text-[17px] font-semibold tracking-[-0.01em]">Assistente</h2>
                {falas.length > 0 && <button type="button" onClick={() => { nova(); setLead(null); }} aria-label="Nova conversa" title="Nova conversa" className={QUADRADO}><Plus className="h-5 w-5" /></button>}
                <button type="button" onClick={onFechar} aria-label="Fechar o assistente" title="Fechar" className={QUADRADO}><X className="h-5 w-5" /></button>
            </div>

            <div ref={conversa} role="log" aria-label="Conversa com o assistente" aria-busy={ocupado} tabIndex={0} onScroll={(e) => { const c = e.currentTarget; colado.current = c.scrollHeight - c.scrollTop - c.clientHeight < 60; }} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain px-3.5 pb-3.5 outline-none [scrollbar-color:#4a463f_transparent] [scrollbar-width:thin]">
                {falas.length === 0 && (
                    <>
                        <div className="mt-auto px-1 pt-6">
                            <p className="font-titulo text-[25px] font-semibold leading-[31px] tracking-[-0.02em]">{lead ? `O que você quer saber sobre ${lead.nome}?` : "Como posso ajudar no quadro?"}</p>
                            <p className="mt-2 text-[14px] leading-[21px] text-[#C9C1B3]">Leio conversas, fichas, contratos e tarefas. Só mudo algo quando você confirma.</p>
                        </div>
                        <div className="mt-1.5 flex flex-col gap-1.5">
                            {(lead ? DO_LEAD : DO_QUADRO).map((s) => <button key={s} type="button" onClick={() => mandar(s)} className={cn("flex min-h-[46px] items-center gap-2.5 rounded-[16px] bg-[#26231F] px-3.5 text-left text-[13.5px] font-semibold transition-colors hover:bg-[#38342e] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]", FOCO)}><Sparkles aria-hidden className="h-4 w-4 shrink-0 text-[#FF6B2C]" />{s}</button>)}
                        </div>
                    </>
                )}
                {falas.map((f) => f.de === "pessoa" ? (
                    <p key={f.id} className="max-w-[86%] self-end whitespace-pre-wrap break-words rounded-[20px] rounded-br-[6px] bg-[#FF6B2C] px-3.5 py-2.5 text-[14px] font-semibold leading-[20px] text-[#171614]">{f.texto}</p>
                ) : (
                    <div key={f.id} className="space-y-2.5 animate-in fade-in slide-in-from-bottom-2 duration-300 motion-reduce:animate-none">
                        {f.texto && <div className="rounded-[22px] bg-[#26231F] p-3.5 text-[#EFE8DB] dark:bg-[#1e2536]"><TextoDaIa texto={f.texto} onLead={onLead} /></div>}
                        {f.rascunhos.map((r, i) => <CartaoDoRascunho key={i} rascunho={r} />)}
                        {f.acoes.length > 0 && <Pedidos acoes={f.acoes} travado={decidindo || (ocupado && f.id === falas.at(-1)?.id)} onDecidir={(s, n) => void decidir(s, n)} onDesfazer={(ids) => void desfazer(ids)} />}
                        {f.passo && <p role="status" className="flex items-center gap-2.5 px-1 py-1.5 text-[13.5px] font-medium text-[#C9C1B3]"><Sparkles aria-hidden className="h-[18px] w-[18px] animate-spin text-[#FF6B2C] [animation-duration:1.6s] motion-reduce:animate-none" />{f.passo}</p>}
                        {f.erro && <p role="alert" className="flex gap-2 rounded-[18px] bg-[#4d2a2c] px-3.5 py-3 text-[13.5px] font-semibold leading-[19px] text-[#FFB4AC]"><AlertCircle aria-hidden className="mt-px h-[18px] w-[18px] shrink-0" />{f.erro}</p>}
                    </div>
                ))}
            </div>

            <div className="shrink-0 px-3 pb-3">
                {lead && falas.length > 0 && (
                    <div className="mb-1.5 flex"><span className="flex min-w-0 items-center gap-1 rounded-full bg-white/10 py-0.5 pl-3 pr-0.5 text-[12.5px] font-semibold"><span className="truncate">Sobre {lead.nome}</span><button type="button" onClick={() => setLead(null)} aria-label={`Parar de falar sobre ${lead.nome}`} className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-white/15 [@media(hover:none)]:h-10 [@media(hover:none)]:w-10", FOCO)}><X className="h-3.5 w-3.5" /></button></span></div>
                )}
                <form onSubmit={(e) => { e.preventDefault(); mandar(texto); }} className="flex items-end gap-2 rounded-[22px] bg-[#26231F] p-2 pl-4 focus-within:ring-2 focus-within:ring-[#6D8BD9] dark:bg-[#1e2536]">
                    <textarea ref={caixa} rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000} aria-label="Pergunta para o assistente" placeholder={lead ? "Pergunte sobre este lead" : "Pergunte sobre o quadro"}
                        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); mandar(texto); } }}
                        className="min-h-11 min-w-0 flex-1 resize-none bg-transparent py-3 text-[14px] leading-[20px] text-white outline-none placeholder:text-[#C9C1B3] [@media(hover:none)]:text-[16px]" />
                    {ocupado
                        ? <button type="button" onClick={parar} aria-label="Parar a resposta" title="Parar" className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-white text-[#171614] hover:bg-[#EFE8DB]", FOCO)}><Square className="h-4 w-4" fill="currentColor" /></button>
                        : <button type="submit" disabled={!texto.trim()} aria-label="Perguntar" title="Perguntar" className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-[#FF6B2C] text-[#171614] transition-colors hover:bg-[#FF8350] disabled:bg-white/15 disabled:text-white/70", FOCO)}><ArrowUp className="h-5 w-5" strokeWidth={2.5} /></button>}
                </form>
                <p className="mt-2 text-center text-[12px] leading-4 text-[#C9C1B3]">A IA pode errar. Confira antes de confirmar.</p>
            </div>
        </div>
    );
}

function CartaoDoRascunho({ rascunho: r }: { rascunho: Rascunho }) {
    const router = useRouter();
    const [copiado, setCopiado] = useState<boolean | null>(null);
    async function copiar() {
        const ok = await navigator.clipboard.writeText(r.texto).then(() => true, () => false);
        setCopiado(ok);
        setTimeout(() => setCopiado(null), 2500);
    }
    return (
        <section aria-label={`Rascunho para ${r.nome}`} className="rounded-[22px] bg-[#26231F] p-3.5 dark:bg-[#1e2536]">
            <p className="text-[12.5px] font-semibold text-[#C9C1B3]">Rascunho para {r.nome}</p>
            <p className="mt-1.5 whitespace-pre-wrap break-words text-[14px] leading-[21px]">{r.texto}</p>
            <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => { if (guardarRascunhoDaIa(r.telefone, r.texto)) router.push(`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(r.telefone)}`); else void copiar(); }} className={cn(BOTAO_IA, PRINCIPAL)}>Levar para a conversa</button>
                <button type="button" onClick={() => void copiar()} className={cn(BOTAO_IA, NEUTRO)}>{copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copiado === null ? "Copiar" : copiado ? "Copiado" : "Não deu para copiar"}</button>
            </div>
        </section>
    );
}
