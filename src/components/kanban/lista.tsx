"use client";

import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { AvatarLead } from "@/components/conversas/avatar-lead";
import { dataCurta } from "@/lib/ficha";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { nomeDaEtapa } from "@/lib/previa-conversa";
import { corDaFase, DIAS_LIMITE_PADRAO, ehMotivo, MOTIVOS, proximoPasso, reais, rotuloDoPrazo, situacaoDoPrazo, type EtapaDoQuadro, type LeadDoQuadro } from "@/lib/quadro";
import { Cartao, Situacao, type AcoesDoCartao, type Pessoa } from "./cartao";
import { nomeDoLead } from "./use-quadro";

/** O mesmo quadro em linhas: compara valores e datas sem correr de lado. No celular, cartões. */
export function Lista({ leads, etapas, pessoas, agora, aberto, celular, encerrados, vazio, ...acoes }: {
    leads: LeadDoQuadro[];
    etapas: Map<string, EtapaDoQuadro>;
    pessoas: Map<string, Pessoa>;
    agora: number;
    aberto: string | null;
    celular: boolean;
    encerrados: boolean;
    vazio: string;
} & AcoesDoCartao) {
    const hoje = diaEmSaoPaulo(new Date(agora));
    const motivo = (l: LeadDoQuadro) => (l.fora ? `${ehMotivo(l.fora.motivo) ? MOTIVOS[l.fora.motivo] : "Encerrado"}, ${dataCurta(diaEmSaoPaulo(new Date(l.fora.em)), hoje)}` : "");
    if (leads.length === 0) return <p className="m-auto px-6 py-16 text-center text-[13.5px] text-[#676057] dark:text-[#a3b0c4]">{vazio}</p>;
    if (celular) {
        return (
            <div className="relative flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-3.5 pb-6 pt-2.5">
                {leads.map((l) => <Cartao key={l.id} lead={l} etapa={encerrados ? motivo(l) : nomeDaEtapa(etapas.get(l.etapaId)?.nome ?? "")} diasLimite={etapas.get(l.etapaId)?.diasLimite ?? DIAS_LIMITE_PADRAO} agora={agora} atendente={pessoas.get(l.atendenteId ?? "")} aberto={aberto === l.id} {...acoes} />)}
            </div>
        );
    }
    const td = "h-[52px] whitespace-nowrap border-t border-[#EFE8DB] px-3 text-[13px] dark:border-[#2d3347]";
    return (
        <div className="relative min-h-0 flex-1 overflow-auto rounded-[26px] bg-white px-2 pb-3 text-[#171614] dark:bg-[#1e2536] dark:text-white">
            <table className="w-full min-w-[900px] border-collapse">
                <thead>
                    <tr>{["Lead", encerrados ? "Motivo" : "Etapa", "Passeio", "Alunos", "Valor", ...(encerrados ? [] : ["Próximo passo", "Situação"]), "Quem atende"].map((t) => <th key={t} scope="col" className="sticky top-0 z-10 bg-white px-3 py-3.5 text-left text-[12px] font-semibold text-[#676057] dark:bg-[#1e2536] dark:text-[#a3b0c4]">{t}</th>)}</tr>
                </thead>
                <tbody>
                    {leads.map((l) => {
                        const e = etapas.get(l.etapaId), passo = proximoPasso(l.tarefas);
                        return (
                            <tr key={l.id} data-cartao={l.id} onClick={() => acoes.onAbrir(l.id)} className={cn("cursor-pointer transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#2d3347]", aberto === l.id && "bg-[#FFE7DB] dark:bg-[#4d3024]")}>
                                <td className={td}>
                                    <span className="flex items-center gap-2.5">
                                        <AvatarLead telefone={l.telefone} nome={l.nome} fotoUrl={l.fotoUrl} grupo={false} className="h-8 w-8 text-[12px]" />
                                        <button type="button" onClick={(ev) => { ev.stopPropagation(); acoes.onAbrir(l.id); }} title={nomeDoLead(l)} className={cn("max-w-[260px] truncate rounded-[6px] text-left font-bold", FOCO)}>{nomeDoLead(l)}</button>
                                    </span>
                                </td>
                                <td className={td}>{encerrados ? motivo(l) : e && <><span aria-hidden className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: corDaFase(e.fase) }} />{nomeDaEtapa(e.nome)}</>}</td>
                                <td className={td}><span className="block max-w-[220px] truncate" title={l.passeio?.destino ?? undefined}>{l.passeio && [l.passeio.destino || "Sem destino", l.passeio.data && dataCurta(l.passeio.data, hoje)].filter(Boolean).join(", ")}</span></td>
                                <td className={cn(td, "tabular-nums")}>{l.passeio?.alunos}</td>
                                <td className={cn(td, "font-bold tabular-nums")}>{l.passeio?.valor != null && reais(l.passeio.valor)}</td>
                                {!encerrados && (
                                    <>
                                        <td className={cn(td, passo && situacaoDoPrazo(passo.prazo, hoje) === "atrasada" && "font-semibold text-[#A3231A] dark:text-[#FFB4AC]")}><span className="block max-w-[240px] truncate" title={passo?.text}>{passo && [passo.text, rotuloDoPrazo(passo.prazo, hoje)].filter(Boolean).join(", ")}</span></td>
                                        <td className={td}><Situacao lead={l} diasLimite={e?.diasLimite ?? DIAS_LIMITE_PADRAO} agora={agora} /></td>
                                    </>
                                )}
                                <td className={td}>{pessoas.get(l.atendenteId ?? "")?.nome.split(" ")[0]}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
