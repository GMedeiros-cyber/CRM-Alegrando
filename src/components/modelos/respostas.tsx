"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Plus, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARTAO, MUDO, PRETO, REDONDO, TITULO } from "@/components/agenda/partes";
import { CAMPO_E, CLARO, LARANJA } from "@/components/emails/partes";
import { Switch } from "@/components/ui/switch";
import { FOCO } from "@/components/ui/janela";
import { useMidia } from "@/hooks/useMidia";
import type { Repetida } from "@/lib/ia/modelos-escrever";
import { inserirNoCursor } from "@/lib/mensagem-placeholders";
import { semAcento } from "@/lib/quadro";
import type { RespostaRapida } from "@/lib/respostas-rapidas";
import { Busca, CHIP_M } from "./partes";

export type NovaResposta = Pick<RespostaRapida, "atalho" | "titulo" | "conteudo" | "ativo">;
const VAZIA: NovaResposta = { atalho: "/", titulo: "", conteudo: "", ativo: true };
const EXEMPLO: Record<string, string> = { nome: "Colégio Exemplo", atendente: "Ana" };
/** O texto com os campos no lugar de exemplo, marcados. */
const ComCampos = ({ texto }: { texto: string }) => <>{texto.split(/(\{(?:nome|atendente)\})/g).map((p, i) => { const e = EXEMPLO[p.slice(1, -1)]; return e && p.startsWith("{") ? <mark key={i} className="rounded-[6px] bg-[#FFE7DB] px-[3px] font-bold text-[#B23C0C]">{e}</mark> : p; })}</>;
const BALAO = "whitespace-pre-wrap rounded-[18px] rounded-br-[5px] bg-[#DDF3CF] px-3 py-2.5 text-[13.5px] leading-[19px] text-[#171614] [overflow-wrap:anywhere]";
const ATALHO = "shrink-0 rounded-[14px] bg-[#171614] px-[11px] font-titulo text-[13px] font-semibold leading-7 text-white dark:bg-white dark:text-[#171614]";

