"use client";

import { useState } from "react";
import { CalendarDays, Check, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import type { TaskItem } from "@/lib/ficha";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { rotuloDoPrazo, situacaoDoPrazo } from "@/lib/quadro";
import { Bloco, BOTAO_FORTE, CAMPO_FICHA, ICONE, TEXTO_MUDO } from "./partes";

/** Dia da tarefa. O calendário é o do aparelho, que abre certo no celular. */
function Dia({ valor, onMudar, rotulo }: { valor: string | null; onMudar: (v: string | null) => void; rotulo: string }) {
    const hoje = diaEmSaoPaulo(new Date()), s = situacaoDoPrazo(valor, hoje);
    return (
        <span className={cn("relative inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] font-bold focus-within:ring-[3px] focus-within:ring-[#6D8BD9] [@media(hover:none)]:h-10",
            s === "atrasada" ? "bg-[#FBE3E0] text-[#A3231A] dark:bg-[#4d2a2c] dark:text-[#FFB4AC]" : s === "hoje" ? "bg-[#FFE7DB] text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595]" : "bg-[#EFE8DB] text-[#171614] dark:bg-[#2d3347] dark:text-white")}>
            <CalendarDays aria-hidden className="h-3.5 w-3.5" />{valor && <span aria-hidden>{rotuloDoPrazo(valor, hoje)}</span>}
            <input
                type="date"
                aria-label={rotulo}
                title={rotulo}
                value={valor ?? ""}
                onChange={(e) => onMudar(e.target.value || null)}
                onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* navegador antigo: abre pelo toque */ } }}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
        </span>
    );
}

export function AbaTarefas({ tarefas, onCriar, onMarcar, onPrazo, onApagar }: {
    tarefas: TaskItem[];
    /** Devolve `false` se não gravou: o texto volta para o campo. */
    onCriar: (texto: string, prazo: string | null) => Promise<boolean>;
    onMarcar: (id: string) => void;
    onPrazo: (id: string, prazo: string | null) => void;
    onApagar: (id: string) => void;
}) {
    const [nova, setNova] = useState("");
    const [prazo, setPrazo] = useState<string | null>(null);
    const feitas = tarefas.filter((t) => t.done).length;

    async function criar(e: React.FormEvent) {
        e.preventDefault();
        const texto = nova.trim();
        if (!texto) return;
        setNova("");
        setPrazo(null);
        if (!(await onCriar(texto, prazo))) { setNova((atual) => atual || texto); setPrazo((p) => p ?? prazo); }
    }

    return (
        <Bloco titulo="Tarefas" acao={tarefas.length > 0 && <span className={TEXTO_MUDO}>{feitas === tarefas.length ? "Tudo feito" : `${feitas} de ${tarefas.length}`}</span>}>
            {tarefas.length > 0 && (
                <div className="mb-1 mt-2 h-1.5 overflow-hidden rounded-full bg-[#EFE8DB] dark:bg-[#2d3347]" aria-hidden>
                    <div className="h-full rounded-full bg-[#FF6B2C] transition-[width] duration-300" style={{ width: `${(feitas / tarefas.length) * 100}%` }} />
                </div>
            )}
            {/* Pendentes primeiro; `sort` é estável, então cada metade mantém a ordem. */}
            <ul>
                {[...tarefas].sort((a, b) => Number(a.done) - Number(b.done)).map((t) => (
                    <li key={t.id} className="flex items-center gap-1">
                        <button
                            type="button"
                            role="checkbox"
                            aria-checked={t.done}
                            // Ainda sem id do banco: marcar agora se perderia.
                            disabled={t.id.startsWith("temp-")}
                            onClick={() => onMarcar(t.id)}
                            className={cn("flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-[10px] text-left", FOCO)}
                        >
                            <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-[7px] border-2 transition-colors", t.done ? "border-[#FF6B2C] bg-[#FF6B2C] text-[#171614]" : "border-[#C9BFAD] dark:border-[#64748b]")}>
                                {t.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                            </span>
                            <span className={cn("min-w-0 break-words py-1 text-[13.5px] leading-[18px]", t.done ? "text-[#676057] line-through dark:text-[#94a3b8]" : "font-semibold text-[#171614] dark:text-white")}>{t.text}</span>
                        </button>
                        {!t.done && !t.id.startsWith("temp-") && <Dia valor={t.prazo} onMudar={(v) => onPrazo(t.id, v)} rotulo={`Dia da tarefa ${t.text}`} />}
                        <button type="button" onClick={() => onApagar(t.id)} disabled={t.id.startsWith("temp-")} aria-label={`Apagar a tarefa ${t.text}`} title="Apagar" className={ICONE}><X className="h-4 w-4" /></button>
                    </li>
                ))}
            </ul>
            {tarefas.length === 0 && <p className={cn(TEXTO_MUDO, "mt-1")}>O que falta fazer para este cliente? Anote aqui e ninguém esquece.</p>}
            <form onSubmit={criar} className="mt-2 flex items-center gap-1.5">
                <input value={nova} onChange={(e) => setNova(e.target.value)} maxLength={300} aria-label="Nova tarefa" placeholder="Adicionar tarefa" className={cn(CAMPO_FICHA, "h-10 min-w-0 flex-1")} />
                <Dia valor={prazo} onMudar={setPrazo} rotulo="Dia para fazer" />
                <button type="submit" disabled={!nova.trim()} aria-label="Criar a tarefa" className={cn(BOTAO_FORTE, "h-10 w-10 px-0 [@media(hover:none)]:h-10")}><Plus className="h-4 w-4" /></button>
            </form>
        </Bloco>
    );
}
