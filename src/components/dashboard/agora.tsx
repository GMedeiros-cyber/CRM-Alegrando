"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { AvatarLead } from "@/components/conversas/avatar-lead";
import { nomeDoLead } from "@/components/kanban/use-quadro";
import type { TaskItem } from "@/lib/ficha";
import { emQuantosDias, type Passeio, type TarefaDoDia } from "@/lib/painel";
import { nomeDaEtapa, tempoDeEspera } from "@/lib/previa-conversa";
import { FASES, previaDoCartao, rotuloDoPrazo, situacaoDoPrazo, type EtapaDoQuadro, type LeadDoQuadro } from "@/lib/quadro";
import { dataCurta } from "@/lib/ficha";
import { Carregando, Cartao, Conta, conversaDe, Ir, MUDO, NaoDeu, SEM_REDE, Vazio, type Estado } from "./partes";

const MOSTRAR = 4;

/** Quem escreveu e ainda não teve resposta. É o cartão mais forte da tela porque é o que mais custa esquecer. */
export function Espera({ leads, outros, agora, onTentar, className }: { leads: Estado<LeadDoQuadro[]>; /** Transportadores e parceiros esperando. */ outros: number; agora: number; onTentar: () => void; className?: string }) {
    const deFora = outros > 0 && `${outros} ${outros === 1 ? "transportador ou parceiro também espera" : "transportadores e parceiros também esperam"}`;
    const ver = { rotulo: "Ver quem espera, em Conversas", href: "/conversas?aba=aguardando", tom: "preto" as const };
    return (
        <section aria-label="Esperando resposta" className={cn("flex min-w-0 flex-col rounded-[28px] bg-[#171614] p-[18px] text-white duration-500 animate-in fade-in slide-in-from-bottom-4 fill-mode-both motion-reduce:animate-none dark:bg-[#0c1220] md:p-5", className)}>
            {leads === null ? <Carregando linhas={5} escuro /> : leads === "erro" ? <NaoDeu texto={`Não deu para ver quem espera. ${SEM_REDE}`} onTentar={onTentar} /> : leads.length === 0 ? (
                <>
                    <div className="flex justify-end"><Ir {...ver} /></div>
                    <div className="m-auto pb-8 text-center">
                        <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#FF6B2C] text-[#171614]"><Check className="h-6 w-6" strokeWidth={2.6} /></span>
                        <h2 className="font-titulo text-[19px] font-semibold tracking-[-0.01em]">Nenhuma escola esperando</h2>
                        <p className="mt-0.5 text-[13.5px] text-[#C9C1B3] dark:text-[#a3b0c4]">{deFora || "Todas já tiveram resposta."}</p>
                    </div>
                </>
            ) : (
                <>
                    <div className="mb-3 flex items-center gap-3.5">
                        <p className="font-titulo text-[56px] font-semibold leading-[58px] tracking-[-0.05em]"><Conta valor={leads.length} /></p>
                        <div className="min-w-0 flex-1">
                            <h2 className="font-titulo text-[17px] font-semibold leading-[23px] tracking-[-0.01em]">{leads.length === 1 ? "escola espera resposta" : "escolas esperam resposta"}</h2>
                            {deFora && <p className="text-[13px] leading-[18px] text-[#C9C1B3] dark:text-[#a3b0c4]">{deFora}</p>}
                        </div>
                        <Ir {...ver} />
                    </div>
                    <ul className="-mx-2.5">
                        {leads.slice(0, MOSTRAR).map((l) => (
                            <li key={l.id}>
                                <Link href={conversaDe(l.telefone)} className={cn("group/linha flex min-h-14 items-center gap-3 rounded-[18px] px-2.5 py-[7px] transition-colors hover:bg-[#26231F] dark:hover:bg-[#1e2536]", FOCO)}>
                                    <AvatarLead telefone={l.telefone} nome={l.nome} fotoUrl={l.fotoUrl} grupo={false} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[14px] font-bold leading-5">{nomeDoLead(l)}</span>
                                        <span className="block truncate text-[13px] leading-[18px] text-[#C9C1B3] dark:text-[#a3b0c4]">{previaDoCartao(l)}</span>
                                    </span>
                                    <span aria-hidden className="hidden max-w-0 shrink-0 overflow-hidden whitespace-nowrap text-[13px] font-bold text-[#FF8350] opacity-0 transition-[max-width,opacity] duration-200 group-hover/linha:max-w-24 group-hover/linha:opacity-100 group-focus-visible/linha:max-w-24 group-focus-visible/linha:opacity-100 md:block">Responder</span>
                                    {l.esperandoDesde && <span className="shrink-0 rounded-[12px] bg-[#4d3024] px-2.5 py-[3px] text-[12.5px] font-bold tabular-nums text-[#FFB595]"><span className="sr-only">Espera há </span>{tempoDeEspera(new Date(l.esperandoDesde), agora)}</span>}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </section>
    );
}

/** Tarefas dos leads que venceram ou são de hoje. Concluir risca, encolhe e some, e o aviso tem Desfazer. */
export function ParaHoje({ tarefas, semData, hoje, onFeito, onTentar }: { tarefas: Estado<TarefaDoDia[]>; semData: number; hoje: string; onFeito: (leadId: string, t: TaskItem) => void; onTentar: () => void }) {
    const [saindo, setSaindo] = useState<TarefaDoDia[]>([]);
    const espera = useRef(new Map<string, ReturnType<typeof setTimeout>>());
    const vivas = Array.isArray(tarefas) ? tarefas : [], ids = new Set(vivas.map((t) => t.tarefa.id));
    // A que acabou de ser feita já saiu dos dados, mas fica até a animação terminar.
    const lista = [...vivas, ...saindo.filter((t) => !ids.has(t.tarefa.id))].sort((a, b) => a.tarefa.prazo!.localeCompare(b.tarefa.prazo!) || a.tarefa.id.localeCompare(b.tarefa.id));
    const mostra = lista.slice(0, MOSTRAR + saindo.length), resto = vivas.length - mostra.filter((t) => ids.has(t.tarefa.id)).length;
    function concluir(t: TarefaDoDia) {
        const id = t.tarefa.id;
        setSaindo((s) => [...s.filter((x) => x.tarefa.id !== id), t]);
        clearTimeout(espera.current.get(id));
        espera.current.set(id, setTimeout(() => setSaindo((s) => s.filter((x) => x.tarefa.id !== id)), 900));
        onFeito(t.lead.id, t.tarefa);
    }
    const soltas = semData > 0 && `${semData} ${semData === 1 ? "tarefa está sem data" : "tarefas estão sem data"}`;
    return (
        <Cartao titulo="Para hoje" conta={Array.isArray(tarefas) ? vivas.length : undefined} ir={{ rotulo: "Ver as tarefas no Kanban", href: vivas.some((t) => situacaoDoPrazo(t.tarefa.prazo, hoje) === "atrasada") ? "/kanban?filtro=atrasada" : "/kanban" }} ordem={1}>
            {tarefas === null ? <Carregando /> : tarefas === "erro" ? <NaoDeu texto={`Não deu para carregar as tarefas. ${SEM_REDE}`} onTentar={onTentar} /> : lista.length === 0 ? (
                <Vazio titulo="Nada para hoje">{soltas ? `${soltas}.` : "Nenhuma tarefa vence hoje."}</Vazio>
            ) : (
                <>
                    <ul className="-mx-1.5">
                        {mostra.map((t) => {
                            const feita = !ids.has(t.tarefa.id), atrasada = situacaoDoPrazo(t.tarefa.prazo, hoje) === "atrasada";
                            return (
                                <li key={t.tarefa.id} className={cn("grid", feita && "motion-safe:animate-[tarefa-sai_.35s_.5s_both_ease-in]")}>
                                    <div className="flex min-h-0 items-center gap-1 overflow-hidden">
                                        <button type="button" disabled={feita} onClick={() => concluir(t)} aria-label={`Concluir: ${t.tarefa.text}, de ${nomeDoLead(t.lead)}`} title="Concluir" className={cn("group/ok flex h-11 w-11 shrink-0 items-center justify-center rounded-full", FOCO)}>
                                            <span className={cn("flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors", feita ? "border-[#FF6B2C] bg-[#FF6B2C] text-[#171614] motion-safe:animate-[tarefa-pula_.35s]" : "border-[#C9BFAD] text-transparent group-hover/ok:border-[#FF6B2C] group-hover/ok:text-[#FF6B2C] dark:border-[#64748b]")}><Check className="h-3.5 w-3.5" strokeWidth={3.2} /></span>
                                        </button>
                                        <Link href={conversaDe(t.lead.telefone)} tabIndex={feita ? -1 : undefined} className={cn("min-w-0 flex-1 rounded-[14px] px-1.5 py-2 transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#141c2c]", FOCO)}>
                                            <span className={cn("line-clamp-2 break-words text-[14px] font-semibold leading-[19px]", feita && cn("line-through", MUDO))}>{t.tarefa.text}</span>
                                            <span className={cn("block truncate text-[13px] leading-[18px]", MUDO)}>{nomeDoLead(t.lead)}, <span className={cn(atrasada && "font-bold text-[#B23C0C] dark:text-[#FFB595]")}>{rotuloDoPrazo(t.tarefa.prazo, hoje)}</span></span>
                                        </Link>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                    {(resto > 0 || soltas) && <p className={cn("mt-auto pt-2.5 text-[13px]", MUDO)}>{[resto > 0 && `Mais ${resto} para hoje`, soltas].filter(Boolean).join(". ")}.</p>}
                </>
            )}
        </Cartao>
    );
}

/** O próximo da agenda e em que pé ele está no quadro. */
export function ProximoPasseio({ passeio, etapas, onTentar }: { /** `undefined` = agenda vazia. */ passeio: Estado<Passeio> | undefined; etapas: EtapaDoQuadro[]; onTentar: () => void }) {
    const ir = { rotulo: "Abrir a Agenda", href: "/agenda" };
    if (passeio === null) return <Cartao titulo="Próximo passeio" ordem={2}><Carregando linhas={3} /></Cartao>;
    if (passeio === "erro") return <Cartao titulo="Próximo passeio" ir={ir} ordem={2}><NaoDeu texto="Não deu para ler a agenda do Google." onTentar={onTentar} /></Cartao>;
    if (!passeio) return <Cartao titulo="Próximo passeio" ir={ir} ordem={2}><Vazio titulo="Nenhum passeio marcado">O próximo da Agenda aparece aqui.</Vazio></Cartao>;
    const etapa = passeio.lead && etapas.find((e) => e.id === passeio.lead!.etapaId), existentes = FASES.filter((f) => etapas.some((e) => e.fase === f.id)), fase = etapa ? existentes.findIndex((f) => f.id === etapa.fase) : -1;
    const perto = passeio.faltam <= 1;
    return (
        <Cartao titulo="Próximo passeio" tom="laranja" ir={{ ...ir, href: `/agenda?eventId=${encodeURIComponent(passeio.id)}` }} ordem={2}>
            <p className="font-titulo font-semibold tracking-[-0.05em]">
                {perto ? <span className="text-[44px] leading-[54px]">{passeio.faltam <= 0 ? "Hoje" : "Amanhã"}</span> : <><span className="text-[56px] leading-[58px]"><Conta valor={passeio.faltam} /></span><span className="ml-1.5 text-[17px] tracking-[-0.01em]">dias</span></>}
            </p>
            <p className="mt-auto line-clamp-2 break-words pt-4 font-titulo text-[20px] font-semibold leading-[26px] tracking-[-0.02em]">{passeio.titulo}</p>
            <p className="mt-0.5 text-[14px] font-semibold leading-5">{[passeio.escola, passeio.alunos && `${passeio.alunos} alunos`, dataCurta(passeio.dia, passeio.dia)].filter(Boolean).join(", ")}</p>
            {etapa && fase >= 0 && (
                <>
                    <div aria-hidden className="mb-2 mt-3.5 flex gap-1">
                        {existentes.map((f, i) => <span key={f.id} className="h-2 flex-1 overflow-hidden rounded-full bg-[#171614]/20">{i <= fase && <span style={{ animationDelay: `${450 + i * 180}ms` }} className="block h-full rounded-full bg-[#171614] duration-500 animate-in slide-in-from-left-full fill-mode-both motion-reduce:animate-none" />}</span>)}
                    </div>
                    <p className="text-[13px] font-bold leading-[18px]">{existentes[fase].nome}: {nomeDaEtapa(etapa.nome).toLocaleLowerCase("pt-BR")}</p>
                </>
            )}
            <span className="sr-only">{emQuantosDias(passeio.faltam)}</span>
        </Cartao>
    );
}
