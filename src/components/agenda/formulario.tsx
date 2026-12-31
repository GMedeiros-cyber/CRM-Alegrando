"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BOTAO_PRINCIPAL, FOCO } from "@/components/ui/janela";
import { Switch } from "@/components/ui/switch";
import { buscarEscolas, type DadosDoEvento, type EscolaAchada } from "@/lib/actions/agenda";
import { diasEntre, faltam, feriadoEm, hora, lerHora, maiuscula, numeroDoDia, porExtenso } from "@/lib/agenda";
import { somarDias } from "@/lib/quadro";
import { MUDO, TITULO, Voltar } from "./partes";
import type { Escola } from "./use-agenda";

export type Rascunho = { id: string | null; dados: DadosDoEvento; escola: Escola | null; /** O dia que está no contrato da escola escolhida. */ diaDoContrato?: string | null };
export const rascunhoVazio = (dia: string): Rascunho => ({ id: null, escola: null, dados: { tipo: "passeio", titulo: "", dia, ate: dia, sai: 480, volta: 960, alunos: null, observacao: "", telefone: null, convidar: false } });

const CAMPO = cn("h-[46px] w-full min-w-0 rounded-[16px] border-0 bg-[#EFE8DB] px-3.5 text-[15px] font-semibold text-[#171614] placeholder:font-medium placeholder:text-[#676057] dark:bg-[#1e2536] dark:text-white dark:placeholder:text-[#a3b0c4] [@media(hover:none)]:text-[16px]", FOCO);
const Campo = ({ nome, children }: { nome: string; children: React.ReactNode }) => <label className="block min-w-0"><span className="mb-1.5 ml-1 block text-[13px] font-bold">{nome}</span>{children}</label>;

