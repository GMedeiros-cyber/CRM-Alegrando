"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { MUDO } from "@/components/agenda/partes";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { FOCO } from "@/components/ui/janela";
import { andamento, faltam, mesDe, numeroDoDia } from "@/lib/agenda";
import { corDaFase, type EtapaDoQuadro } from "@/lib/quadro";
import { primeiroNome, type Passeio, type Pessoa, type Tarefa } from "@/lib/tarefas";

/** Peças de Tarefas. As de painel e cartão são as da Agenda. */
export type PessoaNaTela = Pessoa & { cor: string };
const CORES = ["#FFCDB3", "#BFE3CD", "#C9D6FA", "#F2DDA4", "#E5CCEE", "#C5E3EA"];
export const comCores = (pessoas: Pessoa[]): PessoaNaTela[] => pessoas.map((p, i) => ({ ...p, cor: CORES[i % CORES.length] }));
export const SEM_COR = "#DDD2C0";
export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** A cor da fase da escola no Kanban, a mesma que o passeio tem na Agenda. */
export function corDoPasseio(p: Passeio, etapas: EtapaDoQuadro[]): string {
    const a = andamento({ id: p.escola.leadId, telefone: p.escola.telefone, nome: p.escola.nome, email: null, etapaId: p.etapaId, saiu: null }, etapas);
    return a ? corDaFase(a.fase) : SEM_COR;
}
export function embaixoDe(t: Tarefa, passeio: Passeio | undefined, hoje: string): string {
    if (!t.escola) return t.observacao.split("\n")[0] || "Equipe";
    return passeio ? `${t.escola.nome}, ${passeio.titulo} ${faltam(passeio.dia, hoje)}` : [t.escola.nome, t.observacao.split("\n")[0]].filter(Boolean).join(", ");
}

export function Rosto({ pessoa, pequeno, className }: { pessoa: PessoaNaTela | null; pequeno?: boolean; className?: string }) {
    const tamanho = pequeno ? "size-[26px] text-[12px]" : "size-[30px] text-[12px]";
    if (!pessoa) return <span aria-hidden title="Sem ninguém" className={cn("grid shrink-0 place-items-center rounded-full font-bold ring-[1.5px] ring-inset ring-[#DDD2C0] dark:ring-[#3d4a60]", MUDO, tamanho, className)}>?</span>;
    return (
        <Avatar title={pessoa.nome} aria-hidden className={cn(tamanho, className)}>
            {pessoa.foto && <AvatarImage src={pessoa.foto} alt="" />}
            <AvatarFallback style={{ backgroundColor: pessoa.cor }} className="text-[12px] font-bold text-[#171614]">{pessoa.nome.trim().charAt(0).toLocaleUpperCase("pt-BR")}</AvatarFallback>
        </Avatar>
    );
}
/** Quem faz, para as listas. Mais de dois viram um número. */
export function Rostos({ quem, pessoas, pequeno, className }: { quem: string[]; pessoas: ReadonlyMap<string, PessoaNaTela>; pequeno?: boolean; className?: string }) {
    const sao = quem.flatMap((id) => pessoas.get(id) ?? []);
    return (
        <span className={cn("flex shrink-0", className)}>
            <span className="sr-only">{sao.length ? `Com ${sao.map((p) => p.nome).join(" e ")}` : "Sem ninguém"}</span>
            {sao.length ? sao.slice(0, 2).map((p, i) => <Rosto key={p.id} pessoa={p} pequeno={pequeno} className={cn(i > 0 && "-ml-2 ring-2 ring-white dark:ring-[#192131]")} />) : <Rosto pessoa={null} pequeno={pequeno} />}
            {sao.length > 2 && <span aria-hidden className="-ml-2 grid size-[26px] place-items-center rounded-full bg-[#EFE8DB] text-[12px] font-bold ring-2 ring-white dark:bg-[#2d3347] dark:ring-[#192131]">+{sao.length - 2}</span>}
        </span>
    );
}

