"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { createRespostaRapida, deleteRespostaRapida, listRespostasRapidas, updateRespostaRapida } from "@/lib/actions/respostas-rapidas";
import { aplicarPlaceholders, type RespostaRapida, type ValoresPlaceholder } from "@/lib/respostas-rapidas";
import { Switch } from "@/components/ui/switch";
import { BOTAO_ESCURO, BOTAO_PRINCIPAL, CAMPO, FOCO, Janela, Rotulo } from "@/components/ui/janela";

type Form = { atalho: string; titulo: string; conteudo: string; ativo: boolean };
const VAZIO: Form = { atalho: "/", titulo: "", conteudo: "", ativo: true };
const VARIAVEIS = [{ rotulo: "Nome do cliente", valor: "{nome}" }, { rotulo: "Quem atende", valor: "{atendente}" }];

/** Lista de um lado, edição do outro. No celular, uma de cada vez. */
export function RespostasRapidasModal({ onClose, onChanged, onToast, exemplo }: {
    onClose: () => void;
    /** Após qualquer escrita, para o menu da "/" recarregar. */
    onChanged: () => void;
    onToast: (t: { type: "success" | "error"; text: string }) => void;
    /** Nomes usados na prévia "como o cliente vê". */
    exemplo: ValoresPlaceholder;
}) {
    const [itens, setItens] = useState<RespostaRapida[] | null>(null);
    const [falhou, setFalhou] = useState(false);
    const [aberta, setAberta] = useState<string | null>(null);
    const [form, setForm] = useState<Form>(VAZIO);
    const [erro, setErro] = useState<string | null>(null);
    const [ocupado, setOcupado] = useState(false);
    const [confirmando, setConfirmando] = useState<string | null>(null);
    const texto = useRef<HTMLTextAreaElement>(null);

    const carregar = useCallback(() => {
        setFalhou(false);
        return listRespostasRapidas(true).then(setItens).catch(() => setFalhou(true));
    }, []);
    useEffect(() => {
        let vivo = true;
        listRespostasRapidas(true).then((r) => { if (vivo) setItens(r); }).catch(() => { if (vivo) setFalhou(true); });
        return () => { vivo = false; };
    }, []);

    function abrir(r: RespostaRapida | null) {
        setForm(r ? { atalho: r.atalho, titulo: r.titulo, conteudo: r.conteudo, ativo: r.ativo } : VAZIO);
        setAberta(r?.id ?? "nova");
        setErro(null);
        setConfirmando(null);
    }

    function inserir(valor: string) {
        const el = texto.current;
        const a = el?.selectionStart ?? form.conteudo.length;
        const b = el?.selectionEnd ?? a;
        setForm({ ...form, conteudo: form.conteudo.slice(0, a) + valor + form.conteudo.slice(b) });
        requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + valor.length, a + valor.length); });
    }

    async function salvar(e: React.FormEvent) {
        e.preventDefault();
        if (!aberta || ocupado) return;
        setOcupado(true);
        setErro(null);
        try {
            const res = aberta === "nova" ? await createRespostaRapida(form) : await updateRespostaRapida({ id: aberta, ...form });
            if (!res.ok) { setErro(res.error); return; }
            const r = res.resposta;
            setItens((prev) => {
                const lista = (prev ?? []).filter((i) => i.id !== r.id);
                return [...lista, r].sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo, "pt-BR"));
            });
            setAberta(null);
            onChanged();
            onToast({ type: "success", text: aberta === "nova" ? "Resposta criada" : "Resposta salva" });
        } catch {
            setErro("Não deu para salvar. Confira a internet e tente de novo.");
        } finally {
            setOcupado(false);
        }
    }

    async function apagar(r: RespostaRapida) {
        setOcupado(true);
        try {
            const res = await deleteRespostaRapida(r.id);
            if (!res.ok) { onToast({ type: "error", text: res.error }); return; }
            setItens((prev) => (prev ?? []).filter((i) => i.id !== r.id));
            if (aberta === r.id) setAberta(null);
            onChanged();
            onToast({ type: "success", text: "Resposta apagada" });
        } catch {
            onToast({ type: "error", text: "Não deu para apagar. Tente de novo." });
        } finally {
            setOcupado(false);
            setConfirmando(null);
        }
    }

    return (
        <Janela titulo="Respostas rápidas" texto="Na conversa, digite / e escolha. O texto entra na caixa para você revisar." onFechar={onClose} travada={ocupado} largura="sm:max-w-[820px]">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
                <div className={cn("flex flex-col gap-1.5", aberta && "max-md:hidden")}>
                    {falhou ? (
                        <div className="rounded-[18px] bg-white p-5 text-center text-[13px] text-[#676057] dark:bg-[#1e2536] dark:text-[#94a3b8]">
                            Não deu para carregar as respostas.
                            <button type="button" onClick={() => void carregar()} className={cn(BOTAO_ESCURO, "mx-auto mt-3 h-10")}>Tentar de novo</button>
                        </div>
                    ) : itens === null ? (
                        Array.from({ length: 4 }, (_, i) => <div key={i} className="h-[60px] animate-pulse rounded-[18px] bg-white dark:bg-[#1e2536]" />)
                    ) : itens.length === 0 ? (
                        <p className="rounded-[18px] bg-white p-5 text-center text-[13px] text-[#676057] dark:bg-[#1e2536] dark:text-[#94a3b8]">Nenhuma resposta ainda. Crie a primeira com o que você mais repete.</p>
                    ) : (
                        <ul className="flex flex-col gap-1.5 md:max-h-[420px] md:overflow-y-auto">
                            {itens.map((r) => {
                                const sel = aberta === r.id;
                                return (
                                    <li key={r.id} className={cn("flex items-center rounded-[18px] pr-1.5", sel ? "bg-[#171614] text-white dark:bg-[#3d4a60]" : "bg-white text-[#171614] dark:bg-[#1e2536] dark:text-white")}>
                                        <button type="button" onClick={() => abrir(r)} aria-current={sel || undefined} className={cn("min-w-0 flex-1 rounded-[18px] px-3.5 py-2.5 text-left", FOCO)}>
                                            <span className="flex gap-1.5 text-[13.5px] font-bold">
                                                <span className={cn("shrink-0", sel ? "text-[#FF9A6E]" : "text-[#B23C0C] dark:text-[#FF9A6E]")}>{r.atalho}</span>
                                                <span className="truncate">{r.titulo}</span>
                                            </span>
                                            <span className={cn("block truncate text-[12.5px]", sel ? "text-[#C9C1B3] dark:text-[#cbd5e1]" : "text-[#676057] dark:text-[#94a3b8]")}>{r.ativo ? r.conteudo : "Escondida do menu"}</span>
                                        </button>
                                        {confirmando === r.id ? (
                                            <>
                                                <button type="button" onClick={() => setConfirmando(null)} className={cn("h-9 rounded-full px-2.5 text-[12.5px] font-bold", FOCO)}>Não</button>
                                                <button type="button" autoFocus disabled={ocupado} onClick={() => void apagar(r)} aria-label={`Confirmar: apagar ${r.titulo}`} className={cn("h-9 rounded-full bg-[#B3261E] px-3 text-[12.5px] font-bold text-white", FOCO)}>Apagar</button>
                                            </>
                                        ) : (
                                            <button type="button" onClick={() => setConfirmando(r.id)} aria-label={`Apagar ${r.titulo}`} title="Apagar" className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full opacity-70 hover:opacity-100", FOCO)}><Trash2 className="h-4 w-4" /></button>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    <button type="button" onClick={() => abrir(null)} className={cn(BOTAO_ESCURO, "mt-1.5")}><Plus className="h-4 w-4" />Nova resposta</button>
                </div>

                {aberta ? (
                    <form onSubmit={(e) => void salvar(e)} className="flex flex-col gap-3.5 rounded-[22px] bg-white p-4 dark:bg-[#1e2536]">
                        <button type="button" onClick={() => setAberta(null)} className={cn("flex h-9 items-center gap-1.5 self-start rounded-full text-[13px] font-bold text-[#171614] md:hidden dark:text-white", FOCO)}><ArrowLeft className="h-4 w-4" />Todas as respostas</button>
                        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-2.5">
                            <div><Rotulo htmlFor="rr-atalho">Atalho</Rotulo><input id="rr-atalho" value={form.atalho} onChange={(e) => setForm({ ...form, atalho: e.target.value })} maxLength={31} autoCapitalize="none" className={cn(CAMPO, "h-11 bg-[#F6F1E7] dark:bg-[#0f1829]")} /></div>
                            <div><Rotulo htmlFor="rr-titulo">Título</Rotulo><input id="rr-titulo" autoFocus value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} maxLength={60} className={cn(CAMPO, "h-11 bg-[#F6F1E7] dark:bg-[#0f1829]")} /></div>
                        </div>
                        <div>
                            <Rotulo htmlFor="rr-texto">Texto</Rotulo>
                            <textarea id="rr-texto" ref={texto} rows={4} value={form.conteudo} onChange={(e) => setForm({ ...form, conteudo: e.target.value })} maxLength={4000} className={cn(CAMPO, "resize-y bg-[#F6F1E7] py-2.5 leading-[21px] dark:bg-[#0f1829]")} />
                            <div className="mt-2 flex flex-wrap gap-1.5">
                                {VARIAVEIS.map((v) => (
                                    <button key={v.valor} type="button" onClick={() => inserir(v.valor)} className={cn("flex h-9 items-center gap-1 rounded-full bg-[#FFE7DB] px-3 text-[12.5px] font-bold text-[#8A2E08] hover:bg-[#FFD9C6] dark:bg-[#5a3322] dark:text-[#FFD2BC]", FOCO)}><Plus className="h-3.5 w-3.5" />{v.rotulo}</button>
                                ))}
                            </div>
                        </div>
                        {form.conteudo.trim() && (
                            <div>
                                <p className="mb-1.5 text-[12.5px] font-semibold text-[#676057] dark:text-[#94a3b8]">Como o cliente vê</p>
                                <p className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-[18px] rounded-br-[5px] bg-[#FFE7DB] px-3.5 py-2.5 text-[13.5px] leading-5 text-[#171614] [overflow-wrap:anywhere] dark:bg-[#5a3322] dark:text-white">{aplicarPlaceholders(form.conteudo, { nome: exemplo.nome || "Marina", atendente: exemplo.atendente || "Ana" })}</p>
                            </div>
                        )}
                        {erro && <p role="alert" className="text-[13px] font-semibold text-[#B3261E] dark:text-[#FF9A8F]">{erro}</p>}
                        <div className="flex items-center justify-between gap-3">
                            <label className="flex h-11 cursor-pointer items-center gap-2.5 text-[13.5px] font-semibold text-[#171614] dark:text-white">
                                <Switch checked={form.ativo} onCheckedChange={(ativo) => setForm({ ...form, ativo })} className="data-[state=checked]:bg-[#171614] data-[state=unchecked]:bg-[#C9BFAD] dark:data-[state=checked]:bg-[#6D8BD9]" />
                                Aparece no menu
                            </label>
                            <button type="submit" disabled={ocupado || !form.titulo.trim() || !form.conteudo.trim() || form.atalho.trim().length < 2} className={BOTAO_PRINCIPAL}>{ocupado && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</button>
                        </div>
                    </form>
                ) : (
                    <p className="hidden items-center justify-center rounded-[22px] border border-dashed border-[#D8CDB9] p-8 text-center text-[13px] text-[#676057] md:flex dark:border-[#3d4a60] dark:text-[#94a3b8]">Escolha uma resposta para editar.</p>
                )}
            </div>
        </Janela>
    );
}