/** Marcar ou editar. O calendário ao lado continua vivo: tocar num dia troca a data. */
export function Formulario({ rascunho: r, onMudar, passeios, noDia, hoje, calendarioAoLado, onVoltar, onSalvar }: {
    rascunho: Rascunho; onMudar: (r: Rascunho) => void; /** Nomes do catálogo. */ passeios: string[]; /** Passeios que já existem no dia escolhido. */ noDia: number; hoje: string; calendarioAoLado: boolean;
    onVoltar: () => void; onSalvar: () => Promise<unknown>;
}) {
    const { dados: d, escola } = r, lista = useId(), [salvando, setSalvando] = useState(false), [comFim, setComFim] = useState(d.ate !== d.dia), feriado = feriadoEm(d.dia), passeio = d.tipo === "passeio";
    const por = (m: Partial<DadosDoEvento>) => onMudar({ ...r, dados: { ...d, ...m } });
    const mudarDia = (dia: string) => { if (dia) por({ dia, ate: comFim ? somarDias(dia, Math.max(0, diasEntre(d.dia, d.ate))) : dia }); };
    const horaErrada = d.sai !== null && d.volta !== null && d.dia === d.ate && d.volta <= d.sai, pode = !!d.titulo.trim() && !horaErrada && (r.id !== null || d.dia >= hoje) && !salvando;
    function tipo(t: DadosDoEvento["tipo"]) {
        if (t === d.tipo) return;
        // Troca a duração padrão só se a pessoa ainda não mexeu no horário.
        const padrao = t === "compromisso" ? d.sai === 480 && d.volta === 960 : d.sai === 840 && d.volta === 900;
        por({ tipo: t, ...(padrao && (t === "compromisso" ? { sai: 840, volta: 900 } : { sai: 480, volta: 960 })), ...(t === "compromisso" && { alunos: null }) });
    }
    async function salvar(e: React.FormEvent) { e.preventDefault(); if (!pode) return; setSalvando(true); await onSalvar(); setSalvando(false); }
    return (
        <form onSubmit={(e) => void salvar(e)} className="space-y-3" noValidate>
            <div className="flex items-center gap-2.5"><Voltar onClick={onVoltar} /><h2 className={TITULO}>{r.id ? "Editar" : "Agendar"}</h2></div>
            <div role="group" aria-label="Tipo" className="flex gap-1 rounded-[16px] bg-[#EFE8DB] p-1 dark:bg-[#1e2536]">
                {([["passeio", "Passeio"], ["compromisso", "Compromisso"]] as const).map(([t, nome]) => <button key={t} type="button" aria-pressed={d.tipo === t} onClick={() => tipo(t)} className={cn("h-10 flex-1 rounded-[13px] text-[13.5px] font-bold transition-colors", FOCO, d.tipo === t ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]")}>{nome}</button>)}
            </div>
            <div className="rounded-[18px] bg-[#FFE7DB] p-1.5 dark:bg-[#4d3024]">
                <Dia rotulo={comFim ? "Primeiro dia" : "Dia"} valor={d.dia} min={r.id ? undefined : hoje} onMudar={mudarDia}>
                    <span aria-live="polite" className="min-w-0 flex-1"><span className="block font-titulo text-[17px] font-semibold leading-[22px]">{maiuscula(porExtenso(d.dia))}</span><span className="block text-[13px] leading-[18px] text-[#676057] dark:text-[#cbd5e1]">{feriado ? `Feriado: ${feriado}` : noDia ? `Já tem ${noDia === 1 ? "um passeio" : `${noDia} passeios`} neste dia` : calendarioAoLado ? "Toque em outro dia para mudar" : maiuscula(faltam(d.dia, hoje))}</span></span>
                </Dia>
                {comFim && <Dia rotulo="Último dia" valor={d.ate} min={d.dia} onMudar={(v) => { if (v >= d.dia) por({ ate: v }); }}><span className="min-w-0 flex-1 font-titulo text-[15px] font-semibold leading-[22px]">até {porExtenso(d.ate)}</span></Dia>}
                <button type="button" aria-pressed={comFim} onClick={() => { setComFim(!comFim); por({ ate: comFim ? d.dia : somarDias(d.dia, 1) }); }} className={cn("ml-1.5 min-h-9 rounded-full px-1 text-[13px] font-bold text-[#B23C0C] hover:underline dark:text-[#FFB595]", FOCO)}>{comFim ? "É um dia só" : "Dura mais de um dia"}</button>
            </div>
            <CampoEscola escola={escola} opcional={!passeio} onEscolher={(e) => onMudar({ ...r, escola: e, diaDoContrato: e?.contrato?.dia ?? null, dados: { ...d, telefone: e?.telefone ?? null, convidar: e?.telefone === r.escola?.telefone ? d.convidar : false, ...(e?.contrato && passeio && { titulo: d.titulo.trim() || e.contrato.destino || "", alunos: d.alunos ?? e.contrato.alunos }) } })} />
            {r.diaDoContrato && r.diaDoContrato !== d.dia && r.diaDoContrato >= hoje && <button type="button" onClick={() => mudarDia(r.diaDoContrato!)} className={cn("-mt-1 ml-1 block min-h-8 rounded-full text-left text-[13px] font-bold text-[#B23C0C] underline underline-offset-2 dark:text-[#FFB595]", FOCO)}>O contrato é para {numeroDoDia(r.diaDoContrato)}/{r.diaDoContrato.slice(5, 7)}. Usar este dia</button>}
            <Campo nome={passeio ? "Passeio" : "O que é"}>
                <input value={d.titulo} onChange={(e) => por({ titulo: e.target.value })} maxLength={200} list={passeio ? lista : undefined} placeholder={passeio ? "Para onde vão" : "Reunião, visita, ligação"} className={CAMPO} />
                {passeio && <datalist id={lista}>{passeios.map((p) => <option key={p} value={p} />)}</datalist>}
            </Campo>
            {d.sai !== null && (
                <div className={cn("grid gap-2", passeio ? "grid-cols-3" : "grid-cols-2")}>
                    <Campo nome={passeio ? "Saída" : "Começa"}><Hora valor={d.sai} onMudar={(sai) => por({ sai })} /></Campo>
                    <Campo nome={passeio ? "Volta" : "Termina"}><Hora valor={d.volta!} errada={horaErrada} onMudar={(volta) => por({ volta })} /></Campo>
                    {passeio && <Alunos valor={d.alunos} onMudar={(alunos) => por({ alunos })} />}
                </div>
            )}
            {horaErrada && <p role="alert" className="ml-1 text-[13px] font-semibold text-[#B3261E] dark:text-[#FFB4AB]">{passeio ? "A volta" : "O término"} precisa ser depois.</p>}
            <Chave rotulo="Dia inteiro" ligada={d.sai === null} onMudar={(v) => por(v ? { sai: null, volta: null } : passeio ? { sai: 480, volta: 960 } : { sai: 840, volta: 900 })} />
            {d.sai === null && passeio && <Alunos valor={d.alunos} onMudar={(alunos) => por({ alunos })} />}
            <Campo nome="Observação"><textarea value={d.observacao} onChange={(e) => por({ observacao: e.target.value })} maxLength={4000} rows={2} placeholder="Ponto de encontro, motorista, contato no dia" className={cn(CAMPO, "h-auto resize-y py-3 text-[14px] font-medium leading-5")} /></Campo>
            {escola?.email && <Chave rotulo="A escola vê na agenda dela" ajuda={`Mostra tudo, até a observação, para ${escola.email}. Não manda e-mail.`} ligada={d.convidar} onMudar={(convidar) => por({ convidar })} />}
            <div className="sticky bottom-0 z-[1] -mx-[18px] -mb-[18px] bg-white px-[18px] pb-[18px] pt-1.5 dark:bg-[#192131]"><button type="submit" disabled={!pode} className={cn(BOTAO_PRINCIPAL, "w-full")}>{salvando && <Loader2 className="h-4 w-4 animate-spin" />}{r.id ? "Guardar" : "Pôr na agenda"}</button></div>
        </form>
    );
}

/** O dia por extenso, e o calendário do aparelho ao tocar. O campo cru mostraria mês/dia em navegador em inglês. */
function Dia({ rotulo, valor, min, onMudar, children }: { rotulo: string; valor: string; min?: string; onMudar: (dia: string) => void; children: React.ReactNode }) {
    return (
        <label className="relative flex min-h-11 cursor-pointer items-center gap-3 rounded-[14px] px-2 py-1.5 transition-colors focus-within:ring-[3px] focus-within:ring-[#6D8BD9] hover:bg-[#FFDBC8] dark:hover:bg-[#5a3a2c]">
            <CalendarDays className="h-5 w-5 shrink-0 text-[#D9480F] dark:text-[#FF9A6E]" />{children}
            <input type="date" value={valor} min={min} onChange={(e) => { if (e.target.value) onMudar(e.target.value); }} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* navegador sem este comando abre sozinho */ } }} aria-label={rotulo} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
    );
}
/** Texto livre, como "7h30" ou "730": o campo de hora do navegador vira AM/PM em aparelho em inglês. */
function Hora({ valor, errada, onMudar }: { valor: number; errada?: boolean; onMudar: (min: number) => void }) {
    const [texto, setTexto] = useState<string | null>(null), ruim = texto !== null && lerHora(texto) === null;
    return <input value={texto ?? hora(valor)} inputMode="numeric" maxLength={6} aria-invalid={errada || ruim || undefined} onFocus={(e) => { setTexto(hora(valor)); requestAnimationFrame(() => e.target.select()); }} onChange={(e) => { setTexto(e.target.value); const m = lerHora(e.target.value); if (m !== null) onMudar(m); }} onBlur={() => setTexto(null)} className={cn(CAMPO, "px-3 aria-invalid:ring-2 aria-invalid:ring-[#B3261E] dark:aria-invalid:ring-[#FFB4AB]")} />;
}
const Alunos = ({ valor, onMudar }: { valor: number | null; onMudar: (n: number | null) => void }) => <Campo nome="Alunos"><input inputMode="numeric" value={valor ?? ""} placeholder="0" onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, "").slice(0, 4)); onMudar(n || null); }} className={cn(CAMPO, "px-2.5")} /></Campo>;
function Chave({ rotulo, ajuda, ligada, onMudar }: { rotulo: string; ajuda?: string; ligada: boolean; onMudar: (v: boolean) => void }) {
    const id = useId();
    return (
        <div className="flex min-h-10 items-center gap-3 px-1">
            <label htmlFor={id} className="min-w-0 flex-1 text-[14px] font-semibold leading-5">{rotulo}{ajuda && <span className={cn("block break-words text-[13px] font-medium leading-[18px]", MUDO)}>{ajuda}</span>}</label>
            <Switch id={id} checked={ligada} onCheckedChange={onMudar} className="data-[size=default]:h-6 data-[size=default]:w-10 data-[state=checked]:bg-[#FF6B2C] data-[state=unchecked]:bg-[#C9BFAD] dark:data-[state=unchecked]:bg-[#3d4a60] [&>span]:!size-5 [&>span]:bg-white" />
        </div>
    );
}

