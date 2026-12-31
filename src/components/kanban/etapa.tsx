"use client";

import { memo } from "react";
import { useDraggable } from "@dnd-kit/core";
import { Ellipsis } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { nomeDaEtapa } from "@/lib/previa-conversa";
import { corDaFase, reais, somaDosPasseios, type EtapaDoQuadro, type LeadDoQuadro } from "@/lib/quadro";
import { Cartao, type AcoesDoCartao, type Pessoa } from "./cartao";

export interface EtapaProps extends AcoesDoCartao {
    etapa: EtapaDoQuadro;
    /** Já filtrados e em ordem. */
    leads: LeadDoQuadro[];
    /** Quantos há sem o filtro: diz se a etapa está vazia ou só filtrada. */
    total: number;
    pessoas: Map<string, Pessoa>;
    agora: number;
    aberto: string | null;
    /** Leads com mudança do assistente esperando decisão. */
    sugeridos: ReadonlySet<string>;
    /** Algo está sendo arrastado por cima. */
    alvo: "cartao" | "etapa" | null;
    onOpcoes: (e: EtapaDoQuadro) => void;
    /** Celular: a etapa ocupa a tela e não tem cabeçalho nem arrasto. */
    sozinha?: boolean;
    children?: React.ReactNode;
}

/** Cartão que se arrasta. Separado para o resto da lista não redesenhar a cada pixel. */
const Arrastavel = memo(function Arrastavel({ lead, ...resto }: { lead: LeadDoQuadro; diasLimite: number; agora: number; atendente?: Pessoa; aberto: boolean; sugerido: boolean } & AcoesDoCartao) {
    const { setNodeRef, listeners, isDragging } = useDraggable({ id: lead.id, data: { tipo: "cartao" } });
    return (
        <div ref={setNodeRef} {...listeners} className={cn("cursor-grab [-webkit-touch-callout:none]", isDragging && "opacity-25")}>
            <Cartao lead={lead} {...resto} />
        </div>
    );
});

export const Etapa = memo(function Etapa({ etapa, leads, total, pessoas, agora, aberto, sugeridos, alvo, onOpcoes, sozinha, children, ...acoes }: EtapaProps) {
    const { setNodeRef, listeners, isDragging } = useDraggable({ id: `etapa:${etapa.id}`, data: { tipo: "etapa" }, disabled: sozinha });
    const nome = nomeDaEtapa(etapa.nome), valor = somaDosPasseios(leads), vazia = leads.length === 0 && !sozinha && !children;
    const quantos = leads.length === total ? `${total}` : `${leads.length} de ${total}`;
    const nada = total > 0 ? "Ninguém com este filtro." : "Ninguém nesta etapa.";

    if (sozinha) {
        return (
            <section aria-label={nome} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-3.5 pb-24 pt-2.5">
                {leads.map((l) => <Cartao key={l.id} lead={l} diasLimite={etapa.diasLimite} agora={agora} atendente={pessoas.get(l.atendenteId ?? "")} aberto={aberto === l.id} sugerido={sugeridos.has(l.id)} {...acoes} />)}
                {leads.length === 0 && <p className="py-10 text-center text-[13px] text-[#676057] dark:text-[#a3b0c4]">{nada}</p>}
                {children}
            </section>
        );
    }
    return (
        <section
            data-solta={`etapa:${etapa.id}`}
            aria-label={`${nome}, ${quantos} ${total === 1 ? "lead" : "leads"}`}
            className={cn(
                "relative flex h-full shrink-0 flex-col overflow-hidden rounded-[26px] transition-[width,background-color] duration-300 ease-out motion-reduce:transition-none",
                vazia ? (alvo === "cartao" ? "w-[190px]" : "w-[52px]") : "w-[276px]",
                alvo === "cartao" ? "bg-[#FFE7DB] ring-2 ring-inset ring-[#FF6B2C] dark:bg-[#4d3024]" : "bg-[#EFE8DB] dark:bg-[#192131]",
                isDragging && "opacity-40",
            )}
        >
            {alvo === "etapa" && <span aria-hidden className="absolute inset-y-3 left-0 z-10 w-1 rounded-full bg-[#FF6B2C]" />}
            <div ref={setNodeRef} {...listeners} className={cn("flex shrink-0 cursor-grab items-center gap-2", vazia ? "h-full w-full pb-3 pt-[18px] [writing-mode:vertical-rl]" : "pb-0.5 pl-4 pr-2 pt-2.5")}>
                <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: corDaFase(etapa.fase) }} />
                <h2 title={nome} className="min-w-0 truncate font-titulo text-[14.5px] font-semibold tracking-[-0.01em] text-[#171614] dark:text-white">{nome}</h2>
                <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[12px] font-bold tabular-nums text-[#676057] [writing-mode:horizontal-tb] dark:bg-[#1e2536] dark:text-[#a3b0c4]">{quantos}</span>
                <button type="button" onClick={() => onOpcoes(etapa)} aria-label={`Opções de ${nome}`} title="Opções da etapa" className={cn("flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[12px] text-[#676057] transition-colors [writing-mode:horizontal-tb] hover:bg-white dark:text-[#a3b0c4] dark:hover:bg-[#1e2536] [@media(hover:none)]:h-10 [@media(hover:none)]:w-10", vazia ? "mt-auto" : "ml-auto", FOCO)}>
                    <Ellipsis className="h-[18px] w-[18px]" />
                </button>
            </div>
            {!vazia && (
                <>
                    <p className="shrink-0 pb-2.5 pl-[34px] text-[12.5px] font-semibold tabular-nums text-[#676057] dark:text-[#a3b0c4]">{valor > 0 ? reais(valor) : "Sem valor ainda"}</p>
                    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-y-contain px-2 pb-24 [scrollbar-width:none]">
                        {leads.map((l) => <Arrastavel key={l.id} lead={l} diasLimite={etapa.diasLimite} agora={agora} atendente={pessoas.get(l.atendenteId ?? "")} aberto={aberto === l.id} sugerido={sugeridos.has(l.id)} {...acoes} />)}
                        {leads.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-[#676057] dark:text-[#a3b0c4]">{nada}</p>}
                        {children}
                    </div>
                </>
            )}
        </section>
    );
});
