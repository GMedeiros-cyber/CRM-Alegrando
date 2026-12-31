"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { UserButton } from "@clerk/nextjs";
import {
    LayoutDashboard,
    Kanban,
    MessageSquare,
    CalendarDays,
    ClipboardCheck,
    Mail,
    FileText,
    Settings,
    Ellipsis,
    Moon,
    Sun,
    Sparkles,
    type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "@/hooks/useTheme";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIa } from "@/components/assistente/provedor";
import { SimboloAlegrando } from "./simbolo-alegrando";

type Item = { name: string; href: string; icon: LucideIcon };

// O contador de respostas de e-mail NÃO fica aqui: um número no ícone global
// não diz de qual lead é, e a lista de Conversas já mostra o badge no card de
// cada um — que é onde a informação leva a alguma ação.
const PRINCIPAL: Item[] = [
    { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
    { name: "Conversas", href: "/conversas", icon: MessageSquare },
    { name: "Kanban", href: "/kanban", icon: Kanban },
    { name: "Agenda", href: "/agenda", icon: CalendarDays },
    { name: "Tarefas", href: "/tarefas", icon: ClipboardCheck },
];
const APOIO: Item[] = [
    { name: "E-mails", href: "/emails", icon: Mail },
    { name: "Modelos", href: "/modelos", icon: FileText },
    { name: "Configurações", href: "/configuracoes", icon: Settings },
];
/** No celular cabem três ao lado do Assistente; o resto vai para "Mais", para nenhuma tela sumir. */
const CELULAR = PRINCIPAL.slice(0, 3);
const MAIS = [...PRINCIPAL.slice(3), ...APOIO];

const ATIVO = "bg-[#FF6B2C] text-[#171614]";
const INATIVO =
    "text-[#676057] hover:bg-[#EFE8DB] hover:text-[#171614] dark:text-[#cbd5e1] dark:hover:bg-[#2d3347] dark:hover:text-white";
const FOCO = "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]";
/**
 * O nome do item mora no tooltip, que depende de mouse. Em tela de toque ele
 * nunca apareceria, então ali o nome fica escrito embaixo do ícone.
 */
const BOTAO =
    "flex shrink-0 flex-col items-center justify-center rounded-full h-12 w-12 transition-colors duration-200 [@media(max-height:740px)]:h-[42px] [@media(max-height:740px)]:w-[42px] [@media(hover:none)]:h-[52px] [@media(hover:none)]:w-[68px] [@media(hover:none)]:gap-1 [@media(hover:none)]:rounded-[20px]";
const NOME = "hidden text-[11px] font-semibold leading-none [@media(hover:none)]:block";
/** "Configurações" não cabe em 68px. */
const nomeCurto = (nome: string) => (nome === "Configurações" ? "Ajustes" : nome);

function Dica({ nome, children }: { nome: string; children: React.ReactNode }) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>{children}</TooltipTrigger>
            <TooltipContent side="right" sideOffset={10} className="rounded-[10px] bg-[#171614] text-[13px] font-semibold text-white dark:bg-white dark:text-[#171614] [&_svg]:hidden">
                {nome}
            </TooltipContent>
        </Tooltip>
    );
}

