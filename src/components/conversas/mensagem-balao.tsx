"use client";

import { memo } from "react";
import { AlertTriangle, Ban, FileText, Image as ImageIcon, MapPin, Mic, Pin, User, Video } from "lucide-react";
import { cn } from "@/lib/utils";
import { acharTermo, APAGADA, pedacos, textoDaCitacao } from "@/lib/texto-mensagem";
import type { LeadMessage } from "@/lib/actions/leads";
import { AudioPlayer } from "./audio-player";
import { MensagemMenu, type AcoesDaMensagem } from "./mensagem-menu";

/** Todas as reações feitas pelo painel são deste "usuário". */
export const EU = "crm-user";

const FOCO = "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]";
const FICHA = "flex max-w-full items-center gap-3 text-left text-[13.5px] font-semibold";
const ICONE = "flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-white text-[#171614] dark:bg-[#0f1829] dark:text-white";

// Cor estável por participante de grupo, legível sobre o balão nos dois temas.
const CORES = ["#9A3412", "#1D4ED8", "#0F766E", "#7E22CE", "#A21C4F", "#4D7C0F"];
function corDe(nome: string): string {
    let h = 0;
    for (let i = 0; i < nome.length; i++) h = (h * 31 + nome.charCodeAt(i)) | 0;
    return CORES[Math.abs(h) % CORES.length];
}

function separar(content: string): { url: string; legenda: string } {
    const i = content.indexOf("|||");
    return i === -1 ? { url: content, legenda: "" } : { url: content.slice(0, i), legenda: content.slice(i + 3) };
}
/** `blob:` é o balão de envio, que toca o arquivo local até o upload terminar. */
const temArquivo = (url: string) => /^(https?|blob):/.test(url);

/** Nome para salvar: a legenda é o que a pessoa reconhece; o fim da URL tem a extensão. */
function nomeDaMidia(url: string, legenda: string, padrao: string): string {
    if (legenda.trim()) return legenda.trim();
    try {
        const fim = new URL(url).pathname.split("/").pop();
        if (fim) return decodeURIComponent(fim);
    } catch { /* URL torta: cai no padrão */ }
    return padrao;
}

function Texto({ children, busca }: { children: string; busca: string }) {
    const classe = "whitespace-pre-wrap text-[14px] leading-[21px] [overflow-wrap:anywhere] [@media(hover:none)]:text-[15px] [@media(hover:none)]:leading-[22px]";
    const achados = busca ? acharTermo(children, busca) : [];
    if (achados.length > 0) {
        const nos: React.ReactNode[] = [];
        let fim = 0;
        for (const [a, b] of achados) {
            nos.push(children.slice(fim, a), <mark key={a} className="rounded-[4px] bg-[#FFD84D] px-0.5 text-[#171614]">{children.slice(a, b)}</mark>);
            fim = b;
        }
        nos.push(children.slice(fim));
        return <p className={classe}>{nos}</p>;
    }
    return (
        <p className={classe}>
            {pedacos(children).map((p, i) => {
                if (p.tipo === "link") return <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className={cn("font-semibold underline decoration-[#FF6B2C] decoration-2 underline-offset-2", FOCO)}>{p.valor}</a>;
                if (p.tipo === "negrito") return <strong key={i} className="font-bold">{p.valor}</strong>;
                if (p.tipo === "italico") return <em key={i}>{p.valor}</em>;
                if (p.tipo === "riscado") return <s key={i}>{p.valor}</s>;
                return p.valor;
            })}
        </p>
    );
}

function SemArquivo({ icone: Icone, children }: { icone: typeof Mic; children: string }) {
    return <span className={FICHA}><Icone className="h-4 w-4 shrink-0" />{children}</span>;
}

interface ConteudoProps {
    m: LeadMessage;
    busca: string;
    onImagem: (p: { url: string; name: string }) => void;
    onPdf: (p: { url: string; nome: string }) => void;
}

