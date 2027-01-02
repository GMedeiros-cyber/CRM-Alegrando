"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { abrirConversaDaIa, confirmarAcoesDaIa, desfazerAcaoDaIa, recusarAcoesDaIa } from "@/lib/actions/ia";
import type { EnvioPronto } from "@/lib/email/correio";
import type { Acao, EventoDaIa, FalaDaConversa, Secao } from "@/lib/ia/eventos";

export type Rascunho = { leadId: string; telefone: string; nome: string; texto: string; aviso?: string; /** E-mail em massa, para abrir em Novo envio. */ envio?: EnvioPronto };
export type Fala =
    | { id: number; de: "pessoa"; texto: string }
    | { id: number; de: "assistente"; texto: string; acoes: Acao[]; rascunhos: Rascunho[]; passo: string | null; erro: string | null };
type Resposta = Extract<Fala, { de: "assistente" }>;
/** O Kanban conhece o lead pelo id; Conversas, pelo telefone. */
export type LeadDaPergunta = { id?: string; telefone?: string; nome: string };

const SEM_REDE = "Confira a internet e tente de novo.";
/** De dez em dez: cinquenta mudanças numa ida só passariam do tempo do servidor. */
const POR_IDA = 10;

/**
 * A conversa com o Assistente. Mora fora do painel para continuar de pé quando
 * ele fecha, por exemplo ao abrir a ficha de um lead citado.
 */
