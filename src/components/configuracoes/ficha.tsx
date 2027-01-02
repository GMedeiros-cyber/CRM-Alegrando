"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { Loader2, LockKeyhole, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MUDO, REDONDO, Voltar } from "@/components/agenda/partes";
import { CAMPO_E, CLARO, LARANJA, pilula, useEscrita } from "@/components/emails/partes";
import { CHIP_M, ESCOLHE, Recado, tentar } from "@/components/modelos/partes";
import { FOCO } from "@/components/ui/janela";
import { testarResposta, type NovaFicha, type Tipo } from "@/lib/actions/passeios";
import { ILUSTRACOES } from "@/lib/email/montar";
import { lerPasseio, semMarcas, type FichaDoPasseio, type Grupo, type Parte, type PasseioLido } from "@/lib/passeio";

export const DESENHO = (d: string) => `/emails/${d}.png`;
const H = ({ children }: { children: ReactNode }) => <h4 className={cn("mb-1.5 mt-4 text-[13px] font-bold", MUDO)}>{children}</h4>;

/** O texto do catálogo na tela: lista vira lista, e o asterisco não aparece. */
function Texto({ texto, className }: { texto: string; className?: string }) {
    const blocos: (string | string[])[] = [];
    for (const l of texto.split("\n").map((x) => x.trim())) {
        if (!l) continue;
        if (/^[-*•]\s/.test(l)) { const u = blocos.at(-1); if (Array.isArray(u)) u.push(l.replace(/^[-*•]\s+/, "")); else blocos.push([l.replace(/^[-*•]\s+/, "")]); } else blocos.push(l);
    }
    return <div className={cn("grid gap-2 text-[14.5px] leading-[22px] [overflow-wrap:anywhere]", className)}>{blocos.map((b, i) => (Array.isArray(b) ? <ul key={i} className="grid gap-1">{b.map((x, j) => <li key={j} className="relative pl-4 before:absolute before:left-1 before:top-[9px] before:size-[5px] before:rounded-full before:bg-[#DDD2C0] dark:before:bg-[#56647f]">{semMarcas(x)}</li>)}</ul> : <p key={i}>{semMarcas(b)}</p>))}</div>;
}

/** O miolo da ficha. Serve para a que está guardada e para a que a IA acabou de montar. */
function Miolo({ f }: { f: FichaDoPasseio }) {
    const grupos = [...new Set(f.valores.map((v) => v.grupo))];
    return (
        <>
            {f.descricao && <><H>O que tem</H><Texto texto={f.descricao} /></>}
            {f.incluso.length > 0 && <><H>Incluso</H><ul className="flex flex-wrap gap-1.5">{f.incluso.map((x, i) => <li key={i} className="max-w-full rounded-[13px] bg-[#EFE8DB] px-3 py-[7px] text-[13.5px] font-semibold leading-[19px] [overflow-wrap:anywhere] dark:bg-[#1e2536]">{x}</li>)}</ul></>}
            {f.valores.length > 0 && <><H>Valores por aluno</H><div className="grid gap-1.5">{grupos.map((g) => (
                <dl key={g ?? ""} className="divide-y-[1.5px] divide-[#E6DDCD] rounded-[18px] bg-[#EFE8DB] px-3.5 py-1 dark:divide-[#2d3347] dark:bg-[#1e2536]">
                    {g && <div className={cn("py-2 text-[13px] font-bold", MUDO)}>{g}</div>}
                    {f.valores.filter((v) => v.grupo === g).map((v, i) => <div key={i} className="flex flex-wrap justify-between gap-x-3 py-[9px] text-[14px] font-semibold leading-5"><dt className="min-w-0 [overflow-wrap:anywhere]">{v.nome}</dt><dd className="ml-auto text-right font-bold tabular-nums">{v.valor}</dd></div>)}
                </dl>
            ))}</div></>}
            {f.outras.map((p, i) => (
                <details key={i} className="group/parte mt-2 rounded-[18px] bg-[#EFE8DB] dark:bg-[#1e2536]">
                    <summary className={cn("flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-[18px] px-3.5 text-[14px] font-bold [&::-webkit-details-marker]:hidden", FOCO)}><span className="min-w-0 [overflow-wrap:anywhere]">{p.titulo}</span><Plus aria-hidden className={cn("h-4 w-4 shrink-0 transition-transform group-open/parte:rotate-45", MUDO)} /></summary>
                    <Texto texto={p.texto} className="px-3.5 pb-3.5 pt-0.5" />
                </details>
            ))}
            {f.equipe.length > 0 && <div className="mt-3.5 rounded-[20px] bg-[#171614] px-[15px] py-[13px] text-white dark:bg-[#0c1220]"><b className="flex items-center gap-2 text-[14px] font-bold"><LockKeyhole aria-hidden className="h-4 w-4" />Só a equipe vê</b><ul className="mt-1 grid gap-0.5 text-[13.5px] leading-5 text-[#C9C0B2]">{f.equipe.map((x, i) => <li key={i} className="[overflow-wrap:anywhere]">{x}</li>)}</ul></div>}
        </>
    );
}
// eslint-disable-next-line @next/next/no-img-element -- desenho do próprio site, já no tamanho certo
const Desenho = ({ d, className }: { d: string; className?: string }) => <img src={DESENHO(d)} alt="" className={cn("h-full w-full object-cover", className)} />;

