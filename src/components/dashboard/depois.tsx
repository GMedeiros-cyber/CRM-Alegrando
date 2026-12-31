"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { emQuantosDias, resumoDoFollowup, type FollowupLigado, type Passeio } from "@/lib/painel";
import { dataCurta } from "@/lib/ficha";
import { Carregando, Cartao, Conta, conversaDe, LINHA, MUDO, NaoDeu, SEM_REDE, useEntrou, Vazio, type Estado } from "./partes";

export function ProximosPasseios({ passeios, onTentar, className }: { passeios: Estado<Passeio[]>; onTentar: () => void; className?: string }) {
    const lista = Array.isArray(passeios) ? passeios : [];
    return (
        <Cartao titulo="Próximos passeios" conta={lista.length || undefined} ir={{ rotulo: "Ver a Agenda", href: "/agenda" }} ordem={7} className={className}>
            {passeios === null ? <Carregando /> : passeios === "erro" ? <NaoDeu texto="Não deu para ler a agenda do Google." onTentar={onTentar} /> : lista.length === 0 ? <Vazio titulo="Agenda livre">Nenhum passeio marcado para frente.</Vazio> : (
                <ul className="-mx-2.5">
                    {lista.slice(0, 4).map((p) => {
                        const [dia, mes] = dataCurta(p.dia, p.dia).split(" ");
                        return (
                            <li key={p.id}>
                                <Link href={`/agenda?eventId=${encodeURIComponent(p.id)}`} className={cn("group/linha", LINHA)}>
                                    <span className="flex h-[50px] w-[50px] shrink-0 flex-col items-center justify-center rounded-[17px] bg-[#EFE8DB] transition-colors group-hover/linha:bg-[#FF6B2C] group-hover/linha:text-[#171614] dark:bg-[#1e2536]"><span className={cn("text-[11.5px] font-semibold leading-[13px] group-hover/linha:text-[#171614]", MUDO)}>{mes}</span><span className="font-titulo text-[18px] font-semibold leading-[21px]">{dia}</span></span>
                                    <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-bold leading-5">{p.titulo}</span><span className={cn("block truncate text-[13px] leading-[18px]", MUDO)}>{[p.escola, p.alunos && `${p.alunos} alunos`].filter(Boolean).join(", ") || "Sem escola ligada"}</span></span>
                                    <span className={cn("shrink-0 text-[13px]", p.faltam <= 1 ? "font-bold text-[#B23C0C] dark:text-[#FFB595]" : MUDO)}>{emQuantosDias(p.faltam)}</span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            )}
        </Cartao>
    );
}

export function Followups({ lista, agora, onDesligar, onTentar }: { lista: Estado<FollowupLigado[]>; agora: number; onDesligar: (f: FollowupLigado) => void; onTentar: () => void }) {
    const [todos, setTodos] = useState(false);
    const ordenados = Array.isArray(lista) ? lista.map((f) => ({ f, ...resumoDoFollowup(f, new Date(agora)) })).sort((a, b) => a.ordem.localeCompare(b.ordem) || a.f.nome.localeCompare(b.f.nome)) : [];
    return (
        <Cartao titulo="Follow-ups ligados" conta={ordenados.length || undefined} ordem={8}>
            {lista === null ? <Carregando /> : lista === "erro" ? <NaoDeu texto={`Não deu para carregar os follow-ups. ${SEM_REDE}`} onTentar={onTentar} /> : ordenados.length === 0 ? <Vazio titulo="Nenhum follow-up ligado">Ligue na ficha do lead, em Passeio.</Vazio> : (
                <>
                    <ul className={cn("-mx-2 overflow-y-auto", todos && "max-h-[340px] [scrollbar-color:#D9CFBD_transparent] [scrollbar-width:thin] dark:[scrollbar-color:#3d4a60_transparent]")}>
                        {ordenados.slice(0, todos ? undefined : 4).map(({ f, texto }) => (
                            <li key={f.telefone} className="flex items-center gap-1">
                                <Link href={conversaDe(f.telefone)} className={cn("min-w-0 flex-1 rounded-[14px] px-2 py-2 transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#141c2c]", FOCO)}><span className="block truncate text-[14px] font-semibold leading-[19px]">{f.nome}</span><span className={cn("block text-[13px] leading-[18px]", MUDO)}>{texto}</span></Link>
                                <button type="button" onClick={() => onDesligar(f)} aria-label={`Desligar o follow-up de ${f.nome}`} className={cn("h-10 shrink-0 rounded-full px-3 text-[13px] font-bold transition-colors hover:bg-[#FFE7DB] hover:text-[#B23C0C] dark:hover:bg-[#4d3024] dark:hover:text-[#FFB595]", MUDO, FOCO)}>Desligar</button>
                            </li>
                        ))}
                    </ul>
                    {ordenados.length > 4 && <button type="button" aria-expanded={todos} onClick={() => setTodos(!todos)} className={cn("mt-auto h-10 self-start rounded-full px-2 text-[13px] font-bold text-[#B23C0C] hover:underline dark:text-[#FFB595]", FOCO)}>{todos ? "Mostrar menos" : `Ver os ${ordenados.length}`}</button>}
                </>
            )}
        </Cartao>
    );
}

export function QuemAtende({ dados, onTentar }: { dados: Estado<{ total: number; jade: number; equipe: number }>; onTentar: () => void }) {
    return (
        <Cartao titulo="Quem atende" ordem={9}>
            {dados === null ? <Carregando linhas={3} /> : dados === "erro" ? <NaoDeu texto={`Não deu para carregar. ${SEM_REDE}`} onTentar={onTentar} /> : <Divisao {...dados} />}
        </Cartao>
    );
}
function Divisao({ total, jade, equipe }: { total: number; jade: number; equipe: number }) {
    const entrou = useEntrou();
    return (
        <>
            <p className="font-titulo text-[40px] font-semibold leading-[44px] tracking-[-0.04em]"><Conta valor={total} /></p>
            <p className={cn("text-[14px]", MUDO)}>{total === 1 ? "contato no CRM" : "contatos no CRM"}</p>
            <div aria-hidden className="my-3 flex h-[52px] gap-[3px]">
                {[[jade, "bg-[#FF6B2C]"], [equipe, "bg-[#DDD2C0] dark:bg-[#3d4a60]"]].map(([n, cor], i) => (n as number) > 0 && <span key={i} style={{ flexGrow: entrou ? (n as number) : 1 }} className={cn("min-w-3 basis-0 rounded-[14px] transition-[flex-grow] duration-[900ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none", cor as string)} />)}
            </div>
            <ul className="-mx-2.5">
                {([["Jade", jade, "ativa", "bg-[#FF6B2C]"], ["Equipe", equipe, "manual", "bg-[#DDD2C0] dark:bg-[#3d4a60]"]] as const).map(([nome, n, ia, cor]) => (
                    <li key={nome}><Link href={`/conversas?ia=${ia}`} aria-label={`${nome}: ${n}. Ver em Conversas`} className={cn(LINHA, "min-h-[46px]")}><span aria-hidden className={cn("h-3 w-3 rounded-[4px]", cor)} /><span className="flex-1 text-[14px] font-semibold">{nome}</span><span className="font-titulo text-[20px] font-semibold"><Conta valor={n} /></span></Link></li>
                ))}
            </ul>
        </>
    );
}
