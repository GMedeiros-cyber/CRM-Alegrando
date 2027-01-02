"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { CARTAO, MUDO, TITULO } from "@/components/agenda/partes";
import { CLARO } from "@/components/emails/partes";
import { FOCO } from "@/components/ui/janela";
import type { DadosDoModelo } from "@/lib/actions/modelos";
import { CANAL_ATIVO } from "@/lib/canal";
import { CAMPOS_CONTRATO } from "@/lib/contrato-campos";
import type { Linha } from "@/lib/contrato-previa";
import { dataCurta } from "@/lib/ficha";
import { ESCOLHE, Recado, Solta } from "./partes";

const NOME: Record<string, string> = { escola: "Escola", cnpj: "CNPJ", endereco: "Endereço", representante_escola: "Responsável", destino: "Passeio", data_passeio: "Dia do passeio", qtd_alunos: "Alunos", qtd_professores: "Professores", valor_por_aluno: "Valor por aluno", valor_total: "Valor total", forma_pagamento: "Pagamento", observacoes: "Observações", data_extenso: "Data de hoje" };
const nomeDo = (c: string) => NOME[c] ?? c;
const quandoFoi = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "Data não registrada" : `Enviado em ${d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) })}, ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }).replace(/^0/, "").replace(":00", "h").replace(":", "h")}`; };
const juntar = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} e ${l.at(-1)}`);

export function Contrato({ dados, hoje, lendo, onEnviar, onVoltar, onCopiar }: { dados: DadosDoModelo; hoje: string; /** Nome do arquivo que está sendo conferido. */ lendo: string | null; onEnviar: (f: File) => void; onVoltar: () => void; onCopiar: (campo: string) => void }) {
    const { info, folha, contratos } = dados, [quem, setQuem] = useState<string | null>(contratos[0]?.id ?? null), [foco, setFoco] = useState<string | null>(null), mesa = useRef<HTMLDivElement>(null);
    const c = contratos.find((x) => x.id === quem) ?? null, usados = [...new Set((folha ?? []).flatMap((l) => l.partes.flatMap((p) => ("campo" in p ? [p.campo] : []))))], faltam = c ? usados.filter((k) => !c.dados[k]) : [], daFicha = faltam.some((k) => ["escola", "cnpj", "endereco", "representante_escola"].includes(k));
    const mostrar = (campo: string | null) => { setFoco(campo); if (campo) mesa.current?.querySelector(`[data-campo="${campo}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
    return (
        <div className="grid items-start gap-3.5 @min-[1180px]:grid-cols-[minmax(0,1fr)_356px]">
            <div ref={mesa} className="min-w-0 rounded-[28px] bg-[#EFE8DB] p-2.5 duration-500 animate-in fade-in slide-in-from-bottom-4 motion-reduce:animate-none @min-[760px]:p-[26px] @min-[1180px]:max-h-[calc(100dvh-92px)] @min-[1180px]:overflow-y-auto @min-[1180px]:[scrollbar-width:thin] dark:bg-[#1e2536]">
                {folha?.length ? <Folha folha={folha} dados={c?.dados ?? null} chave={quem ?? "campos"} foco={foco} lendo={!!lendo} /> : <p className={cn("mx-auto max-w-[360px] px-6 py-24 text-center text-[15px] font-semibold leading-6", MUDO)}>{folha ? "O modelo não tem texto para mostrar aqui. Ele continua funcionando no Word." : "Nenhum modelo de contrato ainda. Solte o arquivo do Word ao lado para começar."}</p>}
            </div>
            <div className="grid min-w-0 gap-3.5 @min-[760px]:grid-cols-2 @min-[1180px]:grid-cols-1">
                {folha && (
                    <section aria-label="Ver com os dados de" className={CARTAO}>
                        <h2 className={cn(TITULO, "mb-2.5")}>Ver com os dados de</h2>
                        <select aria-label="Escola" value={quem ?? ""} onChange={(e) => setQuem(e.target.value || null)} className={cn(ESCOLHE, "h-11 w-full text-[14px]")}>
                            <option value="">Nenhuma, só os campos</option>
                            {contratos.map((x) => <option key={x.id} value={x.id}>{x.escola}{x.destino ? `, ${x.destino}` : ""}{x.dia ? `, ${dataCurta(x.dia, hoje)}` : ""}</option>)}
                        </select>
                        {!c ? <p className={cn("mt-2.5 text-[14px] leading-5", MUDO)}>{contratos.length ? "Cada pedaço colorido é trocado pelo dado da escola." : "Quando houver um contrato no CRM, dá para ver a folha com os dados da escola."}</p>
                            : !faltam.length ? <p className={cn("mt-2.5 text-[14px] leading-5", MUDO)}>{usados.length === 1 ? "O campo está preenchido." : `Os ${usados.length} campos estão preenchidos.`}</p>
                                : <>
                                    <Recado className="mt-3">{faltam.length === 1 ? "Falta" : "Faltam"} {juntar(faltam.map((k) => nomeDo(k).toLocaleLowerCase("pt-BR").replace("cnpj", "CNPJ")))} de {c.escola}. No contrato, o lugar sai marcado.</Recado>
                                    <Link href={`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(c.telefone)}`} className={cn(CLARO, "mt-2 min-h-10 text-[13.5px]")}>{daFicha ? "Completar a ficha" : "Completar o contrato"}</Link>
                                </>}
                    </section>
                )}
                <section aria-label="Trocar o modelo" className={CARTAO}>
                    <h2 className={cn(TITULO, "mb-2.5")}>{folha ? "Trocar o modelo" : "Enviar o modelo"}</h2>
                    <Solta titulo="Soltar o Word aqui" texto="ou clicar para escolher" aceita=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" ocupado={!!lendo} onArquivo={onEnviar} />
                    <p role="status" className={cn("mt-2.5 break-words text-[13.5px] font-semibold leading-5", MUDO)}>{lendo ? `Lendo ${lendo}…` : "O CRM confere os campos antes de trocar."}</p>
                    {([["atual", "Em uso"], ["anterior", "Anterior"]] as const).map(([v, nome]) => info[v] && (
                        <div key={v} className="flex min-h-[58px] flex-wrap items-center gap-x-3 gap-y-1.5 py-1.5">
                            <span className="min-w-0 flex-1 basis-[130px]"><b className="block text-[14px] font-bold leading-5">{nome}</b><small className={cn("block text-[13px] leading-[18px]", MUDO)}>{quandoFoi(info[v].atualizadoEm)}</small></span>
                            <span className="flex gap-1.5">
                                <a href={`/api/modelos/contrato${v === "anterior" ? "?versao=anterior" : ""}`} download aria-label={`Baixar o modelo ${v === "atual" ? "em uso" : "anterior"}`} className={cn(CLARO, "min-h-10 px-[15px] text-[13px]")}>Baixar</a>
                                {v === "anterior" && <button type="button" onClick={onVoltar} disabled={!!lendo} className={cn(CLARO, "min-h-10 px-[15px] text-[13px]")}>Voltar para este</button>}
                            </span>
                        </div>
                    ))}
                </section>
                <section aria-label="Campos" className={cn(CARTAO, folha && "@min-[760px]:col-span-2 @min-[1180px]:col-span-1")}>
                    <h2 className={TITULO}>Campos</h2>
                    <p className={cn("text-[14px] leading-5", MUDO)}>Clique para copiar e colar no Word. Na folha, ele acende.</p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {CAMPOS_CONTRATO.map((k) => <button key={k.chave} type="button" title={k.descricao} onClick={() => onCopiar(k.chave)} onMouseEnter={() => mostrar(k.chave)} onMouseLeave={() => setFoco(null)} onFocus={() => mostrar(k.chave)} onBlur={() => setFoco(null)} className={cn("min-h-10 rounded-[13px] bg-[#EFE8DB] px-[11px] text-[13px] font-bold transition-colors hover:bg-[#FF6B2C] hover:text-[#171614] dark:bg-[#1e2536]", FOCO, folha && !usados.includes(k.chave) && "opacity-55")}>{nomeDo(k.chave)}</button>)}
                    </div>
                    {folha && usados.length < CAMPOS_CONTRATO.length && <p className={cn("mt-2 text-[13px] leading-[18px]", MUDO)}>Os mais claros não estão no modelo de hoje.</p>}
                </section>
            </div>
        </div>
    );
}