/** Procura pelo nome ou telefone. Escolher traz o passeio e os alunos do contrato. */
function CampoEscola({ escola, opcional, onEscolher }: { escola: Escola | null; opcional: boolean; onEscolher: (e: (Escola & Partial<Pick<EscolaAchada, "contrato">>) | null) => void }) {
    const id = useId(), [termo, setTermo] = useState(""), [achadas, setAchadas] = useState<{ termo: string; escolas: EscolaAchada[] } | "erro" | null>(null), [naVez, setNaVez] = useState(0), vez = useRef(0), campo = useRef<HTMLInputElement>(null);
    const procura = termo.trim();
    useEffect(() => {
        if (procura.length < 2) return;
        const minha = ++vez.current, t = setTimeout(() => void buscarEscolas(procura).then((r) => { if (vez.current === minha) { setAchadas(r.ok ? { termo: procura, escolas: r.escolas } : "erro"); setNaVez(0); } }, () => { if (vez.current === minha) setAchadas("erro"); }), 250);
        return () => clearTimeout(t);
    }, [procura]);
    if (escola) return (
        <div>
            <span className="mb-1.5 ml-1 block text-[13px] font-bold">Escola</span>
            <div className={cn(CAMPO, "flex items-center gap-2 pr-1")}><span className="min-w-0 flex-1 truncate">{escola.nome}</span><button type="button" onClick={() => { onEscolher(null); setTermo(""); setAchadas(null); requestAnimationFrame(() => campo.current?.focus()); }} aria-label={`Trocar a escola, agora ${escola.nome}`} title="Trocar" className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]", FOCO)}><X className="h-4 w-4" /></button></div>
        </div>
    );
    const aberta = procura.length >= 2 && achadas !== null, escolas = aberta && achadas !== "erro" ? achadas.escolas : [];
    const escolher = (e: EscolaAchada) => { onEscolher(e); setAchadas(null); };
    return (
        <div>
            <label htmlFor={id} className="mb-1.5 ml-1 block text-[13px] font-bold">Escola{opcional && <span className={cn("font-medium", MUDO)}> (se tiver)</span>}</label>
            <input
                ref={campo} id={id} value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Nome ou telefone" autoComplete="off" className={CAMPO}
                role="combobox" aria-expanded={aberta} aria-controls={`${id}-lista`} aria-autocomplete="list" aria-activedescendant={escolas[naVez] ? `${id}-${naVez}` : undefined}
                onKeyDown={(e) => {
                    // Enter antes de a busca responder não pode guardar o evento sem a escola, nem escolher a da busca anterior.
                    if (e.key === "Enter" && procura) { e.preventDefault(); if (escolas[naVez] && achadas !== "erro" && achadas?.termo === procura) escolher(escolas[naVez]); }
                    else if (escolas.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); setNaVez((n) => (n + (e.key === "ArrowDown" ? 1 : escolas.length - 1)) % escolas.length); }
                }}
            />
            {aberta && (
                <div id={`${id}-lista`} role="listbox" aria-label="Escolas" className="mt-1.5 rounded-[18px] bg-[#EFE8DB] p-1 dark:bg-[#1e2536]">
                    {achadas === "erro" ? <p role="alert" className="px-3 py-2.5 text-[13px] font-semibold">Não deu para buscar. Tente de novo.</p> : !escolas.length ? <p className={cn("px-3 py-2.5 text-[13px]", MUDO)}>Nenhuma escola com este nome.</p> : escolas.map((e, i) => (
                        <button key={e.id} id={`${id}-${i}`} type="button" role="option" aria-selected={i === naVez} tabIndex={-1} onClick={() => escolher(e)} className={cn("block min-h-11 w-full rounded-[14px] px-3 py-2 text-left transition-colors hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]", i === naVez && "bg-[#E6DDCD] dark:bg-[#2d3347]")}>
                            <span className="block truncate text-[14px] font-bold leading-5">{e.nome}</span>
                            <span className={cn("block truncate text-[13px] leading-[18px]", MUDO)}>{e.contrato ? ["Contrato", e.contrato.destino, e.contrato.alunos && `${e.contrato.alunos} alunos`, e.contrato.dia && `${numeroDoDia(e.contrato.dia)}/${e.contrato.dia.slice(5, 7)}`].filter(Boolean).join(", ") : "Sem contrato"}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