export function Ficha({ grupo, qual, onQual, onVoltar, onMudar, onExcluir }: { grupo: Grupo; qual: PasseioLido; onQual: (id: number) => void; onVoltar: () => void; onMudar: () => void; onExcluir: () => void }) {
    const f = qual.ficha, varias = grupo.itens.length > 1;
    return (
        <>
            <div className="mb-3 flex items-center gap-1.5"><Voltar onClick={onVoltar} /><span className="flex-1" /><button type="button" onClick={onExcluir} aria-label={`Excluir ${qual.nome}`} title="Excluir" className={REDONDO}><Trash2 aria-hidden className="h-[18px] w-[18px]" /></button><button type="button" onClick={onMudar} aria-label={`Mudar ${qual.nome}`} title="Mudar" className={REDONDO}><Pencil aria-hidden className="h-[18px] w-[18px]" /></button></div>
            <div className="mb-3 h-[170px] overflow-hidden rounded-[22px]"><Desenho d={qual.desenho} /></div>
            <h3 className="font-titulo text-[23px] font-semibold leading-[29px] tracking-[-0.025em] [overflow-wrap:anywhere]">{grupo.nome}</h3>
            {varias && (grupo.itens.length > 5 ? (
                <select aria-label="Para quem" value={qual.id} onChange={(e) => onQual(Number(e.target.value))} className={cn(ESCOLHE, "mt-3 h-11 w-full text-[14px]")}>{grupo.itens.map((i) => <option key={i.id} value={i.id}>{i.versao}{i.ficha.falta ? `: ${i.ficha.falta.toLocaleLowerCase("pt-BR")}` : ""}</option>)}</select>
            ) : <div role="group" aria-label="Para quem" className="mt-3 flex flex-wrap gap-1.5">{grupo.itens.map((i) => <button key={i.id} type="button" aria-pressed={i.id === qual.id} onClick={() => onQual(i.id)} className={cn(pilula(i.id === qual.id), "min-h-10")}>{i.versao}</button>)}</div>)}
            <div key={qual.id} className="duration-300 animate-in fade-in motion-reduce:animate-none">
                {f.falta && <Recado className="mt-3" botao="Completar" onBotao={onMudar}>{f.falta}. Sem isso, a IA diz à escola que vai confirmar.</Recado>}
                <Miolo f={f} />
                <Prova id={qual.id} ficha={f} />
            </div>
        </>
    );
}

