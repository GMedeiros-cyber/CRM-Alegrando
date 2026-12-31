"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMidia } from "@/hooks/useMidia";
import { FOCO } from "@/components/ui/janela";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { telefoneDoLead } from "@/lib/actions/ia";
import { CANAL_ATIVO } from "@/lib/canal";
import type { Secao } from "@/lib/ia/eventos";
import { guardarRascunhoDaIa } from "@/lib/rascunho-da-ia";
import { PainelDoAssistente } from "./painel";
import { secaoDe, type Sugestao } from "./sugestoes";
import { useAssistente, type LeadDaPergunta, type Rascunho } from "./use-assistente";

/**
 * O Assistente mora aqui, fora das telas: a conversa continua quando a pessoa
 * troca de seção. A tela aberta diz o que sabe fazer (`useTelaDoAssistente`):
 * reler os dados, abrir um lead citado, receber um rascunho.
 */
type Tela = {
    /** Lead que está na frente da pessoa. A pergunta sai sobre ele. */
    lead?: LeadDaPergunta | null;
    onMudou?: () => void;
    /** Abriu o painel: a tela libera o espaço da direita. */
    onAbrir?: () => void;
    onLead?: (id: string) => void;
    onTelefone?: (telefone: string) => void;
    /** `true` se a tela ficou com o texto. */
    onRascunho?: (r: Rascunho) => boolean;
};
export type Abertura = { lead?: LeadDaPergunta | null; sugestao?: Sugestao };
type Valor = { aberta: boolean; secao: Secao | undefined; abrir: (o?: Abertura) => void; /** `false`: o foco vai para outro lugar, como a ficha que abriu. */ fechar: (devolveFoco?: boolean) => void; sugeridos: ReadonlySet<string>; registrar: (t: Tela) => () => void; trocarLead: (l: LeadDaPergunta | null) => void };

const Contexto = createContext<Valor | null>(null);
export function useIa(): Valor {
    const v = useContext(Contexto);
    if (!v) throw new Error("useIa fora do ProvedorDoAssistente");
    return v;
}
export function useTelaDoAssistente(tela: Tela) {
    const { registrar, trocarLead } = useIa();
    const atual = useRef(tela);
    useEffect(() => { atual.current = tela; });
    useEffect(() => registrar({
        onMudou: () => atual.current.onMudou?.(),
        onAbrir: () => atual.current.onAbrir?.(),
        ...(atual.current.onLead && { onLead: (id: string) => atual.current.onLead?.(id) }),
        ...(atual.current.onTelefone && { onTelefone: (t: string) => atual.current.onTelefone?.(t) }),
        onRascunho: (r) => atual.current.onRascunho?.(r) ?? false,
    }), [registrar]);
    const chave = tela.lead ? `${tela.lead.id ?? ""}|${tela.lead.telefone ?? ""}|${tela.lead.nome}` : "";
    // eslint-disable-next-line react-hooks/exhaustive-deps -- o objeto nasce a cada desenho; o que importa é o lead
    useEffect(() => { trocarLead(tela.lead ?? null); }, [chave, trocarLead]);
    useEffect(() => () => trocarLead(null), [trocarLead]);
}

const mesmo = (a: LeadDaPergunta | null, b: LeadDaPergunta | null) => a?.id === b?.id && a?.telefone === b?.telefone;
type Aviso = { tipo: "certo" | "erro"; texto: string; desfazer?: () => void };
const VAZIO: ReadonlySet<string> = new Set();

