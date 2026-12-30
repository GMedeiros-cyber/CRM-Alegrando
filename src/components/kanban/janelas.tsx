"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { BOTAO_NEUTRO, BOTAO_PRINCIPAL, CAMPO, FOCO, Janela, Rotulo } from "@/components/ui/janela";
import { Confirmar } from "@/components/conversas/ficha/partes";
import { Escolha } from "@/components/conversas/ficha/escolha";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { nomeDaEtapa } from "@/lib/previa-conversa";
import { corDaFase, DIAS_LIMITE_PADRAO, FASES, MOTIVOS, rotuloDoPrazo, somarDias, type EtapaDoQuadro, type Motivo } from "@/lib/quadro";
import type { CamposDaEtapa } from "@/lib/actions/kanban";

const OPCAO = cn("flex min-h-12 w-full items-center gap-2.5 rounded-[16px] bg-white px-4 py-2 text-left text-[14px] font-semibold text-[#171614] transition-colors hover:bg-[#EFE8DB] disabled:opacity-55 disabled:hover:bg-white dark:bg-[#1e2536] dark:text-white dark:hover:bg-[#2d3347] dark:disabled:hover:bg-[#1e2536]", FOCO);
const PILULA = cn("h-10 rounded-full px-4 text-[13px] font-bold transition-colors", FOCO);
const ligada = (v: boolean) => (v ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "bg-white text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:text-white dark:hover:bg-[#2d3347]");
const ERRO = "mt-3 text-[13px] font-semibold text-[#B3261E] dark:text-[#FFB4AB]";

/** Texto e dia do que fazer agora com o lead. */
export function PassoJanela({ nome, onCriar, onFechar }: { nome: string; onCriar: (texto: string, prazo: string | null) => void; onFechar: () => void }) {
    const hoje = diaEmSaoPaulo(new Date());
    const [texto, setTexto] = useState("");
    const [prazo, setPrazo] = useState<string | null>(hoje);
    const dias = [hoje, somarDias(hoje, 1), somarDias(hoje, 7)];
    return (
        <Janela titulo="Próximo passo" texto={nome} onFechar={onFechar}>
            <form id="passo" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) onCriar(texto.trim(), prazo); }}>
                <Rotulo htmlFor="passo-texto">O que fazer</Rotulo>
                <input id="passo-texto" autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={300} placeholder="Ligar para a escola" className={cn(CAMPO, "h-11")} />
                <div className="mt-2 flex flex-wrap gap-1.5">
                    {["Responder o cliente", "Mandar proposta", "Ligar para a escola"].map((s) => <button key={s} type="button" onClick={() => setTexto(s)} className={cn(PILULA, "px-3.5 text-[12.5px]", ligada(texto === s))}>{s}</button>)}
                </div>
                <div className="mt-4"><Rotulo>Para quando</Rotulo></div>
                <div role="group" aria-label="Para quando" className="flex flex-wrap gap-1.5">
                    {dias.map((d, i) => <button key={d} type="button" aria-pressed={prazo === d} onClick={() => setPrazo(d)} className={cn(PILULA, ligada(prazo === d))}>{["Hoje", "Amanhã", "Em uma semana"][i]}</button>)}
                    <button type="button" aria-pressed={prazo === null} onClick={() => setPrazo(null)} className={cn(PILULA, ligada(prazo === null))}>Sem data</button>
                    <input type="date" aria-label="Outro dia" value={prazo ?? ""} min={hoje} onChange={(e) => setPrazo(e.target.value || null)} className={cn(CAMPO, "h-10 w-[160px] rounded-full")} />
                </div>
                <button type="submit" disabled={!texto.trim()} className={cn(BOTAO_PRINCIPAL, "mt-5 w-full")}>Criar tarefa{prazo && ` para ${rotuloDoPrazo(prazo, hoje)}`}</button>
            </form>
        </Janela>
    );
}

/** Troca de etapa sem arrastar: é o caminho do celular. */
export function MoverJanela({ nome, etapaId, etapas, contas, onMover, onEncerrar, onFechar }: { nome: string; etapaId: string; etapas: EtapaDoQuadro[]; contas: Map<string, number>; onMover: (id: string) => void; onEncerrar: () => void; onFechar: () => void }) {
    return (
        <Janela titulo={`Mover ${nome}`} texto="Escolha a etapa." onFechar={onFechar}>
            <div className="flex flex-col gap-1.5">
                {etapas.map((e) => (
                    <button key={e.id} type="button" disabled={e.id === etapaId} onClick={() => onMover(e.id)} className={OPCAO}>
                        <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: corDaFase(e.fase) }} />
                        <span className="min-w-0 flex-1">{nomeDaEtapa(e.nome)}</span>
                        <span className="text-[13px] font-medium text-[#676057] dark:text-[#a3b0c4]">{e.id === etapaId ? "está aqui" : contas.get(e.id) || ""}</span>
                    </button>
                ))}
                <button type="button" onClick={onEncerrar} className={cn(OPCAO, "mt-2")}>Tirar do quadro</button>
            </div>
        </Janela>
    );
}

export function EncerrarJanela({ nome, comConcluido, onEscolher, onFechar }: { nome: string; comConcluido: boolean; onEscolher: (m: Motivo) => void; onFechar: () => void }) {
    const motivos = (Object.keys(MOTIVOS) as Motivo[]).filter((m) => comConcluido || m !== "concluido");
    return (
        <Janela titulo={comConcluido ? "Tirar do quadro" : "Por que não fechou?"} texto={`${nome} continua em Conversas e em Encerrados.`} onFechar={onFechar}>
            <div className="flex flex-col gap-1.5">{motivos.map((m) => <button key={m} type="button" onClick={() => onEscolher(m)} className={OPCAO}>{MOTIVOS[m]}</button>)}</div>
        </Janela>
    );
}