/** O círculo de marcar. */
export function Bola({ feita, urgente, texto, onMarcar }: { feita: boolean; urgente?: boolean; texto: string; onMarcar: (e: React.MouseEvent<HTMLButtonElement>) => void }) {
    return (
        <button type="button" aria-pressed={feita} aria-label={`Marcar como feita: ${texto}`} title={feita ? "Voltar a fazer" : "Marcar como feita"} onClick={(e) => { e.stopPropagation(); onMarcar(e); }} className={cn("group/bola grid h-11 w-11 shrink-0 place-items-center rounded-full", FOCO)}>
            <span className={cn("grid h-[26px] w-[26px] place-items-center rounded-full transition-[background-color,box-shadow,transform,color] duration-300 ease-[cubic-bezier(.3,1.7,.4,1)] motion-safe:group-hover/bola:scale-110", feita ? "bg-[#FF6B2C] text-[#171614] motion-safe:animate-[tarefa-pula_.45s_both]" : urgente ? "text-transparent ring-[2.5px] ring-inset ring-[#FF6B2C]" : "text-transparent ring-2 ring-inset ring-[#C9BFAD] group-hover/bola:ring-[#FF6B2C] dark:ring-[#64748b]")}><Check aria-hidden className="h-4 w-4" strokeWidth={3} /></span>
        </button>
    );
}

export function DiaDoPasseio({ dia, cor, grande }: { dia: string; cor: string; grande?: boolean }) {
    return (
        <span aria-hidden style={{ backgroundColor: cor }} className={cn("flex shrink-0 flex-col items-center justify-center text-[#171614]", grande ? "h-12 w-12 rounded-[15px]" : "h-11 w-11 rounded-[14px]")}>
            <span className="font-titulo text-[18px] font-semibold leading-5 tabular-nums">{numeroDoDia(dia)}</span><span className="text-[12px] font-bold leading-[13px]">{mesDe(dia).slice(0, 3)}</span>
        </span>
    );
}

export const OPCAO = cn("flex min-h-10 cursor-pointer items-center gap-[7px] rounded-full px-3.5 text-[13.5px] font-bold transition-colors", FOCO);
export const opcao = (ligada: boolean) => cn(OPCAO, ligada ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "bg-[#EFE8DB] hover:bg-[#E6DDCD] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]");
/** O calendário do aparelho por cima de um botão. O campo cru mostraria mês/dia em navegador em inglês. */
export function EscolherDia({ valor, rotulo, className, children, onEscolher }: { valor: string | null; rotulo: string; className?: string; children?: React.ReactNode; onEscolher: (dia: string) => void }) {
    return (
        <span className={cn(OPCAO, "relative focus-within:ring-[3px] focus-within:ring-[#6D8BD9]", className)}>
            <CalendarDays aria-hidden className="-ml-1 h-4 w-4 shrink-0" />{children}
            <input type="date" aria-label={rotulo} value={valor ?? ""} onChange={(e) => { if (e.target.value) onEscolher(e.target.value); }} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* navegador sem este comando abre sozinho */ } }} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </span>
    );
}
export { primeiroNome };

const ESPERA_MS = 900;
/**
 * Campo que salva sozinho: um instante depois de parar de digitar, ao sair dele
 * e ao fechar o painel. Se o banco recusar, o texto da pessoa continua ali e a
 * próxima mudança tenta de novo.
 */
export function useCampoVivo(valor: string, salvar: (v: string) => Promise<boolean>, vale: (v: string) => boolean = () => true) {
    const [texto, setTexto] = useState<string | null>(null), pendente = useRef<string | null>(null), relogio = useRef<ReturnType<typeof setTimeout>>(undefined), atual = useRef({ valor, salvar, vale });
    useEffect(() => { atual.current = { valor, salvar, vale }; });
    const guardar = useRef(async () => {
        clearTimeout(relogio.current);
        const v = pendente.current;
        if (v === null) return;
        pendente.current = null;
        if (v !== atual.current.valor && atual.current.vale(v) && !(await atual.current.salvar(v))) { pendente.current ??= v; return; }
        if (pendente.current === null) setTexto(null);
    });
    useEffect(() => { const g = guardar.current; return () => void g(); }, []);
    return {
        value: texto ?? valor,
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setTexto(pendente.current = e.target.value); clearTimeout(relogio.current); relogio.current = setTimeout(() => void guardar.current(), ESPERA_MS); },
        onBlur: () => void guardar.current(),
    };
}
