"use client";

import { useState } from "react";
import { Download, Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { BOTAO_NEUTRO, BOTAO_PRINCIPAL, CAMPO, FOCO, Janela, Rotulo } from "@/components/ui/janela";
import { createContrato, deleteContrato, updateContrato, type CamposContrato, type Contrato } from "@/lib/actions/contratos";
import { STATUS_CONTRATO, type StatusContrato } from "@/lib/contratos-status";
import { formatarInteiroBR, formatarMoedaBR, lerInteiroBR, lerNumeroBR } from "@/lib/numero-br";
import { dataBr } from "@/lib/ficha";
import { baixarContrato } from "./baixar-contrato";
import { Confirmar, type Aviso } from "./partes";

export const ROTULO_STATUS: Record<StatusContrato, string> = { rascunho: "Rascunho", enviado: "Enviado", assinado: "Assinado" };
export const SEM_REDE = { ok: false as const, error: "Não deu para salvar. Confira a internet e tente de novo." };

type Rascunho = {
    dataPasseio: string; destino: string; qtdAlunos: string; qtdProfessores: string;
    valorPorAluno: string; valorTotal: string; formaPagamento: string; observacoes: string; status: StatusContrato;
};

/**
 * Os quatro campos numéricos, lidos em pt-BR (lib/numero-br.ts). Antes "3.420"
 * virava 3,42 e "1.200 alunos" virava 1, calados. O que não é número não salva.
 */
type Numerico = "qtdAlunos" | "qtdProfessores" | "valorPorAluno" | "valorTotal";
const NUMERICOS: Record<Numerico, { rotulo: string; inteiro: boolean; exemplo: string }> = {
    qtdAlunos: { rotulo: "Alunos", inteiro: true, exemplo: "1.200" },
    qtdProfessores: { rotulo: "Professores", inteiro: true, exemplo: "4" },
    valorPorAluno: { rotulo: "Valor por aluno", inteiro: false, exemplo: "90,00" },
    valorTotal: { rotulo: "Valor total", inteiro: false, exemplo: "3.420,00" },
};
const CHAVES = Object.keys(NUMERICOS) as Numerico[];
const ler = (c: Numerico, t: string) => (NUMERICOS[c].inteiro ? lerInteiroBR(t) : lerNumeroBR(t));
const escrever = (c: Numerico, n: number | null) => (n === null ? "" : NUMERICOS[c].inteiro ? formatarInteiroBR(n) : formatarMoedaBR(n).replace(/^R\$\s*/, ""));
/** Valor do campo, ou null se vazio OU inválido. */
const valorOuNull = (c: Numerico, t: string) => { const r = ler(c, t); return r.ok ? r.valor : null; };

const rascunhoDe = (c: Contrato | null): Rascunho => ({
    dataPasseio: c?.dataPasseio ?? "",
    destino: c?.destino ?? "",
    qtdAlunos: escrever("qtdAlunos", c?.qtdAlunos ?? null),
    qtdProfessores: escrever("qtdProfessores", c?.qtdProfessores ?? null),
    valorPorAluno: escrever("valorPorAluno", c?.valorPorAluno ?? null),
    valorTotal: escrever("valorTotal", c?.valorTotal ?? null),
    formaPagamento: c?.formaPagamento ?? "",
    observacoes: c?.observacoes ?? "",
    status: c?.status ?? "rascunho",
});

export function ContratoJanela({ leadId, nome, contrato, onSalvo, onApagado, onFechar, onAviso }: {
    leadId: string;
    nome: string;
    /** `null` = contrato novo. */
    contrato: Contrato | null;
    onSalvo: (c: Contrato) => void;
    onApagado: (id: string) => void;
    onFechar: () => void;
    onAviso: (a: Aviso) => void;
}) {
    const [atual, setAtual] = useState(contrato);
    const [r, setR] = useState(() => rascunhoDe(contrato));
    const [erros, setErros] = useState<Partial<Record<Numerico, string>>>({});
    const [fazendo, setFazendo] = useState<"salvar" | "baixar" | null>(null);
    const [pergunta, setPergunta] = useState<"apagar" | "sair" | null>(null);

    const mudou = JSON.stringify(r) !== JSON.stringify(rascunhoDe(atual));
    const vazio = JSON.stringify({ ...r, status: "rascunho" }) === JSON.stringify(rascunhoDe(null));
    const set = (p: Partial<Rascunho>) => setR((antes) => ({ ...antes, ...p }));

    function sairDoNumero(c: Numerico) {
        const lido = ler(c, r[c]);
        setErros((e) => ({ ...e, [c]: lido.ok ? undefined : `“${r[c].trim()}” não é um número. Exemplo: ${NUMERICOS[c].exemplo}.` }));
        if (lido.ok && lido.valor !== null) set({ [c]: escrever(c, lido.valor) });
    }

    /** Grava e devolve o contrato, ou null se algo impediu (o motivo já está na tela). */
    async function gravar(): Promise<Contrato | null> {
        const ruins = CHAVES.filter((c) => !ler(c, r[c]).ok);
        if (ruins.length > 0) {
            ruins.forEach(sairDoNumero);
            document.getElementById(`contrato-${ruins[0]}`)?.focus();
            return null;
        }
        const campos: CamposContrato = {
            dataPasseio: r.dataPasseio || null,
            destino: r.destino.trim() || null,
            ...(Object.fromEntries(CHAVES.map((c) => [c, valorOuNull(c, r[c])])) as Record<Numerico, number | null>),
            formaPagamento: r.formaPagamento.trim() || null,
            observacoes: r.observacoes.trim() || null,
            status: r.status,
        };
        const res = await (atual ? updateContrato(atual.id, campos) : createContrato(leadId, campos)).catch(() => SEM_REDE);
        if (!res.ok) { onAviso({ type: "error", text: res.error }); return null; }
        setAtual(res.contrato);
        setR(rascunhoDe(res.contrato));
        onSalvo(res.contrato);
        return res.contrato;
    }

    async function salvar() {
        setFazendo("salvar");
        const salvo = await gravar();
        setFazendo(null);
        if (!salvo) return;
        onAviso({ type: "success", text: contrato ? "Contrato salvo" : "Contrato criado" });
        onFechar();
    }

    /** O Word sai do que está gravado: com mudança na tela, grava antes. */
    async function baixar() {
        setFazendo("baixar");
        const salvo = mudou || !atual ? await gravar() : atual;
        if (salvo) await baixarContrato(salvo.id).catch((e: Error) => onAviso({ type: "error", text: e.message }));
        setFazendo(null);
    }

    async function apagar() {
        if (!atual) return;
        const res = await deleteContrato(atual.id).catch(() => SEM_REDE);
        if (!res.ok) { onAviso({ type: "error", text: res.error }); return; }
        onApagado(atual.id);
        onAviso({ type: "success", text: "Contrato apagado" });
        onFechar();
    }

    // Sugestão, não imposição: desconto e professor isento fazem
    // valor por aluno × alunos não fechar com o total.
    const porAluno = valorOuNull("valorPorAluno", r.valorPorAluno), alunos = valorOuNull("qtdAlunos", r.qtdAlunos), total = valorOuNull("valorTotal", r.valorTotal);
    const sugestao = porAluno !== null && alunos !== null ? Math.round(porAluno * alunos * 100) / 100 : null;

    const numero = (c: Numerico) => (
        <div>
            <Rotulo htmlFor={`contrato-${c}`}>{NUMERICOS[c].rotulo}{NUMERICOS[c].inteiro ? "" : " (R$)"}</Rotulo>
            <input
                id={`contrato-${c}`}
                inputMode={NUMERICOS[c].inteiro ? "numeric" : "decimal"}
                value={r[c]}
                onChange={(e) => { set({ [c]: e.target.value }); setErros((x) => ({ ...x, [c]: undefined })); }}
                onBlur={() => sairDoNumero(c)}
                aria-invalid={erros[c] ? true : undefined}
                aria-describedby={erros[c] ? `contrato-${c}-erro` : undefined}
                className={cn(CAMPO, "h-11 tabular-nums aria-invalid:border-[#B3261E] dark:aria-invalid:border-[#FFB4AB]")}
            />
            {erros[c] && <p id={`contrato-${c}-erro`} role="alert" className="mt-1 text-[12px] font-medium leading-4 text-[#B3261E] dark:text-[#FFB4AB]">{erros[c]}</p>}
        </div>
    );
    const dado = (rotulo: string, valor: string) => (
        <div className="min-w-0"><dt className="text-[12px] text-[#C9C1B3]">{rotulo}</dt><dd className="truncate text-[14px] font-bold">{valor}</dd></div>
    );

    return (
        <Janela
            titulo={contrato ? "Contrato do passeio" : "Novo contrato"}
            texto={nome}
            travada={fazendo !== null}
            onFechar={() => (mudou && !(vazio && !atual) ? setPergunta("sair") : onFechar())}
            largura="sm:max-w-[760px]"
            rodape={
                <div className="flex w-full flex-wrap items-center justify-end gap-2">
                    {atual && (
                        <button type="button" onClick={() => setPergunta("apagar")} disabled={fazendo !== null} className={cn("mr-auto flex h-11 items-center gap-2 rounded-full px-3 text-[13.5px] font-bold text-[#B3261E] hover:bg-[#FBE3E0] disabled:opacity-40 dark:text-[#FFB4AB] dark:hover:bg-[#4a2323]", FOCO)}>
                            <Trash2 className="h-4 w-4" /><span className="max-[374px]:sr-only">Apagar</span>
                        </button>
                    )}
                    <button type="button" onClick={baixar} disabled={fazendo !== null || (vazio && !atual)} className={cn(BOTAO_NEUTRO, "max-sm:px-4")}>
                        {fazendo === "baixar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                        {mudou ? "Salvar e baixar" : "Baixar Word"}
                    </button>
                    <button type="submit" form="contrato-form" disabled={fazendo !== null || !mudou || (vazio && !atual)} className={cn(BOTAO_PRINCIPAL, "max-sm:px-4")}>
                        {fazendo === "salvar" && <Loader2 className="h-4 w-4 animate-spin" />}Salvar
                    </button>
                </div>
            }
        >
            {pergunta === "apagar" && <div className="-mt-2 mb-4"><Confirmar perigo sim="Apagar o contrato" pergunta={<>Apagar o contrato de <b>{atual?.destino || "passeio sem destino"}</b> ({dataBr(atual?.dataPasseio ?? null)})? Não dá para desfazer.</>} onNao={() => setPergunta(null)} onSim={apagar} /></div>}
            {pergunta === "sair" && <div className="-mt-2 mb-4"><Confirmar perigo sim="Descartar" pergunta="Descartar o que você mudou neste contrato?" onNao={() => setPergunta(null)} onSim={onFechar} /></div>}

            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
                <form id="contrato-form" onSubmit={(e) => { e.preventDefault(); void salvar(); }} className="grid grid-cols-2 gap-3">
                    <div className="col-span-2">
                        <span className="mb-1.5 block text-[12.5px] font-semibold text-[#171614] dark:text-white">Situação</span>
                        <div role="radiogroup" aria-label="Situação" className="flex rounded-[14px] bg-[#EFE8DB] p-1 dark:bg-[#1e2536]">
                            {STATUS_CONTRATO.map((s) => (
                                <button key={s} type="button" role="radio" aria-checked={r.status === s} onClick={() => set({ status: s })} className={cn("h-9 min-w-0 flex-1 rounded-[11px] text-[13px] font-semibold transition-colors", FOCO, r.status === s ? "bg-white text-[#171614] shadow-sm dark:bg-[#3d4a60] dark:text-white" : "text-[#676057] dark:text-[#94a3b8]")}>{ROTULO_STATUS[s]}</button>
                            ))}
                        </div>
                    </div>
                    <div className="max-sm:col-span-2">
                        <Rotulo htmlFor="contrato-destino">Destino</Rotulo>
                        <input id="contrato-destino" maxLength={200} value={r.destino} onChange={(e) => set({ destino: e.target.value })} className={cn(CAMPO, "h-11")} />
                    </div>
                    <div className="max-sm:col-span-2">
                        <Rotulo htmlFor="contrato-data">Data do passeio</Rotulo>
                        <input id="contrato-data" type="date" value={r.dataPasseio} onChange={(e) => set({ dataPasseio: e.target.value })} className={cn(CAMPO, "h-11 min-w-0 appearance-none dark:[color-scheme:dark]")} />
                    </div>
                    {numero("qtdAlunos")}
                    {numero("qtdProfessores")}
                    {numero("valorPorAluno")}
                    {numero("valorTotal")}
                    {sugestao !== null && total !== sugestao && (
                        <button type="button" onClick={() => { set({ valorTotal: escrever("valorTotal", sugestao) }); setErros((x) => ({ ...x, valorTotal: undefined })); }} className={cn("col-span-2 -mt-1 min-h-9 rounded-[12px] bg-[#FFE7DB] px-3 py-1.5 text-left text-[12.5px] font-semibold text-[#B23C0C] dark:bg-[#5a3322] dark:text-[#FFB595]", FOCO)}>
                            Usar {formatarMoedaBR(sugestao)} no total ({r.qtdAlunos} × {formatarMoedaBR(porAluno!)})
                        </button>
                    )}
                    <div className="col-span-2">
                        <Rotulo htmlFor="contrato-pagamento">Forma de pagamento</Rotulo>
                        <input id="contrato-pagamento" maxLength={120} value={r.formaPagamento} onChange={(e) => set({ formaPagamento: e.target.value })} className={cn(CAMPO, "h-11")} />
                    </div>
                    <div className="col-span-2">
                        <Rotulo htmlFor="contrato-obs">Observações</Rotulo>
                        <textarea id="contrato-obs" rows={3} maxLength={4000} value={r.observacoes} onChange={(e) => set({ observacoes: e.target.value })} className={cn(CAMPO, "min-h-20 resize-y py-2.5")} />
                    </div>
                </form>

                {/* Prévia do bilhete. No celular ela só empurraria o formulário. */}
                <aside aria-label="Como vai ficar" className="hidden h-fit rounded-[20px] bg-[#171614] p-4 text-white md:block dark:bg-[#0c1220]">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] text-[#C9C1B3]">Como vai ficar</span>
                        <span className="rounded-full bg-[#332F2A] px-2.5 py-1 text-[11.5px] font-semibold">{ROTULO_STATUS[r.status]}</span>
                    </div>
                    <p className="mb-3 mt-2 break-words font-titulo text-[18px] font-semibold leading-6">{r.destino.trim() || "Sem destino"}</p>
                    <dl className="grid grid-cols-2 gap-3">
                        {dado("Data", dataBr(r.dataPasseio || null))}
                        {dado("Alunos", r.qtdAlunos || "0")}
                        {dado("Professores", r.qtdProfessores || "0")}
                        {dado("Por aluno", porAluno === null ? "A definir" : formatarMoedaBR(porAluno))}
                    </dl>
                    <div className="mt-4 border-t border-dashed border-[#4A443D] pt-3">
                        <span className="text-[12px] text-[#C9C1B3]">Total</span>
                        <p className="break-words font-titulo text-[22px] font-semibold leading-7">{total === null ? "A definir" : formatarMoedaBR(total)}</p>
                        {r.formaPagamento.trim() && <p className="mt-0.5 break-words text-[12.5px] text-[#C9C1B3]">{r.formaPagamento}</p>}
                    </div>
                </aside>
            </div>
        </Janela>
    );
}
