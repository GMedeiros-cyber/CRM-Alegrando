"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Plus } from "lucide-react";
import { createCliente } from "@/lib/actions/leads";
import { uploadContactPhoto } from "@/lib/actions/messages";
import { CANAL_ATIVO } from "@/lib/canal";
import { reduzirFoto } from "@/lib/imagem";
import { cn } from "@/lib/utils";
import { BOTAO_NEUTRO, BOTAO_PRINCIPAL, CAMPO, FOCO, Janela, Rotulo } from "@/components/ui/janela";

interface NovoLeadModalProps {
    onClose: () => void;
    /** Recebe o telefone como ficou no banco, com o 55. */
    onCreated: (telefone: string, canal: string) => void;
    /** Já existe conversa com o número: abre a que está lá. */
    onAbrir: (telefone: string, canal: string) => void;
    onToast: (toast: { type: "success" | "error"; text: string }) => void;
}

export function NovoLeadModal({ onClose, onCreated, onAbrir, onToast }: NovoLeadModalProps) {
    const [telefone, setTelefone] = useState("");
    const [nome, setNome] = useState("");
    const [responsavel, setResponsavel] = useState("");
    const [foto, setFoto] = useState<{ file: File; preview: string } | null>(null);
    const [salvando, setSalvando] = useState(false);
    const [erro, setErro] = useState<{ texto: string; existente?: string } | null>(null);
    const arquivo = useRef<HTMLInputElement>(null);
    useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.preview); }, [foto]);

    const digitos = telefone.replace(/\D/g, "");
    // DDD + número, com ou sem o 55 na frente.
    const valido = /^(55)?[1-9]\d9?\d{8}$/.test(digitos);

    async function criar(e: React.FormEvent) {
        e.preventDefault();
        if (salvando) return;
        if (!valido) { setErro({ texto: "Confira o telefone: DDD e número, como 11 98765-4321." }); return; }
        setSalvando(true);
        setErro(null);
        try {
            let fotoUrl: string | null = null;
            if (foto) {
                const fd = new FormData();
                fd.append("file", await reduzirFoto(foto.file));
                fd.append("telefone", digitos);
                const r = await uploadContactPhoto(fd);
                if (r.success && r.url) fotoUrl = r.url;
                else onToast({ type: "error", text: "O contato foi criado sem a foto, que não subiu." });
            }
            const res = await createCliente({
                telefone: digitos,
                nome: nome.trim() || null,
                fotoUrl,
                canal: CANAL_ATIVO,
                responsavel: responsavel.trim() || null,
                aniversariante: null,
            });
            if (!res.success) { setErro({ texto: res.error, existente: res.existente }); return; }
            onToast({ type: "success", text: "Lead criado" });
            onClose();
            onCreated(res.telefone, CANAL_ATIVO);
        } catch (err) {
            console.error("[novo-lead]", err);
            setErro({ texto: "Não deu para criar agora. Confira a internet e tente de novo." });
        } finally {
            setSalvando(false);
        }
    }

    return (
        <Janela
            titulo="Novo lead"
            texto="Só o telefone é obrigatório."
            onFechar={onClose}
            travada={salvando}
            rodape={
                <>
                    <button type="button" onClick={onClose} disabled={salvando} className={cn(BOTAO_NEUTRO, "flex-1")}>Cancelar</button>
                    <button type="submit" form="novo-lead" disabled={salvando || !digitos} className={cn(BOTAO_PRINCIPAL, "flex-1")}>
                        {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                        {salvando ? "Criando" : "Criar lead"}
                    </button>
                </>
            }
        >
            <form id="novo-lead" onSubmit={(e) => void criar(e)} className="flex flex-col gap-4">
                <input
                    ref={arquivo}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setFoto({ file, preview: URL.createObjectURL(file) });
                        e.target.value = "";
                    }}
                />
                <button type="button" onClick={() => arquivo.current?.click()} aria-label={foto ? "Trocar a foto" : "Escolher uma foto"} className={cn("flex h-20 w-20 items-center justify-center self-center overflow-hidden rounded-full bg-white text-[#676057] hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:text-[#94a3b8] dark:hover:bg-[#2d3347]", FOCO)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {foto ? <img src={foto.preview} alt="" className="h-full w-full object-cover" /> : <Camera className="h-6 w-6" />}
                </button>
                <div>
                    <Rotulo htmlFor="lead-telefone">Telefone</Rotulo>
                    <input id="lead-telefone" type="tel" inputMode="tel" autoFocus value={telefone} aria-invalid={!!erro} onChange={(e) => { setTelefone(e.target.value); setErro(null); }} placeholder="11 98765-4321" className={cn(CAMPO, "h-11")} />
                </div>
                <div>
                    <Rotulo htmlFor="lead-nome" ajuda="opcional">Nome</Rotulo>
                    <input id="lead-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={200} placeholder="Escola ou contato" className={cn(CAMPO, "h-11")} />
                </div>
                <div>
                    <Rotulo htmlFor="lead-responsavel" ajuda="opcional">Responsável</Rotulo>
                    <input id="lead-responsavel" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} maxLength={200} placeholder="Quem atende na escola" className={cn(CAMPO, "h-11")} />
                </div>
                {erro && (
                    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] bg-[#FBE9E7] px-3.5 py-2.5 text-[13px] font-semibold text-[#8F1D17] dark:bg-[#4a2320] dark:text-[#FFC2BB]">
                        <span className="min-w-0 flex-1">{erro.texto}</span>
                        {erro.existente && <button type="button" onClick={() => { onClose(); onAbrir(erro.existente!, CANAL_ATIVO); }} className={cn("h-9 rounded-full bg-[#171614] px-3.5 text-[12.5px] font-bold text-white dark:bg-white dark:text-[#171614]", FOCO)}>Abrir a conversa</button>}
                    </div>
                )}
            </form>
        </Janela>
    );
}
