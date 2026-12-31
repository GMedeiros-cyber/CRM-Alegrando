"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMidia } from "@/hooks/useMidia";
import { FOCO } from "@/components/ui/janela";
import { perguntasFrequentesDaIa } from "@/lib/actions/ia";
import type { Secao } from "@/lib/ia/eventos";
import { useIa } from "./provedor";
import { juntar, SUGESTOES, type Sugestao } from "./sugestoes";

const TROCA_MS = 4200;
/** Uma busca por tela a cada carga do CRM: o costume da equipe não muda em minutos. */
const costume = new Map<Secao, Promise<string[]>>();
function useCostume(secao: Secao | undefined): Sugestao[] {
    const [lista, setLista] = useState<{ secao: Secao; perguntas: string[] } | null>(null);
    useEffect(() => {
        if (!secao) return;
        let vale = true;
        const p = costume.get(secao) ?? perguntasFrequentesDaIa(secao).catch(() => []);
        costume.set(secao, p);
        void p.then((perguntas) => { if (vale) setLista({ secao, perguntas }); });
        return () => { vale = false; };
    }, [secao]);
    return useMemo(() => (lista && lista.secao === secao ? lista.perguntas.map((t) => ({ rotulo: t, pergunta: t })) : []), [lista, secao]);
}

/**
 * O botão que chama o Assistente dentro de cada tela. O texto troca sozinho para
 * mostrar o que dá para perguntar ali, e para quando a pessoa vai clicar.
 *
 * Nada aqui chama a IA: os números vêm da tela e as perguntas, da lista.
 */
export function PergunteAqui({ vivas, lista, baixa, className }: {
    /** O que a tela sabe agora, como "9 escolas esperam resposta". Vem primeiro. */
    vivas?: Sugestao[];
    /** No lugar das perguntas da seção. */
    lista?: Sugestao[];
    /** Para caber na caixa de mensagem. */
    baixa?: boolean;
    className?: string;
}) {
    const { aberta, secao, abrir } = useIa(), parado = useMidia("(prefers-reduced-motion: reduce)");
    const daEquipe = useCostume(lista ? undefined : secao);
    const todas = useMemo(() => juntar(vivas ?? [], lista ?? [...daEquipe, ...(secao ? SUGESTOES[secao] : [])]).slice(0, 6), [vivas, lista, daEquipe, secao]);
    const [vez, setVez] = useState(0);
    const [pausa, setPausa] = useState(false);
    const gira = !parado && !pausa && !aberta && todas.length > 1;
    useEffect(() => {
        if (!gira) return;
        const t = setInterval(() => { if (!document.hidden) setVez((v) => v + 1); }, TROCA_MS);
        return () => clearInterval(t);
    }, [gira]);

    if (aberta || !todas.length) return null;
    const atual = todas[vez % todas.length], antes = vez > 0 ? todas[(vez - 1) % todas.length] : null;
    return (
        <div className={cn("@container min-w-0", className)}>
            <button
                type="button"
                data-abre-ia
                onClick={() => abrir({ sugestao: atual })}
                onPointerEnter={() => setPausa(true)}
                onPointerLeave={() => setPausa(false)}
                onFocus={() => setPausa(true)}
                onBlur={() => setPausa(false)}
                aria-label={`Perguntar ao assistente: ${atual.rotulo}`}
                title="Perguntar ao assistente (Ctrl K)"
                className={cn(
                    "group ml-auto flex items-center gap-2.5 rounded-full bg-[#FFE7DB] font-bold text-[#171614] ring-[1.5px] ring-inset ring-[#FFCDB3] transition-[background-color,box-shadow] hover:bg-[#FFDBC8] hover:ring-[#FF6B2C] dark:bg-[#4d3024] dark:text-white dark:ring-[#7a4a35] dark:hover:bg-[#5a3a2c] dark:hover:ring-[#FF6B2C]",
                    "w-full @max-[150px]:justify-center @max-[150px]:gap-0 @max-[150px]:px-0",
                    baixa ? "h-10 pl-3 pr-1.5 text-[13px] @max-[150px]:w-10" : "h-11 pl-3.5 pr-2 text-[13.5px] @max-[150px]:w-11",
                    FOCO,
                )}
            >
                <Sparkles aria-hidden className="h-[18px] w-[18px] shrink-0 text-[#D9480F] transition-transform duration-500 ease-out motion-reduce:transition-none dark:text-[#FF9A6E]" style={{ transform: `rotate(${vez * 90}deg)` }} />
                <span aria-hidden className="relative h-6 min-w-0 flex-1 overflow-hidden text-left leading-6 @max-[150px]:hidden">
                    {antes && <span key={`s${vez}`} className="pergunta-sai absolute inset-0 truncate">{antes.rotulo}</span>}
                    <span key={`e${vez}`} className={cn("absolute inset-0 truncate", vez > 0 && "pergunta-entra")}>{atual.rotulo}</span>
                </span>
                <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FF6B2C] text-[#171614] transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none @max-[150px]:hidden"><ArrowRight className="h-4 w-4" /></span>
            </button>
        </div>
    );
}
