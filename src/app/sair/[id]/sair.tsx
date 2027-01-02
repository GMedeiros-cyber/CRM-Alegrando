"use client";

import { useState, useTransition } from "react";
import { FOCO } from "@/components/ui/janela";
import { ficarNaLista, sairDaLista } from "@/lib/actions/sair";
import { cn } from "@/lib/utils";

const BOTAO = cn("min-h-12 w-full rounded-full px-5 text-[15px] font-bold transition-colors disabled:opacity-60", FOCO);

export function Sair({ id }: { id: string }) {
    const [onde, setOnde] = useState<"antes" | "fora" | "voltou">("antes"), [email, setEmail] = useState(""), [erro, setErro] = useState<string | null>(null), [indo, ir] = useTransition();
    const fazer = (acao: typeof sairDaLista, depois: "fora" | "voltou") => ir(async () => {
        const r = await acao(id).catch(() => ({ ok: false as const, error: "Não deu certo agora. Confira a internet e tente de novo." }));
        setErro(r.ok ? null : r.error);
        if (r.ok) { setEmail(r.email); setOnde(depois); }
    });
    return (
        <div aria-live="polite">
            <h1 className="font-titulo text-[23px] font-semibold leading-[30px] tracking-[-0.02em]">{onde === "antes" ? "Quer sair da lista?" : onde === "fora" ? "Pronto, você saiu" : "Que bom, você continua"}</h1>
            <p className="mb-6 mt-2 break-words text-[15px] leading-[23px] text-[#676057]">{onde === "antes" ? "Você deixa de receber os nossos convites de passeio. Conversas e passeios já combinados continuam normalmente." : onde === "fora" ? <>{email} não recebe mais os nossos convites.</> : <>{email} volta a receber os nossos convites.</>}</p>
            {onde === "fora" ? <button type="button" disabled={indo} onClick={() => fazer(ficarNaLista, "voltou")} className={cn(BOTAO, "bg-[#EFE8DB] hover:bg-[#E6DDCD]")}>Foi sem querer, quero continuar</button>
                : onde === "antes" && <button type="button" disabled={indo} onClick={() => fazer(sairDaLista, "fora")} className={cn(BOTAO, "bg-[#FF6B2C] hover:bg-[#FF8350]")}>{indo ? "Saindo…" : "Sair da lista"}</button>}
            {erro && <p role="alert" className="mt-4 text-[14px] font-semibold leading-[21px] text-[#B3261E]">{erro}</p>}
        </div>
    );
}
