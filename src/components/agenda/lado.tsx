"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarCheck2, CalendarDays, Check, Loader2, Mail, Plus, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { BOTAO_NEUTRO, BOTAO_PRINCIPAL, FOCO } from "@/components/ui/janela";
import { CANAL_ATIVO } from "@/lib/canal";
import { MOTIVOS, ehMotivo } from "@/lib/quadro";
import { alunosDe, diasEntre, faltam, feriadoEm, horario, maiuscula, mesDe, nomeDoEvento, numeroDoDia, porExtenso, quandoE, type ContratoComData, type EventoDaAgenda } from "@/lib/agenda";
import { Alerta, CARTAO, ENTRA, fundo, Linha, MUDO, PRETO, REDONDO, TITULO, Trilha, Voltar, type EventoNaTela } from "./partes";

const DESTAQUE = "font-titulo text-[56px] font-semibold leading-[54px] tracking-[-0.05em]";
const passeiosDe = (l: EventoNaTela[]) => l.filter((x) => x.e.tipo === "passeio");

/** O que vem por aí: o próximo passeio, contratos que ninguém pôs na agenda e os seguintes. */
export function Proximos({ proximos, contratos, hoje, diaEscolhido, onEvento, onContrato, onAgendar, className }: {
    /** De hoje em diante, em ordem. */ proximos: EventoNaTela[]; contratos: ContratoComData[]; hoje: string;
    /** Só no celular: o dia tocado no calendário e o que há nele. */ diaEscolhido?: { dia: string; itens: EventoNaTela[] };
    onEvento: (id: string) => void; onContrato: (c: ContratoComData) => Promise<unknown>; onAgendar: (dia?: string) => void; className?: string;
}) {
    const [primeiro, ...depois] = passeiosDe(proximos), [todos, setTodos] = useState(false), [pondo, setPondo] = useState<string | null>(null), n = primeiro && Math.max(0, diasEntre(hoje, primeiro.e.dia));
    async function por(c: ContratoComData) { setPondo(c.id); await onContrato(c); setPondo(null); }
    return (
        <div className={cn("min-w-0 gap-3", className)}>
            {diaEscolhido && (
                <section aria-label={maiuscula(porExtenso(diaEscolhido.dia))} className={cn(CARTAO, "sm:col-span-2")}>
                    <h2 className={TITULO}>{maiuscula(porExtenso(diaEscolhido.dia))}{feriadoEm(diaEscolhido.dia) && <span className="text-[#B23C0C] dark:text-[#FFB595]">, {feriadoEm(diaEscolhido.dia)}</span>}</h2>
                    {passeiosDe(diaEscolhido.itens).length > 1 && <Dobrado itens={passeiosDe(diaEscolhido.itens)} />}
                    {diaEscolhido.itens.length ? <div className="mt-1.5">{diaEscolhido.itens.map((x) => <Linha key={x.e.id} item={x} onAbrir={onEvento} />)}</div> : <p className={cn("mt-0.5 text-[14px]", MUDO)}>{diaEscolhido.dia < hoje ? "Nada foi marcado aqui." : "Nada marcado neste dia."}</p>}
                    {diaEscolhido.dia >= hoje && <button type="button" onClick={() => onAgendar(diaEscolhido.dia)} className={cn(BOTAO_NEUTRO, "mt-3")}>Agendar neste dia</button>}
                </section>
            )}
            <section aria-label="Próximo passeio" className={cn(PRETO, ENTRA)}>
                <h2 className={TITULO}>Próximo passeio</h2>
                {primeiro ? (
                    <>
                        <p className="mb-3 mt-2 flex items-end gap-2">{n > 1 ? <><span className={DESTAQUE}>{n}</span><span className="font-titulo text-[16px] font-semibold leading-6">dias</span></> : <span className="font-titulo text-[42px] font-semibold leading-[54px] tracking-[-0.04em]">{n ? "Amanhã" : "Hoje"}</span>}</p>
                        <p className="line-clamp-2 break-words font-titulo text-[19px] font-semibold leading-[25px] tracking-[-0.02em]">{primeiro.e.titulo}</p>
                        <p className="mt-0.5 break-words text-[14px] leading-5 text-[#C9C1B3] dark:text-[#a3b0c4]">{[nomeDoEvento(primeiro.e), primeiro.e.alunos && `${primeiro.e.alunos} alunos`, horario(primeiro.e).toLocaleLowerCase("pt-BR")].filter(Boolean).join(", ")}</p>
                        {primeiro.pe && <Trilha pe={primeiro.pe} escura className="mt-4" />}
                        <div className="mt-2.5 flex items-center justify-between gap-3">
                            <span className="min-w-0 text-[14px] font-bold leading-5">{primeiro.pe?.texto ?? "Sem escola ligada"}</span>
                            <button type="button" onClick={() => onEvento(primeiro.e.id)} className={cn("h-11 shrink-0 rounded-full bg-[#26231F] px-4 text-[14px] font-bold transition-colors hover:bg-[#38342e] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]", FOCO)}>Ver passeio</button>
                        </div>
                    </>
                ) : (
                    <>
                        <p className="mt-2 text-[14px] leading-5 text-[#C9C1B3] dark:text-[#a3b0c4]">Nenhum passeio marcado daqui para a frente.</p>
                        <button type="button" onClick={() => onAgendar()} className={cn(BOTAO_PRINCIPAL, "mt-4")}><Plus className="h-4 w-4" />Agendar</button>
                    </>
                )}
            </section>
            {contratos.length > 0 && (
                <section aria-label="Contratos fora da agenda" className={cn(CARTAO, ENTRA, "delay-75")}>
                    <h2 className={TITULO}>Contratos fora da agenda</h2>
                    <p className={cn("mb-1 text-[13.5px] leading-[19px]", MUDO)}>Já têm data, falta marcar o dia.</p>
                    <ul>
                        {contratos.slice(0, todos ? undefined : 3).map((c) => (
                            <li key={c.id} className="flex min-h-[58px] items-center gap-3">
                                <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-bold leading-5">{c.destino || "Passeio sem destino"}, {numeroDoDia(c.dia)}/{c.dia.slice(5, 7)}</span><span className={cn("block truncate text-[13px] leading-[18px]", MUDO)}>{[c.escola, c.alunos && `${c.alunos} alunos`].filter(Boolean).join(", ")}</span></span>
                                <button type="button" disabled={pondo !== null} onClick={() => void por(c)} aria-label={`Pôr na agenda: ${c.destino || "passeio"}, ${c.escola}`} title="Pôr na agenda" className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EFE8DB] transition-[background-color,color,transform] duration-200 enabled:hover:rotate-90 enabled:hover:bg-[#FF6B2C] enabled:hover:text-[#171614] motion-reduce:enabled:hover:rotate-0 disabled:opacity-60 dark:bg-[#1e2536]", FOCO)}>{pondo === c.id ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <Plus className="h-[18px] w-[18px]" />}</button>
                            </li>
                        ))}
                    </ul>
                    {contratos.length > 3 && <button type="button" aria-expanded={todos} onClick={() => setTodos(!todos)} className={cn("h-10 rounded-full px-2 text-[13px] font-bold text-[#B23C0C] hover:underline dark:text-[#FFB595]", FOCO)}>{todos ? "Mostrar menos" : `Ver os ${contratos.length}`}</button>}
                </section>
            )}
            {depois.length > 0 && (
                <section aria-label="Depois dele" className={cn(CARTAO, ENTRA, "delay-150")}>
                    <h2 className={cn(TITULO, "mb-1")}>Depois dele</h2>
                    {depois.slice(0, 3).map((x) => <Linha key={x.e.id} item={x} onAbrir={onEvento} />)}
                </section>
            )}
        </div>
    );
}

