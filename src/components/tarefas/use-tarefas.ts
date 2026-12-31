"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AvisoDaTela } from "@/components/ui/aviso";
import * as acoes from "@/lib/actions/tarefas";
import type { DadosDeTarefas, MudancaDaTarefa, NovaTarefa } from "@/lib/actions/tarefas";
import type { Passo, Situacao, Tarefa } from "@/lib/tarefas";

const SEM_REDE = "Não deu para salvar. Confira a internet e tente de novo.";

/**
 * As tarefas e tudo que muda nelas. Marcar, arrastar e editar aparecem na hora
 * e voltam se o banco recusar. Leitura que saiu antes de uma mudança e chegou
 * depois é jogada fora: ela traria a tarefa de volta como era.
 */
export function useTarefas() {
    const [dados, setDados] = useState<DadosDeTarefas | null>(null);
    const [erro, setErro] = useState<string | null>(null);
    const [aviso, setAviso] = useState<AvisoDaTela | null>(null);
    const ref = useRef(dados), versao = useRef(0), emVoo = useRef(0), leitura = useRef(0);

    const por = useCallback((f: (d: DadosDeTarefas) => Partial<DadosDeTarefas>) => { if (ref.current) setDados(ref.current = { ...ref.current, ...f(ref.current) }); }, []);
    const porUma = useCallback((id: string, m: Partial<Tarefa>) => por((d) => ({ tarefas: d.tarefas.map((t) => (t.id === id ? { ...t, ...m } : t)) })), [por]);
    /** Devolve o que leu, ou `null` se a leitura falhou ou já estava velha. */
    const reler = useCallback(async (): Promise<DadosDeTarefas | null> => {
        const minha = ++leitura.current, antes = versao.current, r = await acoes.getTarefas().catch(() => null);
        if (leitura.current !== minha || versao.current !== antes || emVoo.current > 0) return null;
        if (r?.ok) { setErro(null); setDados(ref.current = r); }
        // Com as tarefas na tela, uma releitura que falhou não apaga nada.
        else if (!ref.current) setErro(r?.error ?? "Não deu para carregar as tarefas.");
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

    /** Grava sem deixar uma leitura antiga passar por cima, e avisa se falhou. */
    async function gravando<T extends { ok: true }>(fazer: () => Promise<T | { ok: false; error: string }>): Promise<T | null> {
        versao.current++;
        emVoo.current++;
        const r = await fazer().catch(() => ({ ok: false as const, error: SEM_REDE }));
        versao.current++;
        emVoo.current--;
        if (r.ok) return r;
        setAviso({ tipo: "erro", texto: r.error });
        return null;
    }
    const acertou = (texto: string, desfazer?: () => void) => setAviso({ tipo: "certo", texto, desfazer: desfazer && (() => { setAviso(null); desfazer(); }) });
    const uma = (id: string) => ref.current?.tarefas.find((t) => t.id === id);

    /** A coluna em que a tarefa da equipe vai cair, para ela já aparecer lá. */
    const listaDe = (t: Tarefa, s: Situacao, listaId?: string | null) => (t.origem === "escola" ? null : (listaId ?? ref.current?.listas.find((l) => l.situacao === s)?.id ?? t.listaId));
    async function vaiPara(id: string, s: Situacao, listaId?: string | null): Promise<boolean> {
        const era = uma(id);
        if (!era) return false;
        porUma(id, { situacao: s, listaId: listaDe(era, s, listaId), feitaEm: s === "feito" ? (era.feitaEm ?? new Date().toISOString()) : null });
        const r = await gravando(() => acoes.situarTarefa(id, era.origem, s, listaId));
        if (!r) { porUma(id, { situacao: era.situacao, listaId: era.listaId, feitaEm: era.feitaEm }); return false; }
        // Faltava uma coluna para isto e o servidor criou: a tela precisa conhecer.
        if (r.listaId && !ref.current?.listas.some((l) => l.id === r.listaId)) await reler(); else porUma(id, { listaId: r.listaId });
        return true;
    }
    async function situar(t: Tarefa, s: Situacao, frase: string, listaId?: string | null) {
        const { situacao, listaId: era } = t;
        if (await vaiPara(t.id, s, listaId)) acertou(frase, () => void vaiPara(t.id, situacao, era));
    }
    async function marcarVarias(ids: string[], frase: string) {
        const vai = async (feitas: boolean) => {
            const antes = new Map(ref.current?.tarefas.filter((t) => ids.includes(t.id)).map((t) => [t.id, t])), agora = new Date().toISOString();
            por((d) => ({ tarefas: d.tarefas.map((t) => (antes.has(t.id) ? { ...t, situacao: feitas ? "feito" : "fazer", feitaEm: feitas ? agora : null } : t)) }));
            const r = await gravando(() => acoes.marcarDaEscola(ids, feitas));
            if (!r) por((d) => ({ tarefas: d.tarefas.map((t) => antes.get(t.id) ?? t) }));
            return !!r;
        };
        if (await vai(true)) acertou(frase, () => void vai(false));
    }

    /** `frase` só quando a mudança merece Desfazer: o texto que salva sozinho não avisa. */
    async function mudar(id: string, m: MudancaDaTarefa, frase?: string): Promise<boolean> {
        const vai = async (v: MudancaDaTarefa) => {
            const era = uma(id);
            if (!era) return false;
            porUma(id, v);
            const r = await gravando(() => acoes.mudarTarefa(id, era.origem, v));
            if (!r) porUma(id, Object.fromEntries((Object.keys(v) as (keyof MudancaDaTarefa)[]).map((k) => [k, era[k]])));
            return !!r;
        };
        const era = uma(id), certo = await vai(m);
        if (certo && frase && era) acertou(frase, () => void vai(Object.fromEntries((Object.keys(m) as (keyof MudancaDaTarefa)[]).map((k) => [k, era[k]]))));
        return certo;
    }

    async function criar(nova: NovaTarefa, frase: string): Promise<Tarefa | null> {
        const r = await gravando(() => acoes.criarTarefa(nova));
        if (!r) return null;
        por((d) => ({ tarefas: [...d.tarefas.filter((t) => t.id !== r.tarefa.id), r.tarefa] }));
        acertou(frase, () => void tirar(r.tarefa.id));
        // O quadro estava sem coluna e o servidor criou.
        if (r.tarefa.listaId && !ref.current?.listas.some((l) => l.id === r.tarefa.listaId)) void reler();
        return r.tarefa;
    }
    async function tirar(id: string) {
        const t = uma(id), r = t && (await gravando(() => acoes.apagarTarefa(id, t.origem)));
        if (r) por((d) => ({ tarefas: d.tarefas.filter((x) => x.id !== id) }));
        return r ? { t, apagada: r.apagada } : null;
    }
    async function apagar(id: string, frase: string): Promise<boolean> {
        const foi = await tirar(id);
        if (foi) acertou(frase, () => void gravando(() => acoes.devolverTarefa(foi.apagada)).then((r) => { if (r) por((d) => ({ tarefas: [...d.tarefas.filter((x) => x.id !== id), foi.t] })); }));
        return !!foi;
    }

    // ------------------------------------------------------------ roteiro
    async function salvarPasso(id: string | null, d: Omit<Passo, "id">, frase: string): Promise<boolean> {
        const era = ref.current?.passos.find((p) => p.id === id);
        if (id) por((x) => ({ passos: x.passos.map((p) => (p.id === id ? { id, ...d } : p)) }));
        const r = await gravando(() => acoes.salvarPasso(id, d));
        if (!r) { if (era) por((x) => ({ passos: x.passos.map((p) => (p.id === id ? era : p)) })); return false; }
        acertou(frase, () => void (era ? gravando(() => acoes.salvarPasso(id, era)) : gravando(() => acoes.tirarPasso(r.id, true))).then(() => reler()));
        await reler();
        return true;
    }
    async function tirarPasso(p: Passo) {
        const r = await gravando(() => acoes.tirarPasso(p.id, true));
        if (r) acertou(`${p.nome} saiu do roteiro`, () => void gravando(() => acoes.tirarPasso(p.id, false)).then(() => reler()));
        await reler();
        return !!r;
    }
    async function voltarPasso(eventoId: string, passoId: string) { if (await gravando(() => acoes.voltarPasso(eventoId, passoId))) await reler(); }

    // ------------------------------------------------------------ colunas
    async function comReleitura(fazer: () => Promise<{ ok: true } | { ok: false; error: string }>): Promise<boolean> {
        const r = await gravando(fazer);
        await reler();
        return !!r;
    }
    return {
        dados, erro, aviso, setAviso, reler, tentarDeNovo: () => { setErro(null); void reler(); },
        situar, marcarVarias, mudar, criar, apagar, salvarPasso, tirarPasso, voltarPasso,
        salvarLista: (id: string | null, nome: string, s: Situacao) => comReleitura(() => acoes.salvarLista(id, nome, s)),
        ordenarListas: (ids: string[]) => { por((d) => ({ listas: ids.flatMap((id, i) => { const l = d.listas.find((x) => x.id === id); return l ? [{ ...l, posicao: i }] : []; }) })); return comReleitura(() => acoes.ordenarListas(ids)); },
        apagarLista: (id: string, destino: string) => comReleitura(() => acoes.apagarLista(id, destino)),
    };
}
export type UsoDeTarefas = ReturnType<typeof useTarefas>;
