"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, ArrowLeft, ArrowUp, BookOpen, Check, Copy, History, Plus, Sparkles, Square, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import type { Secao } from "@/lib/ia/eventos";
import { Historico } from "./historico";
import { BOTAO_IA, NEUTRO, Pedidos, PRINCIPAL } from "./pedidos";
import { OQueEuSei } from "./saber";
import { DO_LEAD, juntar, SUGESTOES, TITULO, type Sugestao } from "./sugestoes";
import { TextoDaIa } from "./texto";
import type { Rascunho, UsoDoAssistente } from "./use-assistente";

const QUADRADO = cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-white/10 text-white transition-colors hover:bg-white/20", FOCO);
type Vista = "conversa" | "historico" | "saber";
const NOME: Record<Vista, string> = { conversa: "Assistente", historico: "Histórico", saber: "O que eu sei" };

export function PainelDoAssistente({ uso, secao, sugestao, focar, volta, onFechar, onLead, onRascunho }: {
    uso: UsoDoAssistente;
    secao: Secao | undefined;
    /** A pergunta que estava no botão quando a pessoa clicou: vem em primeiro. */
    sugestao: Sugestao | null;
    /** No celular o teclado cobriria as sugestões. */
    focar: boolean;
    /** O que ele está cobrindo, como "Voltar para a ficha". */
    volta: string | null;
    onFechar: () => void;
    onLead: (id: string) => void;
    /** Leva o texto para a caixa de mensagem. `false` = não deu. */
    onRascunho: (r: Rascunho) => boolean;
}) {
    const { falas, lead, setLead, ocupado, decidindo, conversaId, perguntar, parar, nova, reabrir, decidir, desfazer } = uso;
    const [vista, setVista] = useState<Vista>("conversa");
    /** Conversa antiga aberta pelo histórico: voltar leva para a lista. */
    const [doHistorico, setDoHistorico] = useState(false);
    /** Texto aberto em "O que eu sei": voltar sai dele antes de sair da tela. */
    const [sairDoTexto, setSairDoTexto] = useState<(() => void) | null>(null);
    const onTexto = useCallback((sair: (() => void) | null) => setSairDoTexto(() => sair), []);
    const [texto, setTexto] = useState("");
    const conversa = useRef<HTMLDivElement>(null), caixa = useRef<HTMLTextAreaElement>(null), colado = useRef(true);

    useEffect(() => { if (focar) caixa.current?.focus({ preventScroll: true }); }, [focar, lead?.id, lead?.telefone, vista]);
    // Acompanha a resposta, a não ser que a pessoa tenha subido para reler.
    useEffect(() => { const c = conversa.current; if (c && colado.current) c.scrollTop = c.scrollHeight; }, [falas, vista]);
    useEffect(() => { const c = caixa.current; if (c) { c.style.height = "auto"; c.style.height = `${Math.min(c.scrollHeight, 132)}px`; } }, [texto]);

    function mandar(t: string) {
        if (!t.trim() || ocupado) return;
        colado.current = true;
        setTexto("");
        void perguntar(t);
    }
    const daTela = lead ? DO_LEAD : SUGESTOES[secao ?? "dashboard"];
    const sugestoes = juntar(sugestao ? [sugestao] : [], daTela).slice(0, 4);
    // Um passo de cada vez, sempre no mesmo canto.
    const passo: { rotulo: string; ir: () => void } | null =
        vista === "saber" && sairDoTexto ? { rotulo: "Voltar para o que eu sei", ir: sairDoTexto }
        : vista !== "conversa" ? { rotulo: "Voltar para a conversa", ir: () => { setVista("conversa"); setDoHistorico(false); } }
        : doHistorico ? { rotulo: "Voltar para o histórico", ir: () => setVista("historico") }
        : volta ? { rotulo: volta, ir: onFechar } : null;
    const botaoDaVista = (v: Vista, Icone: typeof History) => vista !== v && <button type="button" onClick={() => setVista(v)} aria-label={NOME[v]} title={NOME[v]} className={QUADRADO}><Icone className="h-[18px] w-[18px]" /></button>;
    return (
        <div className="flex h-full min-h-0 flex-col bg-[#171614] text-white dark:bg-[#0c1220]">
            <div className={cn("flex shrink-0 items-center gap-2 pb-2.5 pr-3.5 pt-3.5", passo ? "pl-3.5" : "pl-[18px]")}>
                {passo
                    ? <button type="button" onClick={passo.ir} aria-label={passo.rotulo} title={passo.rotulo} className={QUADRADO}><ArrowLeft className="h-5 w-5" /></button>
                    : <Sparkles aria-hidden className="h-5 w-5 shrink-0 text-[#FF6B2C] max-[359px]:hidden" />}
                <h2 className={cn("min-w-0 flex-1 truncate font-titulo text-[17px] font-semibold tracking-[-0.01em] max-[359px]:text-[15px]", passo && vista === "conversa" && "max-[359px]:invisible")}>{NOME[vista]}</h2>
                {botaoDaVista("saber", BookOpen)}
                {botaoDaVista("historico", History)}
                {(falas.length > 0 || vista !== "conversa") && <button type="button" onClick={() => { nova(); setVista("conversa"); setDoHistorico(false); }} aria-label="Nova conversa" title="Nova conversa" className={QUADRADO}><Plus className="h-5 w-5" /></button>}
                <button type="button" onClick={onFechar} aria-label="Fechar o assistente" title="Fechar" className={QUADRADO}><X className="h-5 w-5" /></button>
            </div>

            {vista === "saber" && <OQueEuSei onTexto={onTexto} />}
            {vista === "historico" && (
                <Historico
                    atual={conversaId}
                    onAbrir={async (id) => { const erro = await reabrir(id); if (!erro) { colado.current = true; setVista("conversa"); setDoHistorico(true); } return erro; }}
                    onApagada={(id) => { if (id === null || id === conversaId) { nova(); setDoHistorico(false); } }}
                />
            )}
            {vista === "conversa" && <><div ref={conversa} role="log" aria-label="Conversa com o assistente" aria-busy={ocupado} tabIndex={0} onScroll={(e) => { const c = e.currentTarget; colado.current = c.scrollHeight - c.scrollTop - c.clientHeight < 60; }} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain px-3.5 pb-3.5 outline-none [scrollbar-color:#4a463f_transparent] [scrollbar-width:thin]">
                {falas.length === 0 && (
                    <>
                        <div className="mt-auto px-1 pt-6">
                            <p className="font-titulo text-[25px] font-semibold leading-[31px] tracking-[-0.02em]">{lead ? `O que você quer saber sobre ${lead.nome}?` : TITULO[secao ?? "dashboard"]}</p>
                            <p className="mt-2 text-[14px] leading-[21px] text-[#C9C1B3]">Leio conversas, fichas, contratos e tarefas. Só mudo algo quando você confirma.</p>
                        </div>
                        <div className="mt-1.5 flex flex-col gap-1.5">
                            {sugestoes.map(({ pergunta: s }) => <button key={s} type="button" onClick={() => mandar(s)} className={cn("flex min-h-[46px] items-center gap-2.5 rounded-[16px] bg-[#26231F] px-3.5 text-left text-[13.5px] font-semibold transition-colors hover:bg-[#38342e] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]", FOCO)}><Sparkles aria-hidden className="h-4 w-4 shrink-0 text-[#FF6B2C]" />{s}</button>)}
                        </div>
                    </>
                )}
                {falas.map((f) => f.de === "pessoa" ? (
                    <p key={f.id} className="max-w-[86%] self-end whitespace-pre-wrap break-words rounded-[20px] rounded-br-[6px] bg-[#FF6B2C] px-3.5 py-2.5 text-[14px] font-semibold leading-[20px] text-[#171614]">{f.texto}</p>
                ) : (
                    <div key={f.id} className="space-y-2.5 animate-in fade-in slide-in-from-bottom-2 duration-300 motion-reduce:animate-none">
                        {f.texto && <div className="rounded-[22px] bg-[#26231F] p-3.5 text-[#EFE8DB] dark:bg-[#1e2536]"><TextoDaIa texto={f.texto} onLead={onLead} /></div>}
                        {f.rascunhos.map((r, i) => <CartaoDoRascunho key={i} rascunho={r} aqui={secao === "conversas" && (!!lead?.telefone ? lead.telefone === r.telefone : false)} onLevar={onRascunho} />)}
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
                    <textarea ref={caixa} rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000} aria-label="Pergunta para o assistente" placeholder={lead ? "Pergunte sobre este lead" : "Pergunte qualquer coisa"}
                        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); mandar(texto); } }}
                        className="min-h-11 min-w-0 flex-1 resize-none bg-transparent py-3 text-[14px] leading-[20px] text-white outline-none placeholder:text-[#C9C1B3] [@media(hover:none)]:text-[16px]" />
                    {ocupado
                        ? <button type="button" onClick={parar} aria-label="Parar a resposta" title="Parar" className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-white text-[#171614] hover:bg-[#EFE8DB]", FOCO)}><Square className="h-4 w-4" fill="currentColor" /></button>
                        : <button type="submit" disabled={!texto.trim()} aria-label="Perguntar" title="Perguntar" className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-[#FF6B2C] text-[#171614] transition-colors hover:bg-[#FF8350] disabled:bg-white/15 disabled:text-white/70", FOCO)}><ArrowUp className="h-5 w-5" strokeWidth={2.5} /></button>}
                </form>
                <p className="mt-2 text-center text-[12px] leading-4 text-[#C9C1B3]">A IA pode errar. Confira antes de confirmar.</p>
            </div></>}
        </div>
    );
}

function CartaoDoRascunho({ rascunho: r, aqui, onLevar }: { rascunho: Rascunho; /** A conversa dele já está aberta ao lado. */ aqui: boolean; onLevar: (r: Rascunho) => boolean }) {
    const [copiado, setCopiado] = useState<boolean | null>(null);
    async function copiar() {
        const ok = await navigator.clipboard.writeText(r.texto).then(() => true, () => false);
        setCopiado(ok);
        setTimeout(() => setCopiado(null), 2500);
    }
    return (
        <section aria-label={r.envio ? `E-mail para ${r.nome}` : `Rascunho para ${r.nome}`} className="rounded-[22px] bg-[#26231F] p-3.5 dark:bg-[#1e2536]">
            <p className="text-[12.5px] font-semibold text-[#C9C1B3]">{r.envio ? "E-mail" : "Rascunho"} para {r.nome}</p>
            <p className="mt-1.5 whitespace-pre-wrap break-words text-[14px] leading-[21px]">{r.texto}</p>
            {r.aviso && <p className="mt-2 flex gap-1.5 text-[13px] font-semibold leading-[18px] text-[#F6D089]"><AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />{r.aviso}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => { if (!onLevar(r)) void copiar(); }} className={cn(BOTAO_IA, PRINCIPAL)}>{r.envio ? "Abrir o envio" : aqui ? "Usar na conversa" : "Levar para a conversa"}</button>
                <button type="button" onClick={() => void copiar()} className={cn(BOTAO_IA, NEUTRO)}>{copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copiado === null ? "Copiar" : copiado ? "Copiado" : "Não deu para copiar"}</button>
            </div>
        </section>
    );
}
