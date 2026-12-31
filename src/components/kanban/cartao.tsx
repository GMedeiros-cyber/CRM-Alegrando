"use client";

import { memo } from "react";
import { ArrowLeftRight, Bot, Check, Clock, Plus, Snowflake, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { AvatarLead } from "@/components/conversas/avatar-lead";
import { dataCurta, type TaskItem } from "@/lib/ficha";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { tempoDeEspera } from "@/lib/previa-conversa";
import { esperaResposta, estaEsfriando, previaDoCartao, proximoPasso, reais, rotuloDoPrazo, situacaoDoPrazo, type LeadDoQuadro } from "@/lib/quadro";
import { nomeDoLead } from "./use-quadro";

export type Pessoa = { id: string; nome: string };
export interface AcoesDoCartao {
    onAbrir: (id: string) => void;
    onPasso: (id: string) => void;
    onFeito: (id: string, t: TaskItem) => void;
    /** Só no celular, onde não se arrasta. */
    onMover?: (id: string) => void;
    onPerguntar?: (id: string) => void;
}

const muda = "text-[#676057] dark:text-[#a3b0c4]";
const selo = "inline-flex h-[22px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11.5px] font-bold";
export const primeiras = (nome: string) => nome.trim().charAt(0).toLocaleUpperCase("pt-BR");

/** Espera, frio ou há quantos dias está na etapa: um de cada vez, o que mais importa. */
export function Situacao({ lead, diasLimite, agora }: { lead: LeadDoQuadro; diasLimite: number; agora: number }) {
    if (esperaResposta(lead, agora)) return <span className={cn(selo, "relative bg-[#FFE7DB] text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595]")} title="Esperando resposta"><Clock className="h-3 w-3" strokeWidth={2.4} />{tempoDeEspera(new Date(lead.esperandoDesde!), agora)}<span className="sr-only"> esperando resposta</span></span>;
    if (estaEsfriando(lead, diasLimite, agora)) return <span className={cn(selo, "bg-[#E3E9F9] text-[#3B56A6] dark:bg-[#283659] dark:text-[#B9C9F5]")} title={`Mais de ${diasLimite} dias sem novidade`}><Snowflake className="h-3 w-3" strokeWidth={2.4} />Esfriando</span>;
    if (!lead.etapaDesde) return null;
    const dias = Math.floor((agora - new Date(lead.etapaDesde).getTime()) / 86_400_000);
    return <span className={cn("text-[12px] font-semibold", muda)}>{dias < 1 ? "Chegou hoje" : `${dias}d na etapa`}</span>;
}

export const Cartao = memo(function Cartao({ lead, diasLimite, agora, atendente, aberto, sugerido, etapa, solto, onAbrir, onPasso, onFeito, onMover, onPerguntar }: {
    lead: LeadDoQuadro;
    diasLimite: number;
    agora: number;
    atendente?: Pessoa;
    aberto?: boolean;
    /** O assistente tem uma mudança esperando decisão neste lead. */
    sugerido?: boolean;
    /** Nome da etapa, na lista do celular. */
    etapa?: string;
    /** A cópia que segue o mouse. */
    solto?: boolean;
} & AcoesDoCartao) {
    const nome = nomeDoLead(lead), hoje = diaEmSaoPaulo(new Date(agora));
    const p = lead.passeio, passo = proximoPasso(lead.tarefas), prazo = situacaoDoPrazo(passo?.prazo ?? null, hoje);
    const detalhes = p ? [p.data && dataCurta(p.data, hoje), p.alunos && `${p.alunos} alunos`].filter(Boolean).join(", ") : "";
    return (
        <article
            data-cartao={solto ? undefined : lead.id}
            aria-label={nome}
            className={cn(
                "relative shrink-0 select-none rounded-[20px] bg-white p-3 pb-2.5 text-[#171614] transition-[box-shadow,transform] duration-150 dark:bg-[#1e2536] dark:text-white",
                solto ? "rotate-3 scale-[1.03] cursor-grabbing shadow-[0_26px_50px_rgba(23,22,20,0.28)]" : "hover:-translate-y-px hover:shadow-[0_8px_22px_rgba(23,22,20,0.11)] motion-reduce:hover:translate-y-0",
                aberto && "ring-2 ring-inset ring-[#FF6B2C]",
                sugerido && !aberto && "outline-2 -outline-offset-2 outline-dashed outline-[#FF6B2C]",
            )}
        >
            {/* O cartão inteiro abre a ficha; os botões de dentro ficam por cima. */}
            <button type="button" onClick={() => onAbrir(lead.id)} aria-label={`Abrir ${nome}`} className={cn("absolute inset-0 rounded-[20px]", FOCO)} />
            <div className="pointer-events-none flex items-center gap-2.5">
                <AvatarLead telefone={lead.telefone} nome={lead.nome} fotoUrl={lead.fotoUrl} grupo={false} className="h-[34px] w-[34px] text-[12px]" />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-bold leading-[17px]" title={nome}>{nome}</p>
                    <p className={cn("truncate text-[12px] font-medium leading-[17px]", muda)}>{previaDoCartao(lead)}</p>
                </div>
            </div>
            {etapa && <p className={cn("pointer-events-none mt-2 text-[12px] font-semibold", muda)}>{etapa}</p>}
            {p && (
                <div className="pointer-events-none mt-2.5">
                    <div className="flex items-baseline gap-2">
                        <p className="min-w-0 flex-1 truncate text-[13px] font-bold">{p.destino || "Sem destino"}</p>
                        {p.valor !== null && <p className="shrink-0 font-titulo text-[13.5px] font-semibold tabular-nums tracking-[-0.02em]">{reais(p.valor)}</p>}
                    </div>
                    {detalhes && <p className={cn("text-[12px]", muda)}>{detalhes}</p>}
                </div>
            )}
            {passo ? (
                <div className={cn("relative mt-2.5 flex min-h-8 items-center rounded-[12px] pr-2.5 text-[12px] font-semibold",
                    prazo === "atrasada" ? "bg-[#FBE3E0] text-[#A3231A] dark:bg-[#4d2a2c] dark:text-[#FFB4AC]"
                        : prazo === "hoje" ? "bg-[#FFE7DB] text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595]"
                            : "bg-[#F6F1E7] dark:bg-[#141c2c]", "pointer-events-none")}>
                    <button
                        type="button"
                        onClick={() => onFeito(lead.id, passo)}
                        disabled={passo.id.startsWith("temp-")}
                        aria-label={`Marcar como feita: ${passo.text}`}
                        title="Marcar como feita"
                        className={cn("group/feito pointer-events-auto flex h-8 w-9 shrink-0 items-center justify-center rounded-[12px] [@media(hover:none)]:h-10 [@media(hover:none)]:w-10", FOCO)}
                    >
                        <span className="flex h-4 w-4 items-center justify-center rounded-[5px] border-2 border-current"><Check className="h-3 w-3 opacity-0 transition-opacity group-hover/feito:opacity-100" strokeWidth={3.5} /></span>
                    </button>
                    <span className="min-w-0 flex-1 truncate" title={passo.text}>{passo.text}</span>
                    {passo.prazo && <span className="ml-1.5 shrink-0 whitespace-nowrap font-bold">{rotuloDoPrazo(passo.prazo, hoje)}</span>}
                </div>
            ) : (
                <button type="button" onClick={() => onPasso(lead.id)} aria-label={`Definir próximo passo de ${nome}`} className={cn("relative mt-2.5 flex min-h-8 w-full items-center gap-2 rounded-[12px] px-2.5 text-left text-[12px] font-semibold shadow-[inset_0_0_0_1px_#E6DDCD] transition-colors hover:bg-[#F6F1E7] dark:shadow-[inset_0_0_0_1px_#3d4a60] dark:hover:bg-[#2d3347] [@media(hover:none)]:min-h-10", muda, FOCO)}>
                    <Plus className="h-3.5 w-3.5 shrink-0" />Definir próximo passo
                </button>
            )}
            <div className="pointer-events-none relative mt-2 flex min-h-[22px] items-center gap-1.5">
                {atendente && <span title={`Quem atende: ${atendente.nome}`} className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#EFE8DB] text-[10.5px] font-bold dark:bg-[#2d3347]"><span aria-hidden>{primeiras(atendente.nome)}</span><span className="sr-only">Quem atende: {atendente.nome}</span></span>}
                <Situacao lead={lead} diasLimite={diasLimite} agora={agora} />
                <span className="ml-auto flex items-center gap-1">
                    {lead.labels.slice(0, 4).map((t) => <span key={t.id} title={t.name} className="h-2 w-2 rounded-full ring-1 ring-black/10 dark:ring-white/20" style={{ backgroundColor: t.color }} />)}
                    {lead.labels.length > 0 && <span className="sr-only">Tags: {lead.labels.map((t) => t.name).join(", ")}</span>}
                </span>
                {lead.iaAtiva && <span title="A Jade está respondendo" className="flex items-center gap-1 text-[12px] font-semibold text-[#3B56A6] dark:text-[#B9C9F5]"><Bot className="h-3.5 w-3.5" />Jade</span>}
                {onPerguntar && !solto && (
                    <button type="button" onClick={() => onPerguntar(lead.id)} aria-label={`Perguntar ao assistente sobre ${nome}`} title="Perguntar ao assistente" className={cn("pointer-events-auto -my-1 flex h-8 w-8 items-center justify-center rounded-[11px] text-[#B23C0C] transition-colors hover:bg-[#FFE7DB] dark:text-[#FFB595] dark:hover:bg-[#4d3024] [@media(hover:none)]:h-10 [@media(hover:none)]:w-10", !onMover && "-mr-1", FOCO)}>
                        <Sparkles className="h-4 w-4" />
                    </button>
                )}
                {onMover && (
                    <button type="button" onClick={() => onMover(lead.id)} aria-label={`Mover ${nome}`} className={cn("pointer-events-auto ml-1 flex h-10 items-center gap-1.5 rounded-full bg-[#EFE8DB] px-4 text-[12.5px] font-bold dark:bg-[#2d3347]", FOCO)}>
                        <ArrowLeftRight className="h-3.5 w-3.5" />Mover
                    </button>
                )}
            </div>
        </article>
    );
});
