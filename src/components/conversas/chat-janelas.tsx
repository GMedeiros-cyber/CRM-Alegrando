"use client";

import { useState } from "react";
import { ExternalLink, Download } from "lucide-react";
import { cn } from "@/lib/utils";
import { urlDeDownload } from "@/lib/email/attachments";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const FOCO = "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]";
const BOTAO = cn("flex min-h-11 w-full items-center justify-center rounded-full px-4 text-[14px] font-bold transition-colors", FOCO);
const NEUTRO = "text-[#171614] hover:bg-[#F6F1E7] dark:text-[#cbd5e1] dark:hover:bg-[#2d3347]";
const JANELA = "max-w-[calc(100%-2rem)] gap-0 rounded-[28px] border-[#E6DDCD] bg-white p-6 sm:max-w-[380px] dark:border-[#3d4a60] dark:bg-[#1e2536]";
const TITULO = "font-titulo text-[19px] font-semibold text-[#171614] dark:text-white";
const TEXTO = "mt-1.5 text-[13.5px] leading-5 text-[#676057] dark:text-[#94a3b8]";

export type DuracaoFixada = 1 | 2 | 3;
const PRAZOS: { valor: DuracaoFixada; rotulo: string }[] = [
    { valor: 1, rotulo: "24 horas" },
    { valor: 2, rotulo: "7 dias" },
    { valor: 3, rotulo: "30 dias" },
];

export function JanelaFixar({ aberta, onFixar, onFechar }: { aberta: boolean; onFixar: (d: DuracaoFixada) => void; onFechar: () => void }) {
    const [prazo, setPrazo] = useState<DuracaoFixada>(2);
    return (
        <Dialog open={aberta} onOpenChange={(v) => { if (!v) onFechar(); }}>
            <DialogContent showCloseButton={false} className={JANELA}>
                <DialogTitle className={TITULO}>Fixar mensagem</DialogTitle>
                <DialogDescription className={TEXTO}>Ela fica no topo da conversa, aqui e no WhatsApp do cliente.</DialogDescription>
                <div role="radiogroup" aria-label="Por quanto tempo" className="mt-5 grid grid-cols-3 gap-1.5">
                    {PRAZOS.map((p) => (
                        <button
                            key={p.valor}
                            type="button"
                            role="radio"
                            aria-checked={prazo === p.valor}
                            onClick={() => setPrazo(p.valor)}
                            className={cn("h-11 rounded-2xl text-[13px] font-bold transition-colors", FOCO, prazo === p.valor
                                ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]"
                                : "bg-[#F6F1E7] text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#2d3347] dark:text-[#cbd5e1]")}
                        >
                            {p.rotulo}
                        </button>
                    ))}
                </div>
                <button type="button" onClick={() => onFixar(prazo)} className={cn(BOTAO, "mt-5 bg-[#FF6B2C] text-[#171614] hover:bg-[#FF8350]")}>Fixar</button>
                <button type="button" onClick={onFechar} className={cn(BOTAO, NEUTRO, "mt-1")}>Cancelar</button>
            </DialogContent>
        </Dialog>
    );
}

export function JanelaApagar({ aberta, podeParaTodos, onApagar, onFechar }: {
    aberta: boolean;
    /** Falso quando a mensagem não tem o id do WhatsApp: lá ela não sai. */
    podeParaTodos: boolean;
    onApagar: (paraTodos: boolean) => void;
    onFechar: () => void;
}) {
    return (
        <Dialog open={aberta} onOpenChange={(v) => { if (!v) onFechar(); }}>
            <DialogContent showCloseButton={false} className={JANELA}>
                <DialogTitle className={TITULO}>Apagar mensagem</DialogTitle>
                <DialogDescription className={TEXTO}>
                    {podeParaTodos
                        ? "Para todos, ela sai também do WhatsApp do cliente. Só do CRM, o cliente continua vendo e ela some daqui para toda a equipe."
                        : "Esta mensagem não tem o registro do WhatsApp, então só dá para tirar do CRM. O cliente continua vendo."}
                </DialogDescription>
                <div className="mt-5 flex flex-col gap-1.5">
                    {podeParaTodos && (
                        <button type="button" onClick={() => onApagar(true)} className={cn(BOTAO, "bg-[#B3261E] text-white hover:bg-[#8F1D17]")}>Apagar para todos</button>
                    )}
                    <button type="button" onClick={() => onApagar(false)} className={cn(BOTAO, "bg-[#F6F1E7] text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#2d3347] dark:text-[#cbd5e1]")}>Apagar só do CRM</button>
                    <button type="button" onClick={onFechar} className={cn(BOTAO, NEUTRO, "mt-2")}>Cancelar</button>
                </div>
            </DialogContent>
        </Dialog>
    );
}

/** PDF sem sair da conversa. No celular o navegador não mostra PDF embutido, então lá abre direto. */
export function JanelaPdf({ pdf, onFechar }: { pdf: { url: string; nome: string } | null; onFechar: () => void }) {
    const acao = cn("flex h-10 items-center gap-1.5 rounded-full bg-[#F6F1E7] px-4 text-[13px] font-bold text-[#171614] hover:bg-[#EFE8DB] dark:bg-[#2d3347] dark:text-[#cbd5e1]", FOCO);
    return (
        <Dialog open={pdf !== null} onOpenChange={(v) => { if (!v) onFechar(); }}>
            <DialogContent className="flex h-[90dvh] flex-col gap-3 rounded-[28px] border-[#E6DDCD] bg-white p-4 sm:max-w-4xl dark:border-[#3d4a60] dark:bg-[#1e2536]">
                {pdf && (
                    <>
                        <div className="flex items-center gap-2 pr-8">
                            <DialogTitle className="min-w-0 flex-1 truncate font-titulo text-[16px] font-semibold leading-6 text-[#171614] dark:text-white">{pdf.nome}</DialogTitle>
                            {/^https?:/i.test(pdf.url) && <a href={urlDeDownload(pdf.url, pdf.nome)} className={acao}><Download className="h-4 w-4" />Baixar</a>}
                            <a href={pdf.url} target="_blank" rel="noopener noreferrer" className={acao}><ExternalLink className="h-4 w-4" />Nova aba</a>
                        </div>
                        <iframe src={pdf.url} title={pdf.nome} className="min-h-0 w-full flex-1 rounded-2xl border border-[#E6DDCD] bg-white dark:border-[#3d4a60]" />
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
