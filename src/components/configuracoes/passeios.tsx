"use client";

import { useState } from "react";
import { FileText, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { MUDO, REDONDO, Voltar } from "@/components/agenda/partes";
import { CAMPO_E, CLARO, LARANJA, pilula } from "@/components/emails/partes";
import { CHIP_M, Solta } from "@/components/modelos/partes";
import { FOCO, Janela } from "@/components/ui/janela";
import type { Tipo } from "@/lib/actions/passeios";
import { reais, type Grupo } from "@/lib/passeio";
import { DESENHO } from "./ficha";

const semTipo = (c: string | null, tipos: Tipo[]) => !tipos.some((t) => t.slug === c);
export type Filtro = string | "falta" | "sem-tipo" | null;
export function filtrar(grupos: Grupo[], filtro: Filtro, tipos: Tipo[]): Grupo[] {
    return grupos.filter((g) => filtro === null || (filtro === "falta" ? !!g.falta : filtro === "sem-tipo" ? g.itens.some((i) => semTipo(i.categoria, tipos)) : g.itens.some((i) => i.categoria === filtro)));
}

export function Filtros({ grupos, tipos, filtro, onFiltro, onTipos }: { grupos: Grupo[]; tipos: Tipo[]; filtro: Filtro; onFiltro: (f: Filtro) => void; onTipos: () => void }) {
    const todos: [string, string][] = [["falta", "Falta algo"], ...tipos.map((t): [string, string] => [t.slug, t.nome]), ["sem-tipo", "Sem tipo"]];
    return (
        <div role="group" aria-label="Tipo de passeio" className="-mx-3.5 mb-3 flex gap-1 overflow-x-auto px-3.5 py-0.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
            {todos.map(([v, nome]) => {
                const n = filtrar(grupos, v, tipos).length;
                // O tipo em uso continua à vista mesmo vazio: some só o que não diz nada.
                return n || filtro === v ? <button key={v} type="button" aria-pressed={filtro === v} onClick={() => onFiltro(filtro === v ? null : v)} className={cn(pilula(filtro === v), "shrink-0", filtro !== v && "bg-transparent dark:bg-transparent", v === "falta" && filtro !== v && "text-[#B23C0C] dark:text-[#FFB595]")}>{nome}<span className={cn("tabular-nums", filtro === v ? "opacity-65" : v !== "falta" && MUDO)}>{n}</span></button> : null;
            })}
            <button type="button" onClick={onTipos} aria-label="Mudar os tipos" title="Mudar os tipos" className={cn(REDONDO, "bg-transparent dark:bg-transparent")}><Pencil aria-hidden className="h-4 w-4" /></button>
        </div>
    );
}

export function Grade({ grupos, tipos, aberto, novo, onAbrir, onNovo }: { grupos: Grupo[]; tipos: Tipo[]; aberto: string | null; /** O que acabou de entrar. */ novo: string | null; onAbrir: (g: Grupo) => void; onNovo: () => void }) {
    return (
        <ul aria-label="Passeios" className="grid grid-cols-2 gap-2 @min-[620px]:grid-cols-[repeat(auto-fill,minmax(212px,1fr))] @min-[620px]:gap-3">
            {grupos.map((g, n) => (
                <li key={g.chave} style={{ animationDelay: novo === g.chave ? undefined : `${Math.min(n * 30, 400)}ms` }} className={cn("min-w-0", novo === g.chave ? "motion-safe:animate-[tarefa-cai_.55s_cubic-bezier(.2,1.2,.4,1)_both]" : "duration-300 animate-in fade-in slide-in-from-bottom-2 fill-mode-both motion-reduce:animate-none")}>
                    <button type="button" data-passeio={g.chave} aria-pressed={aberto === g.chave} onClick={() => onAbrir(g)} className={cn("group/pc flex h-full w-full flex-col rounded-[26px] bg-white p-2 pb-[13px] text-left transition-[transform,box-shadow] duration-300 motion-safe:hover:-translate-y-1 hover:shadow-[0_16px_34px_rgba(23,22,20,0.12)] dark:bg-[#192131]", FOCO, aberto === g.chave && "shadow-[inset_0_0_0_2.5px_#FF6B2C] hover:shadow-[inset_0_0_0_2.5px_#FF6B2C]")}>
                        <span className="relative block h-[88px] w-full shrink-0 overflow-hidden rounded-[19px] bg-[#EFE8DB] @min-[620px]:h-[112px] dark:bg-[#1e2536]">
                            {/* eslint-disable-next-line @next/next/no-img-element -- desenho do próprio site, já no tamanho certo */}
                            <img src={DESENHO(g.desenho)} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 motion-safe:group-hover/pc:scale-[1.07]" />
                            {g.itens.length > 1 && <span className="absolute bottom-2 left-2 rounded-[11px] bg-[#171614] px-2.5 py-1 text-[12.5px] font-bold leading-[18px] text-white">{g.itens.length} fichas em 1</span>}
                        </span>
                        <span className="mx-1.5 mt-2.5 line-clamp-3 font-titulo text-[14.5px] font-semibold leading-5 tracking-[-0.01em] [overflow-wrap:anywhere] @min-[620px]:mx-2 @min-[620px]:text-[16px] @min-[620px]:leading-[22px]">{g.nome}</span>
                        {g.falta ? <span className="mx-1.5 mt-0.5 block text-[13px] font-bold leading-[18px] text-[#B23C0C] [overflow-wrap:anywhere] @min-[620px]:mx-2 dark:text-[#FFB595]">{g.falta}</span>
                            : <span className={cn("mx-1.5 mt-0.5 block text-[13.5px] leading-[19px] @min-[620px]:mx-2", MUDO)}>{g.deReais !== null ? `A partir de ${reais(g.deReais)}` : (tipos.find((t) => t.slug === g.categoria)?.nome ?? "Sem tipo")}</span>}
                    </button>
                </li>
            ))}
            <li className="min-w-0"><button type="button" onClick={onNovo} className={cn("group/zero grid h-full min-h-[172px] w-full place-content-center justify-items-center gap-2.5 rounded-[26px] text-[14px] font-bold ring-2 ring-inset ring-[#E6DDCD] transition-colors hover:bg-white/60 dark:ring-[#2d3347] dark:hover:bg-[#192131]", FOCO)}><span className="grid size-[54px] place-items-center rounded-full bg-[#FF6B2C] text-[#171614] transition-transform duration-300 motion-safe:group-hover/zero:rotate-90"><Plus aria-hidden className="h-6 w-6" /></span>Novo passeio</button></li>
        </ul>
    );
}

/** Três jeitos de começar: o arquivo do parque, o texto colado ou uma ficha em branco. */
export function NovoPasseio({ lendo, texto, onTexto, onArquivo, onLer, onEmBranco, onVoltar }: { /** O que a IA está lendo agora. */ lendo: string | null; texto: string; onTexto: (t: string) => void; onArquivo: (f: File) => void; onLer: () => void; onEmBranco: () => void; onVoltar: () => void }) {
    return (
        <div>
            <div className="mb-3 flex items-center gap-2.5"><Voltar onClick={onVoltar} /><h3 className="font-titulo text-[16px] font-semibold">Novo passeio</h3></div>
            {lendo ? (
                <div role="status" className="grid gap-2.5">
                    <div className={cn("relative grid h-[170px] place-items-center overflow-hidden rounded-[22px] bg-[#EFE8DB] dark:bg-[#1e2536]", MUDO)}><FileText aria-hidden className="h-[54px] w-[54px]" strokeWidth={1.5} /><span aria-hidden className="absolute inset-x-0 h-[120px] border-b-[3px] border-[#FF6B2C] bg-[linear-gradient(transparent,rgba(255,107,44,0.24))] motion-safe:animate-[folha-le_1.5s_cubic-bezier(.5,0,.5,1)_infinite] motion-reduce:hidden" /></div>
                    <b className="break-words text-[14px] font-bold">Lendo {lendo}</b><p className={cn("text-[13.5px] leading-5", MUDO)}>Leva uns 20 segundos.</p>
                    {[90, 72, 84, 50].map((w, i) => <span key={w} aria-hidden style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }} className="h-[13px] animate-pulse rounded-[7px] bg-[#E6DDCD] motion-reduce:animate-none dark:bg-[#2d3347]" />)}
                </div>
            ) : (
                <>
                    <Solta titulo="Soltar o PDF ou a foto do folheto" texto="A IA lê e preenche a ficha" aceita="application/pdf,image/*" onArquivo={onArquivo} />
                    <p className={cn("my-3 text-center text-[14px] font-semibold", MUDO)}>ou</p>
                    <textarea value={texto} onChange={(e) => onTexto(e.target.value)} maxLength={40_000} aria-label="Texto do parque" placeholder="Cole o texto que o parque mandou" className={cn(CAMPO_E, "field-sizing-content max-h-[40dvh] min-h-[130px] resize-y")} />
                    <button type="button" onClick={onLer} disabled={texto.trim().length < 30} className={cn(LARANJA, "mt-2.5 w-full")}>Montar a ficha</button>
                    <button type="button" onClick={onEmBranco} className={cn(CLARO, "mt-2 w-full")}>Escrever do zero</button>
                </>
            )}
        </div>
    );
}

