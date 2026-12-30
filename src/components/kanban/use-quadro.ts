"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { CANAL_ATIVO } from "@/lib/canal";
import type { TaskItem } from "@/lib/ficha";
import { MOTIVOS, reordenar, type EtapaDoQuadro, type LeadDoQuadro, type Motivo } from "@/lib/quadro";
import { nomeDaEtapa } from "@/lib/previa-conversa";
import {
    addLeadTask, apagarEtapa, criarEtapasPadrao, definirAtendente, getQuadro, moverLead, reordenarEtapas, salvarEtapa, tirarDoFunil, toggleLeadTask,
    type CamposDaEtapa, type Quadro,
} from "@/lib/actions/kanban";

export type AvisoDoQuadro = { tipo: "certo" | "erro"; texto: string; desfazer?: () => void };
type Resposta = { ok: true } | { ok: false; error: string };

export const SEM_REDE = "Confira a internet e tente de novo.";
export const nomeDoLead = (l: Pick<LeadDoQuadro, "nome" | "telefone">) => l.nome?.trim() || l.telefone;

/**
 * Dados do quadro e tudo que muda neles.
 *
 * Toda mudança aparece na hora e volta ao que era se o banco recusar, sempre
 * com aviso. Leitura que saiu antes de uma mudança e chegou depois é jogada
 * fora: ela traria o cartão de volta para a etapa antiga.
 */
