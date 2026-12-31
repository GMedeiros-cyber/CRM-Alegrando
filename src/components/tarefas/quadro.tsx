"use client";

import { memo, useMemo, useState } from "react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useSensor, useSensors } from "@dnd-kit/core";
import { MoreHorizontal, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { MUDO } from "@/components/agenda/partes";
import { FOCO } from "@/components/ui/janela";
import { Area, embaixo } from "@/components/ui/soltar";
import { somarDias } from "@/lib/quadro";
import { nomeDaSituacao, ordemNaColuna, quando, SITUACOES, type Lista, type Situacao, type Tarefa } from "@/lib/tarefas";
import { plural, Rostos, type PessoaNaTela } from "./partes";

/** `id: null`: ninguém criou a coluna ainda, mas há (ou pode haver) tarefa nesta situação. */
export type Coluna = Omit<Lista, "id"> & { id: string | null; chave: string };
const PERTO_DIAS = 7, FEITAS = 12;

/** Todas as listas da equipe, na ordem dela, e uma coluna para a situação que não tem nenhuma. */
export function colunasDe(listas: Lista[]): Coluna[] {
    const colunas: Coluna[] = [...listas].sort((a, b) => a.posicao - b.posicao).map((l) => ({ ...l, chave: l.id }));
    SITUACOES.forEach(({ id: s, nome }, ordem) => {
        if (colunas.some((c) => c.situacao === s)) return;
        const antes = colunas.findIndex((c) => SITUACOES.findIndex((x) => x.id === c.situacao) > ordem);
        colunas.splice(antes < 0 ? colunas.length : antes, 0, { id: null, chave: s, nome, situacao: s, posicao: 0 });
    });
    return colunas;
}

export function Quadro({ tarefas, listas, pessoas, hoje, aberta, onAbrir, onSoltar, onColuna, onEscolas }: {
    tarefas: Tarefa[]; listas: Lista[]; pessoas: ReadonlyMap<string, PessoaNaTela>; hoje: string; aberta: string | null;
    onAbrir: (id: string) => void; onSoltar: (t: Tarefa, s: Situacao, listaId: string | null) => void; /** `null`: coluna nova. */ onColuna: (l: Lista | null) => void; onEscolas: () => void;
}) {
    const [arrasto, setArrasto] = useState<{ id: string; sobre: string | null } | null>(null), [todas, setTodas] = useState<ReadonlySet<string>>(new Set());
    const sensores = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 260, tolerance: 8 } }));
    const colunas = useMemo(() => colunasDe(listas), [listas]);
    const { por, depois } = useMemo(() => {
        const por = new Map<string, Tarefa[]>(colunas.map((c) => [c.chave, []])), primeira = new Map(SITUACOES.map(({ id }) => [id, colunas.find((c) => c.situacao === id)!.chave])), perto = somarDias(hoje, PERTO_DIAS), semanaPassada = somarDias(hoje, -PERTO_DIAS);
        let depois = 0;
        for (const t of tarefas) {
            // O roteiro de passeio distante encheria o quadro: ele mora em Escolas até chegar perto.
            if (t.passoId && t.situacao === "fazer" && t.prazo && t.prazo > perto) { depois++; continue; }
            if (t.passoId && t.situacao === "feito" && (!t.feitaEm || t.feitaEm < semanaPassada)) continue;
            por.get((t.listaId && por.has(t.listaId) ? t.listaId : primeira.get(t.situacao))!)!.push(t);
        }
        for (const l of por.values()) l.sort(ordemNaColuna);
        return { por, depois };
    }, [tarefas, colunas, hoje]);
    const daVez = arrasto && tarefas.find((t) => t.id === arrasto.id);
    return (
        <DndContext
            id="tarefas" sensors={sensores} collisionDetection={embaixo} onDragStart={({ active }) => setArrasto({ id: String(active.id), sobre: null })} onDragCancel={() => setArrasto(null)}
            onDragOver={({ over }) => setArrasto((a) => a && { ...a, sobre: over ? String(over.id) : null })}
            onDragEnd={({ active, over }) => {
                setArrasto(null);
                const t = tarefas.find((x) => x.id === active.id), c = colunas.find((x) => `col:${x.chave}` === over?.id);
                if (t && c && !por.get(c.chave)!.includes(t)) onSoltar(t, c.situacao, c.id);
            }}
        >
            {colunas.map((c) => <Area key={c.chave} id={`col:${c.chave}`} />)}
            <div data-corre className="-mx-3.5 grid auto-cols-[82vw] grid-flow-col items-start gap-3 overflow-x-auto px-3.5 pb-1 [scrollbar-width:none] max-md:snap-x max-md:snap-mandatory md:mx-0 md:auto-cols-[minmax(250px,1fr)] md:px-0">
                {colunas.map((c) => {
                    const l = por.get(c.chave)!, visiveis = c.situacao === "feito" && !todas.has(c.chave) ? l.slice(0, FEITAS) : l, sobre = arrasto?.sobre === `col:${c.chave}`;
                    return (
                        <section key={c.chave} data-solta={`col:${c.chave}`} aria-label={c.nome} className={cn("min-h-[300px] min-w-0 snap-center rounded-[26px] p-2 pt-2.5 transition-[background-color,box-shadow] md:min-h-[calc(100dvh-240px)]", sobre ? "bg-[#FFE7DB] shadow-[inset_0_0_0_2.5px_#FF6B2C] dark:bg-[#4d3024]" : "bg-[#EFE8DB] dark:bg-[#192131]")}>
                            <h2 className="flex min-h-10 items-center gap-2 pl-2 font-titulo text-[16px] font-semibold leading-6">
                                <span className="min-w-0 truncate">{c.nome}</span><span className={cn("tabular-nums", MUDO)}>{l.length}</span>
                                {c.id && <button type="button" onClick={() => onColuna(listas.find((x) => x.id === c.id)!)} aria-label={`Mudar a coluna ${c.nome}`} title="Mudar a coluna" className={cn("ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]", MUDO, FOCO)}><MoreHorizontal className="h-[18px] w-[18px]" /></button>}
                            </h2>
                            {visiveis.map((t, i) => <Cartao key={t.id} t={t} vez={i} pessoas={pessoas} hoje={hoje} aberta={aberta === t.id} onAbrir={onAbrir} />)}
                            {!l.length && <p className={cn("px-2 pb-3.5 pt-1.5 text-[14px]", MUDO)}>Arraste uma tarefa para cá.</p>}
                            {l.length > visiveis.length && <button type="button" onClick={() => setTodas((s) => new Set([...s, c.chave]))} className={cn("min-h-11 w-full rounded-full text-[14px] font-bold hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]", MUDO, FOCO)}>Ver mais {l.length - visiveis.length}</button>}
                            {depois > 0 && c.chave === colunas.find((x) => x.situacao === "fazer")!.chave && <button type="button" onClick={onEscolas} className={cn("min-h-11 w-full rounded-full px-3 text-[14px] font-bold hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]", MUDO, FOCO)}>Mais {plural(depois, "do roteiro, para depois", "do roteiro, para depois")}</button>}
                        </section>
                    );
                })}
            </div>
            <button type="button" onClick={() => onColuna(null)} className={cn("mt-2 flex min-h-11 items-center gap-2 rounded-full pl-2.5 pr-4 text-[14px] font-bold transition-colors hover:bg-[#EFE8DB] dark:hover:bg-[#1e2536]", MUDO, FOCO)}><Plus className="h-[18px] w-[18px]" />Nova coluna</button>
            <DragOverlay dropAnimation={null} zIndex={60}>{daVez && <Miolo t={daVez} pessoas={pessoas} hoje={hoje} className="rotate-[-2.5deg] cursor-grabbing shadow-[0_18px_40px_rgba(23,22,20,0.28)]" />}</DragOverlay>
        </DndContext>
    );
}

