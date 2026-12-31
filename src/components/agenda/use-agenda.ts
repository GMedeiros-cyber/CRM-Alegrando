"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AvisoDaTela } from "@/components/ui/aviso";
import { apagarEvento, criarEvento, devolverEvento, getAgenda, mudarEvento, type DadosDaAgenda, type DadosDoEvento, type EscolaAchada } from "@/lib/actions/agenda";
import type { EventoDaAgenda } from "@/lib/agenda";

export const SEM_REDE = "Confira a internet e tente de novo.";
export const dadosDe = (e: EventoDaAgenda): DadosDoEvento => ({ tipo: e.tipo, titulo: e.titulo, dia: e.dia, ate: e.ate, sai: e.sai, volta: e.volta, alunos: e.alunos, observacao: e.observacao, telefone: e.lead?.telefone ?? e.vinculo, convidar: !!e.convidado });
export type Escola = Pick<EscolaAchada, "id" | "telefone" | "nome" | "email">;
type Salvo = { ok: true; id: string } | { ok: false; error: string };

/**
 * Os eventos e tudo que muda neles. Arrastar aparece na hora e volta se o
 * Google recusar. Leitura que saiu antes de uma mudança e chegou depois é
 * jogada fora: ela traria o passeio de volta para o dia antigo.
 */
export function useAgenda() {
    const [dados, setDados] = useState<DadosDaAgenda | null>(null);
    const [erro, setErro] = useState<string | null>(null);
    const [aviso, setAviso] = useState<AvisoDaTela | null>(null);
    const dadosRef = useRef(dados), versao = useRef(0), emVoo = useRef(0), leitura = useRef(0);

    const por = useCallback((f: (d: DadosDaAgenda) => DadosDaAgenda) => { if (dadosRef.current) setDados(dadosRef.current = f(dadosRef.current)); }, []);
    const porEventos = useCallback((f: (e: EventoDaAgenda[]) => EventoDaAgenda[]) => por((d) => ({ ...d, eventos: f(d.eventos) })), [por]);
    /** Devolve o que leu, ou `null` se a leitura falhou ou já estava velha. */
    const reler = useCallback(async (): Promise<DadosDaAgenda | null> => {
        const minha = ++leitura.current, antes = versao.current, r = await getAgenda().catch(() => null);
        if (leitura.current !== minha || versao.current !== antes || emVoo.current > 0) return null;
        if (r?.ok) { setErro(null); setDados(dadosRef.current = r); }
        // Com a agenda na tela, uma releitura que falhou não apaga nada.
        else if (!dadosRef.current) setErro(r?.error ?? "Não deu para carregar a Agenda.");
        return r?.ok ? r : null;
    }, []);
    useEffect(() => {
        const ja = setTimeout(() => void reler(), 0);
        const aVista = () => { if (document.visibilityState === "visible") void reler(); };
        document.addEventListener("visibilitychange", aVista);
        return () => { clearTimeout(ja); document.removeEventListener("visibilitychange", aVista); };
    }, [reler]);
    useEffect(() => {
        if (!aviso) return;
        const t = setTimeout(() => setAviso((a) => (a === aviso ? null : a)), aviso.tipo === "erro" || aviso.desfazer ? 7000 : 2500);
        return () => clearTimeout(t);
    }, [aviso]);

    /** Grava sem deixar uma leitura antiga passar por cima. */
    async function gravando<T extends { ok: boolean }>(fazer: () => Promise<T>): Promise<T | { ok: false; error: string }> {
        versao.current++;
        emVoo.current++;
        const r = await fazer().catch(() => ({ ok: false as const, error: `Não deu para salvar. ${SEM_REDE}` }));
        versao.current++;
        emVoo.current--;
        return r;
    }
    const acertou = (texto: string, desfazer?: () => void) => setAviso({ tipo: "certo", texto, desfazer: desfazer && (() => { setAviso(null); desfazer(); }) });
    const errou = (texto: string) => setAviso({ tipo: "erro", texto });
    const evento = (id: string) => dadosRef.current?.eventos.find((e) => e.id === id);

    function naTela(d: DadosDoEvento, id: string, escola: Escola | null, base?: EventoDaAgenda): EventoDaAgenda {
        const mesma = base?.lead && base.lead.telefone === d.telefone ? base.lead : null;
        return {
            id, tipo: d.tipo, titulo: d.titulo, escola: escola?.nome ?? (d.telefone ? (base?.escola ?? null) : null), alunos: d.alunos, observacao: d.observacao, dia: d.dia, ate: d.ate, sai: d.sai, volta: d.volta, vinculo: d.telefone,
            // A etapa da escola nova chega na releitura, logo depois.
            lead: mesma ?? (escola && { ...escola, etapaId: null, saiu: null }), convidado: d.convidar ? (escola?.email ?? base?.lead?.email ?? null) : null,
        };
    }

    async function mudarDia(id: string, dia: string, ate: string, frase: (dia: string) => string) {
        const antes = evento(id);
        if (!antes) return;
        const vai = async (d: string, a: string, voltando: boolean) => {
            const era = evento(id);
            porEventos((l) => l.map((e) => (e.id === id ? { ...e, dia: d, ate: a } : e)));
            const r = await gravando(() => mudarEvento(id, { dia: d, ate: a }, voltando));
            if (r.ok) return true;
            porEventos((l) => l.map((e) => (e.id === id && era ? { ...e, dia: era.dia, ate: era.ate } : e)));
            errou(r.error);
            return false;
        };
        if (await vai(dia, ate, false)) acertou(frase(dia), () => void vai(antes.dia, antes.ate, true));
    }

    /** Devolve o id, ou `null` se não salvou (e já avisou). */
    async function salvar(id: string | null, d: DadosDoEvento, escola: Escola | null, texto: string): Promise<string | null> {
        const base = id ? evento(id) : undefined, r = await gravando<Salvo>(() => (id ? mudarEvento(id, d) : criarEvento(d)));
        if (!r.ok) { errou(r.error); return null; }
        const novo = naTela(d, r.id, escola, base);
        porEventos((l) => [...l.filter((e) => e.id !== r.id), novo]);
        acertou(texto, () => void (base ? desfazerEdicao(base) : tirar(novo, false)));
        void reler();
        return r.id;
    }
    async function desfazerEdicao(base: EventoDaAgenda) {
        const r = await gravando(() => mudarEvento(base.id, dadosDe(base), true));
        if (!r.ok) return errou(r.error);
        porEventos((l) => l.map((e) => (e.id === base.id ? base : e)));
        void reler();
    }
    async function tirar(e: EventoDaAgenda, comVolta: boolean): Promise<boolean> {
        const r = await gravando(() => apagarEvento(e.id));
        if (!r.ok) { errou(r.error); return false; }
        porEventos((l) => l.filter((x) => x.id !== e.id));
        if (comVolta) acertou(`${e.titulo} saiu da agenda`, () => void devolver(e));
        void reler();
        return true;
    }
    async function devolver(e: EventoDaAgenda) {
        const r = await gravando<Salvo>(() => devolverEvento(e.id, dadosDe(e)));
        if (!r.ok) return errou(r.error);
        porEventos((l) => [...l.filter((x) => x.id !== r.id), { ...e, id: r.id }]);
        void reler();
    }

    return { dados, erro, aviso, setAviso, reler, tentarDeNovo: () => { setErro(null); void reler(); }, mudarDia, salvar, apagar: (e: EventoDaAgenda) => tirar(e, true) };
}
export type UsoDaAgenda = ReturnType<typeof useAgenda>;