/** A pessoa pergunta como a escola perguntaria e vê o que a IA sabe responder com esta ficha. */
function Prova({ id, ficha }: { id: number; ficha: FichaDoPasseio }) {
    const [pergunta, setPergunta] = useState(""), [feita, setFeita] = useState<string | null>(null), [pensando, setPensando] = useState(false), [r, setR] = useState<{ texto: string; sabe: boolean; erro?: boolean } | null>(null), { escrever, parar } = useEscrita(18, 2);
    const ideias = [ficha.deReais !== null && "Quanto custa para 40 alunos?", ficha.incluso.length > 0 && "O que está incluso?", "Serve para crianças de 4 anos?"].filter((x): x is string => !!x);
    useEffect(() => () => parar(), [parar]);
    async function perguntar(p: string) {
        if (p.trim().length < 3 || pensando) return;
        parar();
        setPensando(true); setR(null); setFeita(p.trim());
        const s = await tentar(testarResposta(id, p));
        setPensando(false);
        if (!s.ok) return setR({ texto: s.error, sabe: true, erro: true });
        setPergunta("");
        escrever(s.resposta, (ate) => setR({ texto: ate, sabe: s.sabe }));
    }
    return (
        <section aria-label="Testar a resposta da IA" className="mt-3.5 rounded-[22px] bg-[#FFE7DB] p-[13px] dark:bg-[#4d3024]">
            <h4 className="flex items-center gap-2 text-[14px] font-bold"><Sparkles aria-hidden className="h-[18px] w-[18px] text-[#B23C0C] dark:text-[#FFB595]" />Testar a resposta da IA</h4>
            <div className="mt-2.5 flex flex-wrap gap-1.5">{ideias.map((i) => <button key={i} type="button" disabled={pensando} onClick={() => void perguntar(i)} className={cn(CHIP_M, "bg-white/75 text-left hover:bg-white dark:bg-black/20 dark:hover:bg-black/35")}>{i}</button>)}</div>
            <form onSubmit={(e) => { e.preventDefault(); void perguntar(pergunta); }} className="mt-2 flex gap-1.5">
                <input value={pergunta} onChange={(e) => setPergunta(e.target.value)} maxLength={300} aria-label="Outra pergunta" placeholder="Ou pergunte como a escola" className={cn(CAMPO_E, "h-11 min-w-0 flex-1 rounded-full bg-white py-0 dark:bg-[#192131]")} />
                <button type="submit" disabled={pensando || pergunta.trim().length < 3} className={cn(LARANJA, "shrink-0 px-4")}>{pensando ? <Loader2 aria-label="Pensando" className="h-4 w-4 animate-spin" /> : "Ver"}</button>
            </form>
            <div aria-live="polite">{(r || pensando) && feita && (
                <div className="mt-2.5 duration-300 animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none">
                    <p className="text-[13px] font-semibold text-[#676057] dark:text-[#d9b8a8]">{feita}</p>
                    <p className="mt-1 min-h-[43px] whitespace-pre-line rounded-[18px] rounded-tl-[5px] bg-white px-3.5 py-[11px] text-[14px] font-medium leading-[21px] [overflow-wrap:anywhere] dark:bg-[#192131]">{pensando ? "Escrevendo…" : r?.texto}</p>
                    {r && !r.sabe && !r.erro && <p className="mt-1.5 text-[13px] font-semibold leading-[18px] text-[#B23C0C] dark:text-[#FFB595]">Isto não está na ficha. Se a resposta for sempre a mesma, acrescente.</p>}
                </div>
            )}</div>
        </section>
    );
}

