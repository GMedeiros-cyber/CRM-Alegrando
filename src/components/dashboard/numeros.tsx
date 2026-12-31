"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { emMinutos, legendaDosContatos, mapaDosHorarios, mesesDoPeriodo, PERIODOS, PRIMEIRA_HORA, type Mes, type NumerosDoBanco, type Periodo, type Resposta } from "@/lib/painel";
import { Carregando, Cartao, ComDica, Conta, MUDO, NaoDeu, SEM_REDE, useEntrou, Vazio, type Estado } from "./partes";

const GRANDE = "font-titulo text-[40px] font-semibold leading-[44px] tracking-[-0.04em]";
/** Um tom só, do fundo ao mais forte: cor diferente faria parecer que são coisas diferentes. */
const NIVEIS = ["bg-[#F3EBDD] dark:bg-[#232c40]", "bg-[#FFE3D3] dark:bg-[#3b2e35]", "bg-[#FFCBB0] dark:bg-[#5a3526]", "bg-[#FFAB82] dark:bg-[#86401f]", "bg-[#FF8350] dark:bg-[#b84d1c]", "bg-[#E8541A] dark:bg-[#FF6B2C]", "bg-[#B23C0C] dark:bg-[#FFB595]"];

/** Como estamos indo. O período vale para os três cartões e troca na hora: os três já vieram. */
export function Numeros({ dados, hoje, onTentar }: { dados: Estado<{ completo: boolean; numeros: NumerosDoBanco }>; hoje: string; onTentar: () => void }) {
    const [periodo, setPeriodo] = useState<Periodo>(3);
    const erro = <NaoDeu texto={`Não deu para carregar. ${SEM_REDE}`} onTentar={onTentar} />;
    const falta = <Vazio titulo="Ainda não disponível">Aparece depois da atualização do banco.</Vazio>;
    const pronto = dados !== null && dados !== "erro" ? dados : null;
    return (
        <>
            <div className="mb-3 mt-7 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-titulo text-[22px] font-semibold leading-7 tracking-[-0.02em]">Como estamos indo</h2>
                <div role="group" aria-label="Período" className="flex w-full rounded-[15px] bg-[#EFE8DB] p-1 dark:bg-[#192131] @min-[560px]:w-auto">
                    {PERIODOS.map((p) => <button key={p} type="button" aria-pressed={periodo === p} onClick={() => setPeriodo(p)} className={cn("h-10 flex-1 whitespace-nowrap rounded-[11px] px-3.5 text-[13px] font-semibold transition-colors", FOCO, periodo === p ? "bg-white shadow-sm dark:bg-[#3d4a60]" : "text-[#676057] hover:text-[#171614] dark:text-[#a3b0c4] dark:hover:text-white")}>{p} meses</button>)}
                </div>
            </div>
            <div className="grid grid-cols-1 gap-3 @min-[620px]:grid-cols-2 @min-[1120px]:grid-cols-[5fr_4fr_3fr]">
                <Cartao titulo="Contatos novos" ordem={4} className="@min-[620px]:col-span-2 @min-[1120px]:col-span-1">
                    {dados === null ? <Carregando /> : dados === "erro" ? erro : <Contatos meses={mesesDoPeriodo(dados.numeros.contatos, periodo, hoje)} periodo={periodo} antes={dados.numeros.antes[periodo] ?? null} />}
                </Cartao>
                <Cartao titulo="Quando as escolas escrevem" ordem={5}>
                    {dados === null ? <Carregando /> : dados === "erro" ? erro : pronto?.completo ? <Horarios key={periodo} celulas={pronto.numeros.mapa[periodo] ?? []} /> : falta}
                </Cartao>
                <Cartao titulo="Primeira resposta" ordem={6}>
                    {dados === null ? <Carregando /> : dados === "erro" ? erro : pronto?.completo ? <PrimeiraResposta r={pronto.numeros.resposta[periodo]} /> : falta}
                </Cartao>
            </div>
        </>
    );
}

function Contatos({ meses, periodo, antes }: { meses: Mes[]; periodo: Periodo; antes: number | null }) {
    const maior = Math.max(1, ...meses.map((m) => m.n));
    return (
        <>
            <p className={GRANDE}><Conta valor={meses.reduce((s, m) => s + m.n, 0)} /></p>
            <p className={cn("mt-0.5 text-[14px]", MUDO)}>{legendaDosContatos(meses, periodo, antes)}</p>
            <ComDica className="mt-3 flex flex-1 flex-col">
                <ul aria-label="Contatos por mês" className="flex min-h-[190px] flex-1 gap-0.5">
                    {meses.map((m, i) => <Barra key={m.chave} mes={m} parte={m.n / maior} atual={i === meses.length - 1} escrito={meses.length <= 6 || m.n === maior || i === meses.length - 1} />)}
                </ul>
            </ComDica>
        </>
    );
}
function Barra({ mes, parte, atual, escrito }: { mes: Mes; parte: number; atual: boolean; escrito: boolean }) {
    const entrou = useEntrou(), dito = `${mes.nome}: ${mes.n}`;
    return (
        <li aria-label={dito} data-dica={`${mes.n.toLocaleString("pt-BR")}|${mes.n === 1 ? "contato" : "contatos"} em ${mes.nome}`} className="group/barra flex min-w-0 flex-1 flex-col rounded-[12px] transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#141c2c]">
            <span aria-hidden className="flex min-h-0 flex-1 flex-col items-center justify-end border-b border-[#E6DDCD] pt-5 dark:border-[#2d3347]">
                <span className="relative w-[72%] max-w-14 rounded-t-[8px] transition-[height] duration-700 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none" style={{ height: entrou ? `${parte * 100}%` : 0 }}>
                    {escrito && <b className="absolute inset-x-[-12px] bottom-full mb-1 text-center text-[13px] font-bold leading-4 tabular-nums">{mes.n}</b>}
                    <span className={cn("block h-full rounded-t-[8px] transition-colors group-hover/barra:bg-[#FF8350]", atual ? "bg-[#FF6B2C]" : "bg-[#DDD2C0] dark:bg-[#3d4a60]")} />
                </span>
            </span>
            <span aria-hidden className={cn("truncate pt-1.5 text-center text-[12.5px] leading-[18px]", atual ? "font-bold" : MUDO)}>{mes.curto}</span>
        </li>
    );
}

