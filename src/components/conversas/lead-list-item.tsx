"use client";

import { memo } from "react";
import Image from "next/image";
import { Bot, Clock, Mail, Star, Users } from "lucide-react";
import type { ClienteListItem } from "@/lib/actions/leads";
import { cn, isValidPhotoUrl } from "@/lib/utils";
import { perfilDoLead, type PerfilLead } from "@/lib/lead-profiles";
import { estaAguardando, nomeDaEtapa, tempoDeEspera, textoDaPrevia } from "@/lib/previa-conversa";

const TIPO: Record<PerfilLead | "grupo", { rotulo: string; cor: string }> = {
    escola: { rotulo: "Escola", cor: "#FF6B2C" },
    transportador: { rotulo: "Transportador", cor: "#6D8BD9" },
    parceiro: { rotulo: "Parceiro", cor: "#8A7A5C" },
    grupo: { rotulo: "Grupo", cor: "#4F8F6B" },
};
/** Tons do avatar sem foto. Sai do telefone, então cada lead tem sempre o mesmo. */
const TONS = ["#FFD2BC", "#F2D9A8", "#D5DEF5", "#E3D9C6", "#DDE8D2", "#CFE3D7"];
const tomDoAvatar = (telefone: string) => TONS[Number(telefone.replace(/\D/g, "").slice(-2)) % TONS.length];

function iniciais(nome: string): string {
    const partes = nome.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter((p) => p.length > 2 || /^[A-Z]{2}$/.test(p));
    const base = partes.length > 1 ? partes[0][0] + partes[1][0] : nome.trim().slice(0, 1);
    return base.toUpperCase();
}

function isRecentlyCreated(createdAt: Date | null): boolean {
    if (!createdAt) return false;
    return Date.now() - new Date(createdAt).getTime() < 60_000;
}

