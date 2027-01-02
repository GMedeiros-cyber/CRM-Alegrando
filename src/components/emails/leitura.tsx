"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, Check, ClipboardCheck, Mail, MessageSquare, Paperclip, Send, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { MUDO, REDONDO } from "@/components/agenda/partes";
import { quandoFoi } from "@/components/assistente/partes";
import { FOCO } from "@/components/ui/janela";
import { rascunharEmail, resumirEmail, type DadosDaCaixa } from "@/lib/actions/correio";
import { faltam } from "@/lib/agenda";
import { CANAL_ATIVO } from "@/lib/canal";
import { separarCitacao } from "@/lib/email/format";
import { quandoSai, type Conversa } from "@/lib/email/correio";
import { corDaFase, type EtapaDoQuadro } from "@/lib/quadro";
import type { EmailAttachment, EmailThreadMessage } from "@/lib/types/email";
import { AttachmentTray } from "./attachment-tray";
import { DrivePickerButton } from "./drive-picker-button";
import { CartoesDeLink } from "./link-cards";
import { aviao, CLARO, LARANJA, Sigla, useEscrita } from "./partes";
import { guardarResposta, respostaDe } from "./respostas";
import { TextoComLinks } from "./texto-com-links";
import { useEmailAttachments } from "./use-email-attachments";

const CHIP = cn("flex min-h-9 shrink-0 items-center gap-2 rounded-full bg-[#EFE8DB] px-[13px] text-[13px] font-bold transition-colors hover:bg-[#E6DDCD] dark:bg-[#1e2536] dark:hover:bg-[#2d3347] [@media(hover:none)]:min-h-10", FOCO);