function Conteudo({ m, busca, onImagem, onPdf }: ConteudoProps) {
    const texto = m.content ?? "";
    if (texto === APAGADA) {
        return <span className="flex items-center gap-1.5 text-[13.5px] italic text-[#676057] dark:text-[#94a3b8]"><Ban className="h-3.5 w-3.5 shrink-0" />Mensagem apagada</span>;
    }
    const { url, legenda } = separar(texto);

    switch (m.mediaType) {
        case "audio":
            return temArquivo(url.trim())
                ? <AudioPlayer src={url.trim()} initialDuration={m.audioSeconds} />
                : <SemArquivo icone={Mic}>Áudio recebido</SemArquivo>;
        case "image":
            if (!temArquivo(url)) return <SemArquivo icone={ImageIcon}>Imagem recebida</SemArquivo>;
            // Largura em `cqw` (a do painel do chat): com `%` o balão se media pelo
            // tamanho original da foto e sobrava vazio ao lado dela.
            return (
                <div className="-mx-1.5 -mt-1">
                    {/* Abre por cima, como no e-mail: nova aba tirava a pessoa da
                        conversa e não oferecia "Baixar". */}
                    <button type="button" onClick={() => onImagem({ url, name: nomeDaMidia(url, legenda, "imagem") })} aria-label={`Ampliar ${legenda || "imagem"}`} className={cn("block max-w-full overflow-hidden rounded-[16px]", FOCO)}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt={legenda || "Imagem"} loading="lazy" className="max-h-[320px] min-h-[80px] w-auto max-w-[min(280px,calc(82cqw-46px))] cursor-zoom-in object-cover transition-opacity hover:opacity-90" />
                    </button>
                    {legenda && <div className="mt-2 px-1.5"><Texto busca={busca}>{legenda}</Texto></div>}
                </div>
            );
        case "video":
            if (!temArquivo(url)) return <SemArquivo icone={Video}>Vídeo recebido</SemArquivo>;
            return (
                <div className="-mx-1.5 -mt-1">
                    <video controls preload="metadata" src={url} className="max-h-[360px] w-[min(320px,calc(82cqw-46px))] rounded-[16px]" />
                    {legenda && <div className="mt-2 px-1.5"><Texto busca={busca}>{legenda}</Texto></div>}
                </div>
            );
        case "sticker":
            if (!temArquivo(url)) return <SemArquivo icone={ImageIcon}>Figurinha</SemArquivo>;
            // eslint-disable-next-line @next/next/no-img-element
            return <img src={url} alt="Figurinha" width={120} height={120} className="h-[120px] w-[120px] object-contain" />;
        case "location":
            return (
                <a href={`https://maps.google.com/?q=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer" className={cn(FICHA, "rounded-[12px]", FOCO)}>
                    <span className={ICONE}><MapPin className="h-[18px] w-[18px]" /></span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">{legenda || "Ver localização"}</span>
                </a>
            );
        case "contact":
            return <span className={FICHA}><span className={ICONE}><User className="h-[18px] w-[18px]" /></span><span className="min-w-0 [overflow-wrap:anywhere]">{texto || "Contato"}</span></span>;
        case "document": {
            if (!temArquivo(url)) return <SemArquivo icone={FileText}>Documento</SemArquivo>;
            const bruto = legenda || url.split("/").pop()?.split("?")[0] || "Documento";
            let nome = bruto;
            try { nome = decodeURIComponent(bruto); } catch { /* % solto no nome */ }
            const ext = /\.([a-z0-9]{2,5})$/i.exec(nome)?.[1] ?? /\.([a-z0-9]{2,5})(?:$|\?)/i.exec(url)?.[1] ?? "";
            const pdf = ext.toLowerCase() === "pdf";
            return (
                <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                        // Ctrl, Shift e o botão do meio continuam abrindo aba.
                        if (!pdf || e.ctrlKey || e.metaKey || e.shiftKey || !window.matchMedia("(min-width: 768px) and (hover: hover)").matches) return;
                        e.preventDefault();
                        onPdf({ url, nome });
                    }}
                    className={cn(FICHA, "rounded-[12px]", FOCO)}
                >
                    <span className={ICONE}><FileText className="h-[18px] w-[18px]" /></span>
                    <span className="min-w-0">
                        <span className="line-clamp-2 text-[13.5px] font-bold leading-[18px] [overflow-wrap:anywhere]">{nome}</span>
                        <span className="text-[12px] font-medium text-[#676057] dark:text-[#94a3b8]">{ext ? `${ext.toUpperCase()}, ` : ""}{pdf ? "ver" : "abrir"}</span>
                    </span>
                </a>
            );
        }
    }
    // Payload da Z-API que vazou como texto.
    if (texto.startsWith("{") && texto.includes("connectedPhone")) return <SemArquivo icone={FileText}>Mídia enviada pelo WhatsApp</SemArquivo>;
    return <Texto busca={busca}>{texto}</Texto>;
}

export interface BalaoProps extends Omit<ConteudoProps, "m"> {
    mensagem: LeadMessage;
    /** Primeira do bloco da mesma pessoa: mostra o nome, quando há. */
    abre: boolean;
    /** Última do bloco: mostra a hora. */
    fecha: boolean;
    grupo: boolean;
    atual: boolean;
    acoes: AcoesDaMensagem;
    onReenviar: (m: LeadMessage) => void;
    onDescartar: (m: LeadMessage) => void;
}

function BalaoInner({ mensagem: m, abre, fecha, grupo, atual, acoes, busca, onImagem, onPdf, onReenviar, onDescartar }: BalaoProps) {
    const doCliente = m.senderType === "cliente" || m.senderType === "lead";
    const daJade = m.senderType === "ia";
    const apagada = m.content === APAGADA;
    const enviando = m.id.startsWith("optimistic-") && m._optimistic !== false && !m._failed;
    const provisoria = m.id.startsWith("optimistic-");
    const autor = doCliente ? (grupo ? m.senderName || "Participante" : null) : daJade ? "Jade" : null;
    const reacoes = Object.entries(m.reactions ?? {}).filter(([, quem]) => quem.length > 0);
    const hora = m.createdAt ? new Date(m.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
    const mostraHora = fecha || !!m.editedAt || !!m.pinned || enviando;

    return (
        <div data-msg={m.id} className={cn("group/msg flex flex-col", doCliente ? "items-start" : "items-end", abre ? "mt-3" : "mt-1")}>
            <div className={cn("flex w-full gap-1", doCliente ? "justify-start" : "flex-row-reverse")}>
                <div
                    className={cn(
                        "relative min-w-0 max-w-[min(440px,82%)] rounded-[18px] px-[13px] py-[10px] text-[#171614] transition-shadow duration-300 dark:text-white",
                        doCliente
                            ? "bg-[#F6F1E7] dark:bg-[#2d3347]"
                            : daJade ? "bg-[#E3E9F9] dark:bg-[#2b3a63]" : "bg-[#FFE7DB] dark:bg-[#5a3322]",
                        fecha && (doCliente ? "rounded-bl-[5px]" : "rounded-br-[5px]"),
                        m._failed && "ring-2 ring-[#B3261E]/60",
                        atual && "ring-[3px] ring-[#FFD84D]",
                        provisoria && "animate-in fade-in slide-in-from-bottom-2 duration-200",
                    )}
                >
                    {autor && abre && (
                        <p className={cn("mb-0.5 text-[12px] font-bold", daJade ? "text-[#3B56A6] dark:text-[#AFC2F5]" : "dark:!text-[#FFD2BC]")} style={daJade ? undefined : { color: corDe(autor) }}>{autor}</p>
                    )}
                    {m.replyTo && (
                        <div className="mb-1.5 border-l-[3px] border-[#FF6B2C] py-0.5 pl-2.5">
                            <p className="text-[12px] font-bold">{m.replyTo.senderName || "Mensagem"}</p>
                            <p className="line-clamp-2 text-[12.5px] leading-[17px] text-[#676057] [overflow-wrap:anywhere] dark:text-[#C9C1B3]">{textoDaCitacao(m.replyTo.content)}</p>
                        </div>
                    )}
                    <Conteudo m={m} busca={busca} onImagem={onImagem} onPdf={onPdf} />
                </div>
                {!provisoria && !apagada && <MensagemMenu mensagem={m} daEquipe={!doCliente} acoes={acoes} />}
            </div>

            {reacoes.length > 0 && (
                <div className={cn("-mt-1 flex flex-wrap gap-1 px-2", doCliente ? "justify-start" : "justify-end")}>
                    {reacoes.map(([emoji, quem]) => {
                        const minha = quem.includes(EU);
                        return (
                            <button
                                key={emoji}
                                type="button"
                                aria-pressed={minha}
                                onClick={() => acoes.reagir(m, minha ? "" : emoji)}
                                title={minha ? "Tirar minha reação" : "Reagir igual"}
                                className={cn("relative flex h-7 items-center gap-1 rounded-full border-2 border-white px-2 text-[14px] transition-colors before:absolute before:-inset-1.5 dark:border-[#1e2536]", FOCO, minha ? "bg-[#FFD2BC] dark:bg-[#7a4630]" : "bg-[#EFE8DB] hover:bg-[#E6DDCD] dark:bg-[#3d4a60]")}
                            >
                                {emoji}
                                {quem.length > 1 && <span className="text-[11.5px] font-bold">{quem.length}</span>}
                            </button>
                        );
                    })}
                </div>
            )}

            {m._failed ? (
                <div className="mt-1 flex flex-wrap items-center justify-end gap-x-1 text-[12px] font-semibold text-[#B3261E] dark:text-[#FF9A8F]">
                    <span className="flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />Não foi enviada.</span>
                    <button type="button" onClick={() => onReenviar(m)} className={cn("h-8 rounded-full px-2 underline underline-offset-2", FOCO)}>Tentar de novo</button>
                    <button type="button" onClick={() => onDescartar(m)} className={cn("h-8 rounded-full px-2 text-[#676057] underline underline-offset-2 dark:text-[#94a3b8]", FOCO)}>Descartar</button>
                </div>
            ) : mostraHora && (
                <p className="mt-1 flex items-center gap-1 px-0.5 text-[11.5px] text-[#676057] dark:text-[#94a3b8]">
                    {m.pinned && !apagada && <Pin className="h-3 w-3" aria-label="Fixada" />}
                    <span title={m.editedAt ? `Editada em ${new Date(m.editedAt).toLocaleString("pt-BR")}` : undefined}>
                        {enviando ? (m._progresso !== undefined ? `Subindo, ${Math.round(m._progresso * 100)}%` : "Enviando") : hora}{m.editedAt && !apagada && ", editada"}
                    </span>
                </p>
            )}
        </div>
    );
}

export const Balao = memo(BalaoInner);