const Cartao = memo(function Cartao({ t, vez, aberta, onAbrir, ...resto }: { t: Tarefa; vez: number; pessoas: ReadonlyMap<string, PessoaNaTela>; hoje: string; aberta: boolean; onAbrir: (id: string) => void }) {
    const { setNodeRef, listeners, isDragging } = useDraggable({ id: t.id });
    return (
        <div ref={setNodeRef} {...listeners} style={{ animationDelay: `${Math.min(vez, 12) * 25}ms` }} className={cn("mb-1.5 duration-300 animate-in fade-in slide-in-from-bottom-2 fill-mode-both [-webkit-touch-callout:none] motion-reduce:animate-none", isDragging && "opacity-25")}>
            <button type="button" data-abre-tarefa={t.id} onClick={() => onAbrir(t.id)} className={cn("block w-full rounded-[18px] text-left", FOCO)}>
                <Miolo t={t} {...resto} className={cn("transition-[transform,box-shadow] duration-200 hover:shadow-[0_8px_20px_rgba(23,22,20,0.1)] motion-safe:hover:-translate-y-0.5", aberta && "shadow-[inset_0_0_0_2.5px_#FF6B2C]")} />
            </button>
        </div>
    );
});
function Miolo({ t, pessoas, hoje, className }: { t: Tarefa; pessoas: ReadonlyMap<string, PessoaNaTela>; hoje: string; className?: string }) {
    const feita = t.situacao === "feito", atrasada = !feita && !!t.prazo && t.prazo < hoje;
    return (
        <span className={cn("block select-none rounded-[18px] bg-white px-3.5 py-3 dark:bg-[#1e2536]", className)}>
            <span className={cn("block break-words text-[14.5px] font-bold leading-5", feita && cn("line-through", MUDO))}>{t.texto}</span>
            <span className={cn("block truncate text-[13.5px] leading-[19px]", MUDO)}>{t.escola?.nome ?? (t.observacao.split("\n")[0] || "Equipe")}</span>
            <span className="mt-2 flex min-h-[26px] items-center justify-between gap-2">
                <span className={cn("text-[13.5px] font-bold", atrasada ? "text-[#B23C0C] dark:text-[#FFB595]" : MUDO)}>{feita ? <span className="sr-only">{nomeDaSituacao("feito")}</span> : t.prazo ? quando(t.prazo, hoje) : "Sem dia"}</span>
                <Rostos quem={t.quem} pessoas={pessoas} pequeno />
            </span>
        </span>
    );
}
