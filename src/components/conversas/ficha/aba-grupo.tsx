"use client";

import { useCallback, useEffect, useState } from "react";
import { getGroupParticipants } from "@/lib/actions/leads";
import { telefoneLegivel } from "@/lib/texto-mensagem";
import { Bloco, BOTAO, TEXTO_MUDO } from "./partes";

type Pessoa = Awaited<ReturnType<typeof getGroupParticipants>>[number];

/** Quem já escreveu no grupo, de quem fala mais para quem fala menos. */
export function AbaGrupo({ telefone }: { telefone: string }) {
    const [pessoas, setPessoas] = useState<Pessoa[] | "carregando" | "erro">("carregando");
    const carregar = useCallback(() => { getGroupParticipants(telefone).then(setPessoas, () => setPessoas("erro")); }, [telefone]);
    useEffect(carregar, [carregar]);

    return (
        <Bloco titulo="Quem escreve no grupo" acao={pessoas === "erro" && <button type="button" className={BOTAO} onClick={() => { setPessoas("carregando"); carregar(); }}>Tentar de novo</button>}>
            {pessoas === "carregando" ? <p role="status" className={TEXTO_MUDO}>Carregando…</p>
                : pessoas === "erro" ? <p className={TEXTO_MUDO}>Não deu para carregar.</p>
                : pessoas.length === 0 ? <p className={TEXTO_MUDO}>Ninguém identificado ainda. Quem escrever aparece aqui com nome e número.</p>
                : (
                    <ul className="mt-1.5 space-y-2">
                        {pessoas.map((p, i) => (
                            <li key={p.participantPhone ?? p.name ?? i} className="flex items-center gap-2.5">
                                <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EFE8DB] text-[13px] font-bold text-[#171614] dark:bg-[#2d3347] dark:text-white">{(p.name ?? "?").trim()[0]?.toUpperCase() ?? "?"}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[13.5px] font-semibold text-[#171614] dark:text-white">{p.name ?? "Sem nome"}</span>
                                    {p.participantPhone && <span className={`${TEXTO_MUDO} block truncate`}>{telefoneLegivel(p.participantPhone)}</span>}
                                </span>
                                <span className={`${TEXTO_MUDO} shrink-0`}>{p.messageCount} {p.messageCount === 1 ? "mensagem" : "mensagens"}</span>
                            </li>
                        ))}
                    </ul>
                )}
        </Bloco>
    );
}
