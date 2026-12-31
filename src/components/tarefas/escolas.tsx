"use client";

import Link from "next/link";
import { Check, Minus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MUDO } from "@/components/agenda/partes";
import { BOTAO_NEUTRO, FOCO } from "@/components/ui/janela";
import type { EtapaDoQuadro } from "@/lib/quadro";
import { diaEMes, type LinhaDoPasseio, type Passo, type Tarefa } from "@/lib/tarefas";
import { corDoPasseio, DiaDoPasseio, plural } from "./partes";

/** Nome que cabe na casa do celular. */
const curto = (n: string) => n.replace(/ (de|para|do|da) .*/i, "").replace(/^E-mail$/i, "Parque");
/** A cor do passeio com tudo feito, a mesma de "Prontos" na Agenda. */
const PRONTA = "#9AD4B4";

export function Escolas({ grade, passos, etapas, hoje, estado, olha, onLimpar, aberta, mexeu, onEscola, onMarcar, onVoltarPasso, onRoteiro, onTentar }: {
    grade: LinhaDoPasseio[]; passos: Passo[]; etapas: EtapaDoQuadro[]; hoje: string;
    /** `sem-agenda`: o Google não respondeu. `sem-roteiro`: a tabela ainda não existe. */ estado: "certo" | "sem-agenda" | "sem-roteiro";
    /** Passos que o assistente está mostrando. */ olha: ReadonlySet<string>; onLimpar: () => void;
    aberta: string | null; /** A casa que acabou de ser marcada. */ mexeu: string | null;
    onEscola: (eventoId: string) => void; onMarcar: (t: Tarefa, onde: HTMLElement) => void; onVoltarPasso: (eventoId: string, passo: Passo) => void; onRoteiro: () => void; onTentar: () => void;
}) {
    if (estado !== "certo") return (
        <div role="alert" className="mx-auto max-w-sm px-6 py-20 text-center">
            <p className="font-titulo text-[18px] font-semibold">{estado === "sem-agenda" ? "A agenda do Google não respondeu" : "O roteiro ainda não foi ligado"}</p>
            <p className={cn("mt-1 text-[14px]", MUDO)}>{estado === "sem-agenda" ? "Sem ela não dá para saber quais passeios vêm aí. As tarefas continuam em Fazer e no Quadro." : "Falta uma atualização no banco. As tarefas continuam em Fazer e no Quadro."}</p>
            {estado === "sem-agenda" && <button type="button" onClick={onTentar} className={cn("mt-4 h-11 rounded-full bg-[#FF6B2C] px-6 text-[14px] font-bold text-[#171614] hover:bg-[#FF8350]", FOCO)}>Tentar de novo</button>}
        </div>
    );
    const abertas = grade.filter((l) => !l.pronta).length, atrasados = grade.reduce((s, l) => s + l.casas.filter((c) => c.tarefa && c.tarefa.situacao !== "feito" && c.tarefa.prazo && c.tarefa.prazo < hoje).length, 0), nomes = passos.filter((p) => olha.has(p.id)).map((p) => p.nome);
    let vez = 0;
    return (
        <div className="@container">
            <div className="mx-1.5 mb-2.5 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2">
                <p className={cn("mr-auto text-[14px] font-semibold", MUDO)}><b className="text-[#171614] dark:text-white">{plural(abertas, "passeio", "passeios")}</b> com o roteiro aberto{atrasados > 0 && <>, <span className="text-[#B23C0C] dark:text-[#FFB595]">{plural(atrasados, "passo atrasado", "passos atrasados")}</span></>}</p>
                {nomes.length > 0 && <button type="button" onClick={onLimpar} aria-label={`Tirar a marca de ${nomes.join(" e ")}`} className={cn("flex h-10 min-w-0 items-center gap-2 rounded-full bg-[#FFE7DB] pl-4 pr-3 text-[13.5px] font-bold text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595]", FOCO)}><span className="truncate">Sem {nomes.length === 1 ? nomes[0].toLocaleLowerCase("pt-BR") : plural(nomes.length, "passo", "passos")}</span><X className="h-4 w-4 shrink-0" /></button>}
                <button type="button" onClick={onRoteiro} className={cn(BOTAO_NEUTRO, "@max-[520px]:w-full")}>Editar roteiro</button>
            </div>
            {!grade.length ? (
                <div className="px-6 py-16 text-center"><p className="font-titulo text-[20px] font-semibold leading-7">Nenhum passeio com escola daqui para a frente</p><p className={cn("mx-auto mt-1 max-w-sm text-[14px]", MUDO)}>Quando um passeio entra na agenda, as tarefas dele nascem aqui, cada uma no seu dia.</p><Link href="/agenda" className={cn(BOTAO_NEUTRO, "mx-auto mt-4 w-fit")}>Abrir a Agenda</Link></div>
            ) : (
                <div style={{ "--q": passos.length } as React.CSSProperties} data-corre className="rounded-[28px] @min-[761px]:overflow-x-auto @min-[761px]:bg-white @min-[761px]:px-2.5 @min-[761px]:pb-2.5 @min-[761px]:pt-2 @min-[761px]:dark:bg-[#192131]">
                    <div aria-hidden className={cn("hidden items-end gap-1.5 px-2 pb-2.5 pt-1.5 text-center text-[13px] font-bold leading-[17px] @min-[761px]:grid", COLUNAS, MUDO)}>
                        <span className="text-left">Escola</span>{passos.map((p) => <span key={p.id} className={cn("break-words transition-opacity duration-300", olha.size > 0 && (olha.has(p.id) ? "text-[#B23C0C] dark:text-[#FFB595]" : "opacity-40"))}>{p.nome}<span className="block text-[12px] font-medium">{p.diasAntes ? `${plural(p.diasAntes, "dia", "dias")} antes` : "no dia"}</span></span>)}<span />
                    </div>
                    <ul>
                        {grade.map(({ passeio: p, casas, feitas, total, pronta }, n) => (
                            <li key={p.eventoId} aria-label={`${p.escola.nome}, ${p.titulo}`} style={{ animationDelay: `${Math.min(n, 12) * 35}ms` }} className={cn(
                                "grid grid-cols-3 gap-1.5 rounded-[24px] p-2.5 transition-colors duration-300 animate-in fade-in slide-in-from-bottom-2 fill-mode-both motion-reduce:animate-none max-[339px]:grid-cols-2 @max-[760px]:mb-2",
                                "@min-[761px]:items-center @min-[761px]:rounded-[20px] @min-[761px]:py-[5px] @min-[761px]:pl-[5px] @min-[761px]:pr-2", COLUNAS_LARGAS,
                                pronta ? "bg-[#DCEFE4] dark:bg-[#23392f]" : "bg-white hover:bg-white @min-[761px]:hover:bg-[#F6F1E7] dark:bg-[#192131] dark:hover:bg-[#192131] @min-[761px]:dark:hover:bg-[#141c2c]", aberta === p.eventoId && "shadow-[inset_0_0_0_2.5px_#FF6B2C]",
                            )}>
                                <button type="button" onClick={() => onEscola(p.eventoId)} className={cn("col-span-2 mb-1 flex min-w-0 items-center gap-[11px] rounded-[16px] text-left @min-[761px]:col-span-1 @min-[761px]:mb-0", FOCO)}>
                                    <DiaDoPasseio dia={p.dia} cor={pronta ? PRONTA : corDoPasseio(p, etapas)} grande />
                                    <span className="min-w-0"><span className="block truncate text-[14.5px] font-bold leading-5">{p.escola.nome}</span><span className={cn("block truncate text-[13px] leading-[18px]", pronta ? "text-[#2b2925] dark:text-[#d5e6dc]" : MUDO)}>{[p.titulo, p.alunos && `${p.alunos} alunos`].filter(Boolean).join(", ")}</span></span>
                                </button>
                                <span className={cn("self-center whitespace-nowrap pr-1 text-right text-[13.5px] font-bold tabular-nums max-[339px]:col-span-2 max-[339px]:-mt-1 max-[339px]:mb-0.5 max-[339px]:pl-1 max-[339px]:text-left @min-[761px]:order-last", !pronta && MUDO)}>{pronta ? "Pronta" : `${feitas} de ${total}`}</span>
                                {casas.map(({ passo, tarefa: t }) => {
                                    const destaca = olha.has(passo.id) && !!t && t.situacao !== "feito";
                                    return <Casa key={passo.id} passo={passo} t={t} escola={p.escola.nome} hoje={hoje} pronta={pronta} lava={!!t && mexeu === t.id} olha={destaca ? vez++ : null} apagada={olha.size > 0 && !olha.has(passo.id)} onMarcar={onMarcar} onVoltar={() => onVoltarPasso(p.eventoId, passo)} />;
                                })}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
const COLUNAS = "grid-cols-[minmax(200px,1.6fr)_repeat(var(--q),minmax(82px,1fr))_70px]";
const COLUNAS_LARGAS = "@min-[761px]:grid-cols-[minmax(200px,1.6fr)_repeat(var(--q),minmax(82px,1fr))_70px]";

function Casa({ passo, t, escola, hoje, pronta, lava, olha, apagada, onMarcar, onVoltar }: { passo: Passo; t: Tarefa | null; escola: string; hoje: string; pronta: boolean; lava: boolean; olha: number | null; /** O assistente está mostrando outro passo. */ apagada: boolean; onMarcar: (t: Tarefa, onde: HTMLElement) => void; onVoltar: () => void }) {
    const BASE = cn("relative flex h-[58px] w-full min-w-0 flex-col items-center justify-center gap-px overflow-hidden rounded-[14px] px-1 text-[13px] font-bold leading-4 transition-[background-color,color,box-shadow,transform,opacity] duration-200 motion-safe:active:scale-[0.94] @min-[761px]:h-11", apagada && "opacity-40 hover:opacity-100 focus-visible:opacity-100", FOCO), nome = <span className="max-w-full truncate text-[12px] font-semibold @min-[761px]:hidden">{curto(passo.nome)}</span>;
    if (!t) return <button type="button" onClick={onVoltar} aria-label={`${passo.nome}, ${escola}: não precisa. Voltar a pedir`} title="Não precisa neste passeio. Toque para voltar a pedir" className={cn(BASE, "text-[#8F8573] hover:bg-[#EFE8DB] dark:text-[#64748b] dark:hover:bg-[#2d3347]")}>{nome}<Minus aria-hidden className="h-4 w-4" /></button>;
    const feita = t.situacao === "feito", atrasada = !feita && !!t.prazo && t.prazo < hoje, eHoje = !feita && t.prazo === hoje, ate = t.prazo ? diaEMes(t.prazo) : "sem dia";
    return (
        <button
            type="button" aria-pressed={feita} onClick={(e) => onMarcar(t, e.currentTarget)} aria-label={`${passo.nome}, ${escola}: ${feita ? "feito" : atrasada ? `atrasado, era para ${ate}` : t.prazo ? `até ${ate}` : ate}`} title={feita ? "Feito" : atrasada ? `Atrasado, era para ${ate}` : t.prazo ? `Até ${ate}` : "Sem dia"}
            style={olha !== null ? { animationDelay: `${olha * 60}ms` } : undefined}
            className={cn(BASE,
                feita ? (pronta ? "bg-[#9AD4B4] text-[#171614]" : "bg-[#EFE8DB] hover:bg-[#E6DDCD] dark:bg-[#2d3347] dark:hover:bg-[#3d4a60]")
                    : atrasada ? "bg-[#FF6B2C] text-[#171614] hover:bg-[#FF8350]" : eHoje ? "text-[#B23C0C] shadow-[inset_0_0_0_2.5px_#FF6B2C] dark:text-[#FFB595]" : cn("shadow-[inset_0_0_0_1.5px_#E6DDCD] hover:text-[#171614] hover:shadow-[inset_0_0_0_2.5px_#FF6B2C] dark:shadow-[inset_0_0_0_1.5px_#2d3347] dark:hover:text-white", MUDO),
                olha !== null && "shadow-[inset_0_0_0_2.5px_#FF6B2C] fill-mode-both motion-safe:animate-[agenda-pisca_.7s_both]",
            )}
        >
            {nome}{feita ? <Check aria-hidden className={cn("h-4 w-4", lava && "motion-safe:animate-[tarefa-pula_.45s_both]")} strokeWidth={2.6} /> : <span className="tabular-nums">{eHoje ? "Hoje" : t.prazo ? diaEMes(t.prazo) : "Sem dia"}</span>}
            {lava && feita && <span aria-hidden className="absolute inset-0 bg-[#FF6B2C] motion-safe:animate-[tarefa-lava_.6s_both] motion-reduce:hidden" />}
        </button>
    );
}
