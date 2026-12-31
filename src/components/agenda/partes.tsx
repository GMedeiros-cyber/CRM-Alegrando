"use client";

import { memo, type ReactNode } from "react";
import { useDraggable } from "@dnd-kit/core";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { corDoGrupo, DIAS_CURTOS, diaDaSemana, horario, mesDe, nomeDoEvento, numeroDoDia, quandoE, type Andamento, type EventoDaAgenda, type Grupo } from "@/lib/agenda";

/** Peças da Agenda. */
export const MUDO = "text-[#676057] dark:text-[#a3b0c4]";
export const CARTAO = "min-w-0 rounded-[28px] bg-white p-[18px] dark:bg-[#192131]";
export const PRETO = "min-w-0 rounded-[28px] bg-[#171614] p-[18px] text-white dark:bg-[#0c1220]";
export const TITULO = "font-titulo text-[16px] font-semibold leading-[22px] tracking-[-0.01em]";
export const ENTRA = "duration-500 animate-in fade-in slide-in-from-bottom-4 fill-mode-both motion-reduce:animate-none";
export const REDONDO = cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EFE8DB] transition-colors hover:bg-[#E6DDCD] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]", FOCO);
export type EventoNaTela = { e: EventoDaAgenda; grupo: Grupo; pe: Andamento | null };

/** Fundo do evento: a cor da fase no Kanban ou, sem fase, um tom neutro. */
export function fundo(grupo: Grupo): { style?: { backgroundColor: string }; className: string } {
    const cor = corDoGrupo(grupo);
    if (cor) return { style: { backgroundColor: cor }, className: "text-[#171614]" };
    return { className: grupo === "compromisso" ? "bg-[#DDD2C0] text-[#171614] dark:bg-[#3d4a60] dark:text-white" : "bg-white text-[#171614] ring-[1.5px] ring-inset ring-[#B9AE9B] dark:bg-[#1e2536] dark:text-white dark:ring-[#64748b]" };
}
export const rotuloDo = ({ e, pe }: EventoNaTela) => [e.titulo, nomeDoEvento(e), quandoE(e), horario(e), e.alunos && `${e.alunos} alunos`, pe?.texto].filter(Boolean).join(", ");

/** O evento dentro do calendário. A linha embaixo mostra quanto do caminho já foi feito. */
export const Pilula = memo(function Pilula({ item, apagada, passou, nova, className, style, onAbrir, solta, children }: {
    item: EventoNaTela; /** Fora do filtro ligado. */ apagada?: boolean; passou?: boolean; nova?: boolean; className?: string; style?: React.CSSProperties; onAbrir?: (id: string) => void; /** A cópia que segue o ponteiro. */ solta?: boolean; children?: ReactNode;
}) {
    const { e, grupo, pe } = item, f = fundo(grupo), feitos = pe?.passos.length ? pe.passos.filter((p) => p.feito).length / pe.passos.length : null;
    return (
        <button
            type="button"
            tabIndex={solta ? -1 : undefined}
            onClick={onAbrir && ((x) => { x.stopPropagation(); onAbrir(e.id); })}
            aria-label={rotuloDo(item)}
            title={[e.titulo, nomeDoEvento(e)].filter(Boolean).join(", ")}
            style={{ ...f.style, ...style }}
            className={cn(
                "relative flex min-h-[29px] w-full min-w-0 items-center gap-1.5 overflow-hidden rounded-[12px] px-2.5 pb-[6px] pt-0.5 text-left text-[13px] font-bold leading-[18px] transition-[transform,opacity,box-shadow] duration-200 hover:-translate-y-px hover:shadow-[0_5px_14px_rgba(23,22,20,0.16)] motion-reduce:hover:translate-y-0",
                f.className, FOCO, feitos === null && "pb-0.5", passou && "opacity-60", apagada && "opacity-20", nova && "motion-safe:animate-[agenda-nasce_.55s_cubic-bezier(.2,1.5,.4,1)]", solta && "rotate-[-2.5deg] shadow-[0_14px_34px_rgba(23,22,20,0.3)]", className,
            )}
        >
            {children ?? <><span className="min-w-0 flex-1 truncate">{e.titulo}</span>{e.alunos && <span className="hidden shrink-0 text-[12px] tabular-nums @min-[780px]:inline">{e.alunos}</span>}</>}
            {feitos !== null && <span aria-hidden className="absolute inset-x-2.5 bottom-1 h-[2.5px] overflow-hidden rounded-full bg-[#171614]/20"><span style={{ width: `${feitos * 100}%` }} className="block h-full rounded-full bg-[#171614] transition-[width] duration-500" /></span>}
        </button>
    );
});

/** Dá para arrastar o evento que ainda vai acontecer. Quem usa teclado muda o dia em Editar. */
export function Arrastavel({ id, chave, parado, className, style, children }: { id: string; /** O mesmo evento aparece em mais de um dia. */ chave: string; parado: boolean; className?: string; style?: React.CSSProperties; children: ReactNode }) {
    const { setNodeRef, listeners, isDragging } = useDraggable({ id: chave, data: { evento: id }, disabled: parado });
    return <div ref={setNodeRef} {...listeners} style={style} className={cn("min-w-0 [-webkit-touch-callout:none]", className, isDragging && "opacity-25")}>{children}</div>;
}

export function Trilha({ pe, escura, className }: { pe: Andamento; escura?: boolean; className?: string }) {
    if (!pe.passos.length) return null;
    return (
        <div aria-hidden className={cn("flex gap-[3px]", className)}>
            {pe.passos.map((p, i) => <span key={i} className={cn("h-[7px] flex-1 overflow-hidden rounded-full", escura ? "h-[9px] bg-[#38342e] dark:bg-[#2d3347]" : "bg-[#E6DDCD] dark:bg-[#2d3347]")}>{p.feito && <span style={{ animationDelay: `${i * 70}ms` }} className={cn("block h-full rounded-full duration-500 animate-in slide-in-from-left-full fill-mode-both motion-reduce:animate-none", escura ? "bg-[#FF6B2C]" : "bg-[#171614] dark:bg-white")} />}</span>)}
        </div>
    );
}

/** O dia num quadradinho da cor do evento. */
export function BlocoDoDia({ item, grande }: { item: EventoNaTela; grande?: boolean }) {
    const f = fundo(item.grupo), { dia } = item.e;
    return (
        <span aria-hidden style={f.style} className={cn("flex shrink-0 flex-col items-center justify-center", f.className, grande ? "h-[58px] w-[58px] rounded-[16px]" : "h-11 w-11 rounded-[14px]")}>
            <span className={cn("font-titulo font-semibold tabular-nums", grande ? "text-[22px] leading-6" : "text-[17px] leading-[18px]")}>{numeroDoDia(dia)}</span>
            <span className="text-[12px] font-bold leading-[13px]">{grande ? DIAS_CURTOS[diaDaSemana(dia)] : mesDe(dia).slice(0, 3)}</span>
        </span>
    );
}

/** Uma linha de evento nas listas do lado. */
export function Linha({ item, onAbrir }: { item: EventoNaTela; onAbrir: (id: string) => void }) {
    const { e, pe } = item, baixo = e.tipo === "compromisso" ? horario(e) : [nomeDoEvento(e) ?? "Sem escola ligada", pe && pe.texto.toLocaleLowerCase("pt-BR")].filter(Boolean).join(", ");
    return (
        <button type="button" onClick={() => onAbrir(e.id)} aria-label={rotuloDo(item)} className={cn("-mx-2 flex min-h-[58px] w-[calc(100%+16px)] items-center gap-3 rounded-[18px] px-2 py-1.5 text-left transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#141c2c]", FOCO)}>
            <BlocoDoDia item={item} />
            <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-bold leading-5">{e.titulo}</span><span className={cn("block truncate text-[13px] leading-[18px]", MUDO)}>{baixo}</span></span>
        </button>
    );
}

export const Voltar = ({ onClick, rotulo = "Voltar" }: { onClick: () => void; rotulo?: string }) => <button type="button" onClick={onClick} aria-label={rotulo} title={rotulo} className={REDONDO}><ArrowLeft className="h-[18px] w-[18px]" /></button>;
export const Alerta = ({ icone: Icone, children }: { icone: React.ComponentType<{ className?: string }>; children: ReactNode }) => (
    <div className="mt-2.5 flex gap-2.5 rounded-[18px] bg-[#FFE7DB] px-3.5 py-3 text-[13.5px] font-semibold leading-[19px] text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595]"><Icone className="mt-px h-[18px] w-[18px] shrink-0" /><div className="min-w-0">{children}</div></div>
);
