"use client";

import { useRef, useState } from "react";
import { Bot, Paperclip, Pencil, Reply, SendHorizontal, Smile, X, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DriveDestino } from "@/lib/actions/emails";
import type { EmailAttachment } from "@/lib/types/email";
import { PergunteAqui } from "@/components/assistente/pergunte";
import { DO_LEAD } from "@/components/assistente/sugestoes";
import { DrivePickerButton } from "@/components/emails/drive-picker-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AudioRecorder } from "./audio-recorder";
import { EMOJI_CATEGORIES } from "./emoji-picker-input";
import { RespostasRapidasMenu, type RespostasRapidasMenuState } from "./respostas-rapidas-menu";

/** Teto da action de envio. Passar disso falharia em todo "tentar de novo". */
const MAXIMO = 5000;
const FOCO = "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]";
/** O mesmo alvo para emoji, clipe, Drive, respostas e microfone. */
const ICONE = cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-[#171614] transition-colors hover:bg-[#E6DDCD] data-[state=open]:bg-[#E6DDCD] disabled:cursor-not-allowed disabled:opacity-35 @max-[350px]/chat:w-[34px] dark:text-[#cbd5e1] dark:hover:bg-[#2d3347] dark:data-[state=open]:bg-[#2d3347]", FOCO);

const semHover = () => window.matchMedia("(hover: none)").matches;

export interface ChatCompositorProps {
    texto: string;
    onTexto: (t: string) => void;
    /** Ref-callback do pai, que mede a altura e guarda o elemento. */
    registrar: (el: HTMLTextAreaElement | null) => void;
    jade: boolean;
    onAssumir: () => void;
    /** Nome e trecho da mensagem respondida. */
    resposta: { nome: string; trecho: string } | null;
    onCancelarResposta: () => void;
    /** Texto original de quem está sendo editada. */
    editando: string | null;
    onCancelarEdicao: () => void;
    temAnexos: boolean;
    temAudio: boolean;
    onEnviar: () => void;
    onArquivos: (arquivos: File[]) => void;
    onColar: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
    destinoDrive: DriveDestino;
    onDrive: (a: EmailAttachment & { path: string }) => void;
    menu: RespostasRapidasMenuState;
    onGerenciarRespostas: () => void;
    onGravado: (arquivo: File, url: string) => void;
    onGravando: (gravando: boolean) => void;
    onErro: (texto: string) => void;
    /** Bandeja de anexos e áudio à espera, desenhados acima da caixa. */
    children?: React.ReactNode;
}

export function ChatCompositor(p: ChatCompositorProps) {
    const caixa = useRef<HTMLTextAreaElement | null>(null);
    const arquivo = useRef<HTMLInputElement>(null);
    const [emoji, setEmoji] = useState(false);
    const [gravando, setGravando] = useState(false);

    /** Entra onde o cursor está, e não no fim do texto. */
    function inserir(s: string) {
        const el = caixa.current;
        const a = el?.selectionStart ?? p.texto.length;
        const b = el?.selectionEnd ?? a;
        p.onTexto(p.texto.slice(0, a) + s + p.texto.slice(b));
        requestAnimationFrame(() => caixa.current?.setSelectionRange(a + s.length, a + s.length));
    }

    if (p.jade) {
        return (
            <div className="mx-3 mb-3 flex shrink-0 flex-wrap items-center gap-3 rounded-[20px] bg-[#E3E9F9] p-3 pl-4 dark:bg-[#2b3a63]">
                <Bot className="h-5 w-5 shrink-0 text-[#3B56A6] dark:text-[#AFC2F5]" />
                <p className="min-w-[150px] flex-1 text-[13.5px] font-semibold leading-5 text-[#171614] dark:text-white">A Jade está respondendo esta conversa.</p>
                <button type="button" onClick={p.onAssumir} className={cn("h-10 rounded-full bg-[#171614] px-4 text-[13px] font-bold text-white hover:bg-[#2E2B27] dark:bg-white dark:text-[#171614]", FOCO)}>Assumir conversa</button>
            </div>
        );
    }

    const demais = p.texto.length > MAXIMO;
    // Variável de resposta pronta que ficou sem valor: nunca deve chegar ao cliente.
    const sobrou = /\{(nome|atendente)\}/.exec(p.texto)?.[0];
    const podeEnviar = !demais && !(sobrou && !p.temAnexos) && (p.temAnexos || p.texto.trim().length > 0);
    const faixa = p.editando !== null
        ? { icone: Pencil, titulo: "Editando mensagem", trecho: p.editando, fechar: p.onCancelarEdicao, rotulo: "Cancelar edição" }
        : p.resposta
          ? { icone: Reply, titulo: `Respondendo a ${p.resposta.nome}`, trecho: p.resposta.trecho, fechar: p.onCancelarResposta, rotulo: "Cancelar resposta" }
          : null;

    function aoTeclar(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        // Acento morto e IME: com a composição aberta a tecla é do teclado. Sem
        // isto, digitar "não" no ABNT2 podia enviar no meio da palavra. O 229
        // cobre o Safari, que nem sempre marca `isComposing`.
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (p.menu.onKeyDown(e)) return;
        if (e.key === "Escape" && faixa) { e.preventDefault(); faixa.fechar(); return; }
        if (e.key !== "Enter" || e.shiftKey) return;
        // No celular não há Shift+Enter: lá o Enter quebra a linha, como no WhatsApp.
        if (semHover()) return;
        if (e.altKey) {
            // Alt+Enter não quebra sozinho. `execCommand` mantém o Ctrl+Z.
            e.preventDefault();
            if (!document.execCommand("insertText", false, "\n")) inserir("\n");
            return;
        }
        if (e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        if (podeEnviar) p.onEnviar();
    }

    return (
        <div
            className="relative mx-3 mb-3 shrink-0"
            onBlur={(e) => { if (p.menu.aberto && !e.currentTarget.contains(e.relatedTarget)) p.menu.fechar(); }}
        >
            <RespostasRapidasMenu menu={p.menu} onGerenciar={p.onGerenciarRespostas} />
            {p.children}
            <div className="rounded-[20px] bg-[#F6F1E7] p-1.5 transition-shadow focus-within:ring-2 focus-within:ring-[#E6DDCD] dark:bg-[#0f1829] dark:focus-within:ring-[#3d4a60]">
                {faixa && !gravando && (
                    <div className="mb-1 flex items-center gap-2.5 rounded-[14px] bg-white py-1.5 pl-3 pr-1 animate-in fade-in slide-in-from-bottom-1 dark:bg-[#1e2536]">
                        <faixa.icone className="h-4 w-4 shrink-0 text-[#B23C0C] dark:text-[#FF9A6E]" />
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-[12px] font-bold text-[#171614] dark:text-white">{faixa.titulo}</p>
                            <p className="truncate text-[12.5px] text-[#676057] dark:text-[#94a3b8]">{faixa.trecho}</p>
                        </div>
                        <button type="button" onClick={faixa.fechar} aria-label={faixa.rotulo} title={`${faixa.rotulo} (Esc)`} className={ICONE}><X className="h-4 w-4" /></button>
                    </div>
                )}

                {!gravando && (
                    <textarea
                        ref={(el) => { caixa.current = el; p.registrar(el); }}
                        rows={1}
                        value={p.texto}
                        onChange={(e) => p.onTexto(e.target.value)}
                        onPaste={p.onColar}
                        onKeyDown={aoTeclar}
                        disabled={p.temAnexos}
                        aria-label="Mensagem"
                        placeholder={p.temAnexos ? "A legenda vai em cada arquivo" : p.editando !== null ? "Escreva o novo texto" : "Escreva ou digite / para respostas"}
                        // 16px no toque: abaixo disso o iPhone dá zoom ao focar.
                        className="block min-h-10 w-full resize-none overflow-y-auto bg-transparent px-2.5 py-2 text-[14px] leading-6 text-[#171614] outline-none [scrollbar-width:none] placeholder:text-[#676057] disabled:cursor-not-allowed dark:text-white dark:placeholder:text-[#94a3b8] [&::-webkit-scrollbar]:hidden [@media(hover:none)]:text-[16px]"
                    />
                )}

                {sobrou && !gravando && !p.temAnexos && (
                    <p role="alert" className="mx-1 mb-1 rounded-[12px] bg-[#FFE7DB] px-3 py-2 text-[12.5px] font-semibold text-[#8A2E08] dark:bg-[#5a3322] dark:text-[#FFD2BC]">Troque {sobrou} pelo nome certo antes de enviar.</p>
                )}
                <div className="flex items-center">
                    {!gravando && (
                        <>
                            <Popover open={emoji} onOpenChange={setEmoji}>
                                <PopoverTrigger className={ICONE} aria-label="Emoji" title="Emoji"><Smile className="h-[19px] w-[19px]" /></PopoverTrigger>
                                <PopoverContent
                                    align="start"
                                    side="top"
                                    sideOffset={10}
                                    collisionPadding={12}
                                    onCloseAutoFocus={(e) => { e.preventDefault(); if (!semHover()) caixa.current?.focus(); }}
                                    className="max-h-[min(320px,var(--radix-popover-content-available-height))] w-[336px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-[22px] border-[#E6DDCD] bg-white p-3 dark:border-[#3d4a60] dark:bg-[#1e2536]"
                                >
                                    {EMOJI_CATEGORIES.map((c) => (
                                        <div key={c.label} className="mb-2 last:mb-0">
                                            <p className="mb-1 px-1 text-[12px] font-semibold text-[#676057] dark:text-[#94a3b8]">{c.label}</p>
                                            <div className="grid grid-cols-[repeat(auto-fill,minmax(38px,1fr))]">
                                                {c.emojis.map((e) => (
                                                    <button key={e} type="button" onClick={() => inserir(e)} className={cn("flex h-[38px] items-center justify-center rounded-xl text-[21px] hover:bg-[#F6F1E7] dark:hover:bg-[#2d3347]", FOCO)}>{e}</button>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </PopoverContent>
                            </Popover>

                            <input
                                ref={arquivo}
                                type="file"
                                multiple
                                accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx"
                                className="hidden"
                                onChange={(e) => { p.onArquivos(Array.from(e.target.files ?? [])); e.target.value = ""; }}
                            />
                            <button type="button" onClick={() => arquivo.current?.click()} disabled={p.editando !== null} aria-label="Anexar arquivo" title="Anexar arquivo (ou cole com Ctrl+V)" className={ICONE}><Paperclip className="h-[18px] w-[18px]" /></button>
                            {p.editando === null && <DrivePickerButton className={ICONE} destino={p.destinoDrive} onError={p.onErro} onAttach={p.onDrive} />}
                            <button
                                type="button"
                                // mousedown: o clique viria depois de a caixa perder o foco, que fecha o menu.
                                onMouseDown={(e) => { e.preventDefault(); caixa.current?.focus(); p.menu.alternar(); }}
                                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); caixa.current?.focus(); p.menu.alternar(); } }}
                                disabled={p.temAnexos}
                                aria-label="Respostas rápidas"
                                aria-expanded={p.menu.aberto}
                                title="Respostas rápidas (/)"
                                className={ICONE}
                            >
                                <Zap className="h-[18px] w-[18px]" />
                            </button>
                            <span className="flex min-w-0 flex-1 justify-end px-1 md:justify-center"><PergunteAqui lista={DO_LEAD} baixa className="w-[250px] min-w-10 shrink" /></span>
                            {p.texto.length > MAXIMO - 500 && <span className={cn("mr-1 text-[12px] font-semibold tabular-nums", demais ? "text-[#B3261E] dark:text-[#FF9A8F]" : "text-[#676057] dark:text-[#94a3b8]")}>{p.texto.length} de {MAXIMO}</span>}
                        </>
                    )}
                    <AudioRecorder
                        className={ICONE}
                        disabled={p.temAudio || p.temAnexos || p.editando !== null}
                        onRecorded={p.onGravado}
                        onRecordingChange={(v) => { setGravando(v); p.onGravando(v); }}
                        onError={p.onErro}
                    />
                    {!gravando && (
                        <button
                            type="button"
                            onClick={p.onEnviar}
                            disabled={!podeEnviar}
                            aria-label={p.editando !== null ? "Salvar edição" : "Enviar"}
                            className={cn("ml-1 flex h-10 shrink-0 items-center gap-2 rounded-[14px] bg-[#FF6B2C] px-4 text-[13px] font-bold text-[#171614] transition-colors hover:bg-[#FF8350] disabled:bg-[#E6DDCD] disabled:text-[#676057] @max-[350px]/chat:px-3 dark:disabled:bg-[#2d3347] dark:disabled:text-[#94a3b8]", FOCO)}
                        >
                            <span className="@max-[350px]/chat:hidden">{p.editando !== null ? "Salvar" : "Enviar"}</span>
                            <SendHorizontal className="h-4 w-4" />
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
