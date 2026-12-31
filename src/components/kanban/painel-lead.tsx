"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, MessageSquare, Sparkles, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { AvatarLead } from "@/components/conversas/avatar-lead";
import { Escolha } from "@/components/conversas/ficha/escolha";
import { Ficha } from "@/components/conversas/ficha/ficha";
import { BOTAO, TEXTO_MUDO, type Aviso } from "@/components/conversas/ficha/partes";
import type { MudancasDeTag } from "@/components/conversas/ficha/tags-janela";
import { useFicha } from "@/components/conversas/ficha/use-ficha";
import { abrirFicha } from "@/lib/actions/ficha";
import { getAgendamentos } from "@/lib/actions/agenda";
import { listLabels } from "@/lib/actions/labels";
import { deleteCliente, toggleIaAtiva } from "@/lib/actions/leads";
import { CANAL_ATIVO } from "@/lib/canal";
import { nomeDaEtapa, tempoDeEspera } from "@/lib/previa-conversa";
import { corDaFase, ehMotivo, MOTIVOS, previaDoCartao, type EtapaDoQuadro, type LeadDoQuadro } from "@/lib/quadro";
import type { Label, LeadLabel } from "@/lib/types/labels";
import type { Pessoa } from "./cartao";
import { nomeDoLead, SEM_REDE } from "./use-quadro";

const NINGUEM = "ninguem";

/**
 * A mesma ficha de Conversas, ao lado do quadro. Monte com `key` do lead.
 * O que muda aqui muda no banco pelas mesmas funções, e o quadro relê depois.
 */
