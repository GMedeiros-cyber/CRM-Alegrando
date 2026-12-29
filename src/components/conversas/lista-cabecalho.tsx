"use client";

import { useState } from "react";
import { MoreHorizontal, Plus, Search, Tag, X, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ContagensAbas, ListaAba } from "@/lib/actions/leads";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ListasTabBar } from "./listas-tab-bar";
import { FiltrosLigados, FiltrosLista, type FiltrosListaProps } from "./filtros-lista";

const FOCO = "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]";

export interface ListaCabecalhoProps {
    busca: string;
    onBusca: (v: string) => void;
    filtros: FiltrosListaProps;
    aba: ListaAba;
    onAba: (aba: ListaAba) => void;
    contagens: ContagensAbas;
    carregandoContagens: boolean;
    onNovoLead: () => void;
    onCriarTag: () => void;
    onRespostas: () => void;
}

/** Topo da lista: título, ações, busca, filtros e abas. Só apresentação. */
export function ListaCabecalho(p: ListaCabecalhoProps) {
    const [menu, setMenu] = useState(false);
    const acoes = [
        { rotulo: "Criar tag", icone: Tag, abrir: p.onCriarTag },
        { rotulo: "Respostas rápidas", icone: Zap, abrir: p.onRespostas },
    ];

    return (
        <div className="@container shrink-0 px-3 pb-3 pt-5">
            <div className="flex items-center justify-between gap-2">
                <h1 className="truncate pl-1 font-titulo text-[20px] @min-[300px]:text-[24px] font-semibold tracking-[-0.02em] text-[#171614] dark:text-white">
                    Conversas
                </h1>
                <div className="flex shrink-0 items-center gap-1.5">
                    <button
                        type="button"
                        onClick={p.onNovoLead}
                        className={cn("flex h-10 items-center gap-1.5 rounded-full bg-[#171614] pl-3 pr-4 text-[13px] font-bold text-white transition-colors hover:bg-[#2E2B27] dark:bg-white dark:text-[#171614] dark:hover:bg-[#cbd5e1]", FOCO)}
                    >
                        <Plus className="h-4 w-4" strokeWidth={2.6} />
                        Novo lead
                    </button>
                    <Popover open={menu} onOpenChange={setMenu}>
                        <PopoverTrigger
                            aria-label="Mais ações"
                            title="Mais ações"
                            className={cn("flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#171614] transition-colors hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:text-[#cbd5e1] dark:hover:bg-[#2d3347]", FOCO)}
                        >
                            <MoreHorizontal className="h-[18px] w-[18px]" />
                        </PopoverTrigger>
                        <PopoverContent
                            align="end"
                            sideOffset={8}
                            collisionPadding={12}
                            // O modal que abre leva o foco; devolvê-lo ao botão o roubaria.
                            onCloseAutoFocus={(e) => e.preventDefault()}
                            className="w-56 rounded-[20px] border-[#E6DDCD] bg-white p-1.5 dark:border-[#3d4a60] dark:bg-[#1e2536]"
                        >
                            {acoes.map((a) => (
                                <button
                                    key={a.rotulo}
                                    type="button"
                                    onClick={() => { setMenu(false); a.abrir(); }}
                                    className={cn("flex h-11 w-full items-center gap-3 rounded-2xl px-3 text-left text-[14px] font-semibold text-[#171614] hover:bg-[#F6F1E7] dark:text-[#cbd5e1] dark:hover:bg-[#2d3347]", FOCO)}
                                >
                                    <a.icone className="h-[17px] w-[17px]" />
                                    {a.rotulo}
                                </button>
                            ))}
                        </PopoverContent>
                    </Popover>
                </div>
            </div>

            <div className="mt-3.5 flex gap-2">
                <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#676057] dark:text-[#94a3b8]" />
                    <input
                        type="text"
                        inputMode="search"
                        value={p.busca}
                        onChange={(e) => p.onBusca(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Escape" && p.busca) p.onBusca(""); }}
                        placeholder="Nome ou telefone"
                        aria-label="Buscar conversa por nome ou telefone"
                        // 16px no toque: abaixo disso o iPhone dá zoom na tela ao focar.
                        className={cn("h-11 w-full rounded-[14px] border border-transparent bg-white pl-10 pr-10 text-[14px] text-[#171614] placeholder:text-[#676057] dark:bg-[#1e2536] dark:text-white dark:placeholder:text-[#94a3b8] [@media(hover:none)]:text-[16px]", FOCO)}
                    />
                    {p.busca && (
                        <button
                            type="button"
                            onClick={() => p.onBusca("")}
                            aria-label="Limpar busca"
                            className={cn("absolute right-0.5 top-0.5 flex h-10 w-10 items-center justify-center rounded-xl text-[#676057] hover:text-[#171614] dark:text-[#94a3b8] dark:hover:text-white", FOCO)}
                        >
                            <X className="h-4 w-4" />
                        </button>
                    )}
                </div>
                <FiltrosLista {...p.filtros} />
            </div>

            <ListasTabBar aba={p.aba} onChange={p.onAba} contagens={p.contagens} carregando={p.carregandoContagens} />
            <FiltrosLigados {...p.filtros} />
        </div>
    );
}