export function Tipos({ tipos, usados, ocupado, onGuardar, onTirar, onFechar }: { tipos: Tipo[]; usados: ReadonlySet<string>; ocupado: boolean; onGuardar: (nome: string, slug: string | null) => Promise<boolean>; onTirar: (slug: string) => void; onFechar: () => void }) {
    const [mexe, setMexe] = useState<{ slug: string; nome: string } | null>(null), [novo, setNovo] = useState("");
    const campo = cn(CAMPO_E, "h-11 min-w-0 flex-1 rounded-[14px] bg-white py-0 font-semibold dark:bg-[#1e2536]");
    return (
        <Janela titulo="Tipos de passeio" texto="São os filtros da tela. Um tipo só sai quando não tem passeio nele." onFechar={onFechar} travada={ocupado}>
            <ul className="grid gap-1.5">
                {tipos.map((t) => mexe?.slug === t.slug ? (
                    <li key={t.slug}><form onSubmit={async (e) => { e.preventDefault(); if (await onGuardar(mexe.nome, t.slug)) setMexe(null); }} className="flex gap-1.5"><input autoFocus value={mexe.nome} onChange={(e) => setMexe({ ...mexe, nome: e.target.value })} maxLength={40} aria-label={`Nome do tipo ${t.nome}`} className={campo} /><button type="submit" disabled={ocupado || !mexe.nome.trim()} className={cn(LARANJA, "px-4")}>Guardar</button></form></li>
                ) : (
                    <li key={t.slug} className="flex min-h-11 items-center gap-1 rounded-[14px] bg-white pl-3.5 pr-0.5 dark:bg-[#1e2536]"><b className="min-w-0 flex-1 truncate text-[14px] font-bold">{t.nome}</b><button type="button" onClick={() => setMexe({ slug: t.slug, nome: t.nome })} aria-label={`Mudar ${t.nome}`} title="Mudar o nome" className={cn(REDONDO, "bg-transparent dark:bg-transparent")}><Pencil aria-hidden className="h-4 w-4" /></button>{!usados.has(t.slug) && <button type="button" onClick={() => onTirar(t.slug)} disabled={ocupado} aria-label={`Tirar ${t.nome}`} title="Tirar" className={cn(REDONDO, "bg-transparent dark:bg-transparent")}><Trash2 aria-hidden className="h-4 w-4" /></button>}</li>
                ))}
            </ul>
            <form onSubmit={async (e) => { e.preventDefault(); if (await onGuardar(novo, null)) setNovo(""); }} className="mt-3 flex gap-1.5"><input value={novo} onChange={(e) => setNovo(e.target.value)} maxLength={40} aria-label="Novo tipo" placeholder="Novo tipo" className={campo} /><button type="submit" disabled={ocupado || !novo.trim()} className={cn(CHIP_M, "min-h-11 bg-white dark:bg-[#1e2536]")}>{ocupado ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Plus aria-hidden className="h-4 w-4" />}Criar</button></form>
        </Janela>
    );
}
