"use client";

import { ArrowLeft, Bot, Clock, PanelRightOpen, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { telefoneLegivel } from "@/lib/texto-mensagem";
import { tempoDeEspera } from "@/lib/previa-conversa";
import { Switch } from "@/components/ui/switch";
import { AvatarLead } from "./avatar-lead";

const FOCO = "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]";
const BOTAO = cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-[#F6F1E7] text-[#171614] transition-colors hover:bg-[#EFE8DB] dark:bg-[#2d3347] dark:text-white dark:hover:bg-[#3d4a60]", FOCO);

export interface ChatCabecalhoProps {
    telefone: string;
    nome: string | null;
    fotoUrl: string | null;
    grupo: boolean;
    /** Desde quando o cliente espera. Nulo = nada a responder. */
    esperandoDesde: Date | null;
    jade: boolean;
    onJade: () => void;
    onVoltar: () => void;
    /** A ficha já está ao lado: o botão sobra. */
    fichaAberta: boolean;
    onFicha: () => void;
}

export function ChatCabecalho({ telefone, nome, fotoUrl, grupo, esperandoDesde, jade, onJade, onVoltar, fichaAberta, onFicha }: ChatCabecalhoProps) {
    return (
        <div className="flex shrink-0 items-center gap-2 border-b border-[#E6DDCD] px-3 py-2.5 md:gap-3 md:px-[18px] md:py-3.5 dark:border-[#3d4a60]">
            <button type="button" onClick={onVoltar} aria-label="Voltar para a lista" className={cn(BOTAO, "md:hidden")}>
                <ArrowLeft className="h-[18px] w-[18px]" />
            </button>
            <AvatarLead telefone={telefone} nome={nome} fotoUrl={fotoUrl} grupo={grupo} className="@max-[350px]/chat:hidden" />
            <div className="min-w-0 flex-1">
                <h2 className="truncate font-titulo text-[16px] font-semibold leading-[22px] tracking-[-0.01em] text-[#171614] dark:text-white">{nome || telefoneLegivel(telefone)}</h2>
                <p className="flex min-w-0 items-center gap-2 text-[12.5px] leading-[18px]">
                    {esperandoDesde && (
                        <span className="flex shrink-0 items-center gap-1 font-bold text-[#B23C0C] dark:text-[#FF9A6E]" title="Tempo desde que o cliente escreveu sem resposta">
                            <Clock className="h-3 w-3" strokeWidth={2.4} />
                            {tempoDeEspera(esperandoDesde)}
                        </span>
                    )}
                    <span className="truncate text-[#676057] dark:text-[#94a3b8]">{grupo ? "Grupo do WhatsApp" : nome ? telefoneLegivel(telefone) : "Sem nome"}</span>
                </p>
            </div>

            {!grupo && (
                <label className={cn("hidden h-10 cursor-pointer items-center gap-2 rounded-[14px] px-3 text-[13px] font-bold text-[#171614] transition-colors @min-[520px]/chat:flex", jade ? "bg-[#E3E9F9] dark:bg-[#2b3a63] dark:text-white" : "bg-[#F6F1E7] dark:bg-[#2d3347] dark:text-white")} title={jade ? "A Jade está respondendo" : "A equipe está respondendo"}>
                    <Bot className="h-[17px] w-[17px]" />
                    <span>Jade</span>
                    <Switch checked={jade} onCheckedChange={onJade} aria-label="Jade responde esta conversa" className="data-[state=checked]:bg-[#3B56A6] data-[state=unchecked]:bg-[#C9BFAD] dark:data-[state=checked]:bg-[#6D8BD9] dark:data-[state=unchecked]:bg-[#64748b]" />
                </label>
            )}
            <button type="button" onClick={() => window.dispatchEvent(new Event("chat-search-open"))} aria-label="Buscar na conversa" title="Buscar na conversa" className={BOTAO}>
                <Search className="h-[18px] w-[18px]" />
            </button>
            {!fichaAberta && <button type="button" onClick={onFicha} aria-label="Abrir a ficha" title="Ficha do cliente" className={cn("flex h-10 shrink-0 items-center justify-center rounded-[14px] bg-[#171614] px-4 text-[13px] font-bold text-white hover:bg-[#2E2B27] @max-[350px]/chat:w-10 @max-[350px]/chat:px-0 dark:bg-white dark:text-[#171614]", FOCO)}>
                <PanelRightOpen className="h-[18px] w-[18px] @min-[350px]/chat:hidden" />
                <span className="@max-[350px]/chat:hidden">Ficha</span>
            </button>}
        </div>
    );
}
