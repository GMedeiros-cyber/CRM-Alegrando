"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Bold, Check, ImagePlus, Loader2, Monitor, Paperclip, Plus, Search, Send, Smartphone, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARTAO, MUDO, REDONDO } from "@/components/agenda/partes";
import { FOCO, Janela } from "@/components/ui/janela";
import { EscolherDia } from "@/components/tarefas/partes";
import { escreverComIa, type Modelo, type NovoEnvio as Pedido } from "@/lib/actions/correio";
import { createEmailAttachmentUploadUrl } from "@/lib/actions/emails";
import { AOS_POUCOS, emSaoPaulo, horarios, MAXIMO_POR_DIA, proximaManha, PUBLICOS, quandoSai } from "@/lib/email/correio";
import { comNome, enderecoDaImagem, faltaNoEmail, ILUSTRACOES, linkValido, montarEmail, NOME, temNome, type Bloco, type Conteudo } from "@/lib/email/montar";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { reduzirFoto } from "@/lib/imagem";
import { semAcento, somarDias } from "@/lib/quadro";
import { AttachmentTray } from "./attachment-tray";
import { DrivePickerButton } from "./drive-picker-button";
import { CAMPO_E, CLARO, LARANJA, Papel, pilula, plural, Sigla, useContagem, useEscrita } from "./partes";
import { alcanceDe, EM_BRANCO, rotuloDo, SEM_NINGUEM, type Alcance, type Pessoa, type Rascunho } from "./rascunho";
import type { Contatos } from "./use-emails";
import { useEmailAttachments } from "./use-email-attachments";