export function ProvedorDoAssistente({ children }: { children: React.ReactNode }) {
    const router = useRouter(), secao = secaoDe(usePathname());
    const larga = useMidia("(min-width: 1280px)"), celular = useMidia("(max-width: 767px)");
    const [aberta, setAberta] = useState(false);
    const [sugestao, setSugestao] = useState<Sugestao | null>(null);
    const [aviso, setAviso] = useState<Aviso | null>(null);
    const tela = useRef<Tela>({}), leadDaTela = useRef<LeadDaPergunta | null>(null), veioDe = useRef<HTMLElement | null>(null);

    useEffect(() => {
        if (!aviso) return;
        const t = setTimeout(() => setAviso(null), aviso.desfazer ? 9000 : 6000);
        return () => clearTimeout(t);
    }, [aviso]);

    const uso = useAssistente({
        secao,
        onMudou: useCallback(() => tela.current.onMudou?.(), []),
        onFeito: useCallback((texto: string, desfazer?: () => void) => setAviso({ tipo: "certo", texto, desfazer: desfazer && (() => { setAviso(null); desfazer(); }) }), []),
    });
    const { setLead } = uso;

    const registrar = useCallback((t: Tela) => { tela.current = t; return () => { if (tela.current === t) tela.current = {}; }; }, []);
    /** Segue o lead da tela, a não ser que a pessoa tenha escolhido outro, ou nenhum. */
    const trocarLead = useCallback((novo: LeadDaPergunta | null) => {
        const antes = leadDaTela.current;
        leadDaTela.current = novo;
        setLead((l) => (mesmo(l, antes) ? novo : l));
    }, [setLead]);
    const abrir = useCallback((o: Abertura = {}) => {
        if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) veioDe.current = document.activeElement;
        if (o.lead !== undefined) setLead(o.lead);
        else if (leadDaTela.current) setLead(leadDaTela.current);
        setSugestao(o.sugestao ?? null);
        tela.current.onAbrir?.();
        setAberta(true);
    }, [setLead]);
    const fechar = useCallback((devolveFoco = true) => {
        setAberta(false);
        const e = veioDe.current;
        veioDe.current = null;
        if (!devolveFoco) return;
        // O botão da seção some com o painel aberto: ele volta no próximo desenho.
        requestAnimationFrame(() => (e?.isConnected ? e : document.querySelector<HTMLElement>("[data-abre-ia]"))?.focus({ preventScroll: true }));
    }, []);

    useEffect(() => {
        const tecla = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); abrir(); } };
        document.addEventListener("keydown", tecla);
        return () => document.removeEventListener("keydown", tecla);
    }, [abrir]);
    // O layout abre espaço pela variável `--ia-lado` (globals.css).
    useEffect(() => {
        document.documentElement.toggleAttribute("data-ia-aberta", aberta && larga);
        return () => document.documentElement.removeAttribute("data-ia-aberta");
    }, [aberta, larga]);

    async function abrirLead(id: string) {
        if (tela.current.onLead) return tela.current.onLead(id);
        const r = await telefoneDoLead(id).catch(() => ({ ok: false as const, error: "Não deu para abrir este lead. Confira a internet." }));
        if (!r.ok) return setAviso({ tipo: "erro", texto: r.error });
        if (!larga) setAberta(false);
        if (tela.current.onTelefone) tela.current.onTelefone(r.telefone);
        else router.push(`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(r.telefone)}`);
    }
    /** `false` = o navegador não deixou levar: o cartão copia o texto. */
    function levarRascunho(r: Rascunho): boolean {
        const ficou = tela.current.onRascunho?.(r) ?? false;
        if (!ficou) {
            if (!guardarRascunhoDaIa(r.telefone, r.texto)) return false;
            router.push(`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(r.telefone)}`);
        }
        if (!larga) setAberta(false);
        return true;
    }

    // A resposta chega aos pedaços: sem guardar o conjunto, cada pedaço redesenharia o quadro inteiro.
    const chave = [...uso.sugeridos].sort().join();
    const sugeridos = useMemo(() => (chave ? new Set(chave.split(",")) : VAZIO), [chave]);
    const valor = useMemo<Valor>(() => ({ aberta, secao, abrir, fechar, sugeridos, registrar, trocarLead }), [aberta, secao, abrir, fechar, sugeridos, registrar, trocarLead]);
    const painel = <PainelDoAssistente uso={uso} secao={secao} sugestao={sugestao} focar={!celular} onFechar={() => fechar()} onLead={(id) => void abrirLead(id)} onRascunho={levarRascunho} />;

    return (
        <Contexto.Provider value={valor}>
            {children}
            <div role="status" className="pointer-events-none fixed inset-x-4 top-4 z-[71] flex justify-center">
                {aviso && (
                    <div className="pointer-events-auto flex max-w-lg items-center gap-2.5 rounded-[24px] bg-[#171614] py-2 pl-4 pr-2 text-[13.5px] font-semibold text-white shadow-xl shadow-black/20 animate-in fade-in slide-in-from-top-3 motion-reduce:animate-none dark:bg-white dark:text-[#171614]">
                        {aviso.tipo === "certo" ? <CheckCircle2 className="h-[18px] w-[18px] shrink-0 text-[#7BD1A0] dark:text-[#2F7D55]" /> : <AlertCircle className="h-[18px] w-[18px] shrink-0 text-[#FF9A6E] dark:text-[#B3261E]" />}
                        <span className="min-w-0 py-1.5 pr-2">{aviso.texto}</span>
                        {aviso.desfazer && <button type="button" onClick={aviso.desfazer} className={cn("h-9 shrink-0 rounded-full bg-white px-4 text-[13px] font-bold text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#171614] dark:text-white dark:hover:bg-[#2E2B27] [@media(hover:none)]:h-10", FOCO)}>Desfazer</button>}
                    </div>
                )}
            </div>
            {larga && aberta && (
                <aside aria-label="Assistente" onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) fechar(); }} className="fixed inset-y-3.5 right-3.5 z-40 w-[396px] overflow-hidden rounded-[28px] animate-in slide-in-from-right-8 fade-in duration-300 motion-reduce:animate-none dark:ring-1 dark:ring-[#3d4a60]">{painel}</aside>
            )}
            <Sheet open={aberta && !larga} onOpenChange={(v) => { if (!v) fechar(); }}>
                <SheetContent side={celular ? "bottom" : "right"} showCloseButton={false} aria-describedby={undefined} onCloseAutoFocus={(e) => e.preventDefault()} className={cn("gap-0 overflow-hidden border-0 bg-[#171614] p-0 dark:bg-[#0c1220]", celular ? "h-[calc(100dvh-48px)] rounded-t-[26px]" : "w-[400px] max-w-[92vw] sm:max-w-[400px]")}>
                    <SheetTitle className="sr-only">Assistente</SheetTitle>
                    {painel}
                </SheetContent>
            </Sheet>
        </Contexto.Provider>
    );
}
