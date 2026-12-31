"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Search, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { apagarConversaDaIa, apagarHistoricoDaIa, historicoDaIa } from "@/lib/actions/ia";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import type { ConversaGuardada } from "@/lib/ia/historico";
import { CAMPO_IA, Confirma, Falhou, ICONE_IA, quandoFoi } from "./partes";

const SEM_REDE = "Não deu para carregar o histórico. Confira a internet.";
/** Hoje, Ontem, Últimos 7 dias e Mais antigas. */
function porDia(lista: ConversaGuardada[]): [string, ConversaGuardada[]][] {
    const agora = Date.now(), dia = (n: number) => diaEmSaoPaulo(new Date(agora - n * 86_400_000));
    const [hoje, ontem, semana] = [dia(0), dia(1), dia(7)], grupos = new Map<string, ConversaGuardada[]>();
    for (const c of lista) {
        const d = diaEmSaoPaulo(new Date(c.em)), g = d === hoje ? "Hoje" : d === ontem ? "Ontem" : d > semana ? "Últimos 7 dias" : "Mais antigas";
        grupos.set(g, [...(grupos.get(g) ?? []), c]);
    }
    return [...grupos];
}

export function Historico({ atual, onAbrir, onApagada }: { atual: string | null; onAbrir: (id: string) => Promise<string | null>; /** `null` = todas. */ onApagada: (id: string | null) => void }) {
    const [busca, setBusca] = useState("");
    const [lista, setLista] = useState<ConversaGuardada[] | null>(null);
    const [falha, setFalha] = useState<string | null>(null);
    const [aviso, setAviso] = useState<string | null>(null);
    const [confirma, setConfirma] = useState<string | null>(null);
    const [indo, setIndo] = useState<string | null>(null);
    const pedido = useRef(0);

    const carregar = useCallback(async (texto: string) => {
        const meu = ++pedido.current;
        const r = await historicoDaIa(texto).catch(() => ({ ok: false as const, error: SEM_REDE }));
        if (meu !== pedido.current) return; // resposta velha, de uma busca anterior
        setFalha(r.ok ? null : r.error);
        if (r.ok) setLista(r.conversas);
    }, []);
    useEffect(() => { const t = setTimeout(() => void carregar(busca), busca ? 300 : 0); return () => clearTimeout(t); }, [busca, carregar]);

    async function abrir(id: string) {
        setIndo(id);
        setAviso(await onAbrir(id));
        setIndo(null);
    }
    async function apagar(id: string | null) {
        setIndo(id ?? "todas");
        const r = await (id ? apagarConversaDaIa(id) : apagarHistoricoDaIa()).catch(() => ({ ok: false as const, error: "Não deu para excluir. Confira a internet." }));
        setIndo(null);
        setConfirma(null);
        if (!r.ok) return setAviso(r.error);
        setAviso(null);
        setLista((l) => (id ? (l ?? []).filter((c) => c.id !== id) : []));
        onApagada(id);
    }

    if (falha && !lista) return <Falhou texto={falha} onTentar={() => void carregar(busca)} />;
    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <div className="relative mx-3.5 mb-2 shrink-0">
                <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-[#C9C1B3]" />
                <input type="text" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Procurar nas conversas" placeholder="Procurar nas conversas" className={cn(CAMPO_IA, "h-11 pl-10")} />
            </div>
            {(aviso || falha) && <p role="alert" className="mx-3.5 mb-2 rounded-[14px] bg-[#4d2a2c] px-3.5 py-2.5 text-[13px] font-semibold text-[#FFB4AC]">{aviso ?? falha}</p>}
            {!lista ? <p role="status" className="m-auto flex items-center gap-2 text-[13.5px] text-[#C9C1B3]"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />Carregando</p>
                : !lista.length ? <p className="m-auto px-8 text-center text-[14px] leading-[21px] text-[#C9C1B3]">{busca ? "Nenhuma conversa com esse texto." : "Suas conversas com o assistente ficam aqui. Só você vê as suas."}</p>
                    : (
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-3 [scrollbar-color:#4a463f_transparent] [scrollbar-width:thin]">
                            {porDia(lista).map(([grupo, conversas]) => (
                                <section key={grupo} aria-label={grupo}>
                                    <h3 className="px-2.5 pb-1 pt-3 text-[12.5px] font-semibold text-[#C9C1B3]">{grupo}</h3>
                                    <ul className="space-y-0.5">
                                        {conversas.map((c) => (
                                            <li key={c.id}>
                                                {confirma === c.id ? <Confirma pergunta="Excluir esta conversa?" sim="Excluir" ocupado={indo === c.id} onSim={() => void apagar(c.id)} onNao={() => setConfirma(null)} /> : (
                                                    <div className={cn("flex items-center rounded-[16px] pr-1 transition-colors hover:bg-[#26231F] dark:hover:bg-[#1e2536]", c.id === atual && "bg-[#26231F] dark:bg-[#1e2536]")}>
                                                        <button type="button" disabled={!!indo} aria-current={c.id === atual || undefined} onClick={() => void abrir(c.id)} className={cn("min-w-0 flex-1 rounded-[16px] px-2.5 py-2.5 text-left", FOCO)}>
                                                            <span className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[14px] font-semibold leading-5 text-white">{c.titulo}</span>{indo === c.id && <Loader2 aria-label="Abrindo" className="h-4 w-4 animate-spin motion-reduce:animate-none" />}</span>
                                                            <span className="block truncate text-[12.5px] leading-[18px] text-[#C9C1B3]">{quandoFoi(c.em)}{c.previa && `, ${c.previa.replace(/\*\*|\[([^\]]+)\]\([^)]*\)/g, "$1")}`}</span>
                                                        </button>
                                                        <button type="button" onClick={() => setConfirma(c.id)} aria-label={`Excluir a conversa ${c.titulo}`} title="Excluir" className={ICONE_IA}><Trash2 className="h-[17px] w-[17px]" /></button>
                                                    </div>
                                                )}
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            ))}
                        </div>
                    )}
            {!!lista?.length && !busca && (
                <div className="shrink-0 px-3.5 pb-3.5 pt-1">
                    {confirma === "todas" ? <Confirma pergunta="Excluir todas as suas conversas? As mudanças feitas no CRM continuam." sim="Excluir todas" ocupado={indo === "todas"} onSim={() => void apagar(null)} onNao={() => setConfirma(null)} />
                        : <button type="button" onClick={() => setConfirma("todas")} className={cn("flex h-11 w-full items-center justify-center gap-2 rounded-full text-[13.5px] font-bold text-[#C9C1B3] transition-colors hover:bg-white/10 hover:text-white", FOCO)}><Trash2 className="h-4 w-4" />Excluir todas</button>}
                </div>
            )}
        </div>
    );
}