export function PainelLead({ lead, etapas, pessoas, modo, onFechar, onAtendente, onMudou, onExcluido, onVoltar, onAviso, onPerguntar, onAssistente, versao }: {
    lead: LeadDoQuadro;
    etapas: EtapaDoQuadro[];
    pessoas: Pessoa[];
    modo: "coluna" | "folha";
    onFechar: () => void;
    onAtendente: (id: string | null) => void;
    onMudou: () => void;
    onExcluido: () => void;
    /** Traz de volta quem saiu do funil. */
    onVoltar: () => void;
    onAviso: (a: Aviso) => void;
    onPerguntar: () => void;
    /** Só quando a ficha foi aberta por um lead citado na conversa com a IA. */
    onAssistente?: () => void;
    /** Muda quando a IA alterou algo, e a ficha relê. */
    versao: number;
}) {
    const [dados, setDados] = useState<Awaited<ReturnType<typeof abrirFicha>> | "erro" | null>(null);
    const [tags, setTags] = useState<Label[]>([]);
    const [buscandoAgenda, setBuscandoAgenda] = useState(true);
    const ficha = useFicha({
        onAviso,
        onGravado: () => onMudou(),
        onMudou: () => onMudou(),
    });
    const { receber, receberAgenda, largar } = ficha;
    const viva = useRef(true);

    const carregar = useCallback(async () => {
        const ts = Date.now();
        const d = await abrirFicha(lead.telefone, CANAL_ATIVO).catch(() => null);
        if (!viva.current) return;
        // Releitura que falha não apaga a ficha que já está na tela.
        if (!d?.cliente) { setDados((antes) => (antes && antes !== "erro" ? antes : "erro")); return; }
        receber({ cliente: d.cliente, tarefas: d.tarefas, passeios: d.passeios }, ts);
        setDados(d);
        const nome = d.cliente.nome?.toLowerCase().trim();
        // Por último e sem segurar a ficha: o Google às vezes demora.
        const [todas, eventos] = await Promise.all([listLabels().catch(() => []), nome ? getAgendamentos().catch(() => []) : []]);
        if (!viva.current) return;
        setTags(todas);
        receberAgenda(eventos.filter((e) => e.extendedProps.nomeEscola?.toLowerCase().trim() === nome), Date.now());
        setBuscandoAgenda(false);
    }, [lead.telefone, receber, receberAgenda]);

    useEffect(() => {
        viva.current = true;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- busca ao montar
        void carregar();
        return () => { viva.current = false; largar(); };
    }, [carregar, largar]);

    const lida = useRef(versao);
    useEffect(() => {
        if (lida.current === versao) return;
        lida.current = versao;
        void carregar();
    }, [versao, carregar]);

    const pronta = dados && dados !== "erro" && dados.cliente ? dados : null;
    const cliente = pronta?.cliente ?? null;
    const mudarCliente = (m: object) => setDados((d) => (d && d !== "erro" && d.cliente ? { ...d, cliente: { ...d.cliente, ...m } } : d));
    const mudarTags = (f: (l: LeadLabel[]) => LeadLabel[]) => {
        setDados((d) => (d && d !== "erro" && d.cliente ? { ...d, cliente: { ...d.cliente, labels: f(d.cliente.labels) } } : d));
        onMudou();
    };
    const mudancasDeTag: MudancasDeTag = {
        onAlternar: (id, acao) => {
            const t = tags.find((x) => x.id === id);
            if (t) mudarTags((l) => (acao === "remove" ? l.filter((x) => x.id !== id) : l.some((x) => x.id === id) ? l : [...l, { id, name: t.name, color: t.color }]));
        },
        onCriada: (t) => setTags((l) => (l.some((x) => x.id === t.id) ? l : [...l, t].sort((a, b) => a.name.localeCompare(b.name)))),
        onMudada: (id, m) => {
            setTags((l) => l.map((x) => (x.id === id ? { ...x, ...m } : x)));
            mudarTags((l) => l.map((x) => (x.id === id ? { id, name: m.name ?? x.name, color: m.color ?? x.color } : x)));
        },
        onApagada: (id) => {
            setTags((l) => l.filter((x) => x.id !== id));
            mudarTags((l) => l.filter((x) => x.id !== id));
        },
    };

    async function jade() {
        if (!cliente) return;
        const nova = !cliente.iaAtiva;
        const ok = await toggleIaAtiva(cliente.telefone, nova, CANAL_ATIVO).then(() => true, () => false);
        if (ok) { mudarCliente({ iaAtiva: nova }); onMudou(); }
        onAviso(ok ? { type: "success", text: nova ? "A Jade voltou a responder esta conversa." : "Conversa assumida. A Jade parou de responder." } : { type: "error", text: `Não deu para mudar. ${SEM_REDE}` });
    }
    async function excluir() {
        const r = await deleteCliente(lead.telefone, CANAL_ATIVO).catch(() => ({ success: false, error: `Não deu para excluir. ${SEM_REDE}` }));
        onAviso(r.success ? { type: "success", text: "Contato excluído" } : { type: "error", text: r.error ?? "Não deu para excluir." });
        if (r.success) onExcluido();
    }

    const posicao = etapas.findIndex((e) => e.id === lead.etapaId);
    return (
        <div className="flex h-full min-h-0 flex-col bg-[#F6F1E7] text-[#171614] dark:bg-[#141c2c] dark:text-white">
            <div className="shrink-0 px-3 pt-3.5">
                <div className="flex items-center gap-2.5">
                    {onAssistente && <button type="button" onClick={onAssistente} aria-label="Voltar para o assistente" title="Voltar para o assistente" className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-white transition-colors hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]", FOCO)}><ArrowLeft className="h-5 w-5" /></button>}
                    <AvatarLead telefone={lead.telefone} nome={lead.nome} fotoUrl={lead.fotoUrl} grupo={false} />
                    <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 break-words font-titulo text-[17px] font-semibold leading-[21px] tracking-[-0.01em]">{nomeDoLead(lead)}</p>
                        <p className={cn(TEXTO_MUDO, "truncate")}>{previaDoCartao(lead)}{lead.ultima && <SeparaTempo em={lead.ultima.em} />}</p>
                    </div>
                </div>
                {!lead.fora && posicao >= 0 && (
                    <div role="img" aria-label={`Etapa ${posicao + 1} de ${etapas.length}: ${nomeDaEtapa(etapas[posicao].nome)}`} className="mt-3 flex gap-[3px]">
                        {etapas.map((e, i) => <span key={e.id} title={nomeDaEtapa(e.nome)} className={cn("h-2 min-w-0 flex-1 rounded-full transition-colors duration-300", i > posicao && "bg-[#E6DDCD] dark:bg-[#2d3347]")} style={i <= posicao ? { backgroundColor: corDaFase(e.fase) } : undefined} />)}
                    </div>
                )}
                {lead.fora && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-[16px] bg-[#EFE8DB] py-2 pl-3.5 pr-2 text-[13px] font-semibold dark:bg-[#1e2536]">
                        <span>Fora do quadro: {ehMotivo(lead.fora.motivo) ? MOTIVOS[lead.fora.motivo].toLowerCase() : "encerrado"}</span>
                        <button type="button" onClick={onVoltar} className={BOTAO}><Undo2 className="h-3.5 w-3.5" />Trazer de volta</button>
                    </div>
                )}
                <div className="mt-3 flex gap-2">
                    <Link href={`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(lead.telefone)}`} className={cn("flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-[#FF6B2C] px-3 text-[13px] font-bold text-[#171614] transition-colors hover:bg-[#FF8350]", FOCO)}><MessageSquare className="h-4 w-4 shrink-0" />Abrir conversa</Link>
                    <button type="button" onClick={onPerguntar} aria-label="Perguntar ao assistente sobre este lead" title="Perguntar ao assistente" className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#171614] text-[#FF6B2C] transition-colors hover:bg-[#2E2B27] dark:bg-[#0c1220] dark:hover:bg-[#2d3347]", FOCO)}><Sparkles className="h-4 w-4" /></button>
                    <Escolha
                        rotulo="Quem atende"
                        valor={lead.atendenteId ?? NINGUEM}
                        opcoes={[{ valor: NINGUEM, rotulo: "Quem atende" }, ...pessoas.map((p) => ({ valor: p.id, rotulo: p.nome }))]}
                        onEscolher={(v) => onAtendente(v === NINGUEM ? null : v)}
                        className="h-10 max-w-[42%] bg-white px-3.5 text-[13px] text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:text-white dark:hover:bg-[#2d3347]"
                    />
                </div>
            </div>
            <div className="min-h-0 flex-1">
                {cliente && pronta ? (
                    <Ficha
                        cliente={cliente}
                        grupo={false}
                        ficha={ficha}
                        colunas={pronta.colunas}
                        todasAsTags={tags}
                        tags={mudancasDeTag}
                        carregandoAgenda={buscandoAgenda}
                        emailsNovos={0}
                        campoEmFoco={null}
                        onFocado={() => {}}
                        modo={modo}
                        versao={versao}
                        onFechar={() => { void ficha.gravar(); onFechar(); }}
                        onJade={() => void jade()}
                        onAniversario={async (campo, valor) => {
                            const ok = await ficha.gravarSolto({ [campo]: valor || null });
                            if (ok) mudarCliente({ [campo]: valor || null });
                            return ok;
                        }}
                        onExcluir={excluir}
                        onEmailLido={() => {}}
                        onAviso={onAviso}
                    />
                ) : dados === "erro" ? (
                    <div className="p-6 text-center">
                        <p className={TEXTO_MUDO}>Não deu para carregar a ficha. {SEM_REDE}</p>
                        <button type="button" onClick={() => { setDados(null); void carregar(); }} className={cn(BOTAO, "mt-3")}>Tentar de novo</button>
                    </div>
                ) : (
                    <p role="status" className={cn(TEXTO_MUDO, "flex items-center justify-center gap-2 p-8")}><Loader2 className="h-4 w-4 animate-spin" />Carregando a ficha</p>
                )}
            </div>
        </div>
    );
}

function SeparaTempo({ em }: { em: string }) {
    const [agora] = useState(() => Date.now());
    const t = tempoDeEspera(new Date(em), agora);
    return <>{t === "agora" ? ", agora" : `, há ${t}`}</>;
}
