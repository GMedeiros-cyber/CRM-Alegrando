"use client";

import { useState } from "react";
import { Check, Loader2, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { BOTAO_NEUTRO, BOTAO_PRINCIPAL, CAMPO, FOCO, Janela, Rotulo } from "@/components/ui/janela";
import { ColorPicker } from "@/components/labels/color-picker";
import { assignLabel, createLabel, deleteLabel, removeLabel, updateLabel } from "@/lib/actions/labels";
import { COR_TAG_PADRAO, estiloTag, filtrarLabels, TAG_CLASSES, type Label } from "@/lib/types/labels";
import { Confirmar, ICONE, type Aviso } from "./partes";

export type MudancasDeTag = {
    onAlternar: (id: string, acao: "add" | "remove") => void;
    onCriada: (l: Label) => void;
    onMudada: (id: string, m: Partial<Label>) => void;
    onApagada: (id: string) => void;
};
const SEM_REDE = { ok: false as const, error: "Não deu para salvar. Confira a internet e tente de novo." };

/** Marca as tags do lead e cuida das tags do CRM: criar, editar e apagar. */
export function TagsJanela({ telefone, canal, nome, doLead, todas, onFechar, onAviso, ...mudancas }: MudancasDeTag & {
    telefone: string;
    canal: string;
    nome: string;
    doLead: string[];
    todas: Label[];
    onFechar: () => void;
    onAviso: (a: Aviso) => void;
}) {
    const [busca, setBusca] = useState("");
    const [editando, setEditando] = useState<Label | null>(null);
    const [apagando, setApagando] = useState<string | null>(null);
    const [rascunho, setRascunho] = useState({ name: "", color: COR_TAG_PADRAO });
    const [salvando, setSalvando] = useState(false);
    // A busca esconde linhas, nunca a marcação.
    const visiveis = filtrarLabels(todas, busca);

    async function alternar(l: Label) {
        const acao = doLead.includes(l.id) ? "remove" : "add";
        mudancas.onAlternar(l.id, acao);
        const res = await (acao === "remove" ? removeLabel : assignLabel)({ telefone, canal, labelId: l.id }).catch(() => SEM_REDE);
        if (res.ok) return;
        mudancas.onAlternar(l.id, acao === "remove" ? "add" : "remove");
        onAviso({ type: "error", text: res.error });
    }

    function editar(l: Label | null) {
        setEditando(l);
        setRascunho(l ? { name: l.name, color: l.color } : { name: "", color: COR_TAG_PADRAO });
        if (l) requestAnimationFrame(() => document.getElementById("tags-nome")?.focus());
    }

    async function salvar(e: React.FormEvent) {
        e.preventDefault();
        const name = rascunho.name.trim();
        if (!name || salvando) return;
        setSalvando(true);
        if (editando) {
            const res = await updateLabel({ id: editando.id, name, color: rascunho.color }).catch(() => SEM_REDE);
            if (res.ok) mudancas.onMudada(editando.id, { name, color: rascunho.color });
            onAviso(res.ok ? { type: "success", text: "Tag salva" } : { type: "error", text: res.error });
            if (res.ok) editar(null);
        } else {
            const res = await createLabel({ name, color: rascunho.color }).catch(() => SEM_REDE);
            if (res.ok) mudancas.onCriada(res.label);
            onAviso(res.ok ? { type: "success", text: "Tag criada" } : { type: "error", text: res.error });
            if (res.ok) editar(null);
        }
        setSalvando(false);
    }

    async function apagar(l: Label) {
        // Só some da tela depois do banco: desfazer aqui não devolvia a tag aos leads.
        const res = await deleteLabel(l.id).catch(() => SEM_REDE);
        if (!res.ok) { onAviso({ type: "error", text: res.error }); return; }
        mudancas.onApagada(l.id);
        if (editando?.id === l.id) editar(null);
        setApagando(null);
        onAviso({ type: "success", text: "Tag apagada" });
    }

    return (
        <Janela titulo="Tags" texto={`Marque as que valem para ${nome}`} onFechar={onFechar} travada={salvando} largura="sm:max-w-[740px]">
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 md:grid-cols-2">
                <div className="min-w-0">
                    {todas.length > 6 && <input value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar tag" placeholder="Buscar tag" className={cn(CAMPO, "mb-1.5 h-11")} />}
                    {todas.length === 0 && <p className="text-[13px] text-[#676057] dark:text-[#94a3b8]">Nenhuma tag criada ainda.</p>}
                    {todas.length > 0 && visiveis.length === 0 && <p className="px-1 py-2 text-[13px] text-[#676057] dark:text-[#94a3b8]">Nenhuma tag com “{busca}”.</p>}
                    <ul className="space-y-1">
                        {visiveis.map((l) => {
                            const ligada = doLead.includes(l.id);
                            return (
                                <li key={l.id} className="rounded-[14px] bg-white px-1.5 dark:bg-[#1e2536]">
                                    <div className="flex items-center gap-0.5">
                                        <button type="button" role="checkbox" aria-checked={ligada} aria-label={l.name} onClick={() => void alternar(l)} className={cn("flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-[11px] px-1.5 text-left", FOCO)}>
                                            <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-[7px] border-2", ligada ? "border-[#FF6B2C] bg-[#FF6B2C] text-[#171614]" : "border-[#C9BFAD] dark:border-[#64748b]")}>
                                                {ligada && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                                            </span>
                                            <span className={cn(TAG_CLASSES, "min-w-0 truncate rounded-full px-3 py-1 text-[13px] font-semibold")} style={estiloTag(l.color)}>{l.name}</span>
                                        </button>
                                        <button type="button" onClick={() => editar(l)} aria-label={`Editar tag ${l.name}`} title="Editar" className={ICONE}><Pencil className="h-4 w-4" /></button>
                                        <button type="button" onClick={() => setApagando(l.id)} aria-label={`Apagar tag ${l.name}`} title="Apagar" className={ICONE}><Trash2 className="h-4 w-4" /></button>
                                    </div>
                                    {apagando === l.id && <div className="px-1 pb-2"><Confirmar perigo sim="Apagar a tag" pergunta={<>Apagar <b>{l.name}</b>? Ela sai de todos os leads que a usam.</>} onNao={() => setApagando(null)} onSim={() => apagar(l)} /></div>}
                                </li>
                            );
                        })}
                    </ul>
                </div>

                <form onSubmit={salvar} className="rounded-[20px] bg-white p-4 dark:bg-[#1e2536]">
                    <h3 className="mb-3 font-titulo text-[15px] font-semibold text-[#171614] dark:text-white">{editando ? "Editar tag" : "Nova tag"}</h3>
                    <Rotulo htmlFor="tags-nome">Nome</Rotulo>
                    <input id="tags-nome" value={rascunho.name} onChange={(e) => setRascunho((r) => ({ ...r, name: e.target.value }))} maxLength={40} className={cn(CAMPO, "mb-3 h-11 bg-[#F6F1E7] dark:bg-[#141c2c]")} />
                    <ColorPicker value={rascunho.color} onChange={(color) => setRascunho((r) => ({ ...r, color }))} nomePrevia={rascunho.name} compact />
                    <div className="mt-3.5 flex gap-2">
                        {editando && <button type="button" onClick={() => editar(null)} className={cn(BOTAO_NEUTRO, "flex-1 px-3")}>Cancelar</button>}
                        <button type="submit" disabled={salvando || !rascunho.name.trim()} className={cn(BOTAO_PRINCIPAL, "flex-1 px-3")}>{salvando && <Loader2 className="h-4 w-4 animate-spin" />}{editando ? "Salvar" : "Criar tag"}</button>
                    </div>
                </form>
            </div>
        </Janela>
    );
}
