"use client";

import { useState } from "react";
import { CalendarClock, Check, MessageSquare, X } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { CARTAO, ENTRA, MUDO, PRETO, REDONDO, TITULO, Voltar } from "@/components/agenda/partes";
import { FOCO } from "@/components/ui/janela";
import { CANAL_ATIVO } from "@/lib/canal";
import { mesDe } from "@/lib/agenda";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { contar, quandoSai, type Contato, type Envio, type Ponto, type Situacao } from "@/lib/email/correio";
import { Bolinhas, CLARO, LARANJA, Legenda, plural, Sigla } from "./partes";

const ATRASO_MS = 20 * 60_000;
function Selo({ e, agora }: { e: Envio; agora: Date }) {
    const base = "flex min-h-8 shrink-0 items-center gap-[7px] whitespace-nowrap rounded-full px-3 text-[13px] font-bold", fila = contar(e.pontos, "fila");
    if (e.saindo) return <span className={cn(base, "bg-[#FF6B2C] text-[#171614]")}><i aria-hidden className="size-2 rounded-full bg-[#171614] motion-safe:animate-pulse" />Saindo agora</span>;
    if (fila && e.proximo) { const passou = agora.getTime() - Date.parse(e.proximo) > ATRASO_MS; return <span className={cn(base, "bg-[#FFE7DB] text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595]")}><CalendarClock aria-hidden className="h-4 w-4" />{passou ? `Atrasado, era ${quandoSai(e.proximo, agora)}` : `${fila < e.pontos.length ? `${fila} saem` : "Sai"} ${quandoSai(e.proximo, agora)}`}</span>; }
    if (contar(e.pontos, "parado") === e.pontos.length) return <span className={cn(base, "bg-[#EFE8DB] dark:bg-[#2d3347]")}>Parado</span>;
    return <span className={cn(base, "bg-[#EFE8DB] dark:bg-[#2d3347]")}>{quandoSai(e.ultimo ?? e.criadoEm, agora).split(",")[0].replace(/^./, (c) => c.toLocaleUpperCase("pt-BR"))}</span>;
}