function Horarios({ celulas }: { celulas: [number, number, number][] }) {
    const { linhas, pico } = mapaDosHorarios(celulas);
    if (!pico) return <Vazio titulo="Nenhuma mensagem neste período" />;
    return (
        <>
            <p className="text-[14px]"><span className={MUDO}>Mais movimento:</span> <b className="font-bold">{pico.texto}</b></p>
            <ComDica className="my-auto pt-3">
                {/* Para quem ouve a tela, o pico já foi dito acima: ler 78 quadrados não ajuda. */}
                <div role="img" aria-label={`Mensagens das escolas por dia da semana e hora. O pico é ${pico.texto}.`} className="grid grid-cols-[32px_repeat(13,minmax(0,1fr))] gap-[3px]">
                    {linhas.map((l, d) => [
                        <span key={l.dia} className={cn("self-center text-[12px] leading-[14px]", MUDO)}>{l.dia}</span>,
                        ...l.celulas.map((c, h) => <span key={`${l.dia}${h}`} data-dica={`${c.n.toLocaleString("pt-BR")}|${c.n === 1 ? "mensagem" : "mensagens"}, ${c.dica}`} style={{ animationDelay: `${(d + h) * 22}ms` }} className={cn("aspect-square max-h-8 w-full rounded-[6px] outline-offset-1 duration-300 animate-in zoom-in-50 fade-in fill-mode-both hover:outline-2 hover:outline-[#171614] motion-reduce:animate-none dark:hover:outline-white", NIVEIS[c.nivel], pico.dia === d && pico.hora === h && "shadow-[0_0_0_2px_#fff,0_0_0_4px_#171614] dark:shadow-[0_0_0_2px_#192131,0_0_0_4px_#fff]")} />),
                    ])}
                    <span />
                    {linhas[0].celulas.map((_, h) => <span key={h} className={cn("whitespace-nowrap text-center text-[12px] leading-[14px]", MUDO)}>{h % 3 ? "" : `${h + PRIMEIRA_HORA}h`}</span>)}
                </div>
            </ComDica>
            <p aria-hidden className={cn("mt-3 flex items-center gap-2 text-[12px]", MUDO)}>Menos<span className="flex gap-[3px]">{NIVEIS.map((n) => <span key={n} className={cn("h-2.5 w-4 rounded-[3px]", n)} />)}</span>Mais</p>
        </>
    );
}

const RISCOS = 31;
function PrimeiraResposta({ r }: { r: Resposta | undefined }) {
    const entrou = useEntrou();
    if (!r?.n) return <Vazio titulo="Nenhuma conversa neste período">Conta quem escreve de segunda a sexta, das 9h às 18h.</Vazio>;
    const parte = r.ate1h / r.n;
    return (
        <>
            <div className="relative mx-auto mt-1 w-full max-w-[236px]">
                <svg viewBox="0 0 236 126" aria-hidden className="block w-full overflow-visible">
                    {Array.from({ length: RISCOS }, (_, i) => {
                        const a = Math.PI * (1 - i / (RISCOS - 1)), c = Math.cos(a), s = Math.sin(a), aceso = entrou && parte > 0 && i / (RISCOS - 1) <= parte;
                        return <line key={i} x1={118 + c * 88} y1={118 - s * 88} x2={118 + c * 110} y2={118 - s * 110} strokeWidth={5} strokeLinecap="round" style={{ transitionDelay: `${i * 22}ms` }} className={cn("transition-[stroke] duration-300 motion-reduce:transition-none", aceso ? "stroke-[#FF6B2C]" : "stroke-[#E6DDCD] dark:stroke-[#2d3347]")} />;
                    })}
                </svg>
                <div className="absolute inset-x-0 bottom-0 text-center">
                    <p className={GRANDE}><Conta valor={Math.round(parte * 100)} sufixo="%" /></p>
                    <p className={cn("text-[14px]", MUDO)}>em até 1 hora</p>
                </div>
            </div>
            <dl className="mt-auto pt-4 text-[14px]">
                {[["Metade recebe em até", r.mediana === null ? "sem resposta" : emMinutos(r.mediana)], ["Ficaram sem resposta", `${r.sem.toLocaleString("pt-BR")} de ${r.n.toLocaleString("pt-BR")}`]].map(([t, v]) => (
                    <div key={t} className="flex justify-between gap-3 border-t border-[#E6DDCD] py-2 dark:border-[#2d3347]"><dt className={MUDO}>{t}</dt><dd className="whitespace-nowrap font-bold tabular-nums">{v}</dd></div>
                ))}
            </dl>
            <p className={cn("text-[12.5px] leading-[17px]", MUDO)}>Só quem escreve de segunda a sexta, das 9h às 18h.</p>
        </>
    );
}
