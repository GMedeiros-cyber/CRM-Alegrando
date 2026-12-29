"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { createLabel, updateLabel } from "@/lib/actions/labels";
import { COR_TAG_PADRAO, type Label } from "@/lib/types/labels";
import { ColorPicker } from "./color-picker";
import { BOTAO_NEUTRO, BOTAO_PRINCIPAL, CAMPO, FOCO, Janela, Rotulo } from "@/components/ui/janela";

/** Sem isto, a internet caindo deixava a janela presa em "ocupada". */
const SEM_REDE = { ok: false as const, error: "Não deu para salvar. Confira a internet e tente de novo." };

/**
 * "Criar tag" do cabeçalho de Conversas: cria E edita (nome e cor) as tags
 * existentes, com o mesmo `ColorPicker` do picker do lead — um caminho só para
 * cor. Apagar fica FORA de propósito: tag apagada some dos leads que a usam,
 * e isso é decisão de outra rodada.
 */
export function CriarTagModal({ availableLabels, onClose, onCreated, onUpdated, onToast }: {
    availableLabels: Label[];
    onClose: () => void;
    onCreated: (label: Label) => void;
    onUpdated: (labelId: string, updates: Partial<Label>) => void;
    onToast: (t: { type: "success" | "error"; text: string }) => void;
}) {
    // `null` = criando; id = editando aquela tag.
    const [editandoId, setEditandoId] = useState<string | null>(null);
    const [name, setName] = useState("");
    const [color, setColor] = useState(COR_TAG_PADRAO);
    const [busy, setBusy] = useState(false);

    function abrirEdicao(l: Label) {
        setEditandoId(l.id);
        setName(l.name);
        setColor(l.color);
    }
    function voltarParaCriar() {
        setEditandoId(null);
        setName("");
        setColor(COR_TAG_PADRAO);
    }

    async function salvar() {
        const nome = name.trim();
        if (!nome || busy) return;
        setBusy(true);
        if (editandoId) {
            const anterior = availableLabels.find((l) => l.id === editandoId);
            onUpdated(editandoId, { name: nome, color });
            const res = await updateLabel({ id: editandoId, name: nome, color }).catch(() => SEM_REDE);
            setBusy(false);
            if (!res.ok) {
                if (anterior) onUpdated(editandoId, { name: anterior.name, color: anterior.color });
                onToast({ type: "error", text: res.error });
                return;
            }
            onToast({ type: "success", text: "Tag salva" });
            voltarParaCriar();
            return;
        }
        const res = await createLabel({ name: nome, color }).catch(() => SEM_REDE);
        setBusy(false);
        if (!res.ok) { onToast({ type: "error", text: res.error }); return; }
        onCreated(res.label);
        onToast({ type: "success", text: "Tag criada" });
        voltarParaCriar();
    }

    const editando = editandoId ? availableLabels.find((l) => l.id === editandoId) : null;

    return (
        <Janela titulo={editando ? "Editar tag" : "Criar tag"} texto={editando ? "A mudança vale para todos os leads que usam a tag." : undefined} onFechar={onClose} travada={busy}>
            <form onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
                <Rotulo htmlFor="tag-nome">Nome</Rotulo>
                <input id="tag-nome" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Ex.: Particular" className={cn(CAMPO, "mb-4 h-11")} />
                <ColorPicker value={color} onChange={setColor} nomePrevia={name} />
                <div className="mt-4 flex gap-2">
                    {editando && <button type="button" onClick={voltarParaCriar} className={cn(BOTAO_NEUTRO, "flex-1")}>Cancelar edição</button>}
                    <button type="submit" disabled={busy || !name.trim()} className={cn(BOTAO_PRINCIPAL, "flex-1")}>
                        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                        {editando ? "Salvar" : "Criar tag"}
                    </button>
                </div>
            </form>

            {/* Clicar abre para edição. Apagar fica fora daqui (ver o cabeçalho). */}
            <p className="mb-2 mt-6 text-[12.5px] font-semibold text-[#676057] dark:text-[#94a3b8]">
                {availableLabels.length === 0 ? "Nenhuma tag criada ainda." : `${availableLabels.length} ${availableLabels.length === 1 ? "tag" : "tags"}, toque para editar`}
            </p>
            <div className="flex flex-wrap gap-1.5">
                {availableLabels.map((l) => (
                    <button
                        key={l.id}
                        type="button"
                        onClick={() => abrirEdicao(l)}
                        aria-label={`Editar tag ${l.name}`}
                        aria-pressed={l.id === editandoId}
                        className={cn("flex h-10 max-w-full items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold transition-colors", FOCO, l.id === editandoId
                            ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]"
                            : "bg-white text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:text-white dark:hover:bg-[#2d3347]")}
                    >
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10" style={{ backgroundColor: l.color }} />
                        <span className="truncate">{l.name}</span>
                    </button>
                ))}
            </div>
        </Janela>
    );
}
