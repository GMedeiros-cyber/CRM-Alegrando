"use client";

import { useState } from "react";
import { Bot, Check, SlidersHorizontal, UserRound, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { filtrarLabels, type Label } from "@/lib/types/labels";
import { LabelSearch } from "@/components/labels/label-search";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type FiltroIa = "todos" | "ia_ativa" | "manual";
export type FiltroTipo = "todos" | "grupos";

const ORDENS = [
    { valor: "recent", rotulo: "Mais recente" },
    { valor: "oldest", rotulo: "Mais antiga" },
    { valor: "az", rotulo: "A a Z" },
    { valor: "za", rotulo: "Z a A" },
];
const RECORTES = [
    { ia: "ia_ativa" as const, rotulo: "Jade ativa", icone: Bot },
    { ia: "manual" as const, rotulo: "Só equipe", icone: UserRound },
];

const FOCO = "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]";

export interface FiltrosListaProps {
    ordem: string;
    onOrdem: (v: string) => void;
    ia: FiltroIa;
    onIa: (v: FiltroIa) => void;
    tipo: FiltroTipo;
    onTipo: (v: FiltroTipo) => void;
    tags: string[];
    onTags: (ids: string[]) => void;
    todasAsTags: Label[];
}

function Opcao({ ligada, onClick, children }: { ligada: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            aria-pressed={ligada}
            onClick={onClick}
            className={cn(
                "flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold transition-colors",
                FOCO,
                ligada
                    ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]"
                    : "bg-[#F6F1E7] text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#2d3347] dark:text-[#cbd5e1] dark:hover:bg-[#3d4a60]",
            )}
        >
            {children}
        </button>
    );
}

function Titulo({ children }: { children: React.ReactNode }) {
    return <p className="mb-1.5 mt-4 text-[12.5px] font-semibold text-[#676057] first:mt-0 dark:text-[#94a3b8]">{children}</p>;
}