export function useAssistente({ secao, mesNaTela, onMudou, onFeito, onDias, onPassos }: {
    secao: Secao | undefined; /** O mês do calendário aberto, na hora da pergunta. */ mesNaTela: () => string | undefined;
    /** Algo mudou no banco: releia. */
    onMudou: () => void;
    onFeito: (texto: string, desfazer?: () => void) => void;
    /** Dias que a resposta citou, para a Agenda marcar. */
    onDias: (dias: string[]) => void;
    /** Passos do roteiro que a resposta citou, para Tarefas marcar. */
    onPassos: (ids: string[]) => void;
}) {
    const [falas, setFalas] = useState<Fala[]>([]);
    const [lead, setLead] = useState<LeadDaPergunta | null>(null);
    const [ocupado, setOcupado] = useState(false);
    const [decidindo, setDecidindo] = useState(false);
    const falasRef = useRef(falas);
    const proximo = useRef(1);
    const parada = useRef<AbortController | null>(null);
    const conversa = useRef<string | null>(null);
    const [conversaId, setConversaId] = useState<string | null>(null);
    const naConversa = useCallback((id: string | null) => { conversa.current = id; setConversaId(id); }, []);

    const por = useCallback((f: (l: Fala[]) => Fala[]) => { falasRef.current = f(falasRef.current); setFalas(falasRef.current); }, []);
    const naResposta = useCallback((id: number, f: (r: Resposta) => Partial<Resposta>) => por((l) => l.map((x) => (x.id === id && x.de === "assistente" ? { ...x, ...f(x) } : x))), [por]);
    useEffect(() => () => parada.current?.abort(), []);

    const perguntar = useCallback(async (pergunta: string, sobre?: LeadDaPergunta | null) => {
        const texto = pergunta.trim();
        if (!texto || parada.current) return;
        const alvo = sobre === undefined ? lead : sobre;
        if (sobre !== undefined) setLead(sobre);
        // Resposta que falhou não vira histórico: o modelo leria o aviso de erro como fala dele.
        const antigas: FalaDaConversa[] = falasRef.current.filter((f) => f.texto).map((f) => ({ de: f.de, texto: f.texto.slice(0, 8000) }));
        const pedidos = [...new Set(falasRef.current.flatMap((f) => (f.de === "assistente" ? f.acoes.map((a) => a.pedidoId) : [])))];
        const id = proximo.current++, idDela = proximo.current++, corte = parada.current = new AbortController();
        por((l) => [...l, { id, de: "pessoa", texto }, { id: idDela, de: "assistente", texto: "", acoes: [], rascunhos: [], passo: "Pensando", erro: null }]);
        setOcupado(true);

        const recebe = (e: EventoDaIa) => e.tipo === "dias" ? onDias(e.dias) : e.tipo === "roteiro" ? onPassos(e.passos) : naResposta(idDela, (r) => {
            switch (e.tipo) {
                case "texto": return { texto: r.texto + e.texto, passo: null };
                case "passo": return { passo: e.texto };
                case "conversa": return {};
                case "acao": return { acoes: [...r.acoes, e.acao] };
                case "rascunho": return { rascunhos: [...r.rascunhos, { leadId: e.leadId, telefone: e.telefone, nome: e.nome, texto: e.texto, aviso: e.aviso, envio: e.envio }] };
                case "erro": return { erro: e.texto, passo: null };
                case "fim": return { passo: null };
            }
        });
        try {
            const res = await fetch("/api/ia/conversa", {
                method: "POST", headers: { "content-type": "application/json" }, signal: corte.signal,
                body: JSON.stringify({ falas: [...antigas, { de: "pessoa", texto }].slice(-20), leadId: alvo?.id ?? null, telefone: alvo?.id ? null : (alvo?.telefone ?? null), pedidos: pedidos.slice(-20), conversaId: conversa.current, secao, mes: mesNaTela() }),
            });
            if (!res.ok || !res.body) {
                const r = (await res.json().catch(() => null)) as { error?: string } | null;
                recebe({ tipo: "erro", texto: r?.error ?? "O assistente não respondeu agora. Tente de novo." });
            } else {
                const leitor = res.body.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader();
                let resto = "", terminou = false;
                for (;;) {
                    const { done, value } = await leitor.read();
                    const partes = (resto + (value ?? "")).split("\n");
                    resto = partes.pop()!;
                    for (const p of partes) if (p) { const e = JSON.parse(p) as EventoDaIa; if (e.tipo === "conversa" && e.id && !corte.signal.aborted) naConversa(e.id); terminou ||= e.tipo === "fim" || e.tipo === "erro"; recebe(e); }
                    if (done) break;
                }
                // O servidor passou do tempo: sem aviso, a resposta cortada pareceria inteira.
                if (!terminou) recebe({ tipo: "erro", texto: "A resposta foi cortada no meio. Tente de novo." });
            }
        } catch {
            if (corte.signal.aborted) naResposta(idDela, (r) => ({ passo: null, erro: r.texto || r.acoes.length ? null : "Você parou a resposta." }));
            else recebe({ tipo: "erro", texto: `Não deu para falar com o assistente. ${SEM_REDE}` });
        }
        if (parada.current === corte) { parada.current = null; setOcupado(false); }
    }, [lead, mesNaTela, naConversa, naResposta, onDias, onPassos, por, secao]);

    const parar = useCallback(() => parada.current?.abort(), []);
    /** Sai da conversa atual. O que ficou sem decisão é recusado: ninguém veria o cartão de novo a tempo. */
    const nova = useCallback(() => {
        parada.current?.abort();
        parada.current = null;
        naConversa(null);
        setOcupado(false);
        const pendentes = falasRef.current.flatMap((f) => (f.de === "assistente" ? f.acoes.filter((a) => a.situacao === "pendente").map((a) => a.id) : []));
        for (let i = 0; i < pendentes.length; i += 50) void recusarAcoesDaIa(pendentes.slice(i, i + 50)).catch(() => { /* vencem sozinhas em uma hora */ });
        por(() => []);
    }, [naConversa, por]);
    /** Reabre uma conversa do histórico. Devolve o motivo se não der. */
    const reabrir = useCallback(async (id: string): Promise<string | null> => {
        if (id === conversa.current) return null;
        const r = await abrirConversaDaIa(id).catch(() => ({ ok: false as const, error: `Não deu para abrir a conversa. ${SEM_REDE}` }));
        if (!r.ok) return r.error;
        nova();
        naConversa(id);
        por(() => r.falas.map((f): Fala => (f.de === "pessoa" ? { id: proximo.current++, de: "pessoa", texto: f.texto } : { id: proximo.current++, de: "assistente", texto: f.texto, acoes: f.acoes, rascunhos: f.rascunhos, passo: null, erro: f.erro })));
        return null;
    }, [naConversa, nova, por]);

    const marcar = useCallback((ids: string[], m: Partial<Acao>) => por((l) => l.map((f) => (f.de === "assistente" ? { ...f, acoes: f.acoes.map((a) => (ids.includes(a.id) ? { ...a, ...m } : a)) } : f))), [por]);

    const desfazer = useCallback(async (ids: string[]) => {
        setDecidindo(true);
        let falhas = 0;
        // De trás para a frente: a segunda mudança pode ter partido da primeira.
        for (const id of [...ids].reverse()) {
            const r = await desfazerAcaoDaIa(id).catch(() => ({ ok: false as const, error: `Não deu para desfazer. ${SEM_REDE}` }));
            if (r.ok) marcar([id], { situacao: "desfeita", podeDesfazer: false, erro: null });
            else { falhas++; marcar([id], { erro: r.error }); }
        }
        setDecidindo(false);
        onMudou();
        if (!falhas) onFeito(ids.length === 1 ? "Mudança desfeita" : `${ids.length} mudanças desfeitas`);
    }, [marcar, onFeito, onMudou]);

    /** `sim` executa; `nao` fica registrado como recusado. */
    const decidir = useCallback(async (sim: Acao[], nao: Acao[]) => {
        setDecidindo(true);
        if (nao.length) {
            const r = await recusarAcoesDaIa(nao.map((a) => a.id)).catch(() => ({ ok: false }));
            // Sem registro ela continua sem rodar, que é o que a pessoa quer.
            if (!r.ok) console.warn("[assistente] a recusa não foi registrada");
            marcar(nao.map((a) => a.id), { situacao: "recusada" });
        }
        const feitas: string[] = [];
        for (let i = 0; i < sim.length; i += POR_IDA) {
            const ids = sim.slice(i, i + POR_IDA).map((a) => a.id);
            marcar(ids, { situacao: "executando" });
            const r = await confirmarAcoesDaIa(ids).catch(() => null);
            if (!Array.isArray(r)) {
                // Sem resposta não dá para saber o que rodou: o quadro relido é que diz.
                marcar(ids, { situacao: "falhou", erro: r ? r.error : "Sem resposta do servidor. Confira no quadro se mudou." });
                continue;
            }
            for (const d of r) {
                if (d.ok) feitas.push(d.id);
                marcar([d.id], d.ok ? { situacao: "feita" } : { situacao: "falhou", erro: d.error });
            }
        }
        setDecidindo(false);
        if (!sim.length) return;
        onMudou();
        if (!feitas.length) return;
        const voltam = sim.filter((a) => feitas.includes(a.id) && a.temVolta).map((a) => a.id);
        onFeito(feitas.length === 1 ? `Feito: ${sim.find((a) => a.id === feitas[0])!.alvo}` : `${feitas.length} mudanças feitas`, voltam.length === feitas.length ? () => void desfazer(voltam) : undefined);
    }, [desfazer, marcar, onFeito, onMudou]);

    /** Leads com mudança de etapa esperando decisão: o quadro marca cada um. */
    const sugeridos = useMemo(() => new Set(falas.flatMap((f) => (f.de === "assistente" ? f.acoes.filter((a) => a.situacao === "pendente" && a.leadId).map((a) => a.leadId!) : []))), [falas]);

    return { falas, lead, setLead, ocupado, decidindo, conversaId, perguntar, parar, nova, reabrir, decidir, desfazer, sugeridos };
}
export type UsoDoAssistente = ReturnType<typeof useAssistente>;