export function Leitura({ c, saindo, etapas, passeio, hoje, agora, onVoltar, onResponder, onResumo, onTarefa, onPerguntar, onDeNovo, onParar, onOutro, onErro }: {
    c: Conversa; /** Resposta no tempo do Desfazer. */ saindo: EmailThreadMessage | undefined; etapas: EtapaDoQuadro[]; passeio: DadosDaCaixa["passeios"][number] | undefined; hoje: string; agora: Date;
    onVoltar: () => void; onResponder: (texto: string, anexos: EmailAttachment[]) => void; onResumo: (resumo: string) => void; onTarefa: () => void; onPerguntar: () => void; onDeNovo: (email: string | null) => Promise<boolean>; onParar: () => void; /** E-mail novo para a mesma escola. */ onOutro: () => void; onErro: (t: string) => void;
}) {
    const mensagens = saindo ? [...c.mensagens, saindo] : c.mensagens, etapa = etapas.find((e) => e.id === c.etapaId), responde = c.grupo === "responder" && !saindo;
    const [abertas, setAbertas] = useState<ReadonlySet<string>>(new Set()), rolo = useRef<HTMLDivElement>(null), escreverRef = useRef<(() => void) | null>(null);
    const ultima = mensagens.at(-1)?.id;
    // A última mensagem inteira à vista, com o começo dela no alto quando não couber.
    useLayoutEffect(() => { const r = rolo.current, m = r?.querySelector<HTMLElement>("[data-ultima]"); if (r && m) r.scrollTop = Math.min(r.scrollHeight, m.offsetTop - r.offsetTop - 64); }, [ultima]);
    return (
        <section aria-label={`E-mail: ${c.assunto}`} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[28px] bg-white duration-300 animate-in fade-in slide-in-from-right-2 motion-reduce:animate-none max-[899px]:rounded-[24px] dark:bg-[#192131]">
            <header className="flex items-start gap-3 px-3.5 pb-2.5 pt-3.5 min-[900px]:px-[22px] min-[900px]:pb-3.5 min-[900px]:pt-5">
                <button type="button" onClick={onVoltar} aria-label="Voltar para a lista" className={cn(REDONDO, "min-[900px]:hidden")}><ArrowLeft className="h-[18px] w-[18px]" /></button>
                <div className="min-w-0 flex-1">
                    <h2 className="break-words font-titulo text-[19px] font-semibold leading-[25px] tracking-[-0.025em] min-[900px]:text-[23px] min-[900px]:leading-[29px]">{c.assunto}</h2>
                    <p className={cn("break-words text-[14px] leading-5", MUDO)}>{c.pessoa && c.pessoa !== c.nome && <><b className="font-bold text-[#171614] dark:text-white">{c.pessoa}</b>, </>}{c.nome}</p>
                </div>
                <button type="button" data-abre-ia onClick={onPerguntar} aria-label="Perguntar ao assistente sobre este e-mail" title="Perguntar ao assistente" className={REDONDO}><Sparkles className="h-[18px] w-[18px]" /></button>
            </header>
            {c.telefone && (
                <div data-corre className="flex shrink-0 gap-1.5 overflow-x-auto px-3.5 pb-2.5 pt-0.5 [scrollbar-width:none] min-[900px]:flex-wrap min-[900px]:px-[22px] min-[900px]:pb-3">
                    {etapa && <Link href={`/kanban?fase=${etapa.fase}`} title="Abrir no Kanban" className={CHIP}><i aria-hidden style={{ backgroundColor: corDaFase(etapa.fase) }} className="size-2.5 rounded-full" />{etapa.nome.charAt(0) + etapa.nome.slice(1).toLocaleLowerCase("pt-BR")}</Link>}
                    {passeio && <Link href="/agenda" title="Abrir a agenda" className={CHIP}><CalendarDays aria-hidden className="h-4 w-4" />{passeio.titulo} {faltam(passeio.dia, hoje)}</Link>}
                    <Link href={`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(c.telefone)}`} className={CHIP}><MessageSquare aria-hidden className="h-4 w-4" />WhatsApp</Link>
                    <button type="button" onClick={onTarefa} className={CHIP}><ClipboardCheck aria-hidden className="h-4 w-4" />Criar tarefa</button>
                </div>
            )}
            <div ref={rolo} className="mb-2 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-3 pt-0.5 [scrollbar-width:thin] min-[900px]:px-[22px]">
                {mensagens.map((m, i) => { const fim = i === mensagens.length - 1; return <Mensagem key={m.id} m={m} c={c} fim={fim} inteira={fim || abertas.has(m.id)} nasce={m === saindo} agora={agora} onAbrir={() => setAbertas((s) => new Set(s).add(m.id))} />; })}
                {responde && c.respostaId && <Resumo key={c.respostaId} respostaId={c.respostaId} resumo={c.resumo} onResumo={onResumo} onEscrever={() => escreverRef.current?.()} onTarefa={c.telefone ? onTarefa : null} />}
                {c.grupo === "voltou" && <NaoChegou key={c.ultimoEnvio} c={c} onDeNovo={onDeNovo} />}
            </div>
            {c.grupo === "programado" ? (
                <div className="mx-2.5 mb-2.5 flex min-h-[58px] items-center gap-3 rounded-[24px] bg-[#EFE8DB] py-1.5 pl-5 pr-2 min-[900px]:mx-3.5 min-[900px]:mb-3.5 dark:bg-[#1e2536]"><b className="min-w-0 flex-1 text-[14px]">Sai {quandoSai(c.programadoPara!, agora)}</b><button type="button" onClick={onParar} className={cn(CLARO, "bg-white dark:bg-[#2d3347] dark:hover:bg-[#3d4a60]")}>Não enviar</button></div>
            ) : c.respostaId && !saindo ? <Responder key={c.id} c={c} passeio={passeio && `${passeio.titulo}, ${faltam(passeio.dia, hoje)}`} onEnviar={onResponder} comecarRef={escreverRef} onErro={onErro} />
                : c.grupo === "escola" && !saindo && <p className={cn("mx-[22px] mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] font-semibold", MUDO)}><span>Quando a escola responder, dá para continuar por aqui.</span>{c.leadId && <button type="button" onClick={onOutro} className={cn("min-h-10 rounded-[10px] font-bold text-[#B23C0C] underline underline-offset-[3px] dark:text-[#FFB595]", FOCO)}>Escrever outro e-mail</button>}</p>}
        </section>
    );
}

const Nosso = () => <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-[#171614] text-[#FF6B2C] dark:bg-[#0c1220]"><Mail className="h-4 w-4" /></span>;
const SAIU: Partial<Record<NonNullable<EmailThreadMessage["status"]>, string>> = { pending: "Saindo", sent: "Enviado", canceled: "Parado, não saiu", failed: "Não saiu" };

function Mensagem({ m, c, fim, inteira, nasce, agora, onAbrir }: { m: EmailThreadMessage; c: Conversa; fim: boolean; inteira: boolean; nasce: boolean; agora: Date; onAbrir: () => void }) {
    const nossa = m.direcao === "enviado", nome = nossa ? "Alegrando" : m.devolucao ? "Aviso de entrega" : m.autor, [citou, setCitou] = useState(false), texto = m.devolucao ? "O provedor de e-mail avisou que não entregou a mensagem." : (m.bodyText ?? "");
    const citacao = m.devolucao ? (m.bodyText ?? "") : m.bodyTextFull && m.bodyTextFull.length > texto.length + 20 ? separarCitacao(m.bodyTextFull).citacao : "";
    if (!inteira) return (
        <button type="button" onClick={onAbrir} aria-label={`Abrir a mensagem de ${nome}, ${quandoFoi(m.at, agora)}`} className={cn("flex w-full shrink-0 items-center gap-[11px] rounded-[20px] py-[7px] pl-2 pr-3.5 text-left text-[14px] ring-[1.5px] ring-inset ring-[#E6DDCD] transition-colors hover:bg-[#F6F1E7] dark:ring-[#2d3347] dark:hover:bg-[#1e2536]", FOCO)}>
            {nossa ? <Nosso /> : <Sigla nome={m.devolucao ? "!" : c.nome} pequena />}<span className={cn("min-w-0 flex-1 truncate", MUDO)}><b className="text-[#171614] dark:text-white">{nome}</b> {texto.replace(/\s+/g, " ")}</span><small className={cn("block shrink-0 text-[13px] font-semibold first-letter:uppercase", MUDO)}>{quandoFoi(m.at, agora)}</small>
        </button>
    );
    return (
        <article data-ultima={fim || undefined} className={cn("shrink-0 rounded-[20px] px-4 py-3.5", nossa ? "bg-[#EFE8DB] dark:bg-[#1e2536]" : "ring-[1.5px] ring-inset ring-[#E6DDCD] dark:ring-[#2d3347]", nasce && "motion-safe:animate-[tarefa-cai_.55s_both_cubic-bezier(.2,1.25,.4,1)]")}>
            <div className="mb-2.5 flex items-center gap-[11px]">
                {nossa ? <Nosso /> : <Sigla nome={m.devolucao ? "!" : c.nome} pequena />}
                <span className="min-w-0 flex-1"><b className="block truncate text-[14px]">{nome}</b><small className={cn("block truncate text-[13px] leading-[18px]", MUDO)}>{nossa ? `para ${c.email}` : m.automatica ? "Resposta automática" : m.autor.includes("@") ? "" : c.email}</small></span>
                <span className={cn("block shrink-0 text-[13px] font-semibold first-letter:uppercase", MUDO)}>{m.status === "scheduled" ? quandoSai(m.at, agora) : quandoFoi(m.at, agora)}</span>
            </div>
            {texto ? <TextoComLinks texto={texto} className="max-w-[66ch] text-[15px] leading-[23px]" /> : <p className={cn("text-[14px]", MUDO)}>{m.attachments.length ? "Só com anexo." : "Sem texto."}</p>}
            {citacao && (citou ? <TextoComLinks texto={citacao} className={cn("mt-3 max-w-[66ch] border-l-2 border-[#DDD2C0] pl-3 text-[13.5px] leading-5 dark:border-[#3d4a60]", MUDO)} /> : <button type="button" onClick={() => setCitou(true)} className={cn("mt-2 min-h-9 rounded-[10px] text-[13px] font-bold underline underline-offset-[3px]", MUDO, FOCO)}>{m.devolucao ? "Ver o aviso" : "Ver a mensagem anterior"}</button>)}
            <div className="empty:hidden mt-3"><CartoesDeLink links={m.links} /></div>
            {m.attachments.length > 0 && <div className="mt-3"><AttachmentTray attachments={m.attachments} uploading={[]} onRemove={() => {}} somenteLeitura /></div>}
            {(m.attachmentsPending > 0 && !m.attachmentsPendingExpired) && <p className={cn("mt-2 text-[13px] font-semibold", MUDO)}>Carregando {m.attachmentsPending === 1 ? "1 anexo" : `${m.attachmentsPending} anexos`}…</p>}
            {(m.attachmentsMissing > 0 || m.attachmentsPendingExpired) && <p className="mt-2 text-[13px] font-semibold text-[#B23C0C] dark:text-[#FFB595]">Um anexo não veio. Abra este e-mail no Gmail para vê-lo.</p>}
            {nossa && fim && m.status && SAIU[m.status] && <p className={cn("mt-2.5 flex items-center gap-1.5 text-[13px] font-bold", m.status === "failed" ? "text-[#B23C0C] dark:text-[#FFB595]" : MUDO)}>{m.status === "sent" && <Check aria-hidden className="h-4 w-4 text-[#2F7D55] dark:text-[#7BD1A0]" strokeWidth={3} />}{SAIU[m.status]}</p>}
        </article>
    );
}

const FAIXA = "flex shrink-0 items-start gap-3 rounded-[20px] bg-[#FFE7DB] px-[15px] py-[13px] dark:bg-[#4d3024]";
const NA_FAIXA = "min-h-10 whitespace-nowrap px-[15px] text-[13.5px]", BRANCO = cn(CLARO, NA_FAIXA, "bg-white/70 hover:bg-white dark:bg-white/10 dark:hover:bg-white/20");
/** O que a escola quer, lido uma vez pela IA. */
function Resumo({ respostaId, resumo, onResumo, onEscrever, onTarefa }: { respostaId: string; resumo: string | null; onResumo: (r: string) => void; onEscrever: () => void; onTarefa: (() => void) | null }) {
    const [erro, setErro] = useState<string | null>(null), [vez, setVez] = useState(0), falar = useRef(onResumo), tem = resumo !== null;
    useEffect(() => { falar.current = onResumo; });
    useEffect(() => {
        if (tem) return;
        let vale = true;
        // Passou correndo pela conversa? Não gasta uma leitura.
        const t = setTimeout(() => void resumirEmail(respostaId).catch(() => null).then((r) => { if (!vale) return; if (r?.ok) falar.current(r.resumo); else setErro(r?.error ?? "Não deu para ler agora."); }), 700);
        return () => { vale = false; clearTimeout(t); };
    }, [respostaId, tem, vez]);
    return (
        <div className={FAIXA}>
            <Sparkles aria-hidden className={cn("mt-px h-5 w-5 shrink-0 text-[#D9480F] dark:text-[#FF9A6E]", !tem && !erro && "motion-safe:animate-pulse")} />
            <div className="min-w-0 flex-1" aria-live="polite">
                {tem ? <p className="text-[14px] font-semibold leading-[21px]">{resumo}</p> : erro ? <p className="text-[14px] font-semibold leading-[21px]">{erro} <button type="button" onClick={() => { setErro(null); setVez((v) => v + 1); }} className={cn("min-h-9 rounded-[10px] font-bold underline underline-offset-[3px]", FOCO)}>Tentar de novo</button></p> : <p role="status" aria-label="Lendo o e-mail" className="space-y-2 py-1"><span className="block h-2.5 w-[86%] rounded-full bg-[#D9480F]/20 motion-safe:animate-pulse" /><span className="block h-2.5 w-[58%] rounded-full bg-[#D9480F]/20 motion-safe:animate-pulse" /></p>}
                <div className="mt-2.5 flex flex-wrap gap-2 max-sm:-ml-8"><button type="button" onClick={onEscrever} className={cn(LARANJA, NA_FAIXA, "max-sm:flex-1")}>Escrever a resposta</button>{onTarefa && <button type="button" onClick={onTarefa} className={cn(BRANCO, "max-sm:flex-1")}>Virar tarefa</button>}</div>
            </div>
        </div>
    );
}
/** O endereço não recebeu: manda para outro e já corrige a ficha. */
function NaoChegou({ c, onDeNovo }: { c: Conversa; onDeNovo: (email: string | null) => Promise<boolean> }) {
    const [email, setEmail] = useState(""), [outro, setOutro] = useState(!c.sugestao && !c.erro), [indo, setIndo] = useState(false);
    async function ir(para: string | null) { setIndo(true); if (!(await onDeNovo(para))) setIndo(false); }
    return (
        <div className={FAIXA}>
            <Sparkles aria-hidden className="mt-px h-5 w-5 shrink-0 text-[#D9480F] dark:text-[#FF9A6E]" />
            <div className="min-w-0 flex-1">
                <p className="break-words text-[14px] font-semibold leading-[21px]">{c.erro ? `Este e-mail não saiu: ${c.erro}.` : `Este e-mail não chegou. O endereço ${c.email} não recebeu.`}{c.sugestao && <> Achei outro {c.sugestao.de}: <b>{c.sugestao.email}</b>.</>}</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                    {c.sugestao && <button type="button" disabled={indo} onClick={() => void ir(c.sugestao!.email)} className={cn(LARANJA, NA_FAIXA, "max-sm:flex-1")}>Trocar e mandar de novo</button>}
                    {c.erro && <button type="button" disabled={indo} onClick={() => void ir(null)} className={cn(c.sugestao ? BRANCO : cn(LARANJA, NA_FAIXA), "max-sm:flex-1")}>Tentar de novo</button>}
                    {!outro && <button type="button" onClick={() => setOutro(true)} className={cn(BRANCO, "max-sm:flex-1")}>Outro endereço</button>}
                </div>
                {outro && <form onSubmit={(e) => { e.preventDefault(); if (email.trim()) void ir(email); }} className="mt-2.5 flex flex-wrap gap-2"><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Endereço certo" placeholder="Endereço certo" className={cn("min-h-10 min-w-0 flex-1 basis-[200px] rounded-full bg-white px-4 text-[14px] font-semibold placeholder:font-medium placeholder:text-[#676057] dark:bg-white/10 dark:placeholder:text-[#d8c4ba] [@media(hover:none)]:text-[16px]", FOCO)} /><button disabled={indo || !email.trim()} className={cn(LARANJA, NA_FAIXA)}>Mandar de novo</button></form>}
            </div>
        </div>
    );
}

function Responder({ c, passeio, onEnviar, comecarRef, onErro }: { c: Conversa; passeio: string | undefined; onEnviar: (texto: string, anexos: EmailAttachment[]) => void; comecarRef: React.RefObject<(() => void) | null>; onErro: (t: string) => void }) {
    const [texto, setTexto] = useState(() => respostaDe(c.id)?.texto ?? ""), [pensando, setPensando] = useState(false), campo = useRef<HTMLTextAreaElement>(null), arquivo = useRef<HTMLInputElement>(null), botao = useRef<HTMLButtonElement>(null);
    const anexos = useEmailAttachments(onErro), { attachments, adicionar } = anexos, { escrever, parar } = useEscrita(), vivo = useRef(true), enviado = useRef(false);
    // Trocar de conversa desmonta o campo: o que foi escrito e anexado volta com ela.
    useEffect(() => { for (const a of respostaDe(c.id)?.anexos ?? []) adicionar(a); /* só ao abrir */ }, []); // eslint-disable-line react-hooks/exhaustive-deps
    const atual = useRef({ texto, attachments });
    useEffect(() => { atual.current = { texto, attachments }; });
    useEffect(() => { vivo.current = true; return () => { vivo.current = false; if (!enviado.current) guardarResposta(c.id, { texto: atual.current.texto, anexos: atual.current.attachments }); }; }, [c.id]);

    async function comIa() {
        if (pensando) return;
        setPensando(true);
        const pedido = texto.trim(), r = await rascunharEmail(c.respostaId!, pedido || null, passeio ?? null).catch(() => ({ ok: false as const, error: "O assistente não respondeu. Confira a internet." }));
        if (!vivo.current) return;
        setPensando(false);
        if (!r.ok) return onErro(r.error);
        escrever(r.texto, (ate, fim) => { setTexto(ate); const t = campo.current; if (t) { t.scrollTop = t.scrollHeight; if (fim) t.focus(); } });
    }
    useEffect(() => { comecarRef.current = () => void comIa(); });
    function enviar() {
        if (!texto.trim() || anexos.uploading || pensando) return;
        parar();
        aviao(botao.current);
        enviado.current = true;
        guardarResposta(c.id, null);
        onEnviar(texto.trim(), attachments);
    }
    return (
        <form onSubmit={(e) => { e.preventDefault(); enviar(); }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void anexos.handleFiles(e.dataTransfer.files); }} className="mx-2.5 mb-2.5 shrink-0 rounded-[24px] bg-[#EFE8DB] p-1.5 transition-shadow focus-within:ring-[2.5px] focus-within:ring-[#FF6B2C] min-[900px]:mx-3.5 min-[900px]:mb-3.5 dark:bg-[#1e2536]">
            <textarea ref={campo} value={texto} rows={1} disabled={pensando} onChange={(e) => { parar(); setTexto(e.target.value); }} onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); void anexos.handleFiles(e.clipboardData.files); } }} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar(); } }} aria-label={`Responder para ${c.pessoa ?? c.nome}`} placeholder={pensando ? "Lendo a conversa e escrevendo…" : `Responder para ${c.pessoa?.split(" ")[0] ?? c.nome}`} className="block max-h-[min(230px,32dvh)] min-h-11 w-full resize-none bg-transparent px-3.5 pb-1.5 pt-[11px] text-[15px] leading-[22px] outline-none [field-sizing:content] placeholder:text-[#676057] dark:placeholder:text-[#a3b0c4] [@media(hover:none)]:text-[16px]" />
            {(attachments.length > 0 || anexos.uploadingItems.length > 0) && <div className="px-2 pb-2"><AttachmentTray attachments={attachments} uploading={anexos.uploadingItems} onRemove={anexos.remover} /></div>}
            <div className="flex items-center gap-0.5">
                <input ref={arquivo} type="file" multiple hidden onChange={(e) => { void anexos.handleFiles(e.target.files); e.target.value = ""; }} />
                <button type="button" onClick={() => arquivo.current?.click()} aria-label="Anexar arquivo" title="Anexar" className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]", FOCO)}><Paperclip className="h-[18px] w-[18px]" /></button>
                <DrivePickerButton onAttach={adicionar} onError={onErro} className="h-10 w-10 rounded-full hover:bg-[#E6DDCD] max-[359px]:hidden dark:hover:bg-[#2d3347]" />
                <button type="button" onClick={() => void comIa()} disabled={pensando} title={texto.trim() ? "Escrever seguindo o que você anotou" : "Escrever a resposta"} className={cn("flex h-10 items-center gap-2 rounded-full px-3 text-[13.5px] font-bold transition-colors hover:bg-[#E6DDCD] disabled:opacity-60 dark:hover:bg-[#2d3347]", FOCO)}><Sparkles aria-hidden className={cn("h-[18px] w-[18px] text-[#E8541A]", pensando && "motion-safe:animate-spin")} /><span>Escrever<span className="max-sm:hidden"> para mim</span></span></button>
                <button ref={botao} type="submit" disabled={!texto.trim() || anexos.uploading || pensando} className={cn(LARANJA, "ml-auto min-h-[42px] px-4")}>Enviar<Send aria-hidden className="h-4 w-4" /></button>
            </div>
        </form>
    );
}
