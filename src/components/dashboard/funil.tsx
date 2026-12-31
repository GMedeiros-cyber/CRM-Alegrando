"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { nomeDaEtapa } from "@/lib/previa-conversa";
import { FASES, reais, somaDosPasseios, type EtapaDoQuadro, type LeadDoQuadro } from "@/lib/quadro";
import { Carregando, Cartao, Conta, MUDO, NaoDeu, SEM_REDE, useEntrou, type Estado } from "./partes";

/** Quantos leads há em cada fase, com as etapas que mais juntam gente. */
export function Funil({ quadro, onTentar }: { quadro: Estado<{ etapas: EtapaDoQuadro[]; leads: LeadDoQuadro[]; parados: number }>; onTentar: () => void }) {
    const pronto = quadro !== null && quadro !== "erro" ? quadro : null, valor = pronto ? somaDosPasseios(pronto.leads) : 0;
    const fases = pronto ? FASES.map((f) => {
        const etapas = pronto.etapas.filter((e) => e.fase === f.id).map((e) => ({ nome: nomeDaEtapa(e.nome), n: pronto.leads.filter((l) => l.etapaId === e.id).length }));
        return { ...f, existe: etapas.length > 0, n: etapas.reduce((s, e) => s + e.n, 0), etapas: etapas.filter((e) => e.n > 0).sort((a, b) => b.n - a.n) };
    }).filter((f) => f.existe) : [];
    const maior = Math.max(1, ...fases.map((f) => f.n));
    const notas = pronto ? [valor > 0 && `${reais(valor)} em passeios`, pronto.parados > 0 && `${pronto.parados} ${pronto.parados === 1 ? "parado" : "parados"} há mais de 90 dias fora da conta`].filter(Boolean) : [];
    return (
        <Cartao titulo="Onde estão os leads" conta={pronto?.leads.length} ir={{ rotulo: "Abrir o Kanban", href: "/kanban" }} ordem={3}>
            {quadro === null ? <Carregando linhas={2} /> : quadro === "erro" ? <NaoDeu texto={`Não deu para carregar o quadro. ${SEM_REDE}`} onTentar={onTentar} /> : (
                <>
                    <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(145px,100%),1fr))] gap-1.5">
                        {fases.map((f) => (
                            <li key={f.id} className="min-w-0">
                                <Link href={`/kanban?fase=${f.id}`} aria-label={`${f.nome}: ${f.n} ${f.n === 1 ? "lead" : "leads"}. Ver no Kanban`} className={cn("flex h-full flex-col rounded-[20px] bg-[#F6F1E7] px-4 pb-4 pt-3 transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-[#FFE7DB] motion-reduce:hover:translate-y-0 dark:bg-[#141c2c] dark:hover:bg-[#4d3024]", FOCO)}>
                                    <span className="flex flex-wrap items-baseline justify-between gap-x-2"><span className="text-[14px] font-bold">{f.nome}</span><span className="font-titulo text-[28px] font-semibold leading-[34px] tracking-[-0.03em]"><Conta valor={f.n} /></span></span>
                                    <Trilho parte={f.n / maior} />
                                    <span className={cn("line-clamp-2 text-[13px] leading-[18px]", MUDO)}>{f.etapas.length ? f.etapas.map((e) => `${e.nome} ${e.n}`).join(", ") : "Ninguém nesta fase"}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                    {notas.length > 0 && <p className={cn("mt-3 text-[13px]", MUDO)}>{notas.join(". ")}.</p>}
                </>
            )}
        </Cartao>
    );
}
function Trilho({ parte }: { parte: number }) {
    const entrou = useEntrou();
    return <span aria-hidden className="mb-2.5 mt-2 block h-2.5 overflow-hidden rounded-full bg-[#E6DDCD] dark:bg-[#2d3347]"><span style={{ width: entrou && parte > 0 ? `${Math.max(2, parte * 100)}%` : 0 }} className="block h-full rounded-r-[4px] bg-[#FF6B2C] transition-[width] duration-[900ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none" /></span>;
}