function formatLastMessageTime(date: Date | null): string {
    if (!date) return "";
    const now = new Date();
    const d = new Date(date);

    // Comparar dias-calendário no timezone local (não ms brutos)
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dMidnight    = new Date(d.getFullYear(),   d.getMonth(),   d.getDate());
    const diffDays = Math.round(
        (todayMidnight.getTime() - dMidnight.getTime()) / (1000 * 60 * 60 * 24)
    );

    if (diffDays === 0) {
        return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    }
    if (diffDays === 1) return "Ontem";
    if (diffDays <= 6) {
        const dias = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
        return dias[d.getDay()];
    }
    return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

interface LeadListItemProps {
    item: ClienteListItem;
    isSelected: boolean;
    onClick: () => void;
    tick: number;
    onToggleFavorito: () => void;
    /** Buscando por número: mostra o telefone no lugar da prévia. */
    mostrarTelefone?: boolean;
}

export function isGroupTelefone(telefone: string | number): boolean {
    const s = String(telefone);
    if (s.endsWith("-group")) return true;
    // IDs de grupos do WhatsApp começam com 120363 e têm 18+ dígitos.
    // Antes da migration que mudou a coluna para TEXT, eles eram salvos
    // como numeric (com 55 prefixado por engano), então também detectamos
    // por esse padrão para não perder o badge.
    const digits = s.replace(/\D/g, "");
    if (digits.startsWith("120363") && digits.length >= 18) return true;
    if (digits.startsWith("55120363") && digits.length >= 20) return true;
    return false;
}

const LeadListItemInner = function LeadListItem({
    item,
    isSelected,
    onClick,
    onToggleFavorito,
    mostrarTelefone,
}: LeadListItemProps) {
    const telefoneStr = String(item.telefone);
    const isGroup = isGroupTelefone(item.telefone);
    const nome = item.nome || telefoneStr;
    const aguardando = estaAguardando(item, isGroup);
    const naoLida = item.unreadCount > 0;
    // Sem tag nenhuma não dá para saber o que é: melhor não dizer "Escola".
    const tipo = isGroup ? TIPO.grupo : item.labels.length > 0 ? TIPO[perfilDoLead(item.labels)] : null;
    const novo = item.statusAtendimento === "novo" && isRecentlyCreated(item.createdAt);
    const previa = mostrarTelefone
        ? telefoneStr
        : item.ultimaMensagem
          ? textoDaPrevia(item.ultimaMensagem, isGroup)
          : item.nome && !isGroup
            ? telefoneStr
            : "Sem mensagens";
    const fraco = isSelected ? "text-[#C9C1B3] dark:text-[#cbd5e1]" : "text-[#676057] dark:text-[#94a3b8]";

    return (
        /**
         * A estrela é IRMÃ do card, não filha: o card é um `<button>` de verdade
         * e botão dentro de botão é HTML inválido. Irmãos posicionados, os dois
         * continuam nativos, cada um com seu foco, seu Enter e seu Espaço. No DOM
         * o card vem primeiro, então o Tab abre a conversa antes de favoritar.
         */
        <div className="relative">
            <button
                type="button"
                onClick={onClick}
                aria-current={isSelected ? "true" : undefined}
                title={`${nome} · ${isGroup ? "Grupo" : telefoneStr}`}
                className={cn(
                    "flex w-full gap-[11px] rounded-[18px] px-3 py-[11px] text-left transition-colors duration-150",
                    "outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-[#6D8BD9]",
                    isSelected
                        ? "bg-[#171614] text-white dark:bg-[#3d4a60]"
                        : "bg-white text-[#171614] hover:bg-[#FBF8F2] dark:bg-[#1e2536] dark:text-white dark:hover:bg-[#2d3347]",
                )}
            >
                <span
                    className="flex h-[42px] w-[42px] shrink-0 items-center justify-center overflow-hidden rounded-full font-titulo text-[14px] font-semibold text-[#171614]"
                    style={{ backgroundColor: isGroup ? "#CFE3D7" : tomDoAvatar(telefoneStr) }}
                >
                    {isValidPhotoUrl(item.fotoUrl) ? (
                        <Image
                            src={item.fotoUrl}
                            alt=""
                            width={42}
                            height={42}
                            className="h-full w-full object-cover"
                            onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = "none";
                                const fallback = e.currentTarget.parentElement;
                                if (fallback) fallback.textContent = iniciais(nome);
                            }}
                            unoptimized={item.fotoUrl.includes("pps.whatsapp.net")}
                        />
                    ) : isGroup ? (
                        <Users className="h-[18px] w-[18px]" />
                    ) : (
                        iniciais(nome)
                    )}
                </span>

                <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[14px] font-bold leading-5">{nome}</span>
                        <span className={cn("shrink-0 text-[11.5px]", fraco)}>{formatLastMessageTime(item.lastMessageAt)}</span>
                    </span>

                    <span className="flex h-5 items-center justify-between gap-2">
                        <span className={cn("truncate text-[12.5px]", naoLida && !isSelected ? "font-semibold" : fraco)}>{previa}</span>
                        <span className="flex shrink-0 items-center gap-1">
                            {/* Com envelope: ao lado do contador do WhatsApp, só o
                                número não diria de onde veio. */}
                            {item.emailUnreadCount > 0 && (
                                <span
                                    title={`${item.emailUnreadCount} resposta(s) de e-mail não lida(s)`}
                                    className="flex h-5 items-center gap-1 rounded-full bg-[#CFE3D7] px-1.5 text-[11px] font-extrabold text-[#171614]"
                                >
                                    <Mail className="h-3 w-3" />
                                    {item.emailUnreadCount > 99 ? "99+" : item.emailUnreadCount}
                                </span>
                            )}
                            {naoLida && (
                                <span
                                    title={`${item.unreadCount} mensagem(ns) de WhatsApp não lida(s)`}
                                    className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FF6B2C] px-1.5 text-[11px] font-extrabold text-[#171614] animate-in zoom-in-50"
                                >
                                    {item.unreadCount > 99 ? "99+" : item.unreadCount}
                                </span>
                            )}
                        </span>
                    </span>

                    {/* `pr-7` reserva o canto da estrela, que flutua por cima. */}
                    <span className={cn("mt-1 flex h-5 items-center gap-2 pr-7 text-[11.5px] lg:gap-2.5 font-semibold", fraco)}>
                        {novo && <span className="shrink-0 rounded-full bg-[#D5DEF5] px-1.5 text-[11px] font-bold leading-[18px] text-[#171614]">Novo</span>}
                        {tipo && (
                            <span className="flex shrink-0 items-center gap-1.5">
                                <span className="h-[7px] w-[7px] rounded-full" style={{ backgroundColor: tipo.cor }} />
                                {tipo.rotulo}
                            </span>
                        )}
                        {item.etapa && <span className="min-w-0 truncate">{nomeDaEtapa(item.etapa)}</span>}
                        {item.labels.length > 0 && (
                            <span
                                className="flex shrink-0 items-center gap-[3px]"
                                title={`Tags: ${item.labels.map((l) => l.name).join(", ")}`}
                            >
                                {item.labels.slice(0, 3).map((l) => (
                                    <span key={l.id} className="h-2 w-2 rounded-full ring-1 ring-black/10" style={{ backgroundColor: l.color }} />
                                ))}
                                {item.labels.length > 3 && `+${item.labels.length - 3}`}
                            </span>
                        )}
                        {/* A Jade fica desligada por padrão, então o aviso é a exceção. */}
                        {!isGroup && item.iaAtiva && <Bot aria-label="Jade ativa" className="h-3.5 w-3.5 shrink-0" />}
                        {aguardando && item.esperandoDesde && (
                            <span
                                title="Tempo desde que o cliente escreveu sem resposta"
                                className={cn("ml-auto flex shrink-0 items-center gap-1", isSelected ? "text-[#FF9A6E]" : "text-[#B23C0C] dark:text-[#FF9A6E]")}
                            >
                                <Clock className="h-3 w-3" strokeWidth={2.4} />
                                {tempoDeEspera(item.esperandoDesde)}
                            </span>
                        )}
                    </span>
                </span>
            </button>

            <button
                type="button"
                onClick={onToggleFavorito}
                aria-pressed={item.favorito}
                aria-label={item.favorito ? `Desfavoritar ${nome}` : `Favoritar ${nome}`}
                title={item.favorito ? "Remover dos favoritos" : "Marcar como favorito"}
                className={cn(
                    // 32px no computador, 40px no dedo; o desenho continua no canto.
                    "absolute bottom-1 right-1 flex h-8 w-8 items-center justify-center rounded-full transition-colors [@media(hover:none)]:bottom-0 [@media(hover:none)]:right-0 [@media(hover:none)]:h-10 [@media(hover:none)]:w-10",
                    "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]",
                    isSelected
                        ? item.favorito ? "text-white" : "text-[#8C857A] hover:text-white"
                        : item.favorito
                          ? "text-[#171614] dark:text-white"
                          : "text-[#8F8573] hover:text-[#171614] dark:text-[#64748b] dark:hover:text-white",
                )}
            >
                <Star className={cn("h-3.5 w-3.5", item.favorito && "fill-current")} />
            </button>
        </div>
    );
};

export const LeadListItem = memo(LeadListItemInner);