/** A ficha que a IA montou, peça por peça, antes de entrar no catálogo. */
export function Revisao({ ficha, faltam, ocupado, onVoltar, onMudar, onGuardar }: { ficha: NovaFicha; faltam: string[]; ocupado: boolean; onVoltar: () => void; onMudar: () => void; onGuardar: () => void }) {
    const f = lerPasseio(ficha.partes.map((p) => `## ${p.titulo}\n${p.texto}`).join("\n\n"));
    return (
        <div className="duration-500 animate-in fade-in slide-in-from-bottom-4 motion-reduce:animate-none">
            <div className="mb-3 flex items-center gap-2.5"><Voltar onClick={onVoltar} /><h3 className="font-titulo text-[16px] font-semibold">Confira antes de guardar</h3></div>
            <div className="mb-3 h-[150px] overflow-hidden rounded-[22px]"><Desenho d={ficha.desenho ?? "onibus"} /></div>
            <h3 className="font-titulo text-[23px] font-semibold leading-[29px] tracking-[-0.025em] [overflow-wrap:anywhere]">{ficha.nome || "Sem nome"}</h3>
            {faltam.length > 0 && <Recado className="mt-3">O material não diz {faltam.join(", ").replace(/, ([^,]*)$/, " nem $1")}. Complete em Mudar, ou a IA vai dizer à escola que confirma.</Recado>}
            <Miolo f={f} />
            <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={onGuardar} disabled={ocupado || !ficha.nome.trim()} className={cn(LARANJA, "flex-1")}>{ocupado && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Guardar o passeio</button><button type="button" onClick={onMudar} disabled={ocupado} className={CLARO}>Mudar</button></div>
        </div>
    );
}

// ------------------------------------------------------------------- mudar
/** `lista`: um por linha. O traço do catálogo fica por nossa conta. */
const FIXAS: { re: RegExp; titulo: string; rotulo: string; ajuda: string; lista?: true }[] = [
    { re: /^(descri|sinopse|sobre)/i, titulo: "Descrição", rotulo: "O que tem", ajuda: "O que é, onde fica, idade e horário" },
    { re: /^(pacote|incluso|o passeio inclui)/i, titulo: "Pacote Incluso", rotulo: "O que está incluso", ajuda: "Um por linha", lista: true },
    { re: /^(valor|pre[cç]o|combos)/i, titulo: "Valores", rotulo: "Valores", ajuda: "Um por linha, como “Visita livre: R$ 166,90 por aluno”", lista: true },
    { re: /^s[oó] d?a equipe/i, titulo: "Só da equipe", rotulo: "Só a equipe vê", ajuda: "Mínimo de pagantes, ônibus, comissão", lista: true },
];
type Editavel = Parte & { chave: number; /** Como veio do catálogo, para o que ninguém mexeu voltar igual. */ veio?: { aqui: string; texto: string } };
const ehLista = (titulo: string) => FIXAS.some((f) => f.lista && f.re.test(titulo)), semTraco = (t: string) => t.replace(/^[-•]\s+/gm, ""), comTraco = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => (/^([-•]\s|\*)/.test(l) ? l : `- ${l}`)).join("\n");
/** As três partes que a IA mais usa aparecem sempre, mesmo vazias: é por elas que se completa a ficha. */
function paraEditar(partes: Parte[]): Editavel[] {
    const tem = (i: number) => partes.some((p) => FIXAS[i].re.test(p.titulo) || (i === 0 && !p.titulo)), novas = [0, 1, 2].filter((i) => !tem(i)).map((i) => ({ titulo: FIXAS[i].titulo, texto: "" }));
    return [...novas.filter((n) => n.titulo === "Descrição"), ...partes, ...novas.filter((n) => n.titulo !== "Descrição")].map((p, chave) => { const aqui = ehLista(p.titulo) ? semTraco(p.texto) : p.texto; return { titulo: p.titulo, texto: aqui, chave, veio: { aqui, texto: p.texto } }; });
}
export function Edicao({ inicial, tipos, nova, ocupado, onMexer, onVoltar, onGuardar }: { inicial: NovaFicha; tipos: Tipo[]; nova: boolean; ocupado: boolean; /** A pessoa mudou algo e ainda não guardou. */ onMexer: () => void; onVoltar: () => void; onGuardar: (f: NovaFicha) => void }) {
    const [f, setF] = useState(() => ({ ...inicial, partes: paraEditar(inicial.partes) })), id = useId();
    const parte = (chave: number, m: Partial<Parte>) => setF((x) => ({ ...x, partes: x.partes.map((p) => (p.chave === chave ? { ...p, ...m } : p)) }));
    const rotulo = "mb-1.5 mt-4 flex flex-wrap items-baseline gap-x-2 text-[13.5px] font-bold";
    return (
        <form onSubmit={(e) => { e.preventDefault(); onGuardar({ ...f, partes: f.partes.map(({ titulo, texto, chave, veio }) => ({ titulo: titulo.trim() || (chave < 0 ? "Observações" : ""), texto: veio?.aqui === texto ? veio.texto : ehLista(titulo) ? comTraco(texto) : texto })) }); }} onChange={onMexer} className="duration-300 animate-in fade-in motion-reduce:animate-none">
            <div className="mb-1 flex items-center gap-2.5"><Voltar onClick={onVoltar} /><h3 className="min-w-0 truncate font-titulo text-[16px] font-semibold">{nova ? "Novo passeio" : `Mudar ${inicial.nome}`}</h3></div>
            <label htmlFor={`${id}n`} className={rotulo}>Nome</label><input id={`${id}n`} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={160} required className={cn(CAMPO_E, "h-[46px] py-0 font-semibold")} />
            <label htmlFor={`${id}t`} className={rotulo}>Tipo</label><select id={`${id}t`} value={f.categoria ?? ""} onChange={(e) => setF({ ...f, categoria: e.target.value || null })} className={cn(ESCOLHE, "h-[46px] w-full rounded-[18px] text-[14.5px]")}><option value="">Sem tipo</option>{tipos.map((t) => <option key={t.slug} value={t.slug}>{t.nome}</option>)}</select>
            <div role="group" aria-label="Desenho"><p className={rotulo}>Desenho</p><div className="grid grid-cols-4 gap-1.5">{ILUSTRACOES.map(([d, nome]) => <button key={d} type="button" aria-pressed={f.desenho === d} aria-label={nome} title={nome} onClick={() => setF({ ...f, desenho: d })} className={cn("h-[52px] overflow-hidden rounded-[13px] transition-[box-shadow,opacity]", FOCO, f.desenho === d ? "shadow-[0_0_0_3px_#FF6B2C]" : "opacity-75 hover:opacity-100")}><Desenho d={d} /></button>)}</div></div>
            {f.partes.map((p) => {
                const fixa = FIXAS.find((x, i) => x.re.test(p.titulo) || (i === 0 && !p.titulo && p.chave >= 0)), nomeDaParte = fixa?.rotulo ?? p.titulo;
                return (
                    <div key={p.chave}>
                        {fixa ? <label htmlFor={`${id}p${p.chave}`} className={rotulo}>{fixa.rotulo}<span className={cn("text-[13px] font-medium", MUDO)}>{fixa.ajuda}</span></label> : <div className="mb-1.5 mt-4 flex items-center gap-1.5"><input value={p.titulo} onChange={(e) => parte(p.chave, { titulo: e.target.value })} maxLength={80} aria-label="Título da parte" placeholder="Título, como Cardápio" className={cn(CAMPO_E, "h-10 min-w-0 flex-1 rounded-[14px] px-3 py-0 text-[13.5px] font-bold")} /><button type="button" onClick={() => setF((x) => ({ ...x, partes: x.partes.filter((y) => y.chave !== p.chave) }))} aria-label={`Tirar ${p.titulo || "esta parte"}`} title="Tirar" className={REDONDO}><X aria-hidden className="h-[17px] w-[17px]" /></button></div>}
                        <textarea id={`${id}p${p.chave}`} value={p.texto} onChange={(e) => parte(p.chave, { texto: e.target.value })} aria-label={fixa ? undefined : nomeDaParte || "Texto da parte"} className={cn(CAMPO_E, "field-sizing-content max-h-[50dvh] min-h-[76px] resize-y text-[14px]")} />
                    </div>
                );
            })}
            <button type="button" onClick={() => setF((x) => ({ ...x, partes: [...x.partes, { titulo: "", texto: "", chave: -1 - x.partes.length }] }))} className={cn(CHIP_M, "mt-3")}><Plus aria-hidden className="h-4 w-4" />Outra parte</button>
            <div className="sticky bottom-0 -mx-[18px] -mb-[18px] mt-4 flex gap-2 rounded-b-[28px] border-t border-[#E6DDCD] bg-white px-[18px] py-3.5 dark:border-[#2d3347] dark:bg-[#192131]"><button type="submit" disabled={ocupado || f.nome.trim().length < 2} className={cn(LARANJA, "flex-1")}>{ocupado && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Guardar</button><button type="button" onClick={onVoltar} disabled={ocupado} className={CLARO}>Cancelar</button></div>
        </form>
    );
}