function Folha({ folha, dados, chave, foco, lendo }: { folha: Linha[]; dados: Record<string, string> | null; chave: string; foco: string | null; lendo: boolean }) {
    // A vez de cada campo na folha, para trocarem um depois do outro.
    const antes = folha.map((_, i) => folha.slice(0, i).reduce((n, l) => n + l.partes.filter((p) => "campo" in p).length, 0));
    return (
        <article aria-label="Contrato" className="relative mx-auto max-w-[720px] overflow-hidden rounded-md bg-white px-5 pb-[34px] pt-[26px] text-[14px] font-medium leading-[22px] text-[#171614] shadow-[0_10px_30px_rgba(23,22,20,0.09)] @min-[760px]:px-[54px] @min-[760px]:pb-[60px] @min-[760px]:pt-[46px] @min-[760px]:text-[14.5px] @min-[760px]:leading-6">
            {folha.map((l, i) => {
                const k0 = antes[i], Nome = l.tipo === "titulo" ? "h3" : "p";
                return (
                    <Nome key={i} className={cn("whitespace-pre-line [overflow-wrap:anywhere]", l.centro && "text-center", l.tipo === "titulo" ? cn("mb-1.5 mt-5 font-titulo text-[15px] font-semibold", i === 0 && "mb-[22px] mt-0 text-[18px] leading-[26px]") : "mb-2.5", l.tipo === "item" && "relative pl-5 before:absolute before:left-1.5 before:content-['•']")}>
                        {l.partes.map((p, j) => {
                            if ("t" in p) return p.t;
                            const v = dados?.[p.campo], n = k0 + l.partes.slice(0, j).filter((x) => "campo" in x).length;
                            return <span key={`${chave}-${j}`} data-campo={p.campo} style={{ animationDelay: `${Math.min(n * 40, 800)}ms` }} className={cn("inline-block max-w-full rounded-[7px] px-1.5 align-baseline font-bold leading-[21px] transition-shadow motion-safe:animate-[campo-troca_.5s_both]", !dados ? "bg-[#F3ECDF]" : v ? "bg-[#E3F1E8]" : "bg-[#FFE7DB] text-[#B23C0C]", foco === p.campo && "ring-[2.5px] ring-[#FF6B2C]")}>{!dados ? nomeDo(p.campo) : v || `Falta: ${nomeDo(p.campo).toLocaleLowerCase("pt-BR").replace("cnpj", "CNPJ")}`}</span>;
                        })}
                    </Nome>
                );
            })}
            {lendo && <span aria-hidden className="absolute inset-x-0 h-[120px] border-b-[3px] border-[#FF6B2C] bg-[linear-gradient(transparent,rgba(255,107,44,0.24))] motion-safe:animate-[folha-le_1.5s_cubic-bezier(.5,0,.5,1)_infinite] motion-reduce:hidden" />}
        </article>
    );
}
