"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ClienteDetail, PasseioHistorico } from "@/lib/actions/leads";
import { addPasseioHistorico, clearClienteMessages, deletePasseioHistorico, sendManualFollowup, sendPosPasseio, updateCliente } from "@/lib/actions/leads";
import { addLeadTask, deleteLeadTask, mudarPrazo, toggleLeadTask } from "@/lib/actions/kanban";
import { deleteAgendamento, type AgendamentoEvent } from "@/lib/actions/agenda";
import { camposMudados, FORM_VAZIO, formDe, juntarComServidor, linkCompleto, paraGravar, type CampoEditavel, type CamposGravados, type FormState, type TaskItem } from "@/lib/ficha";
import type { Aviso } from "./partes";

export type Gravacao = "parado" | "salvando" | "salvo" | "erro";
/** O que o servidor devolve sobre um cliente. */
export type DadosDaFicha = { cliente: ClienteDetail; tarefas: TaskItem[]; passeios: PasseioHistorico[] };
type Lista = "tarefas" | "passeios" | "agenda";

const SEM_REDE = "Confira a internet e tente de novo.";

/**
 * Estado e gravação da ficha aberta.
 *
 * Tudo aqui pertence a UM cliente (`chave`). Resposta que chega depois de a
 * pessoa trocar de conversa é gravada no cliente certo, mas não mexe na tela.
 */