export function ListaDeEnvios({ envios, aberto, nasceu, agora, onAbrir, onNovo }: { envios: Envio[]; aberto: string | null; nasceu: string | null; agora: Date; onAbrir: (id: string) => void; onNovo: () => void }) {
    if (!envios.length) return <div className="mx-auto max-w-[340px] py-20 text-center"><b className="block font-titulo text-[21px] font-semibold leading-7">Nenhum envio ainda</b><p className={cn("mb-5 mt-1 text-[14px]", MUDO)}>Convide várias escolas de uma vez. Cada uma recebe o e-mail com o nome dela.</p><button type="button" onClick={onNovo} className={cn(LARANJA, "mx-auto")}>Fazer o primeiro envio</button></div>;
    return (
        <ul aria-label="Envios" className="space-y-2">
            {envios.map((e, i) => {
                const n = (s: Situacao) => contar(e.pontos, s), todosNaFila = n("fila") === e.pontos.length && !e.saindo;
                return (
                    <li key={e.id} style={{ animationDelay: `${Math.min(i * 45, 400)}ms` }} className={cn("duration-300 animate-in fade-in slide-in-from-bottom-2 fill-mode-both motion-reduce:animate-none", nasceu === e.id && "motion-safe:animate-[tarefa-cai_.6s_both_cubic-bezier(.2,1.2,.4,1)]")}>
                        <button type="button" data-envio={e.id} aria-current={aberto === e.id || undefined} onClick={() => onAbrir(e.id)} className={cn("block w-full rounded-[26px] bg-white p-[15px] text-left transition-shadow hover:shadow-[0_10px_26px_rgba(23,22,20,0.08)] sm:px-[18px] sm:pb-4 sm:pt-[17px] dark:bg-[#192131]", FOCO, aberto === e.id && "ring-[2.5px] ring-inset ring-[#FF6B2C]")}>
                            <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2"><span className="min-w-0 flex-1 basis-[180px]"><span className="block break-words font-titulo text-[18px] font-semibold leading-6 tracking-[-0.02em]">{e.titulo}</span><span className={cn("block text-[14px] leading-5", MUDO)}>{e.publico}</span></span><Selo e={e} agora={agora} /></span>
                            <Bolinhas pontos={e.pontos} />
                            <span className={cn("flex flex-wrap gap-x-4 gap-y-1 text-[14px] font-semibold", MUDO)}>
                                {todosNaFila ? <Legenda s="fila" n={e.pontos.length} texto="vão receber" /> : <><Legenda s="respondeu" n={n("respondeu")} texto={n("respondeu") === 1 ? "respondeu" : "responderam"} /><Legenda s="chegou" n={n("chegou")} texto="sem resposta" />{n("nao") > 0 && <Legenda s="nao" n={n("nao")} texto={n("nao") === 1 ? "não chegou" : "não chegaram"} />}{n("fila") > 0 && <Legenda s="fila" n={n("fila")} texto="na fila" />}{n("parado") > 0 && <Legenda s="parado" n={n("parado")} texto={n("parado") === 1 ? "parado" : "parados"} />}</>}
                            </span>
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}

export function ResumoDosEnvios({ envios, sairam, achados, comEmail, agora, onAchados, className }: { envios: Envio[]; sairam: number; /** Nulo enquanto lê. */ achados: number | null; comEmail: number; agora: Date; onAchados: () => void; className?: string }) {
    const mes = diaEmSaoPaulo(agora).slice(0, 7), doMes = envios.filter((e) => diaEmSaoPaulo(new Date(e.ultimo ?? e.criadoEm)).startsWith(mes)), soma = (s: Situacao) => doMes.reduce((t, e) => t + contar(e.pontos, s), 0), foram = soma("respondeu") + soma("chegou") + soma("nao");
    return (
        <div className={cn("gap-3", className)}>
            <section aria-label="Envios do mês" className={cn(PRETO, ENTRA)}>
                <h2 className={TITULO}>Em {mesDe(`${mes}-01`)}</h2>
                <p className="mt-2 flex items-end gap-2.5"><b className="font-titulo text-[60px] font-semibold leading-[56px] tracking-[-0.055em] tabular-nums">{soma("respondeu")}</b><span className="font-titulo text-[15px] font-semibold leading-6">{soma("respondeu") === 1 ? "respondeu" : "responderam"}</span></p>
                <dl className="mt-3.5 grid grid-cols-3 gap-1.5">{[[foram, foram === 1 ? "enviado" : "enviados"], [soma("nao"), soma("nao") === 1 ? "não chegou" : "não chegaram"], [sairam, sairam === 1 ? "saiu da lista" : "saíram da lista"]].map(([n, t]) => <div key={t} className="flex flex-col-reverse justify-end rounded-[16px] bg-[#2C2A27] px-3 py-2.5 dark:bg-[#1e2536]"><dt className="text-[13px] leading-[17px] text-[#C9C1B3]">{t}</dt><dd className="font-titulo text-[21px] font-semibold leading-[26px] tabular-nums">{n}</dd></div>)}</dl>
            </section>
            {!!achados && (
                <section aria-label="E-mails achados no WhatsApp" className={cn(CARTAO, ENTRA, "[animation-delay:80ms]")}>
                    <h2 className={TITULO}>Tem e-mail escondido no WhatsApp</h2>
                    <p className="mb-3.5 mt-1.5 text-[14px] leading-[21px]"><b>{plural(achados, "contato", "contatos")}</b> sem e-mail na ficha {achados === 1 ? "escreveu" : "escreveram"} o endereço em alguma conversa.</p>
                    <button type="button" onClick={onAchados} className={cn(LARANJA, "w-full")}>{achados === 1 ? "Ver qual é" : `Ver os ${achados}`}</button>
                </section>
            )}
            {achados === 0 && <section aria-label="Contatos com e-mail" className={cn(CARTAO, ENTRA, "[animation-delay:80ms]")}><h2 className={TITULO}>Contatos com e-mail</h2><p className="mt-2 font-titulo text-[44px] font-semibold leading-[46px] tracking-[-0.045em] tabular-nums">{comEmail}</p></section>}
        </div>
    );
}

const PARTE: [Situacao, string][] = [["respondeu", "Responderam"], ["nao", "Não chegaram"], ["fila", "Vão receber"], ["chegou", "Sem resposta"], ["parado", "Parados"]];
function Gente({ titulo, pontos, onAbrir }: { titulo: string; pontos: Ponto[]; onAbrir: (p: Ponto) => void }) {
    const [todos, setTodos] = useState(false), poucos = titulo === "Sem resposta" || titulo === "Vão receber" ? 3 : 5;
    if (!pontos.length) return null;
    return (
        <>
            <h4 className={cn("mb-1 mt-4 text-[13px] font-bold", MUDO)}>{titulo}</h4>
            {(todos ? pontos : pontos.slice(0, poucos)).map((p) => <button key={p.id} type="button" onClick={() => onAbrir(p)} title={p.email} className={cn("-mx-2 flex min-h-[50px] w-[calc(100%+16px)] items-center gap-3 rounded-[16px] px-2 text-left transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#141c2c]", FOCO)}><Sigla nome={p.nome} pequena /><span className="min-w-0 flex-1"><b className="block truncate text-[14px]">{p.nome}</b>{p.s === "nao" && <span className={cn("block truncate text-[13px] leading-[17px]", MUDO)}>{p.erro ?? p.email}</span>}</span></button>)}
            {pontos.length > poucos && <button type="button" onClick={() => setTodos((t) => !t)} className={cn("min-h-10 rounded-[10px] text-[13.5px] font-bold", MUDO, FOCO)}>{todos ? "Mostrar menos" : `e mais ${pontos.length - poucos}`}</button>}
        </>
    );
}
export function DoEnvio({ e, lembrete, agora, voltar, onVoltar, onPonto, onLembrar, onParar, onContinuar, onTentar, onUsar }: { e: Envio; /** Já existe um lembrete deste envio. */ lembrete: Envio | undefined; agora: Date; voltar?: string; onVoltar: () => void; onPonto: (p: Ponto) => void; onLembrar: () => void; onParar: () => void; onContinuar: () => void; onTentar: () => void; onUsar: () => void }) {
    const quem = (s: Situacao) => e.pontos.filter((p) => p.s === s), sem = quem("chegou").length, fila = quem("fila").length, falhas = quem("nao").filter((p) => p.erro).length;
    return (
        <div>
            <div className="mb-1.5 flex items-start gap-2.5"><Voltar onClick={onVoltar} rotulo={voltar} /><h3 className={cn(TITULO, "min-w-0 flex-1 break-words pt-[9px]")}>{e.titulo}</h3></div>
            {fila > 0 && !e.saindo && e.proximo && <div className="mt-3 rounded-[20px] bg-[#FFCDB3] p-4 text-[#171614]"><p className="font-titulo text-[20px] font-semibold leading-[26px] tracking-[-0.02em] first-letter:uppercase">{quandoSai(e.proximo, agora)}</p><p className="text-[14px] font-semibold">{fila === e.pontos.length ? e.publico : `Ainda faltam ${fila}`}. Dá para parar até a hora de sair.</p></div>}
            {PARTE.map(([s, t]) => <Gente key={s} titulo={t} pontos={quem(s)} onAbrir={onPonto} />)}
            <div className="mt-4 flex flex-col gap-2">
                {lembrete ? <p className="flex items-center gap-2 rounded-[18px] bg-[#EFE8DB] px-3.5 py-3 text-[13.5px] font-semibold dark:bg-[#1e2536]"><Check aria-hidden className="h-4 w-4 shrink-0 text-[#2F7D55] dark:text-[#7BD1A0]" strokeWidth={3} />Lembrete {lembrete.proximo ? `marcado para ${quandoSai(lembrete.proximo, agora)}` : "já enviado"}</p>
                    : sem > 0 && !fila && !e.saindo && <button type="button" onClick={onLembrar} className={LARANJA}>{sem === 1 ? "Lembrar quem não respondeu" : `Lembrar os ${sem} que não responderam`}</button>}
                {falhas > 0 && <button type="button" onClick={onTentar} className={CLARO}>{falhas === 1 ? "Tentar de novo o que falhou" : `Tentar de novo os ${falhas} que falharam`}</button>}
                {quem("parado").length > 0 && <button type="button" onClick={onContinuar} className={CLARO}>Continuar o envio</button>}
                {fila > 0 && !e.saindo && <button type="button" onClick={onParar} className={cn(CLARO, "text-[#B3261E] dark:text-[#FFB4AB]")}>Não enviar</button>}
                <button type="button" onClick={onUsar} className={CLARO}>Fazer outro com este texto</button>
            </div>
        </div>
    );
}

export function Achados({ contatos, voltar, onVoltar, onGuardar }: { contatos: Contato[]; voltar?: string; onVoltar: () => void; onGuardar: (itens: { leadId: string; email: string }[]) => Promise<boolean> }) {
    const [fora, setFora] = useState<ReadonlySet<string>>(new Set()), [indo, setIndo] = useState(false), vao = contatos.filter((c) => !fora.has(c.id));
    const trocar = (id: string) => setFora((f) => { const n = new Set(f); if (!n.delete(id)) n.add(id); return n; });
    return (
        <div>
            <div className="mb-2 flex items-center gap-2.5"><Voltar onClick={onVoltar} rotulo={voltar} /><h3 className={TITULO}>{plural(contatos.length, "endereço achado", "endereços achados")}</h3></div>
            <p className={cn("mb-2 text-[14px] leading-5", MUDO)}>Cada um entra na ficha do contato. Tire os que não servem.</p>
            <ul>
                {contatos.map((c) => { const saiu = fora.has(c.id); return (
                    <li key={c.id} className="flex min-h-[54px] items-center gap-2"><span className={cn("flex min-w-0 flex-1 items-center gap-3 transition-opacity", saiu && "opacity-40")}><Sigla nome={c.nome} pequena /><span className="min-w-0 flex-1"><b className="block truncate text-[14px]">{c.nome}</b><span className={cn("block truncate text-[13px] leading-[17px]", MUDO)}>{c.achado!.email}</span></span></span>
                        <Link href={`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(c.telefone)}`} aria-label={`Ver a conversa de ${c.nome}`} title="Ver a conversa" className={REDONDO}><MessageSquare className="h-4 w-4" /></Link>
                        <button type="button" aria-pressed={saiu} onClick={() => trocar(c.id)} aria-label={`Não guardar: ${c.nome}`} title={saiu ? "Guardar este também" : "Não guardar"} className={cn(REDONDO, saiu && "bg-[#171614] text-white hover:bg-[#2E2B27] dark:bg-white dark:text-[#171614]")}><X className="h-4 w-4" /></button></li>
                ); })}
            </ul>
            <div className="sticky bottom-0 bg-white pb-1 pt-3 dark:bg-[#192131]"><button type="button" disabled={!vao.length || indo} onClick={async () => { setIndo(true); if (!(await onGuardar(vao.map((c) => ({ leadId: c.id, email: c.achado!.email }))))) setIndo(false); }} className={cn(LARANJA, "w-full")}>{indo ? "Guardando…" : vao.length === 1 ? "Guardar na ficha" : `Guardar os ${vao.length} nas fichas`}</button></div>
        </div>
    );
}