const Dobrado = ({ itens }: { itens: EventoNaTela[] }) => <Alerta icone={TriangleAlert}>{itens.length} passeios no mesmo dia{alunosDe(itens.map((x) => x.e)) > 0 && `, ${alunosDe(itens.map((x) => x.e))} alunos`}. Confira ônibus e monitores.</Alerta>;

export function DoDia({ dia, itens, hoje, onVoltar, onEvento, onAgendar }: { dia: string; itens: EventoNaTela[]; hoje: string; onVoltar: () => void; onEvento: (id: string) => void; onAgendar: (dia: string) => void }) {
    const feriado = feriadoEm(dia), passeios = passeiosDe(itens);
    return (
        <>
            <div className="flex items-center gap-2.5"><Voltar onClick={onVoltar} /><h2 className={cn(TITULO, "min-w-0 flex-1")}>{maiuscula(porExtenso(dia))}</h2></div>
            {feriado && <Alerta icone={CalendarDays}>Feriado: {feriado}. As escolas não costumam ter aula.</Alerta>}
            {passeios.length > 1 && <Dobrado itens={passeios} />}
            {itens.length ? <div className="mt-2.5">{itens.map((x) => <Linha key={x.e.id} item={x} onAbrir={onEvento} />)}</div> : <div className="py-5"><p className="font-titulo text-[20px] font-semibold leading-7">Dia livre</p><p className={cn("text-[14px]", MUDO)}>{dia < hoje ? "Nada foi marcado aqui." : "Nada marcado neste dia."}</p></div>}
            {dia >= hoje && <button type="button" onClick={() => onAgendar(dia)} className={cn(itens.length ? BOTAO_NEUTRO : BOTAO_PRINCIPAL, "mt-2.5 w-full")}>Agendar neste dia</button>}
        </>
    );
}