export function Sidebar() {
    const pathname = usePathname();
    const { theme, toggleTheme, isMounted } = useTheme();
    const [maisAberto, setMaisAberto] = useState(false);
    const ia = useIa();

    const ativo = (item: Item) => pathname === item.href || pathname.startsWith(item.href + "/");
    const nomeDoTema = theme === "light" ? "Modo escuro" : "Modo claro";
    const IconeDoTema = theme === "light" ? Moon : Sun;

    const itemDaCapsula = (item: Item) => (
        <Dica key={item.href} nome={item.name}>
            <Link
                href={item.href}
                prefetch={true}
                aria-label={item.name}
                aria-current={ativo(item) ? "page" : undefined}
                className={cn(BOTAO, FOCO, ativo(item) ? ATIVO : INATIVO)}
            >
                <item.icon className="h-5 w-5" />
                <span aria-hidden="true" className={NOME}>{nomeCurto(item.name)}</span>
            </Link>
        </Dica>
    );

    const itemDoCelular = (item: Item) => (
        <Link
            key={item.href}
            href={item.href}
            prefetch={true}
            aria-current={ativo(item) ? "page" : undefined}
            className={cn("flex h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[18px] text-[11px] font-semibold leading-none max-[359px]:text-[10px]", FOCO, ativo(item) && ATIVO)}
        >
            <item.icon className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">{item.name}</span>
        </Link>
    );

    return (
        <>
            {/* Computador e tablet: cápsula flutuante */}
            <aside className="pointer-events-none fixed inset-y-0 left-3 z-40 hidden items-center md:flex">
                <div className="pointer-events-auto flex max-h-[calc(100vh-1.5rem)] w-16 flex-col items-center gap-1 overflow-y-auto rounded-[40px] border border-[#E6DDCD] bg-white py-3 shadow-[0_8px_30px_rgba(23,22,20,0.08)] [scrollbar-width:none] dark:border-[#3d4a60] dark:bg-[#1e2536] [@media(hover:none)]:w-20">
                    <Link href="/dashboard" aria-label="Alegrando, ir para o Dashboard" className={cn("mb-2 shrink-0 rounded-full text-[#171614] dark:text-white", FOCO)}>
                        <SimboloAlegrando className="h-11 w-11" />
                    </Link>

                    <Dica nome="Assistente (Ctrl K)">
                        <button
                            type="button"
                            data-abre-ia
                            onClick={() => (ia.aberta ? ia.fechar() : ia.abrir())}
                            aria-label="Assistente"
                            aria-expanded={ia.aberta}
                            aria-keyshortcuts="Control+K"
                            className={cn(BOTAO, "mb-1.5 bg-[#171614] text-[#FF8350] hover:bg-[#2E2B27] dark:bg-[#0c1220] dark:hover:bg-[#2d3347]", ia.aberta && "ring-2 ring-[#FF6B2C] ring-offset-[3px] ring-offset-white dark:ring-offset-[#1e2536]", FOCO)}
                        >
                            <Sparkles className="h-5 w-5" />
                            <span aria-hidden="true" className={NOME}>IA</span>
                        </button>
                    </Dica>

                    <nav aria-label="Menu principal" className="flex flex-col items-center gap-1">
                        {PRINCIPAL.map(itemDaCapsula)}
                        <span aria-hidden="true" className="my-1.5 h-px w-9 shrink-0 bg-[#E6DDCD] dark:bg-[#3d4a60]" />
                        {APOIO.map(itemDaCapsula)}
                    </nav>

                    {isMounted && (
                        <Dica nome={nomeDoTema}>
                            <button type="button" onClick={toggleTheme} aria-label={`Mudar para ${nomeDoTema.toLowerCase()}`} className={cn(BOTAO, FOCO, INATIVO)}>
                                <IconeDoTema className="h-5 w-5" />
                                <span aria-hidden="true" className={NOME}>Tema</span>
                            </button>
                        </Dica>
                    )}

                    <div className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center">
                        {/* Só depois de montar: quando o Clerk chegava antes da página, o React achava o desenho diferente do que veio do servidor e refazia a tela inteira. */}
                        {isMounted && <UserButton appearance={{ elements: { avatarBox: "h-10 w-10" } }} />}
                    </div>
                </div>
            </aside>

            {/* Celular: barra embaixo. Some com a conversa aberta (ver globals.css) */}
            <nav
                aria-label="Menu"
                className="menu-celular fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-1 rounded-[24px] bg-[#171614] p-1.5 max-[359px]:gap-0 max-[359px]:p-1 text-[#C9C1B3] shadow-lg md:hidden dark:border dark:border-[#3d4a60] dark:bg-[#1e2536]"
            >
                {CELULAR.slice(0, 2).map(itemDoCelular)}
                <button type="button" data-abre-ia onClick={() => ia.abrir()} aria-label="Assistente" className={cn("-mt-6 flex h-[62px] w-[62px] shrink-0 items-center justify-center rounded-full border-4 border-[#F6F1E7] bg-[#FF6B2C] text-[#171614] transition-colors hover:bg-[#FF8350] dark:border-[#141c2c]", FOCO)}><Sparkles className="h-6 w-6" /></button>
                {CELULAR.slice(2).map(itemDoCelular)}
                <Popover open={maisAberto} onOpenChange={setMaisAberto}>
                    <PopoverTrigger
                        className={cn("flex h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[18px] text-[11px] font-semibold leading-none max-[359px]:text-[10px]", FOCO, MAIS.some(ativo) && ATIVO)}
                    >
                        <Ellipsis className="h-5 w-5 shrink-0" />
                        Mais
                    </PopoverTrigger>
                    <PopoverContent
                        side="top"
                        align="end"
                        sideOffset={12}
                        collisionPadding={12}
                        className="w-60 rounded-[22px] border-[#E6DDCD] bg-white p-2 dark:border-[#3d4a60] dark:bg-[#1e2536]"
                        // O menu da conta (Clerk) abre num portal fora daqui: sem
                        // isto, tocar nele fecharia o "Mais" e levaria o menu junto.
                        onInteractOutside={(e) => {
                            if ((e.target as Element | null)?.closest?.('[class*="cl-"]')) e.preventDefault();
                        }}
                    >
                        {MAIS.map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={() => setMaisAberto(false)}
                                aria-current={ativo(item) ? "page" : undefined}
                                className={cn("flex h-12 items-center gap-3 rounded-2xl px-3 text-[15px] font-semibold", FOCO, ativo(item) ? ATIVO : INATIVO)}
                            >
                                <item.icon className="h-5 w-5" />
                                {item.name}
                            </Link>
                        ))}
                        {isMounted && (
                            <button type="button" onClick={toggleTheme} className={cn("flex h-12 w-full items-center gap-3 rounded-2xl px-3 text-[15px] font-semibold", FOCO, INATIVO)}>
                                <IconeDoTema className="h-5 w-5" />
                                {nomeDoTema}
                            </button>
                        )}
                        <div className="mt-1 flex h-14 items-center gap-3 border-t border-[#E6DDCD] px-2 pt-1 text-[15px] font-semibold text-[#676057] dark:border-[#3d4a60] dark:text-[#cbd5e1]">
                            <UserButton appearance={{ elements: { avatarBox: "h-9 w-9" } }} />
                            Sua conta
                        </div>
                    </PopoverContent>
                </Popover>
            </nav>
        </>
    );
}