export function useQuadro({ antesDeMudar }: {
    /** Chamado logo antes de a tela mudar, para os cartões deslizarem do lugar antigo. */
    antesDeMudar: () => void;
}) {
    const [quadro, setQuadro] = useState<Omit<Quadro, "ok"> | null>(null);
    const [erro, setErro] = useState(false);
    const [comParados, setComParados] = useState(false);
    const [aviso, setAviso] = useState<AvisoDoQuadro | null>(null);
    const quadroRef = useRef(quadro);
    const comParadosRef = useRef(false);
    const versao = useRef(0);
    const emVoo = useRef(0);
    const leitura = useRef(0);
    const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
    const relerRef = useRef(() => {});
    /** Junta avisos seguidos numa releitura só. */
    const agendar = useCallback(() => {
        if (relogio.current) clearTimeout(relogio.current);
        relogio.current = setTimeout(() => relerRef.current(), 800);
    }, []);

    const por = useCallback((f: (q: Omit<Quadro, "ok">) => Omit<Quadro, "ok">) => {
        if (!quadroRef.current) return;
        antesDeMudar();
        quadroRef.current = f(quadroRef.current);
        setQuadro(quadroRef.current);
    }, [antesDeMudar]);

    const reler = useCallback(async () => {
        const minha = ++leitura.current, antes = versao.current;
        let r = await getQuadro({ comParados: comParadosRef.current }).catch(() => null);
        if (r?.ok && r.etapas.length === 0 && (await criarEtapasPadrao().catch(() => null))?.ok) r = await getQuadro().catch(() => null);
        if (leitura.current !== minha) return;
        if (!r?.ok) {
            // Com o quadro na tela, uma releitura que falhou não apaga nada.
            if (quadroRef.current) return "falhou" as const;
            setErro(true);
            return;
        }
        if (versao.current !== antes || emVoo.current > 0) { agendar(); return; }
        setErro(false);
        antesDeMudar();
        quadroRef.current = r;
        setQuadro(r);
    }, [antesDeMudar, agendar]);

    useEffect(() => { relerRef.current = () => void reler(); }, [reler]);

    useEffect(() => {
        relerRef.current();
        // O evento é só um aviso para reler: quem conta e agrupa é o servidor.
        const canal = supabase.channel("quadro-kanban")
            .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => { if (!p.new.canal || p.new.canal === CANAL_ATIVO) agendar(); })
            .on("postgres_changes", { event: "*", schema: "public", table: "lead_labels" }, () => agendar())
            .subscribe((s) => { if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") console.warn(`[quadro] tempo real ${s}`); });
        // Etapa e tarefa não avisam em tempo real: relê ao voltar para a aba e a cada minuto.
        const aVista = () => { if (document.visibilityState === "visible") agendar(); };
        document.addEventListener("visibilitychange", aVista);
        const minuto = setInterval(aVista, 60_000);
        return () => {
            void supabase.removeChannel(canal);
            document.removeEventListener("visibilitychange", aVista);
            clearInterval(minuto);
            if (relogio.current) clearTimeout(relogio.current);
        };
    }, [agendar]);

    useEffect(() => {
        if (!aviso) return;
        const t = setTimeout(() => setAviso((a) => (a === aviso ? null : a)), aviso.tipo === "erro" || aviso.desfazer ? 6000 : 2500);
        return () => clearTimeout(t);
    }, [aviso]);

    const mudarLead = useCallback((id: string, m: Partial<LeadDoQuadro> | ((l: LeadDoQuadro) => Partial<LeadDoQuadro>)) =>
        por((q) => ({ ...q, leads: q.leads.map((l) => (l.id === id ? { ...l, ...(typeof m === "function" ? m(l) : m) } : l)) })), [por]);

    /** Aplica na tela, grava e desfaz se o banco recusar. */
    async function mexer(aplicar: () => void, desfazer: () => void, fazer: () => Promise<Resposta>): Promise<boolean> {
        versao.current++;
        emVoo.current++;
        aplicar();
        const r = await fazer().catch((): Resposta => ({ ok: false, error: `Não deu para salvar. ${SEM_REDE}` }));
        versao.current++;
        emVoo.current--;
        if (!r.ok) {
            desfazer();
            setAviso({ tipo: "erro", texto: r.error });
            agendar();
        }
        return r.ok;
    }

    const lead = (id: string) => quadroRef.current?.leads.find((l) => l.id === id);
    const etapa = (id: string) => quadroRef.current?.etapas.find((e) => e.id === id);

    async function mover(id: string, etapaId: string): Promise<boolean> {
        const l = lead(id);
        if (!l || l.etapaId === etapaId) return false;
        const antes = { etapaId: l.etapaId, etapaDesde: l.etapaDesde }, depois = { etapaId, etapaDesde: new Date().toISOString() };
        const ir = (para: typeof antes, desde?: string | null) => mexer(
            () => mudarLead(id, para),
            // Só volta se ninguém mexeu de novo enquanto o banco respondia.
            () => mudarLead(id, (x) => (x.etapaId === para.etapaId ? (para === antes ? depois : antes) : {})),
            () => moverLead(id, para.etapaId, desde),
        );
        setAviso({ tipo: "certo", texto: `${nomeDoLead(l)} foi para ${nomeDaEtapa(etapa(etapaId)?.nome ?? "")}`, desfazer: () => { setAviso(null); void ir(antes, antes.etapaDesde); } });
        return ir(depois);
    }

    async function encerrar(id: string, motivo: Motivo): Promise<boolean> {
        const l = lead(id);
        if (!l) return false;
        const some = () => por((q) => ({ ...q, leads: q.leads.filter((x) => x.id !== id) }));
        const volta = () => por((q) => (q.leads.some((x) => x.id === id) ? q : { ...q, leads: [...q.leads, l] }));
        setAviso({
            tipo: "certo",
            texto: motivo === "concluido" ? `Passeio de ${nomeDoLead(l)} concluído` : `${nomeDoLead(l)} saiu do quadro: ${MOTIVOS[motivo].toLowerCase()}`,
            desfazer: () => { setAviso(null); void mexer(volta, some, () => moverLead(id, l.etapaId, l.etapaDesde)); },
        });
        return mexer(some, volta, () => tirarDoFunil(id, motivo));
    }

    async function atender(id: string, atendenteId: string | null) {
        const antes = lead(id)?.atendenteId ?? null;
        return mexer(() => mudarLead(id, { atendenteId }), () => mudarLead(id, { atendenteId: antes }), () => definirAtendente(id, atendenteId));
    }

    const mudarTarefas = (id: string, f: (t: TaskItem[]) => TaskItem[]) => mudarLead(id, (l) => ({ tarefas: f(l.tarefas) }));
    async function criarTarefa(id: string, texto: string, prazo: string | null): Promise<boolean> {
        const l = lead(id);
        if (!l) return false;
        const temp = `temp-${Date.now()}`;
        const ok = await mexer(
            () => mudarTarefas(id, (t) => [...t, { id: temp, text: texto, done: false, prazo }]),
            () => mudarTarefas(id, (t) => t.filter((x) => x.id !== temp)),
            async () => {
                const criada = await addLeadTask(Number(l.telefone), texto, prazo);
                if (!criada) return { ok: false, error: `A tarefa não foi criada. ${SEM_REDE}` };
                mudarTarefas(id, (t) => t.map((x) => (x.id === temp ? criada : x)));
                return { ok: true };
            },
        );
        return ok;
    }
    async function concluirTarefa(id: string, tarefa: TaskItem) {
        const marcar = (done: boolean) => mexer(
            () => mudarTarefas(id, (t) => t.map((x) => (x.id === tarefa.id ? { ...x, done } : x))),
            () => mudarTarefas(id, (t) => t.map((x) => (x.id === tarefa.id ? { ...x, done: !done } : x))),
            async () => ((await toggleLeadTask(tarefa.id, done)).success ? { ok: true } : { ok: false, error: `A tarefa não foi marcada. ${SEM_REDE}` }),
        );
        setAviso({ tipo: "certo", texto: `Feito: ${tarefa.text}`, desfazer: () => { setAviso(null); void marcar(false); } });
        return marcar(true);
    }

    async function porEtapaDepoisDe(id: string, depoisDe: string | null) {
        const antes = quadroRef.current?.etapas.map((e) => e.id) ?? [];
        const ids = reordenar(antes, id, depoisDe);
        if (ids.join() === antes.join()) return true;
        const na = (ordem: string[]) => () => por((q) => ({ ...q, etapas: ordem.flatMap((x, posicao) => q.etapas.filter((e) => e.id === x).map((e) => ({ ...e, posicao }))) }));
        return mexer(na(ids), na(antes), () => reordenarEtapas(ids));
    }
    /** Devolve o motivo da recusa, que aparece dentro da janela. */
    async function gravarEtapa(id: string | null, campos: CamposDaEtapa, depoisDe?: string | null): Promise<string | null> {
        versao.current++;
        const r = await salvarEtapa(id, campos).catch(() => ({ ok: false as const, error: `A etapa não foi salva. ${SEM_REDE}` }));
        versao.current++;
        if (!r.ok) return r.error;
        por((q) => ({ ...q, etapas: id ? q.etapas.map((e) => (e.id === id ? { ...e, ...campos } : e)) : [...q.etapas, { id: r.id, ...campos, posicao: q.etapas.length }] }));
        if (depoisDe !== undefined) await porEtapaDepoisDe(r.id, depoisDe);
        return null;
    }
    async function excluirEtapa(e: EtapaDoQuadro, destinoId: string): Promise<string | null> {
        versao.current++;
        const r = await apagarEtapa(e.id, destinoId).catch(() => ({ ok: false as const, error: `A etapa não foi apagada. ${SEM_REDE}` }));
        versao.current++;
        if (!r.ok) { agendar(); return r.error; }
        por((q) => ({ ...q, etapas: q.etapas.filter((x) => x.id !== e.id), leads: q.leads.map((l) => (l.etapaId === e.id ? { ...l, etapaId: destinoId } : l)) }));
        setAviso({ tipo: "certo", texto: `${nomeDaEtapa(e.nome)} foi apagada` });
        agendar();
        return null;
    }

    async function mostrarParados(v: boolean) {
        comParadosRef.current = v;
        if ((await reler()) === "falhou") {
            comParadosRef.current = !v;
            setAviso({ tipo: "erro", texto: `Não deu para carregar. ${SEM_REDE}` });
        } else setComParados(v);
    }

    return {
        quadro, erro, aviso, setAviso, comParados,
        tentarDeNovo: () => { setErro(false); void reler(); },
        agendarReleitura: agendar,
        mover, encerrar, atender, criarTarefa, concluirTarefa, porEtapaDepoisDe, gravarEtapa, excluirEtapa, mostrarParados,
    };
}
export type UsoDoQuadro = ReturnType<typeof useQuadro>;
