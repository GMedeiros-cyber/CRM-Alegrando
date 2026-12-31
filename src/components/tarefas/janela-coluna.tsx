"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { BOTAO_NEUTRO, BOTAO_PRINCIPAL, CAMPO, FOCO, Janela, Rotulo } from "@/components/ui/janela";
import { SITUACOES, type Lista, type Situacao } from "@/lib/tarefas";
import { plural } from "./partes";

/** Criar, renomear, mudar de lugar e excluir uma coluna do quadro. */
export function JanelaColuna({ lista, listas, quantas, onFechar, onSalvar, onOrdenar, onApagar }: {
    lista: Lista | null; /** Na ordem do quadro. */ listas: Lista[]; /** Tarefas da equipe nesta coluna. */ quantas: number; onFechar: () => void;
    onSalvar: (id: string | null, nome: string, s: Situacao) => Promise<boolean>; onOrdenar: (ids: string[]) => Promise<boolean>; onApagar: (id: string, destino: string) => Promise<boolean>;
}) {
    const [nome, setNome] = useState(lista?.nome ?? ""), [situacao, setSituacao] = useState<Situacao>(lista?.situacao ?? "fazer"), [indo, setIndo] = useState(false), [apagando, setApagando] = useState(false);
    const outras = listas.filter((l) => l.id !== lista?.id), [destino, setDestino] = useState((outras.find((l) => l.situacao === lista?.situacao) ?? outras[0])?.id ?? ""), lugar = lista ? listas.findIndex((l) => l.id === lista.id) : -1;
    async function fazer(f: () => Promise<boolean>, fecha = true) { setIndo(true); const ok = await f(); setIndo(false); if (ok && fecha) onFechar(); }
    function andar(n: number) { const ids = listas.map((l) => l.id); ids.splice(lugar + n, 0, ...ids.splice(lugar, 1)); void fazer(() => onOrdenar(ids), false); }
    const pode = !!nome.trim() && !indo;
    return (
        <Janela titulo={lista ? "Coluna" : "Nova coluna"} onFechar={onFechar} travada={indo} rodape={<><button type="button" onClick={onFechar} disabled={indo} className={cn(BOTAO_NEUTRO, "flex-1")}>Cancelar</button><button type="submit" form="coluna" disabled={!pode} className={cn(BOTAO_PRINCIPAL, "flex-1")}>{indo && <Loader2 className="h-4 w-4 animate-spin" />}Guardar</button></>}>
            <form id="coluna" onSubmit={(e) => { e.preventDefault(); if (pode) void fazer(() => onSalvar(lista?.id ?? null, nome.trim(), situacao)); }} className="space-y-4">
                <div><Rotulo htmlFor="nome-da-coluna">Nome</Rotulo><input id="nome-da-coluna" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} autoFocus={!lista} className={cn(CAMPO, "h-[46px]")} /></div>
                <div>
                    <Rotulo>O que está nela conta como</Rotulo>
                    <div role="group" aria-label="O que está nela conta como" className="flex gap-1 rounded-[16px] bg-[#EFE8DB] p-1 dark:bg-[#1e2536]">{SITUACOES.map((s) => <button key={s.id} type="button" aria-pressed={situacao === s.id} onClick={() => setSituacao(s.id)} className={cn("h-10 flex-1 rounded-[13px] text-[13.5px] font-bold transition-colors", FOCO, situacao === s.id ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]")}>{s.nome}</button>)}</div>
                </div>
                {lista && outras.length > 0 && (
                    <>
                        <div className="flex gap-2"><button type="button" disabled={indo || lugar <= 0} onClick={() => andar(-1)} className={cn(BOTAO_NEUTRO, "min-w-0 flex-1 px-3")}><ArrowLeft className="h-4 w-4" />Para a esquerda</button><button type="button" disabled={indo || lugar >= listas.length - 1} onClick={() => andar(1)} className={cn(BOTAO_NEUTRO, "min-w-0 flex-1 px-3")}>Para a direita<ArrowRight className="h-4 w-4" /></button></div>
                        {apagando ? (
                            <div role="group" aria-label="Excluir a coluna?" className="rounded-[18px] bg-[#FFE7DB] p-3.5 text-[14px] font-semibold text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595]">
                                {quantas > 0 ? <label className="block">Para onde {quantas === 1 ? "vai a tarefa" : `vão as ${quantas} tarefas`} dela?<select value={destino} onChange={(e) => setDestino(e.target.value)} className={cn(CAMPO, "mt-2 h-11")}>{outras.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label> : "Excluir esta coluna? Ela está vazia."}
                                <div className="mt-2.5 flex gap-2"><button type="button" onClick={() => setApagando(false)} disabled={indo} className={cn(BOTAO_NEUTRO, "flex-1 bg-white dark:bg-[#2d3347]")}>Cancelar</button><button type="button" disabled={indo} onClick={() => void fazer(() => onApagar(lista.id, destino))} className={cn(BOTAO_PRINCIPAL, "flex-1")}>Excluir</button></div>
                            </div>
                        ) : <button type="button" onClick={() => setApagando(true)} className={cn("min-h-10 rounded-full px-1 text-[14px] font-bold text-[#B23C0C] hover:underline dark:text-[#FFB595]", FOCO)}>Excluir a coluna{quantas > 0 && ` e mudar ${plural(quantas, "tarefa", "tarefas")}`}</button>}
                    </>
                )}
            </form>
        </Janela>
    );
}
