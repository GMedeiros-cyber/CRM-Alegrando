"use client";

import { Mail, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ContagensAbas, ListaAba } from "@/lib/actions/leads";

/**
 * Listas de Conversas: Todas, Aguardando, Não lidas, favoritos e e-mails.
 *
 * As contagens vêm junto da lista e refletem busca e tags — não os filtros de
 * Grupos/IA, que rodam no cliente. Por isso não mudam ao trocar de aba: elas
 * descrevem a base, não o recorte.
 *
 * Favoritos e E-mails são só ícone para as cinco caberem em 320px; o nome está
 * no `aria-label` e no `title`. O tamanho segue a COLUNA (`@min-`), que no
 * tablet é mais estreita que no celular.
 */
const ABAS: { valor: ListaAba; rotulo: string; icone?: typeof Star; conta?: (c: ContagensAbas) => number | null }[] = [
    { valor: "todas", rotulo: "Todas" },
    { valor: "aguardando", rotulo: "Aguardando", conta: (c) => c.aguardando },
    { valor: "nao_lidas", rotulo: "Não lidas", conta: (c) => c.naoLidas },
    { valor: "favoritos", rotulo: "Favoritos", icone: Star },
    { valor: "emails", rotulo: "E-mails recebidos", icone: Mail, conta: (c) => c.emails },
];

export interface ListasTabBarProps {
    aba: ListaAba;
    onChange: (aba: ListaAba) => void;
    contagens: ContagensAbas;
    carregando: boolean;
}

export function ListasTabBar({ aba, onChange, contagens, carregando }: ListasTabBarProps) {
    return (
        <div role="tablist" aria-label="Filtrar conversas" className="-mx-1 mt-2 flex gap-1 overflow-x-auto p-1 [scrollbar-width:none] @min-[345px]:gap-[5px]">
            {ABAS.map(({ valor, rotulo, icone: Icone, conta }) => {
                // Sem a contagem (migration pendente) a aba filtraria para vazio.
                if (valor === "aguardando" && contagens.aguardando === null && !carregando) return null;
                const ativa = aba === valor;
                // Some enquanto carrega: contagem velha ao lado de lista nova é
                // pior do que contagem nenhuma.
                const n = carregando ? 0 : (conta?.(contagens) ?? 0);
                return (
                    <button
                        key={valor}
                        type="button"
                        role="tab"
                        aria-selected={ativa}
                        aria-label={n > 0 ? `${rotulo}, ${n}` : rotulo}
                        title={rotulo}
                        onClick={() => onChange(ativa ? "todas" : valor)}
                        className={cn(
                            "flex h-9 items-center shrink-0 justify-center gap-1 whitespace-nowrap rounded-full px-[7px] text-[11px] font-semibold @min-[345px]:px-2.5 @min-[345px]:text-[12px] transition-colors md:h-8",
                            "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]",
                            ativa
                                ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]"
                                : "bg-white text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:text-[#cbd5e1] dark:hover:bg-[#2d3347]",
                        )}
                    >
                        {Icone ? <Icone className="h-3.5 w-3.5" /> : rotulo}
                        {n > 0 && (
                            <span className={cn("font-bold", !ativa && valor === "aguardando" && "text-[#B23C0C] dark:text-[#FF9A6E]")}>
                                {n > 99 ? "99+" : n}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}