export function DoEvento({ item, hoje, vizinhos, contrato, onVoltar, voltar, onEditar, onApagar, onPerguntar, onDia }: {
    item: EventoNaTela; hoje: string; /** Outros passeios no mesmo dia. */ vizinhos: number; /** O dia do contrato, quando é outro. */ contrato: string | null;
    onVoltar: () => void; voltar?: string; onEditar: () => void; onApagar: (e: EventoDaAgenda) => Promise<boolean>; onPerguntar: () => void; onDia: (dia: string) => void;
}) {
    const { e, grupo, pe } = item, f = fundo(grupo), nome = nomeDoEvento(e), [apagando, setApagando] = useState<"pergunta" | "indo" | null>(null), proximo = pe?.passos.findIndex((p) => !p.feito) ?? -1, passou = e.ate < hoje;
    return (
        <>
            <div className="mb-3 flex items-center gap-2.5">
                <Voltar onClick={onVoltar} rotulo={voltar} />
                <h2 className={cn(TITULO, "min-w-0 flex-1")}>{e.tipo === "compromisso" ? "Compromisso" : "Passeio"}</h2>
                <button type="button" onClick={onPerguntar} aria-label="Perguntar ao assistente sobre este evento" title="Perguntar ao assistente" className={cn(REDONDO, "bg-[#171614] text-[#FF6B2C] hover:bg-[#2E2B27] dark:bg-[#0c1220] dark:hover:bg-[#2d3347]")}><Sparkles className="h-[18px] w-[18px]" /></button>
            </div>
            <div style={f.style} className={cn("rounded-[22px] p-4", f.className)}>
                <p className="break-words font-titulo text-[22px] font-semibold leading-7 tracking-[-0.02em]">{e.titulo}</p>
                {nome && <p className="break-words text-[14px] font-semibold leading-5">{nome}</p>}
                <div className="mt-3.5 flex flex-wrap items-baseline justify-between gap-x-4 font-titulo text-[15px] font-semibold leading-[22px]"><span>{quandoE(e)}</span><span>{faltam(e.dia, hoje)}</span></div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 font-titulo text-[15px] font-semibold leading-[22px]"><span>{horario(e)}</span>{e.alunos && <span className="tabular-nums">{e.alunos} alunos</span>}</div>
            </div>
            {contrato && !passou && <Alerta icone={TriangleAlert}>O contrato está com o dia {numeroDoDia(contrato)} de {mesDe(contrato)}.<button type="button" onClick={() => onDia(contrato)} className={cn("mt-1 block min-h-8 rounded-full font-bold underline underline-offset-2", FOCO)}>Usar o dia do contrato</button></Alerta>}
            {vizinhos > 0 && <Alerta icone={TriangleAlert}>{vizinhos === 1 ? "Outro passeio no mesmo dia." : `Mais ${vizinhos} passeios no mesmo dia.`}</Alerta>}
            {e.tipo === "passeio" && !e.lead && <Alerta icone={TriangleAlert}>Sem escola ligada.<button type="button" onClick={onEditar} className={cn("mt-1 block min-h-8 rounded-full font-bold underline underline-offset-2", FOCO)}>Ligar a uma escola</button></Alerta>}
            {e.lead?.saiu && !pe && <Alerta icone={TriangleAlert}>Esta escola saiu do funil{ehMotivo(e.lead.saiu) ? `: ${MOTIVOS[e.lead.saiu].toLocaleLowerCase("pt-BR")}` : ""}.</Alerta>}
            {pe && e.tipo === "passeio" && (pe.passos.length > 0 ? (
                <ol aria-label={pe.texto} className="my-3.5">
                    {pe.passos.map((p, i) => (
                        <li key={i} className={cn("relative flex min-h-[35px] items-center gap-2.5 text-[14px] font-semibold", p.feito && MUDO)}>
                            <span aria-hidden className={cn("z-[1] flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full", p.feito ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : i === proximo ? "ring-[6px] ring-inset ring-[#FF6B2C]" : "ring-2 ring-inset ring-[#C9BFAD] dark:ring-[#64748b]")}>{p.feito && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
                            <span className="min-w-0 truncate">{p.nome}</span><span className="sr-only">{p.feito ? ", feito" : ", falta"}</span>
                            {i === proximo && <span className="ml-auto shrink-0 text-[13px] font-bold text-[#B23C0C] dark:text-[#FFB595]">{pe.fase === "vender" ? pe.texto.toLocaleLowerCase("pt-BR") : "é o próximo"}</span>}
                            {i < pe.passos.length - 1 && <span aria-hidden className={cn("absolute left-[10px] top-[28px] h-[15px] w-0.5", p.feito ? "bg-[#171614] dark:bg-white" : "bg-[#DDD2C0] dark:bg-[#3d4a60]")} />}
                        </li>
                    ))}
                </ol>
            ) : <p className="my-3.5 flex items-center gap-2 text-[14px] font-semibold"><CalendarCheck2 className="h-[18px] w-[18px]" />{pe.texto}</p>)}
            {e.observacao && <p className={cn("my-3.5 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-[14px] leading-5", MUDO)}>{e.observacao}</p>}
            {e.convidado && <p className={cn("my-3.5 flex gap-2 text-[13px] leading-[18px]", MUDO)}><Mail className="mt-px h-4 w-4 shrink-0" /><span className="min-w-0 break-words">A escola também vê este evento na agenda dela ({e.convidado}).</span></p>}
            {apagando ? (
                <div role="group" aria-label="Excluir da agenda?" className="mt-3 rounded-[18px] bg-[#FFE7DB] p-3.5 text-[14px] font-semibold text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595]">
                    Excluir da agenda? Some também do Google Agenda.
                    <div className="mt-2.5 flex gap-2"><button type="button" autoFocus onClick={() => setApagando(null)} disabled={apagando === "indo"} className={cn(BOTAO_NEUTRO, "flex-1 bg-white dark:bg-[#2d3347]")}>Cancelar</button><button type="button" disabled={apagando === "indo"} onClick={async () => { setApagando("indo"); if (!(await onApagar(e))) setApagando(null); }} className={cn(BOTAO_PRINCIPAL, "flex-1")}>{apagando === "indo" && <Loader2 className="h-4 w-4 animate-spin" />}Excluir</button></div>
                </div>
            ) : (
                <div className="mt-3.5 flex gap-2">
                    {e.lead && <Link href={`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(e.lead.telefone)}`} className={cn(BOTAO_PRINCIPAL, "min-w-0 flex-1 px-3")}>Abrir conversa</Link>}
                    <button type="button" onClick={onEditar} className={cn(BOTAO_NEUTRO, !e.lead && "flex-1")}>Editar</button>
                    <button type="button" onClick={() => setApagando("pergunta")} aria-label="Excluir da agenda" title="Excluir da agenda" className={cn(BOTAO_NEUTRO, "w-11 shrink-0 px-0 text-[#B23C0C] hover:bg-[#FFE7DB] dark:text-[#FFB595] dark:hover:bg-[#4d3024]")}><Trash2 className="h-[18px] w-[18px]" /></button>
                </div>
            )}
        </>
    );
}