const BLOCO = cn(CARTAO, "mb-3 max-sm:p-4"), H2 = "mb-3 font-titulo text-[19px] font-semibold leading-[25px] tracking-[-0.02em]", ROTULO = "mb-1.5 ml-[3px] mt-3.5 block text-[13px] font-bold";
const FINO = cn("flex min-h-9 max-w-full items-center gap-1.5 rounded-full px-[13px] text-left text-[13px] font-bold transition-colors [@media(hover:none)]:min-h-10", FOCO), CHEIO = cn(FINO, "bg-[#EFE8DB] hover:bg-[#E6DDCD] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]"), OCO = cn(FINO, "font-semibold ring-[1.5px] ring-inset ring-[#DDD2C0] hover:bg-[#EFE8DB] dark:ring-[#3d4a60] dark:hover:bg-[#1e2536]");
const ELO = cn("min-h-8 rounded-[8px] font-bold text-[#B23C0C] underline underline-offset-[3px] dark:text-[#FFB595]", FOCO);
const HORAS = Array.from({ length: 27 }, (_, i) => `${String(7 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

export function NovoEnvio({ r, onMudar, contatos, erroContatos, modelos, agora, enviando, onContatos, onAchados, onEnviar, onTestar, onSalvarModelo, onErro, onZerar }: {
    r: Rascunho; onMudar: (f: (r: Rascunho) => Rascunho) => void; contatos: Contatos | null; erroContatos: string | undefined; modelos: Modelo[]; agora: Date; enviando: boolean; onContatos: () => void; onAchados: () => void;
    onEnviar: (p: Pedido, papel: Element | null) => void; onTestar: (c: Conteudo, nome: string | null, simples: boolean) => Promise<void>; onSalvarModelo: (id: string | null, nome: string, c: Conteudo) => Promise<Modelo | null>; onErro: (t: string) => void; onZerar: () => void;
}) {
    const c = r.conteudo, mudar = (m: Partial<Rascunho>) => onMudar((x) => ({ ...x, ...m })), mudarTexto = (m: Partial<Conteudo>) => onMudar((x) => ({ ...x, conteudo: { ...x.conteudo, ...m } }));
    const alcance = useMemo<Alcance>(() => (contatos ? alcanceDe(r, contatos.contatos, contatos.etiquetas) : { pessoas: [], sem: [], sairam: 0, errados: [], jaNoCrm: 0 }), [r, contatos]), n = alcance.pessoas.length;
    const [vez, setVez] = useState(0), [celular, setCelular] = useState(false), [escrevendo, setEscrevendo] = useState(false), [nasce, setNasce] = useState(false), [testando, setTestando] = useState(false);
    const papel = useRef<HTMLDivElement>(null), { escrever, parar } = useEscrita(), anexos = useEmailAttachments(onErro), { attachments, adicionar } = anexos;
    useEffect(() => { for (const a of r.anexos) adicionar(a); /* só ao abrir */ }, []); // eslint-disable-line react-hooks/exhaustive-deps
    const guardar = useRef(onMudar);
    useEffect(() => { guardar.current = onMudar; });
    useEffect(() => { guardar.current((x) => (x.anexos === attachments ? x : { ...x, anexos: attachments })); }, [attachments]);

    const pessoa: Pessoa | undefined = alcance.pessoas[n ? vez % n : 0], nome = pessoa ? pessoa.nome : n ? null : "Colégio Exemplo", uma = n === 1, simples = uma && !c.bloco;
    const html = useMemo(() => `<div${nasce ? ' class="nasce"' : ""}>${montarEmail(c, { nome, base: "", sair: uma ? null : "#", simples, marcar: true })}</div>`, [c, nome, uma, simples, nasce]);
    const quando = r.quando === "agora" ? null : r.quando === "manha" ? proximaManha(agora) : r.dia ? emSaoPaulo(r.dia, r.hora) : undefined, porDia = r.aosPoucos ? AOS_POUCOS : MAXIMO_POR_DIA, fim = quando === undefined || n <= porDia ? null : horarios(n, quando, porDia).at(-1)!;
    const falta = !contatos ? "Carregando os contatos…" : !n ? "Escolha quem vai receber." : (faltaNoEmail(c) ?? (quando === undefined ? "Escolha o dia." : quando && quando <= agora ? "Este horário já passou." : anexos.uploading ? "Os anexos ainda estão subindo." : null));

    /** O texto aparece sendo escrito, no campo e no papel ao mesmo tempo. */
    function digitar(novo: Conteudo, resto: Partial<Rascunho>) {
        setEscrevendo(true);
        setNasce(false);
        const junto = `${novo.assunto}\u0001${novo.texto}`;
        escrever(junto, (ate, acabou) => {
            const [assunto, texto = ""] = ate.split("\u0001");
            onMudar((x) => ({ ...x, ...resto, conteudo: acabou ? novo : { assunto, texto, fim: "", bloco: null } }));
            if (acabou) { setEscrevendo(false); setNasce(true); }
        });
    }
    function mexer(m: Partial<Conteudo>) { if (escrevendo) { parar(); setEscrevendo(false); } setNasce(false); mudarTexto(m); }
    function mandar() {
        if (falta || enviando || quando === undefined) return;
        onEnviar({
            conteudo: c, anexos: attachments, leads: alcance.pessoas.flatMap((p) => p.leadId ?? []), avulsos: alcance.pessoas.filter((p) => !p.leadId).map((p) => ({ email: p.email, nome: p.nome })), quando: quando?.toISOString() ?? null, porDia: n > porDia ? porDia : null,
            publico: rotuloDo(r, n), modeloId: r.modeloId, lembraId: r.modo === "lista" ? (r.lista?.lembraId ?? null) : null,
        }, papel.current);
    }

    return (
        <div className="@container">
            <div className="grid items-start gap-3.5 @min-[820px]:grid-cols-[minmax(0,1fr)_minmax(340px,46%)] @min-[1180px]:grid-cols-[minmax(0,1fr)_minmax(400px,480px)]">
                <div className="min-w-0">
                    <ParaQuem r={r} mudar={mudar} contatos={contatos} erro={erroContatos} alcance={alcance} onTentar={onContatos} onAchados={onAchados} />
                    <section aria-labelledby="diz" className={BLOCO}>
                        <h2 id="diz" className={H2}>O que diz</h2>
                        <PedirParaIa publico={rotuloDo(r, n)} onErro={onErro} onPronto={(e) => digitar(e.conteudo, { assuntos: e.assuntos, modeloId: null })} />
                        <div role="group" aria-label="Começar por um modelo" className="flex flex-wrap gap-1.5">
                            {modelos.map((m) => <button key={m.id} type="button" aria-pressed={r.modeloId === m.id} onClick={() => digitar(m.conteudo, { modeloId: m.id, assuntos: [] })} className={pilula(r.modeloId === m.id)}>{m.nome}</button>)}
                            <button type="button" aria-pressed={!r.modeloId && !c.texto && !c.assunto} onClick={() => { parar(); setEscrevendo(false); mudar({ conteudo: EM_BRANCO, modeloId: null, assuntos: [] }); }} className={pilula(!r.modeloId && !c.texto && !c.assunto)}>Em branco</button>
                        </div>
                        <label htmlFor="envio-assunto" className={ROTULO}>Assunto</label>
                        <input id="envio-assunto" value={c.assunto} maxLength={200} onChange={(e) => mexer({ assunto: e.target.value })} placeholder="O que a pessoa lê primeiro" className={cn(CAMPO_E, "font-semibold")} />
                        {r.assuntos.filter((a) => a !== c.assunto).length > 0 && <div role="group" aria-label="Outras ideias de assunto" className="mt-2 flex flex-wrap gap-1.5">{r.assuntos.filter((a) => a !== c.assunto).map((a) => <button key={a} type="button" onClick={() => mexer({ assunto: a })} className={OCO}>{comNome(a, "Nome da escola")}</button>)}</div>}
                        <Texto c={c} onMudar={mexer} botoes={<>
                            <label className={cn(CHEIO, "cursor-pointer focus-within:ring-[3px] focus-within:ring-[#6D8BD9]")}><Paperclip aria-hidden className="h-4 w-4" />Arquivo<input type="file" multiple className="sr-only" onChange={(e) => { void anexos.handleFiles(e.target.files); e.target.value = ""; }} /></label>
                            <DrivePickerButton onAttach={adicionar} onError={onErro} className={cn(CHEIO, "w-9 justify-center px-0 [@media(hover:none)]:w-10")} />
                        </>} />
                        {(attachments.length > 0 || anexos.uploadingItems.length > 0) && <div className="mt-2.5"><AttachmentTray attachments={attachments} uploading={anexos.uploadingItems} onRemove={anexos.remover} /></div>}
                        <QuadroDoPasseio bloco={c.bloco} onMudar={(bloco) => { mexer({ bloco }); if (bloco && !c.bloco) setNasce(true); }} onErro={onErro} />
                        <label htmlFor="envio-fim" className={ROTULO}>Final e assinatura</label>
                        <textarea id="envio-fim" value={c.fim} onChange={(e) => mexer({ fim: e.target.value })} placeholder={"É só responder este e-mail.\n\nUm abraço,\nEquipe Alegrando"} className={cn(CAMPO_E, "min-h-[92px] resize-y [field-sizing:content]")} />
                        <GuardarModelo key={r.modeloId ?? "novo"} c={c} modelo={modelos.find((m) => m.id === r.modeloId)} escrevendo={escrevendo} onSalvar={async (id, nomeDele) => { const m = await onSalvarModelo(id, nomeDele, c); if (m) mudar({ modeloId: m.id }); return !!m; }} />
                    </section>
                    <section aria-labelledby="quando" className={BLOCO}>
                        <h2 id="quando" className={H2}>Quando</h2>
                        <div role="group" aria-label="Quando sai" className="grid gap-2 sm:grid-cols-3">
                            {([["agora", "Agora", "Assim que você clicar"], ["manha", quandoSai(proximaManha(agora).toISOString(), agora), "Cedo, antes da correria da escola"], ["outro", r.quando === "outro" && r.dia ? quandoSai(emSaoPaulo(r.dia, r.hora).toISOString(), agora) : "Outro dia", "Escolher o dia e a hora"]] as const).map(([id, a, b]) => <button key={id} type="button" aria-pressed={r.quando === id} onClick={() => mudar({ quando: id, ...(id === "outro" && !r.dia && { dia: somarDias(diaEmSaoPaulo(agora), 1) }) })} className={cn("min-h-[58px] rounded-[20px] px-[15px] py-3 text-left transition-colors", FOCO, r.quando === id ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "bg-[#EFE8DB] hover:bg-[#E6DDCD] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]")}><b className="block font-titulo text-[16px] font-semibold leading-[22px] first-letter:uppercase">{a}</b><small className={cn("block text-[13px] leading-[18px]", r.quando === id ? "opacity-75" : MUDO)}>{b}</small></button>)}
                        </div>
                        {r.quando === "outro" && <div className="mt-2.5 flex flex-wrap items-center gap-2 duration-300 animate-in fade-in slide-in-from-top-1 motion-reduce:animate-none"><EscolherDia valor={r.dia} rotulo="Dia do envio" onEscolher={(dia) => mudar({ dia })} className="bg-[#EFE8DB] hover:bg-[#E6DDCD] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]">{r.dia ? r.dia.split("-").reverse().join("/") : "Escolher o dia"}</EscolherDia><select aria-label="Hora do envio" value={r.hora} onChange={(e) => mudar({ hora: e.target.value })} className={cn("h-10 cursor-pointer rounded-full bg-[#EFE8DB] px-3.5 text-[13.5px] font-bold hover:bg-[#E6DDCD] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]", FOCO)}>{HORAS.map((h) => <option key={h} value={h}>{h.replace(":", "h").replace(/^0/, "").replace(/h00$/, "h")}</option>)}</select></div>}
                        {n > AOS_POUCOS && (
                            <button type="button" role="switch" aria-checked={r.aosPoucos} onClick={() => mudar({ aosPoucos: !r.aosPoucos })} className={cn("mt-3 flex min-h-12 w-full items-center gap-[13px] rounded-[16px] text-left", FOCO)}>
                                <span className="min-w-0 flex-1"><b className="block text-[14px]">Mandar aos poucos</b><small className={cn("block text-[13px] leading-[18px]", MUDO)}>{r.aosPoucos && fim ? `${AOS_POUCOS} por dia útil. O último sai ${quandoSai(fim.toISOString(), agora)}.` : `${AOS_POUCOS} por dia. Evita cair no spam quando a lista é nova.`}</small></span>
                                <span aria-hidden className={cn("relative h-7 w-[46px] shrink-0 rounded-full transition-colors duration-300", r.aosPoucos ? "bg-[#FF6B2C]" : "bg-[#DDD2C0] dark:bg-[#3d4a60]")}><span className={cn("absolute left-[3px] top-[3px] size-[22px] rounded-full bg-white transition-transform duration-300 ease-[cubic-bezier(.3,1.5,.4,1)]", r.aosPoucos && "translate-x-[18px]")} /></span>
                            </button>
                        )}
                        {!r.aosPoucos && fim && <p className={cn("mt-2.5 text-[13.5px] font-semibold", MUDO)}>O Gmail não aceita tudo num dia só. Saem {MAXIMO_POR_DIA} por dia, e o último {quandoSai(fim.toISOString(), agora)}.</p>}
                    </section>
                    <div className="bottom-0 z-10 flex flex-wrap items-center gap-2.5 bg-[#F6F1E7] pb-2 pt-2.5 sm:sticky dark:bg-[#141c2c]">
                        <p role="status" className={cn("min-w-0 flex-1 basis-[240px] text-[14px] font-semibold leading-5", MUDO)}>{falta ?? <><b className="text-[#171614] dark:text-white">{rotuloDo(r, n)}</b> {uma ? "recebe" : "recebem"} {quando ? `${quandoSai(quando.toISOString(), agora)}. Dá para parar até lá.` : "agora."}</>}{falta && <button type="button" onClick={onZerar} className={cn(ELO, "ml-2")}>Começar do zero</button>}</p>
                        <div className="flex flex-wrap gap-2.5 max-sm:w-full"><button type="button" disabled={!!faltaNoEmail(c) || testando || escrevendo} onClick={async () => { setTestando(true); await onTestar(c, nome, simples); setTestando(false); }} className={cn(CLARO, "min-h-[50px] bg-white max-sm:w-full dark:bg-[#192131]")}>{testando ? "Mandando…" : "Testar em mim"}</button>
                        <button type="button" disabled={!!falta || enviando || escrevendo} onClick={mandar} className={cn(LARANJA, "min-h-[50px] px-[22px] max-sm:w-full")}>{enviando ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Guardando…</> : <>{r.quando === "agora" ? "Enviar" : "Programar"}{n > 0 && ` para ${uma ? (pessoa?.nome ?? pessoa?.email) : n}`}<Send aria-hidden className="h-4 w-4 shrink-0" /></>}</button></div>
                    </div>
                </div>

                <section aria-label="Como chega" className="min-w-0 @min-[820px]:sticky @min-[820px]:top-4">
                    <div className="mb-2.5 flex items-center gap-2">
                        <button type="button" disabled={n < 2} onClick={() => setVez((v) => (v - 1 + n) % n)} aria-label="Pessoa anterior" className={cn(REDONDO, "bg-white disabled:opacity-40 dark:bg-[#192131]")}><ArrowLeft className="h-[18px] w-[18px]" /></button>
                        <button type="button" disabled={n < 2} onClick={() => setVez((v) => (v + 1) % n)} aria-label="Próxima pessoa" className={cn(REDONDO, "bg-white disabled:opacity-40 dark:bg-[#192131]")}><ArrowRight className="h-[18px] w-[18px]" /></button>
                        <p aria-live="polite" className="min-w-0 flex-1 text-[14px] font-bold leading-5"><span className="block truncate">{pessoa ? (pessoa.nome ?? pessoa.email) : "Como chega"}</span><small className={cn("block truncate text-[13px] font-semibold leading-[18px]", MUDO)}>{pessoa ? `${(vez % n) + 1} de ${n}` : "Com um nome de exemplo"}</small></p>
                        <button type="button" aria-pressed={celular} onClick={() => setCelular((v) => !v)} aria-label={celular ? "Ver no computador" : "Ver no celular"} title={celular ? "Ver no computador" : "Ver no celular"} className={cn(REDONDO, "bg-white max-sm:hidden dark:bg-[#192131]")}>{celular ? <Monitor className="h-[18px] w-[18px]" /> : <Smartphone className="h-[18px] w-[18px]" />}</button>
                    </div>
                    <div ref={papel} className="overflow-y-auto rounded-[26px] bg-[#EFE8DB] p-2.5 [scrollbar-width:none] sm:p-3.5 @min-[820px]:max-h-[calc(100dvh-92px)] dark:bg-[#1e2536]"><Papel html={html} titulo="Prévia do e-mail" largura={celular ? 340 : undefined} /></div>
                </section>
            </div>
        </div>
    );
}

// ------------------------------------------------------------ para quem

const trocar = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
function ParaQuem({ r, mudar, contatos, erro, alcance: a, onTentar, onAchados }: { r: Rascunho; mudar: (m: Partial<Rascunho>) => void; contatos: Contatos | null; erro: string | undefined; alcance: Alcance; onTentar: () => void; onAchados: () => void }) {
    const n = a.pessoas.length, contagem = useContagem(n), [mais, setMais] = useState(r.para.etiquetas.length > 0 || r.etapas.length > 0), [lista, setLista] = useState(false), p = r.para, para = (m: Partial<Rascunho["para"]>) => mudar({ para: { ...p, ...m }, fora: [] });
    /** Quantos cada filtro alcança sozinho. */
    const conta = useMemo(() => {
        const quantos = (m: Partial<Rascunho>) => (contatos ? alcanceDe({ ...r, modo: "crm", fora: [], etapas: [], para: SEM_NINGUEM, ...m }, contatos.contatos, contatos.etiquetas).pessoas.length : 0);
        return { publicos: PUBLICOS.map(([id, nome]) => ({ id, nome, n: quantos({ para: { ...SEM_NINGUEM, publicos: [id] } }) })), passearam: quantos({ para: { ...SEM_NINGUEM, passearam: true } }), etiquetas: (contatos?.etiquetas ?? []).map((e) => ({ ...e, n: quantos({ para: { ...SEM_NINGUEM, etiquetas: [e.id] } }) })).filter((e) => e.n), etapas: (contatos?.etapas ?? []).map((e) => ({ ...e, n: quantos({ etapas: [e.id] }) })).filter((e) => e.n) };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- a conta é dos contatos, não do que está escrito
    }, [contatos]);
    const achaveis = a.sem.filter((c) => c.achado).length, soltos = contatos ? p.leads.flatMap((id) => contatos.contatos.find((c) => c.id === id) ?? []) : [];
    const num = (x: number) => <span className="tabular-nums opacity-65">{x}</span>;
    return (
        <section aria-labelledby="quem" className={BLOCO}>
            <h2 id="quem" className={H2}>Para quem</h2>
            {r.modo === "lista" && r.lista ? (
                <div className="flex items-center gap-2 rounded-[18px] bg-[#FFE7DB] py-1.5 pl-4 pr-1.5 text-[14px] font-semibold text-[#B23C0C] dark:bg-[#4d3024] dark:text-[#FFB595]"><span className="min-w-0 flex-1 break-words">{r.lista.rotulo}</span><button type="button" onClick={() => mudar({ modo: "crm", lista: null, fora: [] })} aria-label="Escolher outras pessoas" title="Escolher outras pessoas" className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-black/5", FOCO)}><X className="h-4 w-4" /></button></div>
            ) : (
                <div role="group" aria-label="De onde vêm" className="mb-3 flex gap-[3px] rounded-[16px] bg-[#EFE8DB] p-[3px] dark:bg-[#1e2536]">{([["crm", "Contatos do CRM"], ["cola", "Colar endereços"]] as const).map(([m, nome]) => <button key={m} type="button" aria-pressed={r.modo === m} onClick={() => mudar({ modo: m, fora: [] })} className={cn("h-10 min-w-0 flex-1 truncate rounded-[13px] px-1.5 text-[13.5px] font-bold transition-colors max-[359px]:text-[12.5px]", FOCO, r.modo === m ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]")}>{nome}</button>)}</div>
            )}
            {!contatos ? (erro ? <p role="alert" className="text-[14px] font-semibold">{erro} <button type="button" onClick={onTentar} className={ELO}>Tentar de novo</button></p> : <div role="status" aria-label="Carregando os contatos" className="flex flex-wrap gap-1.5">{[150, 130, 124, 140].map((w) => <span key={w} style={{ width: w }} className="h-[42px] animate-pulse rounded-full bg-[#EFE8DB] motion-reduce:animate-none dark:bg-[#1e2536]" />)}</div>)
                : r.modo === "crm" ? (
                    <>
                        <div role="group" aria-label="Quem recebe" className="flex flex-wrap gap-1.5">
                            {conta.publicos.filter((x) => x.n || p.publicos.includes(x.id)).map((x) => <button key={x.id} type="button" aria-pressed={p.publicos.includes(x.id)} onClick={() => para({ publicos: trocar(p.publicos, x.id) })} className={pilula(p.publicos.includes(x.id))}>{x.nome}{num(x.n)}</button>)}
                            {(conta.passearam > 0 || p.passearam) && <button type="button" aria-pressed={p.passearam} onClick={() => para({ passearam: !p.passearam })} className={pilula(p.passearam)}>Já fez passeio{num(conta.passearam)}</button>}
                            {(conta.etiquetas.length > 0 || conta.etapas.length > 0) && <button type="button" aria-expanded={mais} onClick={() => setMais((m) => !m)} className={cn(pilula(false), "bg-transparent ring-[1.5px] ring-inset ring-[#DDD2C0] dark:bg-transparent dark:ring-[#3d4a60]")}><Plus aria-hidden className={cn("h-4 w-4 transition-transform", mais && "rotate-45")} />Etiquetas e fases</button>}
                        </div>
                        {mais && <div className="mt-3 space-y-2.5 duration-300 animate-in fade-in slide-in-from-top-1 motion-reduce:animate-none">{([["Etiquetas", conta.etiquetas, p.etiquetas, (id: string) => para({ etiquetas: trocar(p.etiquetas, id) })], ["Fase no Kanban", conta.etapas, r.etapas, (id: string) => mudar({ etapas: trocar(r.etapas, id), fora: [] })]] as const).map(([t, l, ligadas, f]) => l.length > 0 && <div key={t} role="group" aria-label={t}><p className={cn("mb-1.5 text-[13px] font-bold", MUDO)}>{t}</p><div className="flex flex-wrap gap-1.5">{l.map((x) => <button key={x.id} type="button" aria-pressed={ligadas.includes(x.id)} onClick={() => f(x.id)} className={cn(CHEIO, ligadas.includes(x.id) && "bg-[#171614] text-white hover:bg-[#171614] dark:bg-white dark:text-[#171614] dark:hover:bg-white")}><span className="min-w-0 truncate">{x.nome.charAt(0) + x.nome.slice(1).toLocaleLowerCase("pt-BR")}</span>{num(x.n)}</button>)}</div></div>)}</div>}
                        <SomarContato contatos={contatos.contatos} ja={new Set(a.pessoas.map((x) => x.chave))} onSomar={(id) => mudar({ para: { ...p, leads: [...new Set([...p.leads, id])] }, fora: r.fora.filter((f) => f !== id) })} />
                        {soltos.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{soltos.map((c) => <button key={c.id} type="button" onClick={() => mudar({ para: { ...p, leads: p.leads.filter((x) => x !== c.id) } })} aria-label={`Tirar ${c.nome}`} className={CHEIO}><span className="min-w-0 truncate">{c.nome}</span><X aria-hidden className="h-3.5 w-3.5 shrink-0" /></button>)}</div>}
                    </>
                ) : r.modo === "cola" && <textarea value={r.cola} onChange={(e) => mudar({ cola: e.target.value, fora: [] })} aria-label="Endereços de e-mail" placeholder="Cole do jeito que estiver: de uma planilha, de uma lista ou de outro e-mail. Se o nome da escola estiver junto, ele também é aproveitado." className={cn(CAMPO_E, "min-h-[132px] max-h-[320px] resize-y font-medium [field-sizing:content]")} />}
            {contatos && (
                <>
                    <div className="mt-4 flex min-h-[62px] flex-wrap items-center gap-x-4 gap-y-2">
                        <p className="flex items-end gap-[9px]"><b className="font-titulo text-[46px] font-semibold leading-[44px] tracking-[-0.05em] tabular-nums sm:text-[52px] sm:leading-[48px]">{contagem}</b><span className="font-titulo text-[15px] font-semibold leading-[22px]">{n === 1 ? "vai receber" : "vão receber"}</span></p>
                        {n > 0 && <button type="button" onClick={() => setLista(true)} aria-label={`Ver quem recebe: ${plural(n, "pessoa", "pessoas")}`} title="Ver e tirar pessoas" className={cn("flex min-h-11 items-center rounded-[14px] pr-1", FOCO)}>{a.pessoas.slice(0, 7).map((x, i) => <span key={x.chave} style={{ animationDelay: `${i * 35}ms`, zIndex: 9 - i }} className={cn("relative rounded-[12px] ring-[2.5px] ring-white motion-safe:animate-[email-ponto_.4s_both_cubic-bezier(.3,1.6,.4,1)] dark:ring-[#192131]", i > 0 && "-ml-[9px]", i > 4 && "max-sm:hidden")}><Sigla nome={x.nome ?? x.email} pequena /></span>)}<span className={cn("ml-3 text-[13.5px] font-bold underline underline-offset-[3px]", MUDO)}>Ver a lista</span></button>}
                    </div>
                    <div className={cn("space-y-1 text-[13.5px] font-semibold leading-5 [&:not(:empty)]:mt-2", MUDO)}>
                        {a.sem.length > 0 && <p>{plural(a.sem.length, "fica de fora porque não tem", "ficam de fora porque não têm")} e-mail na ficha. {achaveis > 0 && <button type="button" onClick={onAchados} className={ELO}>{achaveis === 1 ? "Achei 1 no WhatsApp" : `Achei ${achaveis} no WhatsApp`}</button>}</p>}
                        {a.sairam > 0 && <p>{plural(a.sairam, "pediu para sair da lista e não recebe.", "pediram para sair da lista e não recebem.")}</p>}
                        {r.fora.length > 0 && <p>{plural(r.fora.length, "tirado por você.", "tirados por você.")} <button type="button" onClick={() => mudar({ fora: [] })} className={ELO}>Colocar de volta</button></p>}
                        {a.errados.slice(0, 6).map((e) => <p key={e.texto} className="break-words">{e.texto} parece errado. {e.certo && <button type="button" onClick={() => mudar({ cola: r.cola.replace(e.texto, e.certo!) })} className={ELO}>Trocar por {e.certo.split("@")[1]}</button>}</p>)}
                        {a.errados.length > 6 && <p>E mais {a.errados.length - 6} com erro. Eles não recebem.</p>}
                        {r.modo === "cola" && a.jaNoCrm > 0 && <p>{a.jaNoCrm === 1 ? "1 já está no CRM: a resposta cai na ficha dele." : `${a.jaNoCrm} já estão no CRM: a resposta cai na ficha certa.`}</p>}
                    </div>
                </>
            )}
            {lista && <ListaDePessoas pessoas={a.pessoas} onTirar={(chave) => mudar({ fora: [...r.fora, chave], para: { ...p, leads: p.leads.filter((x) => x !== chave) } })} onFechar={() => setLista(false)} />}
        </section>
    );
}
function SomarContato({ contatos, ja, onSomar }: { contatos: Contatos["contatos"]; ja: ReadonlySet<string>; onSomar: (id: string) => void }) {
    const [busca, setBusca] = useState(""), q = semAcento(busca.trim()), achados = q.length < 2 ? [] : contatos.filter((c) => !ja.has(c.id) && (semAcento(c.nome).includes(q) || c.telefone.includes(q) || c.email?.includes(q))).slice(0, 6);
    return (
        <div className="relative mt-2.5">
            <Search aria-hidden className={cn("pointer-events-none absolute left-4 top-[13px] h-[18px] w-[18px]", MUDO)} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { const c = achados.find((x) => x.email); if (e.key === "Enter" && c) { e.preventDefault(); onSomar(c.id); setBusca(""); } }} aria-label="Somar um contato" placeholder="Somar um contato pelo nome" className={cn(CAMPO_E, "h-11 rounded-full py-0 pl-11 text-[14px] font-semibold")} />
            {q.length >= 2 && <ul aria-label="Contatos achados" className="mt-1.5 rounded-[18px] bg-[#F6F1E7] p-1.5 dark:bg-[#141c2c]">{achados.map((c) => <li key={c.id}><button type="button" disabled={!c.email} onClick={() => { onSomar(c.id); setBusca(""); }} className={cn("flex min-h-12 w-full items-center gap-3 rounded-[14px] px-2 text-left transition-colors enabled:hover:bg-white disabled:opacity-60 dark:enabled:hover:bg-[#1e2536]", FOCO)}><Sigla nome={c.nome} pequena /><span className="min-w-0 flex-1"><b className="block truncate text-[14px]">{c.nome}</b><span className={cn("block truncate text-[13px] leading-[17px]", MUDO)}>{c.email ?? "Sem e-mail na ficha"}</span></span></button></li>)}{!achados.length && <li className={cn("px-3 py-2.5 text-[13.5px] font-semibold", MUDO)}>Ninguém com este nome.</li>}</ul>}
        </div>
    );
}
function ListaDePessoas({ pessoas, onTirar, onFechar }: { pessoas: Pessoa[]; onTirar: (chave: string) => void; onFechar: () => void }) {
    const [busca, setBusca] = useState(""), q = semAcento(busca.trim()), visiveis = q ? pessoas.filter((p) => semAcento(`${p.nome ?? ""} ${p.email}`).includes(q)) : pessoas;
    return (
        <Janela titulo={plural(pessoas.length, "vai receber", "vão receber")} onFechar={onFechar} largura="sm:max-w-[460px]">
            <input value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Procurar na lista" placeholder="Procurar" className={cn(CAMPO_E, "mb-2 h-11 rounded-full bg-white py-0 dark:bg-[#1e2536]")} />
            <ul>{visiveis.map((p) => <li key={p.chave} className="flex min-h-[54px] items-center gap-3"><Sigla nome={p.nome ?? p.email} pequena /><span className="min-w-0 flex-1"><b className="block truncate text-[14px]">{p.nome ?? "Sem nome"}</b><span className={cn("block truncate text-[13px] leading-[17px]", MUDO)}>{p.email}</span></span><button type="button" onClick={() => onTirar(p.chave)} aria-label={`Tirar ${p.nome ?? p.email}`} title="Tirar deste envio" className={cn(REDONDO, "bg-white dark:bg-[#1e2536]")}><X className="h-4 w-4" /></button></li>)}{!visiveis.length && <li className={cn("py-6 text-center text-[14px] font-semibold", MUDO)}>Ninguém aqui.</li>}</ul>
        </Janela>
    );
}

// ------------------------------------------------------------ o que diz

function PedirParaIa({ publico, onPronto, onErro }: { publico: string; onPronto: (e: { conteudo: Conteudo; assuntos: string[] }) => void; onErro: (t: string) => void }) {
    const [pedido, setPedido] = useState(""), [pensando, setPensando] = useState(false), vivo = useRef(true);
    useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
    async function pedir() {
        if (pensando || !pedido.trim()) return;
        setPensando(true);
        const r = await escreverComIa(pedido, publico).catch(() => ({ ok: false as const, error: "O assistente não respondeu. Confira a internet." }));
        if (!vivo.current) return;
        setPensando(false);
        if (r.ok) onPronto(r); else onErro(r.error);
    }
    return (
        <form onSubmit={(e) => { e.preventDefault(); void pedir(); }} className="mb-3.5 flex items-center gap-2.5 rounded-[24px] bg-[#FFE7DB] p-[5px] pl-[15px] ring-[1.5px] ring-inset ring-[#FFCDB3] transition-shadow focus-within:ring-[2.5px] focus-within:ring-[#FF6B2C] dark:bg-[#4d3024] dark:ring-[#7a4a35]">
            <Sparkles aria-hidden className={cn("h-5 w-5 shrink-0 text-[#D9480F] dark:text-[#FF9A6E]", pensando && "motion-safe:animate-spin")} />
            <input value={pedido} onChange={(e) => setPedido(e.target.value)} disabled={pensando} maxLength={1000} aria-label="Pedir para a IA escrever" placeholder="Peça: convite para o Zoológico em maio" className="h-11 min-w-0 flex-1 bg-transparent text-[15px] font-semibold outline-none placeholder:font-medium placeholder:text-[#7a5240] dark:placeholder:text-[#d8b9a8] [@media(hover:none)]:text-[16px]" />
            <button type="submit" disabled={pensando || !pedido.trim()} className={cn(LARANJA, "px-4 disabled:bg-[#FFCDB3] disabled:text-[#7a5240] dark:disabled:bg-[#6b4231] dark:disabled:text-[#d8b9a8]")}>{pensando ? "Escrevendo…" : "Escrever"}</button>
        </form>
    );
}
function Texto({ c, onMudar, botoes }: { c: Conteudo; onMudar: (m: Partial<Conteudo>) => void; botoes: React.ReactNode }) {
    const campo = useRef<HTMLTextAreaElement>(null);
    function por(f: (escolhido: string) => string) {
        const t = campo.current;
        if (!t) return;
        const de = t.selectionStart, novo = f(t.value.slice(de, t.selectionEnd));
        onMudar({ texto: t.value.slice(0, de) + novo + t.value.slice(t.selectionEnd) });
        requestAnimationFrame(() => { t.focus(); t.setSelectionRange(de + novo.length, de + novo.length); });
    }
    const negrito = () => por((s) => `**${s || "texto"}**`);
    return (
        <>
            <label htmlFor="envio-texto" className={ROTULO}>Texto</label>
            <textarea ref={campo} id="envio-texto" value={c.texto} onChange={(e) => onMudar({ texto: e.target.value })} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") { e.preventDefault(); negrito(); } }} placeholder="Escreva como você falaria" className={cn(CAMPO_E, "min-h-[150px] resize-y [field-sizing:content]")} />
            <div className="mt-2 flex flex-wrap gap-1.5"><button type="button" onClick={() => por(() => NOME)} className={CHEIO}><Plus aria-hidden className="h-4 w-4" />Nome da escola</button><button type="button" onClick={negrito} title="Negrito (Ctrl+B)" className={CHEIO}><Bold aria-hidden className="h-4 w-4" />Negrito</button>{botoes}</div>
            {temNome(c) && <p className={cn("mt-2 text-[13px] leading-[18px]", MUDO)}>{NOME} vira o nome de cada uma. Para quem está sem nome, a frase sai sem ele.</p>}
        </>
    );
}

function QuadroDoPasseio({ bloco: b, onMudar, onErro }: { bloco: Bloco | null; onMudar: (b: Bloco | null) => void; onErro: (t: string) => void }) {
    const [aberto, setAberto] = useState(false), [subindo, setSubindo] = useState(false), [itens, setItens] = useState<string | null>(null);
    if (!b) return <button type="button" onClick={() => { onMudar({ titulo: "Nome do passeio", itens: [], imagem: "onibus", botao: null }); setAberto(true); }} className={cn(CHEIO, "mt-3.5")}><ImagePlus aria-hidden className="h-4 w-4" />Destacar um passeio</button>;
    const mudar = (m: Partial<Bloco>) => onMudar({ ...b, ...m }), foto = enderecoDaImagem(b.imagem, ""), sua = !!b.imagem && !ILUSTRACOES.some(([id]) => id === b.imagem);
    async function subir(f: File | undefined) {
        if (!f) return;
        setSubindo(true);
        try {
            // Na largura em que o e-mail mostra: uma foto de celular teria 5 MB para cada escola baixar.
            const jpg = await reduzirFoto(f, 1104);
            if (jpg.type !== "image/jpeg") throw new Error("formato que o navegador não abre");
            const r = await createEmailAttachmentUploadUrl("passeio.jpg", "image/jpeg");
            if (!r.ok) throw new Error(r.error);
            const put = await fetch(r.signedUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: jpg });
            if (!put.ok) throw new Error(`HTTP ${put.status}`);
            mudar({ imagem: r.publicUrl });
        } catch (e) { console.warn("[emails] foto:", e instanceof Error ? e.message : e); onErro("Não deu para usar esta foto. Tente outra, em JPG ou PNG."); } finally { setSubindo(false); }
    }
    return (
        <div className="mt-3.5 rounded-[20px] bg-[#F6F1E7] p-2.5 dark:bg-[#141c2c]">
            <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- a mesma imagem que vai no e-mail */}
                {foto && <img src={foto} alt="" className="h-12 w-[104px] shrink-0 rounded-[12px] object-cover max-[359px]:w-16" />}
                <b className="min-w-0 flex-1 truncate text-[14px]">{b.titulo || "Passeio"}</b>
                <button type="button" aria-expanded={aberto} onClick={() => setAberto((v) => !v)} className={cn(CHEIO, "bg-white dark:bg-[#1e2536]")}>{aberto ? "Pronto" : "Mudar"}</button>
                <button type="button" onClick={() => onMudar(null)} aria-label="Tirar o passeio do e-mail" title="Tirar do e-mail" className={cn(REDONDO, "bg-white dark:bg-[#1e2536]")}><X className="h-4 w-4" /></button>
            </div>
            {aberto && (
                <div className="px-1 pb-1 duration-300 animate-in fade-in slide-in-from-top-1 motion-reduce:animate-none">
                    <label htmlFor="passeio-nome" className={ROTULO}>Nome do passeio</label><input id="passeio-nome" value={b.titulo} maxLength={120} onChange={(e) => mudar({ titulo: e.target.value })} className={cn(CAMPO_E, "bg-white font-semibold dark:bg-[#1e2536]")} />
                    <label htmlFor="passeio-itens" className={ROTULO}>O que destacar, um por linha</label><textarea id="passeio-itens" value={itens ?? b.itens.join("\n")} onChange={(e) => { setItens(e.target.value); mudar({ itens: e.target.value.split("\n").map((l) => l.trim().slice(0, 200)).filter(Boolean).slice(0, 8) }); }} onBlur={() => setItens(null)} placeholder={"Ingresso e transporte no pacote\nUm monitor por ônibus"} className={cn(CAMPO_E, "min-h-[84px] resize-y bg-white [field-sizing:content] dark:bg-[#1e2536]")} />
                    <p className={ROTULO}>Imagem</p>
                    <div role="group" aria-label="Imagem do passeio" className="grid grid-cols-[repeat(auto-fill,minmax(86px,1fr))] gap-1.5">
                        <label title="Usar uma foto sua" className={cn("relative grid h-[52px] cursor-pointer place-items-center overflow-hidden rounded-[13px] bg-white text-[12.5px] font-bold focus-within:ring-[3px] focus-within:ring-[#6D8BD9] dark:bg-[#1e2536]", sua && "ring-[2.5px] ring-[#FF6B2C]")}>{subindo ? <Loader2 aria-label="Subindo a foto" className="h-5 w-5 animate-spin" /> : <span className="flex flex-col items-center"><ImagePlus aria-hidden className="h-[18px] w-[18px]" />Sua foto</span>}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={subindo} className="sr-only" onChange={(e) => { void subir(e.target.files?.[0]); e.target.value = ""; }} /></label>
                        {ILUSTRACOES.map(([id, nome]) => <button key={id} type="button" aria-pressed={b.imagem === id} aria-label={nome} title={nome} onClick={() => mudar({ imagem: id })} className={cn("h-[52px] overflow-hidden rounded-[13px] transition-transform motion-safe:hover:scale-[1.04]", FOCO, b.imagem === id && "ring-[2.5px] ring-[#FF6B2C]")}>
                            {/* eslint-disable-next-line @next/next/no-img-element -- miniatura */}
                            <img src={`/emails/${id}.png`} alt="" loading="lazy" className="h-full w-full object-cover" />
                        </button>)}
                    </div>
                    <p className={ROTULO}>Botão, se quiser</p>
                    <div className="flex flex-wrap gap-2"><input value={b.botao?.texto ?? ""} maxLength={60} onChange={(e) => mudar({ botao: e.target.value || b.botao?.link ? { texto: e.target.value, link: b.botao?.link ?? "" } : null })} aria-label="Texto do botão" placeholder="Quero saber mais" className={cn(CAMPO_E, "min-w-0 flex-1 basis-[150px] bg-white font-semibold dark:bg-[#1e2536]")} /><input type="url" value={b.botao?.link ?? ""} maxLength={600} onChange={(e) => mudar({ botao: e.target.value || b.botao?.texto ? { texto: b.botao?.texto ?? "", link: e.target.value } : null })} aria-label="Link do botão" placeholder="https://" className={cn(CAMPO_E, "min-w-0 flex-[1.4] basis-[190px] bg-white dark:bg-[#1e2536]", b.botao?.link && !linkValido(b.botao.link) && "ring-2 ring-inset ring-[#B3261E]")} /></div>
                </div>
            )}
        </div>
    );
}
function GuardarModelo({ c, modelo, escrevendo, onSalvar }: { c: Conteudo; modelo: Modelo | undefined; escrevendo: boolean; onSalvar: (id: string | null, nome: string) => Promise<boolean> }) {
    const [nome, setNome] = useState<string | null>(null), [indo, setIndo] = useState(false), mudou = !!modelo && JSON.stringify(modelo.conteudo) !== JSON.stringify(c);
    if (escrevendo || !c.texto.trim() || (modelo && !mudou)) return null;
    async function salvar(id: string | null, n: string) { setIndo(true); if (await onSalvar(id, n)) setNome(null); setIndo(false); }
    return nome === null ? (
        <div className="mt-3 flex flex-wrap gap-1.5">{modelo && <button type="button" disabled={indo} onClick={() => void salvar(modelo.id, modelo.nome)} className={CHEIO}><Check aria-hidden className="h-4 w-4" />Atualizar o modelo</button>}<button type="button" onClick={() => setNome("")} className={CHEIO}>Guardar como modelo{modelo ? " novo" : ""}</button></div>
    ) : (
        <form onSubmit={(e) => { e.preventDefault(); if (nome.trim()) void salvar(null, nome.trim()); }} className="mt-3 flex flex-wrap gap-2"><input autoFocus value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setNome(null); } }} aria-label="Nome do modelo" placeholder="Nome do modelo" className={cn(CAMPO_E, "h-11 min-w-0 flex-1 basis-[180px] rounded-full py-0 font-semibold")} /><button type="submit" disabled={indo || !nome.trim()} className={cn(LARANJA, "min-h-11")}>Guardar</button><button type="button" onClick={() => setNome(null)} className={CLARO}>Cancelar</button></form>
    );
}