export function Respostas({ lista, repetidas, edita, nova, onEditar, onGuardar, onExcluir, onRepetida, onDispensar }: {
    lista: RespostaRapida[]; /** Nulo: a IA ainda está lendo as conversas. */ repetidas: Repetida[] | null | "erro"; /** Id da que está aberta, ou "nova". */ edita: string | null; /** A que acabou de entrar. */ nova: string | null;
    onEditar: (id: string | null) => void; onGuardar: (id: string | null, r: NovaResposta) => Promise<boolean>; onExcluir: (r: RespostaRapida) => void; onRepetida: (r: Repetida) => void; onDispensar: (r: Repetida) => void;
}) {
    const [busca, setBusca] = useState(""), q = semAcento(busca.trim()), vistas = lista.filter((r) => r.id === edita || !q || semAcento(`${r.atalho} ${r.titulo} ${r.conteudo}`).includes(q));
    return (
        <div className="grid items-start gap-3.5 @min-[1180px]:grid-cols-[minmax(0,1fr)_320px]">
            <section aria-label="Respostas prontas" className="min-w-0">
                <Busca valor={busca} onMudar={setBusca} rotulo="Procurar pelo atalho ou pelo texto" />
                <ul className="gap-2.5 @min-[560px]:columns-[250px]">
                    {edita === "nova" && <li className="mb-2.5 break-inside-avoid"><Editor r={VAZIA} onGuardar={(r) => onGuardar(null, r)} onCancelar={() => onEditar(null)} /></li>}
                    {vistas.map((r, n) => (
                        <li key={r.id} className="mb-2.5 break-inside-avoid">
                            {edita === r.id ? <Editor r={r} onGuardar={(x) => onGuardar(r.id, x)} onCancelar={() => onEditar(null)} onExcluir={() => onExcluir(r)} /> : (
                                <button type="button" data-resposta={r.id} onClick={() => onEditar(r.id)} aria-label={`Mudar ${r.titulo}, atalho ${r.atalho}`} style={{ animationDelay: nova === r.id ? undefined : `${Math.min(n * 35, 350)}ms` }} className={cn("block w-full rounded-[24px] bg-white p-[13px] text-left transition-shadow hover:shadow-[0_10px_26px_rgba(23,22,20,0.1)] dark:bg-[#192131]", FOCO, !r.ativo && "opacity-60", nova === r.id ? "motion-safe:animate-[tarefa-cai_.55s_cubic-bezier(.2,1.2,.4,1)_both]" : "duration-300 animate-in fade-in slide-in-from-bottom-2 fill-mode-both motion-reduce:animate-none")}>
                                    <span className="mb-[9px] flex flex-wrap items-center gap-x-2 gap-y-1"><b className="min-w-0 flex-[1_1_110px] truncate text-[14px] font-bold">{r.titulo}</b>{!r.ativo && <span className={cn("text-[12.5px] font-bold", MUDO)}>Escondida</span>}<span className={cn(ATALHO, "max-w-full truncate")}>{r.atalho}</span></span>
                                    <span className={cn(BALAO, "block")}><ComCampos texto={r.conteudo} /></span>
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
                {!vistas.length && edita !== "nova" && <p className={cn("py-12 text-center text-[14px] font-semibold", MUDO)}>{lista.length ? "Nenhuma resposta com isso." : "Nenhuma resposta pronta ainda. Crie a primeira em Nova resposta."}</p>}
            </section>
            <div className="grid items-start gap-3.5 @min-[760px]:grid-cols-2 @min-[1180px]:grid-cols-1">
                <ComoUsar r={lista.find((r) => r.ativo && r.conteudo.length < 160) ?? lista[0]} />
                {repetidas !== "erro" && (repetidas === null || repetidas.length > 0) && (
                    <section aria-label="Vocês repetem bastante" aria-busy={repetidas === null} className={CARTAO}>
                        <h2 className={TITULO}>Vocês repetem bastante</h2>
                        {repetidas === null ? <p className={cn("flex items-center gap-2 text-[14px] leading-5", MUDO)}><Loader2 aria-hidden className="h-4 w-4 animate-spin" />A IA está lendo as últimas conversas.</p> : <>
                            <p className={cn("text-[14px] leading-5", MUDO)}>A IA leu as últimas conversas e achou perguntas que voltam sempre.</p>
                            <ul>{repetidas.map((x) => (
                                <li key={x.atalho} className="mt-2 rounded-[18px] bg-[#EFE8DB] py-3 pl-3.5 pr-2 dark:bg-[#1e2536]">
                                    <div className="flex items-start gap-1"><b className="min-w-0 flex-1 break-words pt-1 text-[14px] font-bold leading-5">{x.titulo}</b><button type="button" onClick={() => onDispensar(x)} aria-label={`Não quero: ${x.titulo}`} title="Não quero esta" className={cn("-mt-1 grid size-10 shrink-0 place-items-center rounded-full transition-colors hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]", FOCO)}><X aria-hidden className="h-4 w-4" /></button></div>
                                    <p className={cn("mb-2.5 mt-0.5 break-words pr-2 text-[13.5px] leading-5", MUDO)}>{x.texto}</p>
                                    <button type="button" onClick={() => onRepetida(x)} className={cn(CLARO, "min-h-10 bg-white px-3.5 text-[13px] hover:bg-[#F6F1E7] dark:bg-[#2d3347] dark:hover:bg-[#3d4a60]")}>Guardar como /{x.atalho}</button>
                                </li>
                            ))}</ul>
                        </>}
                    </section>
                )}
            </div>
        </div>
    );
}

function Editor({ r, onGuardar, onCancelar, onExcluir }: { r: NovaResposta; onGuardar: (r: NovaResposta) => Promise<boolean>; onCancelar: () => void; onExcluir?: () => void }) {
    const [f, setF] = useState<NovaResposta>({ atalho: r.atalho, titulo: r.titulo, conteudo: r.conteudo, ativo: r.ativo }), [ocupado, setOcupado] = useState(false), texto = useRef<HTMLTextAreaElement>(null), primeiro = useRef<HTMLInputElement>(null), ehNova = !onExcluir;
    useEffect(() => { (ehNova ? primeiro.current : texto.current)?.focus(); }, [ehNova]);
    const atalho = `/${semAcento(f.atalho).replace(/[^a-z0-9_-]/g, "")}`;
    function inserir(campo: string) {
        const el = texto.current, a = el?.selectionStart ?? f.conteudo.length, n = inserirNoCursor(f.conteudo, a, el?.selectionEnd ?? a, campo);
        setF({ ...f, conteudo: n.texto });
        requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(n.cursor, n.cursor); });
    }
    return (
        <form
            aria-label={ehNova ? "Nova resposta" : `Mudar ${r.titulo}`} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onCancelar(); } }}
            onSubmit={async (e) => { e.preventDefault(); setOcupado(true); if (!(await onGuardar({ ...f, atalho, titulo: f.titulo.trim() || atalho.slice(1), conteudo: f.conteudo.trim() }))) { setOcupado(false); requestAnimationFrame(() => texto.current?.focus()); } }}
            className="rounded-[24px] bg-white p-[13px] ring-[2.5px] ring-[#FF6B2C] dark:bg-[#192131]"
        >
            <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-1.5">
                <input ref={primeiro} value={f.atalho} onChange={(e) => setF({ ...f, atalho: `/${e.target.value.replace(/^\/+/, "")}` })} onBlur={() => setF((x) => ({ ...x, atalho }))} maxLength={31} aria-label="Atalho" autoCapitalize="none" spellCheck={false} className={cn(CAMPO_E, "h-11 rounded-[16px] px-3.5 py-0 font-bold")} />
                <input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} maxLength={60} aria-label="Nome" placeholder="Nome" className={cn(CAMPO_E, "h-11 rounded-[16px] px-3.5 py-0 font-bold")} />
            </div>
            <textarea ref={texto} value={f.conteudo} onChange={(e) => setF({ ...f, conteudo: e.target.value })} maxLength={4000} aria-label="Texto" placeholder="O que a escola recebe" className={cn(CAMPO_E, "field-sizing-content max-h-[46dvh] min-h-[110px] resize-y rounded-[16px] px-3.5 py-[11px]")} />
            <div className="mt-2 flex flex-wrap gap-1.5">{([["{nome}", "Nome"], ["{atendente}", "Quem atende"]] as const).map(([c, n]) => <button key={c} type="button" onClick={() => inserir(c)} className={CHIP_M}><Plus aria-hidden className="h-[15px] w-[15px]" />{n}</button>)}</div>
            {!ehNova && <label className="mt-2 flex min-h-10 cursor-pointer items-center justify-between gap-3 px-1 text-[13.5px] font-bold">Aparece na conversa<Switch checked={f.ativo} onCheckedChange={(v) => setF({ ...f, ativo: v })} className="data-[state=checked]:bg-[#FF6B2C]" /></label>}
            <div className="mt-2.5 flex flex-wrap gap-2">
                <button type="submit" disabled={ocupado || atalho === "/" || !f.conteudo.trim()} className={cn(LARANJA, "min-h-[42px] px-[15px]")}>{ocupado && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Guardar</button>
                <button type="button" onClick={onCancelar} className={cn(CLARO, "min-h-[42px] px-[15px]")}>Cancelar</button>
                {onExcluir && <button type="button" onClick={onExcluir} aria-label={`Excluir ${r.atalho}`} title="Excluir" className={cn(REDONDO, "ml-auto")}><Trash2 aria-hidden className="h-[18px] w-[18px]" /></button>}
            </div>
        </form>
    );
}

