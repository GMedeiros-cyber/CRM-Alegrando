"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { PergunteAqui } from "@/components/assistente/pergunte";
import { useTelaDoAssistente } from "@/components/assistente/provedor";
import { useQuadro } from "@/components/kanban/use-quadro";
import { Aviso } from "@/components/ui/aviso";
import { getAgendamentosOuErro, type AgendamentoEvent } from "@/lib/actions/agenda";
import { getFollowupsLigados, getNumeros, getQuemAtende } from "@/lib/actions/dashboard";
import { updateCliente } from "@/lib/actions/leads";
import { CANAL_ATIVO } from "@/lib/canal";
import { diaEmSaoPaulo, minutosEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { proximosPasseios, quemEspera, saudacao, tarefasDoDia, type FollowupLigado, type NumerosDoBanco } from "@/lib/painel";
import { Espera, ParaHoje, ProximoPasseio } from "./agora";
import { Followups, ProximosPasseios, QuemAtende } from "./depois";
import { Funil } from "./funil";
import { Numeros } from "./numeros";
import { SEM_REDE, type Estado } from "./partes";

const NADA = () => {};
const COLUNAS = "grid grid-cols-1 gap-3 @min-[620px]:grid-cols-2 @min-[1120px]:grid-cols-[5fr_4fr_3fr]";
const LARGA = "@min-[620px]:col-span-2 @min-[1120px]:col-span-1";

type DadosDosNumeros = { completo: boolean; numeros: NumerosDoBanco };
type DadosDeQuemAtende = { total: number; jade: number; equipe: number };
/** Releitura que falha não apaga o que já está na tela. */
const junta = <T,>(novo: T | null) => (antes: Estado<T>): Estado<T> => novo ?? (antes === null || antes === "erro" ? "erro" : antes);

/**
 * Dashboard: o que pede atenção agora, onde os leads estão, como estamos indo e
 * o que vem por aí. Os leads vêm do mesmo lugar que o Kanban, então os números
 * das duas telas batem e chegam em tempo real.
 */
export function Painel() {
    const nome = useUser().user?.firstName;
    const uso = useQuadro({ antesDeMudar: NADA }), { quadro, erro, aviso, setAviso, agendarReleitura } = uso;
    const [agora, setAgora] = useState(() => Date.now());
    useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 30_000); return () => clearInterval(t); }, []);
    const hoje = diaEmSaoPaulo(new Date(agora));

    const [numeros, setNumeros] = useState<Estado<DadosDosNumeros>>(null);
    const [followups, setFollowups] = useState<Estado<FollowupLigado[]>>(null);
    const [atende, setAtende] = useState<Estado<DadosDeQuemAtende>>(null);
    const [eventos, setEventos] = useState<Estado<AgendamentoEvent[]>>(null);
    const lerNumeros = useCallback(() => getNumeros().catch(() => null).then((r) => setNumeros(junta<DadosDosNumeros>(r?.ok ? r : null))), []);
    const lerFollowups = useCallback(() => getFollowupsLigados().catch(() => null).then((r) => setFollowups(junta(r?.ok ? r.lista : null))), []);
    const lerAtende = useCallback(() => getQuemAtende().catch(() => null).then((r) => setAtende(junta<DadosDeQuemAtende>(r?.ok ? r : null))), []);
    const lerAgenda = useCallback(() => getAgendamentosOuErro().catch(() => null).then((r) => setEventos(junta(r?.ok ? r.eventos : null))), []);
    // O Next atende uma por vez: a agenda, que depende do Google, fica por último.
    const lerTudo = useCallback(() => { void lerFollowups(); void lerAtende(); void lerNumeros(); void lerAgenda(); }, [lerFollowups, lerAtende, lerNumeros, lerAgenda]);
    useEffect(() => { lerTudo(); }, [lerTudo]);
    const deNovo = <T,>(por: (e: Estado<T>) => void, ler: () => unknown) => () => { por(null); void ler(); };

    useTelaDoAssistente({ onMudou: () => { agendarReleitura(); lerTudo(); } });

    const leads = quadro?.leads, semQuadro = erro && !quadro ? "erro" as const : null;
    const espera = useMemo(() => leads && quemEspera(leads, agora), [leads, agora]);
    const tarefas = useMemo(() => leads && tarefasDoDia(leads, hoje), [leads, hoje]);
    // Com o quadro fora do ar a agenda ainda aparece, só sem dizer a etapa.
    const passeios = useMemo<Estado<ReturnType<typeof proximosPasseios>>>(() => (Array.isArray(eventos) ? proximosPasseios(eventos, leads ?? [], hoje) : eventos), [eventos, leads, hoje]);

    /** Desligar zera o "já enviado": desfazer precisa devolver os dois, ou o cliente receberia a mensagem de novo. */
    async function desligar(f: FollowupLigado) {
        const tirar = () => setFollowups((l) => (Array.isArray(l) ? l.filter((x) => x.telefone !== f.telefone) : l)), por = () => setFollowups((l) => (Array.isArray(l) && !l.some((x) => x.telefone === f.telefone) ? [...l, f] : l));
        const gravar = (ligado: boolean) => updateCliente(f.telefone, ligado ? { followupAtivo: true, followupEnviado: f.followupEnviado } : { followupAtivo: false }, CANAL_ATIVO).then(() => true, () => false);
        tirar();
        if (!(await gravar(false))) { por(); setAviso({ tipo: "erro", texto: `O follow-up continua ligado. ${SEM_REDE}` }); return; }
        setAviso({ tipo: "certo", texto: `Follow-up de ${f.nome} desligado`, desfazer: () => {
            setAviso(null);
            por();
            void gravar(true).then((ok) => { if (!ok) { tirar(); setAviso({ tipo: "erro", texto: `O follow-up continua desligado. ${SEM_REDE}` }); } });
        } });
    }

    return (
        // `data-tela-cheia` tira a margem e pinta o fundo no layout do app.
        <div data-tela-cheia className="min-h-[calc(100dvh-var(--menu-baixo))] bg-[#F6F1E7] text-[#171614] dark:bg-[#141c2c] dark:text-white">
            <Aviso aviso={aviso} />
            <div className="@container mx-auto max-w-[1560px] px-3.5 pb-8 pt-5 md:pl-1 md:pr-5">
                <header className="mb-4 flex items-end justify-between gap-4">
                    <div className="min-w-0" suppressHydrationWarning>
                        <h1 className="font-titulo text-[27px] font-semibold leading-[33px] tracking-[-0.03em] md:text-[32px] md:leading-[38px]">{saudacao(Math.floor(minutosEmSaoPaulo(new Date(agora)) / 60))}{nome ? `, ${nome}` : ""}</h1>
                        <p className="mt-0.5 text-[14px] text-[#676057] first-letter:uppercase dark:text-[#a3b0c4]">{new Date(`${hoje}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</p>
                    </div>
                    <PergunteAqui className="hidden w-[340px] shrink md:block" />
                </header>

                <div className={COLUNAS}>
                    <Espera leads={espera ?? semQuadro} outros={quadro?.outrosEsperando ?? 0} agora={agora} onTentar={uso.tentarDeNovo} className={LARGA} />
                    <ParaHoje tarefas={tarefas?.lista ?? semQuadro} semData={tarefas?.semData ?? 0} hoje={hoje} onFeito={(id, t) => void uso.concluirTarefa(id, t)} onTentar={uso.tentarDeNovo} />
                    <ProximoPasseio passeio={Array.isArray(passeios) ? passeios[0] : passeios} etapas={quadro?.etapas ?? []} onTentar={deNovo(setEventos, lerAgenda)} />
                </div>
                <div className="mt-3"><Funil quadro={quadro ?? semQuadro} onTentar={uso.tentarDeNovo} /></div>

                <Numeros dados={numeros} hoje={hoje} onTentar={deNovo(setNumeros, lerNumeros)} />

                <h2 className="mb-3 mt-7 font-titulo text-[22px] font-semibold leading-7 tracking-[-0.02em]">O que vem por aí</h2>
                <div className={COLUNAS}>
                    <ProximosPasseios passeios={passeios} onTentar={deNovo(setEventos, lerAgenda)} className={LARGA} />
                    <Followups lista={followups} agora={agora} onDesligar={(f) => void desligar(f)} onTentar={deNovo(setFollowups, lerFollowups)} />
                    <QuemAtende dados={atende} onTentar={deNovo(setAtende, lerAtende)} />
                </div>
            </div>
        </div>
    );
}