/** Ordem, tipo, Jade e tags num painel só. Antes eram dois menus lado a lado. */
export function FiltrosLista(p: FiltrosListaProps) {
    const [aberto, setAberto] = useState(false);
    const [busca, setBusca] = useState("");
    const ligados = (p.ia !== "todos" ? 1 : 0) + (p.tipo !== "todos" ? 1 : 0) + p.tags.length;
    // A busca esconde linhas, NUNCA a seleção: tag marcada continua valendo.
    const visiveis = filtrarLabels(p.todasAsTags, busca);

    return (
        <Popover open={aberto} onOpenChange={(v) => { if (v) setBusca(""); setAberto(v); }}>
            <PopoverTrigger
                aria-label={ligados ? `Ordenar e filtrar, ${ligados} ligados` : "Ordenar e filtrar"}
                title="Ordenar e filtrar"
                className={cn(
                    "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] transition-colors",
                    FOCO,
                    ligados
                        ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]"
                        : "bg-white text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:text-[#cbd5e1] dark:hover:bg-[#2d3347]",
                )}
            >
                <SlidersHorizontal className="h-[18px] w-[18px]" />
                {ligados > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#FF6B2C] px-1 text-[11px] font-extrabold text-[#171614]">
                        {ligados}
                    </span>
                )}
            </PopoverTrigger>
            <PopoverContent
                align="end"
                sideOffset={8}
                collisionPadding={12}
                className="flex max-h-[min(620px,var(--radix-popover-content-available-height))] w-[320px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[22px] border-[#E6DDCD] bg-white p-0 dark:border-[#3d4a60] dark:bg-[#1e2536]"
            >
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                    <Titulo>Ordenar</Titulo>
                    <div className="grid grid-cols-2 gap-1.5">
                        {ORDENS.map((o) => (
                            <Opcao key={o.valor} ligada={p.ordem === o.valor} onClick={() => p.onOrdem(o.valor)}>{o.rotulo}</Opcao>
                        ))}
                    </div>

                    <Titulo>Mostrar só</Titulo>
                    <div className="flex flex-wrap gap-1.5">
                        <Opcao ligada={p.tipo === "grupos"} onClick={() => p.onTipo(p.tipo === "grupos" ? "todos" : "grupos")}>
                            <Users className="h-4 w-4" /> Grupos
                        </Opcao>
                        {RECORTES.map((r) => (
                            <Opcao key={r.ia} ligada={p.ia === r.ia} onClick={() => p.onIa(p.ia === r.ia ? "todos" : r.ia)}>
                                <r.icone className="h-4 w-4" /> {r.rotulo}
                            </Opcao>
                        ))}
                    </div>

                    <Titulo>Tags</Titulo>
                    {p.todasAsTags.length === 0 ? (
                        <p className="text-[13px] text-[#676057] dark:text-[#94a3b8]">Nenhuma tag criada ainda.</p>
                    ) : (
                        <>
                            {p.todasAsTags.length > 6 && <LabelSearch value={busca} onChange={setBusca} className="px-0" />}
                            <div className="-mx-2">
                                {visiveis.length === 0 && (
                                    <p className="px-2 py-2 text-[13px] text-[#676057] dark:text-[#94a3b8]">Nenhuma tag com “{busca}”.</p>
                                )}
                                {visiveis.map((l) => {
                                    const ligada = p.tags.includes(l.id);
                                    return (
                                        <button
                                            key={l.id}
                                            type="button"
                                            role="checkbox"
                                            aria-checked={ligada}
                                            onClick={() => p.onTags(ligada ? p.tags.filter((x) => x !== l.id) : [...p.tags, l.id])}
                                            className={cn("flex min-h-10 w-full items-center gap-2.5 rounded-xl px-2 text-left text-[13.5px] font-medium text-[#171614] hover:bg-[#F6F1E7] dark:text-[#cbd5e1] dark:hover:bg-[#2d3347]", FOCO)}
                                        >
                                            <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-[7px] border-[1.5px]", ligada ? "border-[#171614] bg-[#171614] text-white dark:border-white dark:bg-white dark:text-[#171614]" : "border-[#A89E8C] dark:border-[#64748b]")}>
                                                {ligada && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                                            </span>
                                            <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10" style={{ backgroundColor: l.color }} />
                                            <span className="min-w-0 flex-1 truncate">{l.name}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </div>
                {ligados > 0 && (
                    <div className="border-t border-[#E6DDCD] p-2 dark:border-[#3d4a60]">
                        <button
                            type="button"
                            onClick={() => { p.onIa("todos"); p.onTipo("todos"); p.onTags([]); }}
                            className={cn("h-11 w-full rounded-2xl text-[13.5px] font-bold text-[#B23C0C] hover:bg-[#FFE7DB] dark:text-[#FF9A6E] dark:hover:bg-[#2d3347]", FOCO)}
                        >
                            Limpar filtros
                        </button>
                    </div>
                )}
            </PopoverContent>
        </Popover>
    );
}

/** O que está ligado, à vista: lista menor que o normal sem explicação parece defeito. */
export function FiltrosLigados(p: Pick<FiltrosListaProps, "ia" | "onIa" | "tipo" | "onTipo" | "tags" | "onTags" | "todasAsTags">) {
    const itens: { chave: string; rotulo: string; tirar: () => void; cor?: string }[] = [];
    if (p.tipo === "grupos") itens.push({ chave: "tipo", rotulo: "Grupos", tirar: () => p.onTipo("todos") });
    if (p.ia !== "todos") itens.push({ chave: "ia", rotulo: p.ia === "ia_ativa" ? "Jade ativa" : "Só equipe", tirar: () => p.onIa("todos") });
    for (const id of p.tags) {
        const tag = p.todasAsTags.find((l) => l.id === id);
        itens.push({ chave: id, rotulo: tag?.name ?? "Tag", cor: tag?.color, tirar: () => p.onTags(p.tags.filter((x) => x !== id)) });
    }
    if (itens.length === 0) return null;
    return (
        <div className="mt-2 flex flex-wrap gap-1.5">
            {itens.map((i) => (
                <button
                    key={i.chave}
                    type="button"
                    onClick={i.tirar}
                    aria-label={`Tirar filtro ${i.rotulo}`}
                    className={cn("flex h-8 max-w-full items-center gap-1.5 rounded-full bg-[#FFE7DB] pl-3 pr-2 text-[12px] font-semibold text-[#171614] hover:bg-[#FFD9C6] dark:bg-[#2d3347] dark:text-white dark:hover:bg-[#3d4a60]", FOCO)}
                >
                    {i.cor && <span className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/10" style={{ backgroundColor: i.cor }} />}
                    <span className="truncate">{i.rotulo}</span>
                    <X className="h-3.5 w-3.5 shrink-0" />
                </button>
            ))}
        </div>
    );
}