const VOLTAS = 3;
/** Mostra a barra sendo digitada, o menu subindo e o texto entrando. Para sozinho depois de três vezes. */
function ComoUsar({ r }: { r: RespostaRapida | undefined }) {
    const parado = useMidia("(prefers-reduced-motion: reduce)"), [passo, setPasso] = useState(0), digita = r ? r.atalho.slice(0, 4) : "", total = digita.length + 2, ultimo = total * VOLTAS - 1;
    useEffect(() => {
        if (parado || !digita || passo >= ultimo) return;
        const k = passo % total, t = setTimeout(() => setPasso((p) => p + 1), k === total - 1 ? 2800 : k === digita.length ? 900 : passo === 0 ? 900 : 260);
        return () => clearTimeout(t);
    }, [passo, parado, digita, total, ultimo]);
    if (!r) return null;
    const k = parado ? digita.length : passo % total, escreveu = k === total - 1;
    return (
        <section aria-label="Como usar" className={PRETO}>
            <h2 className={TITULO}>Como usar</h2>
            <p className="text-[14px] leading-5 text-[#C9C0B2]">Na conversa, digite a barra e o atalho.</p>
            <div aria-hidden className="mt-3 flex min-h-[170px] flex-col justify-end gap-[7px] overflow-hidden rounded-[20px] bg-[#EDE4D3] p-3 text-[#171614]">
                <div className={cn("rounded-[16px] bg-white p-[5px] shadow-[0_8px_22px_rgba(23,22,20,0.14)] transition-[opacity,transform] duration-200", (k < 2 || escreveu) && "translate-y-2 opacity-0")}><div className="flex items-center gap-[9px] rounded-[12px] bg-[#FFE7DB] px-[9px] py-[7px] text-[13.5px] font-bold"><span className="min-w-0 truncate rounded-[14px] bg-[#171614] px-[11px] font-titulo text-[13px] font-semibold leading-7 text-white">{r.atalho}</span><small className="min-w-0 truncate font-semibold text-[#676057]">{r.titulo}</small></div></div>
                <div className="line-clamp-4 min-h-[42px] rounded-[20px] bg-white px-[15px] py-[11px] text-[14px] leading-5">{escreveu ? r.conteudo.replace("{nome}", "Colégio Exemplo").replace("{atendente}", "Ana") : digita.slice(0, k)}<i className="ml-px inline-block h-[1.05em] w-0.5 bg-[#FF6B2C] align-[-.15em] motion-safe:animate-[cursor-pisca_.8s_infinite]" /></div>
            </div>
        </section>
    );
}
