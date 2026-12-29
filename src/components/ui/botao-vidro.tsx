"use client";

import dynamic from "next/dynamic";
import { FileDown } from "lucide-react";

/**
 * Os dois botões de vidro, com a cara do CRM.
 *
 * Sem WebGL de propósito (ver liquid-glass/README.md): o desenho é CSS.
 *
 * `dynamic` sem SSR: o vidro (cerca de 80 KB) só é baixado quando a ficha tem
 * contrato ou o disparo chega à confirmação. O chat, que fica aberto o dia
 * todo, não carrega nada disso.
 */

const LARANJA = "bg-[#FF6B2C] text-[#171614]";

const Acao = dynamic(() => import("@/components/liquid-glass/glass-action-button").then((m) => m.GlassActionButton), {
    ssr: false,
    loading: () => <span aria-hidden className={`flex h-10 w-full rounded-full ${LARANJA}`} />,
});
const Arrastar = dynamic(() => import("@/components/liquid-glass/glass-slide-to-confirm").then((m) => m.GlassSlideToConfirm), {
    ssr: false,
    loading: () => <span aria-hidden className="flex h-12 w-full rounded-full bg-[#EFE8DB] dark:bg-[#2d3347]" />,
});

/** `aoClicar` precisa lançar quando falha: é o que devolve o botão ao começo. */
export function BotaoQueTrabalha({ children, trabalhando, pronto, falhou, aoClicar, rotulo }: {
    children: string;
    trabalhando: string;
    pronto: string;
    falhou: string;
    aoClicar: () => Promise<void>;
    /** Nome completo para leitor de tela, quando há vários iguais na tela. */
    rotulo?: string;
}) {
    return (
        <Acao
            material="tinted"
            className={`w-full justify-between font-bold shadow-[inset_0_1px_0_rgb(255_255_255/0.4)] transition-colors hover:bg-[#FF8350] ${LARANJA}`}
            aria-label={rotulo}
            icon={<FileDown />}
            pendingLabel={trabalhando}
            successLabel={pronto}
            errorLabel={falhou}
            resetAfter={2500}
            onAction={aoClicar}
        >
            {children}
        </Acao>
    );
}

export function ArrasteParaConfirmar({ children, trabalhando, pronto, falhou, aoConfirmar }: {
    children: string;
    trabalhando: string;
    pronto: string;
    falhou: string;
    aoConfirmar: () => Promise<void>;
}) {
    return (
        <Arrastar
            pendingLabel={trabalhando}
            successLabel={pronto}
            errorLabel={falhou}
            onConfirm={aoConfirmar}
            fillClassName={LARANJA}
            className="w-full"
        >
            {children}
        </Arrastar>
    );
}