export function useFicha({ onAviso, onGravado, onMudou }: {
    onAviso: (a: Aviso) => void;
    /** Campos que o banco acabou de aceitar: a lista de conversas mostra nome e etapa. */
    onGravado: (telefone: string, canal: string, campos: CamposGravados) => void;
    /** Algo do cliente mudou no banco: a cópia guardada em memória ficou velha. */
    onMudou: (telefone: string, canal: string, lista?: Lista) => void;
}) {
    const [form, setForm] = useState<FormState>(FORM_VAZIO);
    const [gravacao, setGravacao] = useState<Gravacao>("parado");
    const [tarefas, setTarefas] = useState<TaskItem[]>([]);
    const [passeios, setPasseios] = useState<PasseioHistorico[]>([]);
    const [agenda, setAgenda] = useState<AgendamentoEvent[]>([]);

    const avisos = useRef({ onAviso, onGravado, onMudou });
    useEffect(() => { avisos.current = { onAviso, onGravado, onMudou }; });
    const chaveRef = useRef<{ telefone: string; canal: string } | null>(null);
    const formRef = useRef(FORM_VAZIO);
    const salvoRef = useRef(FORM_VAZIO);
    const mexidoEm = useRef<Partial<Record<keyof FormState, number>>>({});
    const listaMexida = useRef<Partial<Record<Lista, number>>>({});
    const emVoo = useRef(0);

    const por = useCallback((f: FormState) => { formRef.current = f; setForm(f); }, []);
    const marcar = (campos: readonly (keyof FormState)[]) => { for (const k of campos) mexidoEm.current[k] = Date.now(); };

    const mudar = useCallback((m: Partial<FormState>) => {
        marcar(Object.keys(m) as (keyof FormState)[]);
        por({ ...formRef.current, ...m });
    }, [por]);

    /**
     * Manda ao banco só o que mudou. `desfazer`: escolha de um toque (etapa,
     * chave) volta ao que era se o banco recusar; texto digitado fica na tela.
     */
    const gravar = useCallback(async (m?: Partial<FormState>, { desfazer = false } = {}): Promise<boolean> => {
        const alvo = chaveRef.current;
        if (!alvo) return true;
        if (m) mudar(m);
        const campos = camposMudados(formRef.current, salvoRef.current);
        if (campos.length === 0) return true;

        const enviado = formRef.current, antes = salvoRef.current;
        const dados = paraGravar(enviado, campos);
        const so = (de: FormState, ks: readonly CampoEditavel[]) => Object.fromEntries(ks.map((k) => [k, de[k]])) as Partial<FormState>;
        // A base anda já no envio: sair de outro campo no meio não manda este de novo.
        salvoRef.current = { ...antes, ...so(enviado, campos) };
        emVoo.current++;
        setGravacao("salvando");
        let ok = true;
        try {
            await updateCliente(alvo.telefone, dados, alvo.canal);
        } catch {
            ok = false;
        }
        emVoo.current--;
        avisos.current.onMudou(alvo.telefone, alvo.canal);
        if (ok) avisos.current.onGravado(alvo.telefone, alvo.canal, dados);
        else avisos.current.onAviso({ type: "error", text: `Não deu para salvar. ${SEM_REDE}` });

        if (chaveRef.current !== alvo) return ok;
        if (ok) {
            marcar(campos);
            if (dados.followupAtivo === false) {
                // Desligar zera o "enviado" no banco (updateCliente).
                const zerado = { followupEnviado: false, followupEnviadoEm: "" };
                salvoRef.current = { ...salvoRef.current, ...zerado };
                por({ ...formRef.current, ...zerado });
            }
        } else {
            const intactos = campos.filter((k) => salvoRef.current[k] === enviado[k]);
            salvoRef.current = { ...salvoRef.current, ...so(antes, intactos) };
            if (desfazer && m) por({ ...formRef.current, ...so(antes, intactos.filter((k) => k in m && formRef.current[k] === enviado[k])) });
        }
        if (!ok) setGravacao("erro");
        else if (emVoo.current === 0) setGravacao("salvo");
        return ok;
    }, [mudar, por]);

    /** Resposta do servidor para o cliente aberto (ou para o que está abrindo). */
    const receber = useCallback((d: DadosDaFicha, buscaDesde: number) => {
        const { telefone, canal } = d.cliente;
        const aberto = chaveRef.current;
        const servidor = formDe(d.cliente);
        if (aberto?.telefone === telefone && aberto.canal === canal) {
            const r = juntarComServidor(formRef.current, salvoRef.current, servidor, mexidoEm.current, buscaDesde);
            salvoRef.current = r.salvo;
            por(r.form);
        } else {
            chaveRef.current = { telefone, canal };
            mexidoEm.current = {};
            listaMexida.current = {};
            salvoRef.current = servidor;
            por(servidor);
            setGravacao("parado");
            setAgenda([]);
        }
        const nova = (l: Lista) => (listaMexida.current[l] ?? 0) < buscaDesde;
        if (nova("tarefas")) setTarefas(d.tarefas);
        if (nova("passeios")) setPasseios(d.passeios);
    }, [por]);
    const receberAgenda = useCallback((a: AgendamentoEvent[], buscaDesde: number) => {
        if ((listaMexida.current.agenda ?? 0) < buscaDesde) setAgenda(a);
    }, []);

    /** Trocou de cliente: o que ficou digitado sem gravar vai para o dono certo. */
    const largar = useCallback((telefone?: string, canal?: string) => {
        const aberto = chaveRef.current;
        if (!aberto || (aberto.telefone === telefone && aberto.canal === canal)) return;
        void gravar();
        chaveRef.current = null;
    }, [gravar]);

    /** Muda a tela na hora e desfaz se o banco recusar. */
    async function mexer<T>(lista: Lista, por_: (f: (x: T[]) => T[]) => void, aplicar: (x: T[]) => T[], desfazer: (x: T[]) => T[], fazer: () => Promise<boolean>, falha: string): Promise<boolean> {
        const alvo = chaveRef.current;
        if (!alvo) return false;
        listaMexida.current[lista] = Infinity;
        por_(aplicar);
        const ok = await fazer().catch(() => false);
        avisos.current.onMudou(alvo.telefone, alvo.canal, lista);
        if (!ok) avisos.current.onAviso({ type: "error", text: falha });
        if (chaveRef.current === alvo) {
            listaMexida.current[lista] = Date.now();
            if (!ok) por_(desfazer);
        }
        return ok;
    }

    async function criarTarefa(texto: string, prazo: string | null = null): Promise<boolean> {
        const alvo = chaveRef.current;
        if (!alvo) return false;
        const temp = `temp-${Date.now()}`;
        let criada: TaskItem | null = null;
        const ok = await mexer<TaskItem>("tarefas", setTarefas,
            (x) => [...x, { id: temp, text: texto, done: false, prazo }],
            (x) => x.filter((t) => t.id !== temp),
            // parseInt como na leitura: código de grupo não é um número inteiro.
            async () => (criada = await addLeadTask(parseInt(alvo.telefone, 10), texto, prazo)) !== null,
            `A tarefa não foi criada. ${SEM_REDE}`);
        if (criada && chaveRef.current === alvo) setTarefas((x) => x.map((t) => (t.id === temp ? criada! : t)));
        return ok;
    }

    const marcarTarefa = (id: string) => {
        const feita = !!tarefas.find((t) => t.id === id)?.done;
        const por_ = (v: boolean) => (x: TaskItem[]) => x.map((t) => (t.id === id ? { ...t, done: v } : t));
        return mexer<TaskItem>("tarefas", setTarefas, por_(!feita), por_(feita), async () => (await toggleLeadTask(id, !feita)).success, `A tarefa não foi marcada. ${SEM_REDE}`);
    };

    const prazoDaTarefa = (id: string, prazo: string | null) => {
        const antes = tarefas.find((t) => t.id === id)?.prazo ?? null;
        const por_ = (v: string | null) => (x: TaskItem[]) => x.map((t) => (t.id === id ? { ...t, prazo: v } : t));
        return mexer<TaskItem>("tarefas", setTarefas, por_(prazo), por_(antes), async () => (await mudarPrazo(id, prazo)).success, `O prazo não foi salvo. ${SEM_REDE}`);
    };

    const apagarTarefa = (id: string) => {
        const i = tarefas.findIndex((t) => t.id === id), t = tarefas[i];
        return mexer<TaskItem>("tarefas", setTarefas, (x) => x.filter((y) => y.id !== id), (x) => [...x.slice(0, i), t, ...x.slice(i)], async () => (await deleteLeadTask(id)).success, `A tarefa não foi apagada. ${SEM_REDE}`);
    };

    const apagarAgendamento = (googleEventId: string) =>
        // Fica na tela até o Google confirmar: some de vez só quando some lá.
        mexer<AgendamentoEvent>("agenda", setAgenda, (x) => x, (x) => x, async () => (await deleteAgendamento(googleEventId)).success, "O Google Agenda não apagou. Tente de novo ou apague pela Agenda.")
            .then((ok) => {
                if (ok) { setAgenda((x) => x.filter((a) => a.extendedProps.googleEventId !== googleEventId)); avisos.current.onAviso({ type: "success", text: "Agendamento apagado" }); }
                return ok;
            });

    const porUltimoPasseio = (data: string) => {
        salvoRef.current = { ...salvoRef.current, ultimoPasseio: data };
        por({ ...formRef.current, ultimoPasseio: data });
    };

    async function registrarPasseio(destino: string, data: string): Promise<boolean> {
        const alvo = chaveRef.current;
        if (!alvo) return false;
        const novo = await addPasseioHistorico(alvo.telefone, destino, data).catch(() => null);
        if (!novo) { avisos.current.onAviso({ type: "error", text: `O passeio não foi salvo. ${SEM_REDE}` }); return false; }
        avisos.current.onMudou(alvo.telefone, alvo.canal);
        avisos.current.onAviso({ type: "success", text: "Passeio registrado" });
        if (chaveRef.current !== alvo) return true;
        listaMexida.current.passeios = Date.now();
        setPasseios((x) => [...x, novo].sort((a, b) => b.dataPaseio.localeCompare(a.dataPaseio)));
        if (novo.dataPaseio > formRef.current.ultimoPasseio) porUltimoPasseio(novo.dataPaseio);
        return true;
    }

    async function apagarPasseio(id: string): Promise<boolean> {
        const alvo = chaveRef.current;
        if (!alvo) return false;
        const r = await deletePasseioHistorico(id, alvo.telefone).catch(() => ({ success: false as const, ultimoPasseio: undefined }));
        if (!r.success) { avisos.current.onAviso({ type: "error", text: `O passeio não foi apagado. ${SEM_REDE}` }); return false; }
        avisos.current.onMudou(alvo.telefone, alvo.canal);
        avisos.current.onAviso({ type: "success", text: "Passeio apagado" });
        if (chaveRef.current !== alvo) return true;
        listaMexida.current.passeios = Date.now();
        setPasseios((x) => x.filter((p) => p.id !== id));
        if (r.ultimoPasseio !== undefined) porUltimoPasseio(r.ultimoPasseio ?? "");
        return true;
    }

    /** Envio para o cliente. O texto da falha vem do servidor; sem resposta, pode ter saído. */
    async function enviar(fazer: (telefone: string) => Promise<{ success: boolean; error?: string; aviso?: string; type?: string }>, marca: (type?: string) => Partial<FormState>, sucesso: (type?: string) => string): Promise<boolean> {
        const alvo = chaveRef.current;
        if (!alvo) return false;
        const r = await fazer(alvo.telefone).catch(() => ({ success: false, error: "Sem resposta. Olhe a conversa antes de enviar de novo: a mensagem pode ter saído.", aviso: undefined, type: undefined }));
        if (!r.success) { avisos.current.onAviso({ type: "error", text: r.error || "A mensagem não saiu. Tente de novo." }); return false; }
        avisos.current.onMudou(alvo.telefone, alvo.canal);
        avisos.current.onAviso(r.aviso ? { type: "error", text: r.aviso } : { type: "success", text: sucesso(r.type) });
        if (chaveRef.current === alvo) {
            const m = marca(r.type);
            salvoRef.current = { ...salvoRef.current, ...m };
            por({ ...formRef.current, ...m });
        }
        return true;
    }
    const agora = () => new Date().toISOString();
    const enviarFollowup = () => enviar(sendManualFollowup,
        (t) => (t === "followup" ? { followupEnviado: true, followupEnviadoEm: agora() } : {}),
        (t) => (t === "avaliacao" ? "Pedido de avaliação enviado" : "Follow-up enviado"));
    const enviarFotos = (link: string) => enviar((tel) => sendPosPasseio(tel, linkCompleto(link)),
        () => ({ posPasseioEnviado: true, posPasseioEnviadoEm: agora() }), () => "Fotos enviadas");

    /** Grava fora do formulário (aniversário, zerar as fotos). */
    async function gravarSolto(campos: Parameters<typeof updateCliente>[1], naTela: Partial<FormState> = {}): Promise<boolean> {
        const alvo = chaveRef.current;
        if (!alvo) return false;
        setGravacao("salvando");
        const ok = await updateCliente(alvo.telefone, campos, alvo.canal).then(() => true, () => false);
        avisos.current.onMudou(alvo.telefone, alvo.canal);
        if (!ok) avisos.current.onAviso({ type: "error", text: `Não deu para salvar. ${SEM_REDE}` });
        if (chaveRef.current === alvo) {
            setGravacao(ok ? "salvo" : "erro");
            if (ok) { salvoRef.current = { ...salvoRef.current, ...naTela }; por({ ...formRef.current, ...naTela }); }
        }
        return ok;
    }
    const recomecarFotos = () => gravarSolto({ posPasseioAtivo: false }, { posPasseioEnviado: false, posPasseioEnviadoEm: "" });

    async function limparConversa(): Promise<boolean> {
        const alvo = chaveRef.current;
        if (!alvo) return false;
        const r = await clearClienteMessages(alvo.telefone, alvo.canal).catch(() => ({ success: false, error: `Não deu para apagar. ${SEM_REDE}` }));
        avisos.current.onAviso(r.success ? { type: "success", text: "Mensagens apagadas" } : { type: "error", text: r.error ?? "Não deu para apagar." });
        return r.success;
    }

    return {
        form, gravacao, tarefas, passeios, agenda,
        mudar, gravar, receber, receberAgenda, largar, gravarSolto,
        criarTarefa, marcarTarefa, prazoDaTarefa, apagarTarefa, apagarAgendamento,
        registrarPasseio, apagarPasseio, enviarFollowup, enviarFotos, recomecarFotos, limparConversa,
    };
}
export type Ficha = ReturnType<typeof useFicha>;
