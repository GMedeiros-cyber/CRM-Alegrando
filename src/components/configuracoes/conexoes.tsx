"use client";

import { useState } from "react";
import { Bot, CalendarDays, Folder, Mail, MessageSquare, RefreshCw, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { MUDO } from "@/components/agenda/partes";
import { CLARO, LARANJA } from "@/components/emails/partes";
import { BOTAO_ESCURO, Janela } from "@/components/ui/janela";
import { haQuanto, NOME_DA_CONEXAO, type Conexao, type IdDaConexao } from "@/lib/conexoes";

const CARA: Record<IdDaConexao, [typeof Mail, string]> = { whatsapp: [MessageSquare, "#9AD4B4"], emails: [Mail, "#FFCDB3"], agenda: [CalendarDays, "#8FA8EE"], drive: [Folder, "#E9C46A"], assistente: [Sparkles, "#FF6B2C"], jade: [Bot, "#E5CCEE"] };
const DIZ = { bem: "Funcionando", ruim: "Precisa de você", teste: "Modo de teste" } as const;
const PARA_QUE: Record<IdDaConexao, string> = { whatsapp: "Recebe e manda as mensagens", emails: "Manda e recebe pelo Gmail da Alegrando", agenda: "Guarda os passeios marcados", drive: "Escolhe arquivos para anexar", assistente: "A IA que ajuda a equipe", jade: "A IA que responde as escolas" };

export function Conexoes({ lista, agora, conferindo, onConferir }: { lista: Conexao[]; agora: Date; conferindo: boolean; onConferir: () => void }) {
    const [aberta, setAberta] = useState<Conexao | null>(null), ruins = lista.filter((c) => c.estado === "ruim").length;
    return (
        <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-[15px] font-semibold">{conferindo ? "Conferindo cada uma…" : ruins ? `${ruins === 1 ? "1 conexão precisa" : `${ruins} conexões precisam`} de você.` : "Está tudo ligado."}</p><button type="button" onClick={onConferir} disabled={conferindo} className={cn(CLARO, "min-h-10 px-4 text-[13.5px]")}><RefreshCw aria-hidden className={cn("h-4 w-4", conferindo && "motion-safe:animate-spin")} />Conferir de novo</button></div>
            <ul aria-label="Conexões" className="grid items-start gap-3 @min-[560px]:grid-cols-[repeat(auto-fill,minmax(270px,1fr))]">
                {lista.map((c, n) => {
                    const [Icone, cor] = CARA[c.id], ruim = c.estado === "ruim", anda = c.estado === "bem";
                    return (
                        <li key={c.id} style={{ animationDelay: `${n * 50}ms` }} className={cn("min-w-0 rounded-[26px] bg-white p-[18px] duration-300 animate-in fade-in slide-in-from-bottom-2 fill-mode-both motion-reduce:animate-none dark:bg-[#192131]", ruim && "ring-[2.5px] ring-inset ring-[#FF6B2C]")}>
                            <div className="mb-3.5 flex items-center justify-between gap-2">
                                <span aria-hidden style={{ backgroundColor: cor }} className="grid size-[50px] place-items-center rounded-[17px] text-[#171614]"><Icone className="h-[22px] w-[22px]" /></span>
                                <span className={cn("flex items-center gap-2 text-[13px] font-bold", ruim && "text-[#B23C0C] dark:text-[#FFB595]")}><i aria-hidden style={{ "--d": `${n * 0.3}s` } as React.CSSProperties} className={cn("relative size-[11px] rounded-full", ruim ? "bg-[#FF6B2C]" : anda ? "bg-[#2F9E68] motion-safe:after:absolute motion-safe:after:inset-0 motion-safe:after:animate-[conexao-onda_2.2s_infinite] motion-safe:after:rounded-full motion-safe:after:bg-[#2F9E68] motion-safe:after:[animation-delay:var(--d)]" : "bg-[#DDD2C0] dark:bg-[#56647f]")} />{DIZ[c.estado]}</span>
                            </div>
                            <h2 className="font-titulo text-[18px] font-semibold leading-6 tracking-[-0.015em]">{NOME_DA_CONEXAO[c.id]}</h2>
                            <p className={cn("text-[14px] leading-5", MUDO)}>{PARA_QUE[c.id]}</p>
                            <p className="mt-1.5 text-[14px] font-semibold leading-5 [overflow-wrap:anywhere]">{c.texto}{c.ultima && (c.estado === "bem" ? ` ${haQuanto(c.ultima, agora)}` : `. Última vez: ${haQuanto(c.ultima, agora)}`)}</p>
                            <svg aria-hidden viewBox="0 0 260 34" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={cn("mt-3.5 block h-[34px] w-full", anda ? "text-[#2F9E68]" : "text-[#DDD2C0] dark:text-[#3d4a60]")}><path d={anda ? "M0 18h62l9-13 12 25 9-17 6 5h48l9-13 12 25 9-17 6 5h78" : "M0 18h260"} className={anda ? "motion-safe:animate-[conexao-bate_3.2s_linear_infinite] motion-safe:[stroke-dasharray:420]" : "[stroke-dasharray:4_7]"} /></svg>
                            {ruim && <button type="button" onClick={() => setAberta(c)} aria-label={`Ver como resolver: ${NOME_DA_CONEXAO[c.id]}`} className={cn(LARANJA, "mt-3 min-h-[42px]")}>Ver como resolver</button>}
                        </li>
                    );
                })}
            </ul>
            {aberta && (
                <Janela titulo={NOME_DA_CONEXAO[aberta.id]} texto={`${aberta.texto}.`} onFechar={() => setAberta(null)} rodape={<button type="button" onClick={() => { setAberta(null); onConferir(); }} className={cn(BOTAO_ESCURO, "flex-1")}>Já resolvi, conferir de novo</button>}>
                    <ol className="grid gap-2">{aberta.resolver?.map((p, i) => <li key={i} className="flex gap-3 rounded-[18px] bg-white px-3.5 py-3 text-[14px] font-medium leading-[21px] dark:bg-[#1e2536]"><span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-[#FFE7DB] text-[13px] font-bold text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595]">{i + 1}</span>{p}</li>)}</ol>
                </Janela>
            )}
        </>
    );
}
