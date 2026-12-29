"use client";

import { useState } from "react";
import { ChevronDown, Copy, Pencil, Pin, PinOff, Plus, Reply, Trash2 } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { cn } from "@/lib/utils";
import { APAGADA } from "@/lib/texto-mensagem";
import type { LeadMessage } from "@/lib/actions/leads";

const RAPIDAS = ["👍", "❤️", "😂", "🙏", "😮"];
const TODAS = [...RAPIDAS, "😢", "😍", "🔥", "🎉", "✅", "👀", "💪"];

/**
 * O WhatsApp só aceita edição por ~15 min. A conta é feita quando o menu abre,
 * que é quando a decisão importa; o servidor confere de novo.
 */
const LIMITE_EDICAO_MS = 15 * 60 * 1000;

export interface AcoesDaMensagem {
    responder: (m: LeadMessage) => void;
    copiar: (m: LeadMessage) => void;
    fixar: (m: LeadMessage) => void;
    apagar: (m: LeadMessage) => void;
    reagir: (m: LeadMessage, emoji: string) => void;
    /** Ausente quando o canal não edita. */
    editar?: (m: LeadMessage) => void;
}

const ITEM = "flex h-10 cursor-pointer select-none items-center gap-3 rounded-[14px] px-3 text-[13.5px] font-semibold outline-none [@media(hover:none)]:h-11";
const NORMAL = "text-[#171614] data-[highlighted]:bg-[#F6F1E7] dark:text-[#cbd5e1] dark:data-[highlighted]:bg-[#2d3347]";

export function MensagemMenu({ mensagem, daEquipe, acoes }: { mensagem: LeadMessage; daEquipe: boolean; acoes: AcoesDaMensagem }) {
    const [aberto, setAberto] = useState(false);
    const [todas, setTodas] = useState(false);

    return (
        // `modal={false}`: a conversa atrás continua rolável e nada trava no toque.
        <DropdownMenu.Root modal={false} open={aberto} onOpenChange={(v) => { setAberto(v); if (v) setTodas(false); }}>
            {/* Sempre visível no toque: sem hover, é o único caminho para
                responder, reagir, fixar e apagar. */}
            <DropdownMenu.Trigger
                aria-label="Opções da mensagem"
                title="Opções"
                className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center self-center rounded-full text-[#676057] transition-opacity hover:bg-[#F6F1E7] dark:text-[#94a3b8] dark:hover:bg-[#2d3347]",
                    "outline-none focus-visible:opacity-100 focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9] data-[state=open]:opacity-100",
                    "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/msg:opacity-100 [@media(hover:none)]:h-10 [@media(hover:none)]:w-9",
                )}
            >
                <ChevronDown className="h-4 w-4" />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
                <DropdownMenu.Content
                    align={daEquipe ? "end" : "start"}
                    sideOffset={4}
                    collisionPadding={10}
                    // Responder e editar levam o foco para a caixa; devolvê-lo ao botão o roubaria.
                    onCloseAutoFocus={(e) => e.preventDefault()}
                    className="z-50 w-[236px] origin-(--radix-dropdown-menu-content-transform-origin) rounded-[22px] border border-[#E6DDCD] bg-white p-1.5 shadow-xl shadow-black/10 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 dark:border-[#3d4a60] dark:bg-[#1e2536]"
                >
                    <div className="mb-1 flex flex-wrap border-b border-[#E6DDCD] pb-1.5 dark:border-[#3d4a60]">
                        {(todas ? TODAS : RAPIDAS).map((e) => (
                            <DropdownMenu.Item
                                key={e}
                                aria-label={`Reagir com ${e}`}
                                onSelect={() => acoes.reagir(mensagem, e)}
                                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[19px] outline-none transition-transform data-[highlighted]:scale-110 data-[highlighted]:bg-[#F6F1E7] dark:data-[highlighted]:bg-[#2d3347]"
                            >
                                {e}
                            </DropdownMenu.Item>
                        ))}
                        {!todas && (
                            <DropdownMenu.Item
                                aria-label="Mais reações"
                                onSelect={(e) => { e.preventDefault(); setTodas(true); }}
                                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#676057] outline-none data-[highlighted]:bg-[#F6F1E7] dark:text-[#94a3b8] dark:data-[highlighted]:bg-[#2d3347]"
                            >
                                <Plus className="h-4 w-4" />
                            </DropdownMenu.Item>
                        )}
                    </div>
                    <DropdownMenu.Item className={cn(ITEM, NORMAL)} onSelect={() => acoes.responder(mensagem)}>
                        <Reply className="h-4 w-4" /> Responder
                    </DropdownMenu.Item>
                    <DropdownMenu.Item className={cn(ITEM, NORMAL)} onSelect={() => acoes.copiar(mensagem)}>
                        <Copy className="h-4 w-4" /> Copiar
                    </DropdownMenu.Item>
                    <DropdownMenu.Item className={cn(ITEM, NORMAL)} onSelect={() => acoes.fixar(mensagem)}>
                        {mensagem.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        {mensagem.pinned ? "Desafixar" : "Fixar"}
                    </DropdownMenu.Item>
                    {aberto && acoes.editar && podeEditar(mensagem, daEquipe) && (
                        <DropdownMenu.Item className={cn(ITEM, NORMAL)} onSelect={() => acoes.editar?.(mensagem)}>
                            <Pencil className="h-4 w-4" /> Editar
                        </DropdownMenu.Item>
                    )}
                    {daEquipe && (
                        <DropdownMenu.Item
                            className={cn(ITEM, "mt-1 text-[#B3261E] data-[highlighted]:bg-[#FBE9E7] dark:text-[#FF9A8F] dark:data-[highlighted]:bg-[#2d3347]")}
                            onSelect={() => acoes.apagar(mensagem)}
                        >
                            <Trash2 className="h-4 w-4" /> Apagar
                        </DropdownMenu.Item>
                    )}
                </DropdownMenu.Content>
            </DropdownMenu.Portal>
        </DropdownMenu.Root>
    );
}

/**
 * Só TEXTO da equipe, com id da Z-API (sem ele não há o que editar) e dentro da
 * janela. Legenda de mídia fica de fora: a Z-API não documenta essa edição.
 */
function podeEditar(m: LeadMessage, daEquipe: boolean): boolean {
    return daEquipe
        && m.mediaType === "text"
        && !!m.zapiMessageId
        && m.content !== APAGADA
        && !!m.createdAt
        && Date.now() - new Date(m.createdAt).getTime() < LIMITE_EDICAO_MS;
}