/** Cria ou muda uma etapa. O lugar também se escolhe aqui, para quem não arrasta. */
export function EtapaJanela({ etapa, etapas, quantos, onSalvar, onApagar, onFechar }: {
    etapa: EtapaDoQuadro | null;
    etapas: EtapaDoQuadro[];
    /** Leads na etapa, contando os escondidos. */
    quantos: number;
    onSalvar: (c: CamposDaEtapa, depoisDe: string | null) => Promise<string | null>;
    onApagar: (destinoId: string) => Promise<string | null>;
    onFechar: () => void;
}) {
    const outras = etapas.filter((e) => e.id !== etapa?.id);
    const i = etapa ? etapas.findIndex((e) => e.id === etapa.id) : etapas.length;
    const [nome, setNome] = useState(etapa?.nome ?? "");
    const [fase, setFase] = useState(etapa?.fase ?? etapas.at(-1)?.fase ?? "vender");
    const [dias, setDias] = useState(String(etapa?.diasLimite ?? DIAS_LIMITE_PADRAO));
    const [depoisDe, setDepoisDe] = useState(etapas[i - 1]?.id ?? "comeco");
    const [destino, setDestino] = useState((etapas[i - 1] ?? outras[0])?.id ?? "");
    const [apagando, setApagando] = useState(false);
    const [indo, setIndo] = useState(false);
    const [erro, setErro] = useState<string | null>(null);

    async function fazer(f: () => Promise<string | null>) {
        setIndo(true);
        setErro(null);
        const r = await f();
        setIndo(false);
        if (r) setErro(r);
        else onFechar();
    }
    const nomeDe = (id: string) => nomeDaEtapa(etapas.find((e) => e.id === id)?.nome ?? "");

    return (
        <Janela titulo={etapa ? nomeDaEtapa(etapa.nome) : "Nova etapa"} onFechar={onFechar} travada={indo}>
            <form onSubmit={(e) => { e.preventDefault(); if (nome.trim() && !indo) void fazer(() => onSalvar({ nome: nome.trim(), fase, diasLimite: Number(dias) }, depoisDe === "comeco" ? null : depoisDe)); }}>
                <Rotulo htmlFor="etapa-nome">Nome</Rotulo>
                <input id="etapa-nome" autoFocus={!etapa} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} placeholder="Agendar alimentação" className={cn(CAMPO, "h-11")} />
                <div className="mt-4"><Rotulo>Fase do funil</Rotulo></div>
                <div role="radiogroup" aria-label="Fase do funil" className="grid grid-cols-2 gap-1.5">
                    {FASES.map((f) => (
                        <button key={f.id} type="button" role="radio" aria-checked={fase === f.id} onClick={() => setFase(f.id)} className={cn(PILULA, "flex items-center gap-2", ligada(fase === f.id))}>
                            <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: f.cor }} />{f.nome}
                        </button>
                    ))}
                </div>
                <div className="mt-4"><Rotulo>Lugar no quadro</Rotulo></div>
                <Escolha rotulo="Lugar no quadro" valor={depoisDe} onEscolher={setDepoisDe} opcoes={[{ valor: "comeco", rotulo: "No começo" }, ...outras.map((e) => ({ valor: e.id, rotulo: `Depois de ${nomeDaEtapa(e.nome)}` }))]} className={cn("h-11 w-full justify-between rounded-[14px] px-3.5 text-[14px]", ligada(false))} />
                <div className="mt-4"><Rotulo htmlFor="etapa-dias" ajuda="sem conversa nem mudança">Avisar que esfriou depois de</Rotulo></div>
                <div className="flex items-center gap-2 text-[14px] text-[#171614] dark:text-white">
                    <input id="etapa-dias" inputMode="numeric" value={dias} onChange={(e) => setDias(e.target.value.replace(/\D/g, "").slice(0, 3))} className={cn(CAMPO, "h-11 w-20 text-center font-bold")} />dias
                </div>
                {erro && <p role="alert" className={ERRO}>{erro}</p>}
                <button type="submit" disabled={!nome.trim() || !Number(dias) || indo} className={cn(BOTAO_PRINCIPAL, "mt-5 w-full")}>{indo && !apagando && <Loader2 className="h-4 w-4 animate-spin" />}{etapa ? "Salvar" : "Criar etapa"}</button>
            </form>
            {etapa && outras.length > 0 && (apagando ? (
                <div className="mt-3">
                    {quantos > 0 && (
                        <>
                            <Rotulo>Para onde {quantos === 1 ? "vai o lead" : `vão os ${quantos} leads`}</Rotulo>
                            <Escolha rotulo="Etapa que recebe os leads" valor={destino} onEscolher={setDestino} opcoes={outras.map((e) => ({ valor: e.id, rotulo: nomeDaEtapa(e.nome) }))} className={cn("h-11 w-full justify-between rounded-[14px] px-3.5 text-[14px]", ligada(false))} />
                        </>
                    )}
                    <Confirmar perigo sim="Apagar etapa" onNao={() => setApagando(false)} onSim={() => fazer(() => onApagar(destino))} pergunta={quantos > 0 ? <>A etapa some para toda a equipe. Os leads vão para <b>{nomeDe(destino)}</b>.</> : "A etapa some para toda a equipe. Ela está sem leads."} />
                </div>
            ) : (
                <button type="button" onClick={() => setApagando(true)} disabled={indo} className={cn(BOTAO_NEUTRO, "mt-2 w-full")}>Apagar etapa</button>
            ))}
        </Janela>
    );
}
