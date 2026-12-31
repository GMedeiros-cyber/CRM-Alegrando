"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Loader2, Minus, Plus, Sparkles, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARTAO, ENTRA, MUDO, PRETO, REDONDO, TITULO, Voltar } from "@/components/agenda/partes";
import { BOTAO_NEUTRO, BOTAO_PRINCIPAL, FOCO } from "@/components/ui/janela";
import type { MudancaDaTarefa } from "@/lib/actions/tarefas";
import { DIAS_LONGOS, diaDaSemana, faltam, maiuscula, porExtenso, semanaDe } from "@/lib/agenda";
import { CANAL_ATIVO } from "@/lib/canal";
import { somarDias, type EtapaDoQuadro } from "@/lib/quadro";
import { diaEMes, primeiroNome, quando, SITUACOES, type LinhaDoPasseio, type Passeio, type Passo, type Situacao, type Tarefa } from "@/lib/tarefas";
import { ehDe, feitasNoDia, NINGUEM } from "./contas";
import { Bola, corDoPasseio, DiaDoPasseio, EscolherDia, opcao, plural, Rosto, SEM_COR, useCampoVivo, type PessoaNaTela } from "./partes";

const DESTAQUE = "font-titulo text-[56px] font-semibold leading-[54px] tracking-[-0.05em]";
const ROTULO = "mb-[7px] ml-0.5 mt-4 block text-[13px] font-bold";
const conversa = (telefone: string) => `/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(telefone)}`;
const Perguntar = ({ sobre, onClick }: { sobre: string; onClick: () => void }) => <button type="button" onClick={onClick} aria-label={`Perguntar ao assistente sobre ${sobre}`} title="Perguntar ao assistente" className={cn(REDONDO, "bg-[#171614] text-[#FF6B2C] hover:bg-[#2E2B27] dark:bg-[#0c1220] dark:hover:bg-[#2d3347]")}><Sparkles className="h-[18px] w-[18px]" /></button>;

function LinhaDoPasseioPerto({ p, etapas, hoje, invertida, className, onAbrir }: { p: Passeio; etapas: EtapaDoQuadro[]; hoje: string; /** Escola em cima. */ invertida?: boolean; className?: string; onAbrir: () => void }) {
    const linhas = invertida ? [p.escola.nome, `${p.titulo} ${faltam(p.dia, hoje)}`] : [`${p.titulo}, ${faltam(p.dia, hoje)}`, [p.escola.nome, p.alunos && `${p.alunos} alunos`].filter(Boolean).join(", ")];
    return <button type="button" onClick={onAbrir} className={cn("flex min-h-[58px] items-center gap-3 rounded-[18px] px-2 py-1.5 text-left transition-colors", FOCO, className)}><DiaDoPasseio dia={p.dia} cor={corDoPasseio(p, etapas)} /><span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-bold leading-5">{linhas[0]}</span><span className={cn("block truncate text-[13px] leading-[18px]", MUDO)}>{linhas[1]}</span></span></button>;
}

/** Hoje, o passeio mais perto e quanto cada pessoa tem na semana. */
export function Resumo({ tarefas, grade, pessoas, pessoa, etapas, hoje, onPessoa, onEscola, className }: { tarefas: Tarefa[]; grade: LinhaDoPasseio[]; pessoas: PessoaNaTela[]; pessoa: string | null; etapas: EtapaDoQuadro[]; hoje: string; onPessoa: (id: string) => void; onEscola: (eventoId: string) => void; className?: string }) {
    const minhas = tarefas.filter((t) => ehDe(t, pessoa)), ate = (t: Tarefa, dia: string) => t.situacao !== "feito" && !!t.prazo && t.prazo <= dia, agora = minhas.filter((t) => ate(t, hoje)), atrasadas = agora.filter((t) => t.prazo! < hoje).length, feitas = feitasNoDia(minhas, hoje).length, total = agora.length + feitas;
    const perto = grade.find((l) => !l.pronta && l.total > 0), falta = perto?.casas.find((c) => c.tarefa && c.tarefa.situacao !== "feito"), fim = semanaDe(hoje)[6];
    const semana = pessoas.map((p) => ({ p, n: tarefas.filter((t) => t.quem.includes(p.id) && ate(t, fim)).length })), soltas = tarefas.filter((t) => !t.quem.length && ate(t, fim)).length, maior = Math.max(1, soltas, ...semana.map((x) => x.n)), nome = pessoas.find((p) => p.id === pessoa)?.nome;
    const barra = (n: number, cor: string) => <span className="h-[9px] flex-1 overflow-hidden rounded-full bg-[#EFE8DB] dark:bg-[#2d3347]"><span style={{ width: `${(n / maior) * 100}%`, backgroundColor: cor }} className="block h-full rounded-full transition-[width] duration-500" /></span>;
    const linha = (ligada: boolean) => cn("-mx-2 flex min-h-[46px] w-[calc(100%+16px)] items-center gap-[11px] rounded-[16px] px-2 py-[3px] text-left text-[14px] font-bold transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#141c2c]", FOCO, ligada && "bg-[#EFE8DB] dark:bg-[#2d3347]");
    return (
        <div className={cn("min-w-0 gap-3", className)}>
            <section aria-label="Resumo de hoje" className={cn(PRETO, ENTRA)}>
                <h2 className={TITULO}>Hoje{nome ? `, ${primeiroNome(nome)}` : pessoa === NINGUEM ? ", sem ninguém" : ""}</h2>
                <p className="mt-2 flex items-end gap-2"><span className={cn(DESTAQUE, "tabular-nums")}>{agora.length}</span><span className="font-titulo text-[16px] font-semibold leading-6">para fazer</span></p>
                {/* Muitas viram uma barra só: trinta risquinhos não dizem nada. */}
                {total > 12 ? <div aria-hidden className="mb-3 mt-3.5 h-[26px] overflow-hidden rounded-[9px] bg-[#38342e] dark:bg-[#2d3347]"><div style={{ width: `${(feitas / total) * 100}%` }} className="h-full bg-[#FF6B2C] transition-[width] duration-500" /></div>
                    : <div aria-hidden className="mb-3 mt-3.5 flex gap-1">{Array.from({ length: Math.max(total, 1) }, (_, i) => <span key={i} className="h-[26px] flex-1 overflow-hidden rounded-[9px] bg-[#38342e] dark:bg-[#2d3347]">{i < feitas && <span className="block h-full bg-[#FF6B2C] duration-500 animate-in slide-in-from-left-full motion-reduce:animate-none" />}</span>)}</div>}
                <p className="text-[14px] font-bold leading-5">{plural(feitas, "feita", "feitas")}{atrasadas > 0 && `, ${plural(atrasadas, "atrasada", "atrasadas")}`}</p>
            </section>
            {perto && (
                <section aria-label="Passeio mais perto" className={cn(CARTAO, ENTRA, "delay-75")}>
                    <h2 className={TITULO}>Passeio mais perto</h2>
                    <LinhaDoPasseioPerto p={perto.passeio} etapas={etapas} hoje={hoje} onAbrir={() => onEscola(perto.passeio.eventoId)} className="-mx-2 mt-1 w-[calc(100%+16px)] hover:bg-[#F6F1E7] dark:hover:bg-[#141c2c]" />
                    <Trilho l={perto} className="mb-2 mt-2.5" />
                    <p className="text-[14px] font-bold leading-5">Falta {falta!.passo.nome.toLocaleLowerCase("pt-BR")}</p>
                </section>
            )}
            {(pessoas.length > 0 || soltas > 0) && (
                <section aria-label="Esta semana, por pessoa" className={cn(CARTAO, ENTRA, "delay-150")}>
                    <h2 className={cn(TITULO, "mb-1.5")}>Esta semana, por pessoa</h2>
                    {semana.map(({ p, n }) => <button key={p.id} type="button" aria-pressed={pessoa === p.id} aria-label={`Só ${p.nome}, ${plural(n, "tarefa", "tarefas")} nesta semana`} onClick={() => onPessoa(p.id)} className={linha(pessoa === p.id)}><Rosto pessoa={p} /><span className="w-[72px] shrink-0 truncate">{primeiroNome(p.nome)}</span>{barra(n, p.cor)}<span className="min-w-4 text-right tabular-nums">{n}</span></button>)}
                    {soltas > 0 && <button type="button" aria-pressed={pessoa === NINGUEM} aria-label={`Sem ninguém, ${plural(soltas, "tarefa", "tarefas")} nesta semana`} onClick={() => onPessoa(NINGUEM)} className={linha(pessoa === NINGUEM)}><Rosto pessoa={null} /><span className="w-[72px] shrink-0 truncate">Ninguém</span>{barra(soltas, SEM_COR)}<span className="min-w-4 text-right tabular-nums">{soltas}</span></button>}
                </section>
            )}
        </div>
    );
}
const Trilho = ({ l, className }: { l: LinhaDoPasseio; className?: string }) => <div aria-hidden className={cn("flex gap-[3px]", className)}>{l.casas.filter((c) => c.tarefa).map((c, i) => <span key={c.passo.id} className="h-[7px] flex-1 overflow-hidden rounded-full bg-[#E6DDCD] dark:bg-[#2d3347]">{c.tarefa!.situacao === "feito" && <span style={{ animationDelay: `${i * 70}ms` }} className="block h-full rounded-full bg-[#171614] duration-500 animate-in slide-in-from-left-full fill-mode-both motion-reduce:animate-none dark:bg-white" />}</span>)}</div>;

export function DaTarefa({ t, passo, passeio, pessoas, etapas, hoje, voltar, onVoltar, onMudar, onSituar, onMarcar, onApagar, onEscola, onPerguntar }: {
    t: Tarefa; /** O passo de que ela nasceu. */ passo: Passo | undefined; passeio: Passeio | undefined; pessoas: PessoaNaTela[]; etapas: EtapaDoQuadro[]; hoje: string; voltar?: string; onVoltar: () => void;
    onMudar: (m: MudancaDaTarefa, frase?: string) => Promise<boolean>; onSituar: (s: Situacao) => void; onMarcar: (onde: HTMLElement) => void; onApagar: () => void; onEscola: (eventoId: string) => void; onPerguntar: () => void;
}) {
    const nome = useCampoVivo(t.texto, (texto) => onMudar({ texto }), (v) => !!v.trim()), obs = useCampoVivo(t.observacao, (observacao) => onMudar({ observacao })), feita = t.situacao === "feito";
    const sexta = proximo(5, hoje), segunda = proximo(1, hoje), dias: [string, string][] = [["Hoje", hoje], ["Amanhã", somarDias(hoje, 1)], ...[sexta, segunda].filter((d) => d > somarDias(hoje, 1)).sort().map((d): [string, string] => [maiuscula(DIAS_LONGOS[diaDaSemana(d)]), d])];
    const paraDia = (prazo: string | null) => { if (prazo !== t.prazo) void onMudar({ prazo }, prazo ? `${t.texto}: ${quando(prazo, hoje).toLocaleLowerCase("pt-BR")}` : `${t.texto}: sem dia`); };
    const quem = (p: PessoaNaTela) => { const tem = t.quem.includes(p.id); void onMudar({ quem: tem ? t.quem.filter((x) => x !== p.id) : [...t.quem, p.id] }, tem ? `${primeiroNome(p.nome)} saiu da tarefa` : `${primeiroNome(p.nome)} faz: ${t.texto}`); };
    return (
        <>
            <div className="mb-3 flex items-center gap-2.5"><Voltar onClick={onVoltar} rotulo={voltar} /><h2 className={cn(TITULO, "min-w-0 flex-1")}>Tarefa</h2><Perguntar sobre="esta tarefa" onClick={onPerguntar} /></div>
            <textarea {...nome} rows={1} maxLength={500} aria-label="O que precisa ser feito" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} className={cn("-mx-1.5 block w-[calc(100%+12px)] resize-none rounded-[12px] border-0 bg-transparent px-1.5 py-0.5 font-titulo text-[21px] font-semibold leading-7 tracking-[-0.02em] transition-colors [field-sizing:content] hover:bg-[#F6F1E7] dark:hover:bg-[#1e2536]", FOCO)} />
            {passo && <p className={cn("mt-0.5 text-[14px] leading-5", MUDO)}>Do roteiro, {passo.diasAntes ? `${plural(passo.diasAntes, "dia", "dias")} antes do passeio` : "no dia do passeio"}</p>}
            {t.escola && (passeio ? <LinhaDoPasseioPerto p={passeio} etapas={etapas} hoje={hoje} invertida onAbrir={() => onEscola(passeio.eventoId)} className="mt-3 w-full bg-[#EFE8DB] hover:bg-[#E6DDCD] dark:bg-[#1e2536] dark:hover:bg-[#2d3347]" /> : <p className="mt-3 truncate rounded-[18px] bg-[#EFE8DB] px-3.5 py-3 text-[14px] font-bold dark:bg-[#1e2536]">{t.escola.nome}</p>)}
            <div role="group" aria-label="Situação" className="mt-3.5 flex gap-1 rounded-[16px] bg-[#EFE8DB] p-1 dark:bg-[#1e2536]">
                {SITUACOES.map((s) => <button key={s.id} type="button" aria-pressed={t.situacao === s.id} onClick={() => { if (t.situacao !== s.id) onSituar(s.id); }} className={cn("h-10 flex-1 rounded-[13px] text-[13.5px] font-bold transition-colors", FOCO, t.situacao === s.id ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]")}>{s.nome}</button>)}
            </div>
            <span className={ROTULO}>Dia{t.prazo && <span className={cn("font-medium", !feita && t.prazo < hoje ? "text-[#B23C0C] dark:text-[#FFB595]" : MUDO)}>, {!feita && t.prazo < hoje && "era para "}{porExtenso(t.prazo)}</span>}</span>
            <div role="group" aria-label="Dia" className="flex flex-wrap gap-1.5">
                {dias.map(([n, d]) => <button key={d} type="button" aria-pressed={t.prazo === d} onClick={() => paraDia(d)} className={opcao(t.prazo === d)}>{n}</button>)}
                <EscolherDia valor={t.prazo} rotulo="Outro dia" onEscolher={paraDia} className={opcao(!!t.prazo && !dias.some(([, d]) => d === t.prazo))}>{t.prazo && !dias.some(([, d]) => d === t.prazo) ? diaEMes(t.prazo, hoje) : "Outro"}</EscolherDia>
                {/* Passo do roteiro sempre tem dia: é ele que põe a data na grade de Escolas. */}
                {!t.passoId && <button type="button" aria-pressed={!t.prazo} onClick={() => paraDia(null)} className={opcao(!t.prazo)}>Sem dia</button>}
            </div>
            {pessoas.length > 0 && <><span className={ROTULO}>Quem faz</span><div role="group" aria-label="Quem faz" className="flex flex-wrap gap-1.5">{pessoas.map((p) => <button key={p.id} type="button" aria-pressed={t.quem.includes(p.id)} onClick={() => quem(p)} className={cn(opcao(t.quem.includes(p.id)), "pl-[5px]")}><Rosto pessoa={p} />{primeiroNome(p.nome)}</button>)}</div></>}
            <label className="block"><span className={ROTULO}>Observação</span><textarea {...obs} rows={2} maxLength={4000} placeholder="Detalhes para quem vai fazer" className={cn("block min-h-[70px] w-full resize-y rounded-[16px] border-0 bg-[#EFE8DB] px-3.5 py-3 text-[14px] font-medium leading-5 placeholder:text-[#676057] dark:bg-[#1e2536] dark:placeholder:text-[#a3b0c4] [@media(hover:none)]:text-[16px]", FOCO)} /></label>
            <div className="mt-3.5 flex gap-2">
                <button type="button" onClick={(e) => onMarcar(e.currentTarget)} className={cn(feita ? BOTAO_NEUTRO : BOTAO_PRINCIPAL, "min-w-0 flex-1 px-3")}>{feita ? "Voltar a fazer" : "Marcar como feita"}</button>
                {t.escola && <Link href={conversa(t.escola.telefone)} className={cn(BOTAO_NEUTRO, "px-4")}>Conversa</Link>}
                <button type="button" onClick={onApagar} aria-label={t.passoId ? "Não precisa neste passeio" : "Excluir a tarefa"} title={t.passoId ? "Não precisa neste passeio" : "Excluir"} className={cn(BOTAO_NEUTRO, "w-11 shrink-0 px-0 text-[#B23C0C] hover:bg-[#FFE7DB] dark:text-[#FFB595] dark:hover:bg-[#4d3024]")}><Trash2 className="h-[18px] w-[18px]" /></button>
            </div>
        </>
    );
}
/** A próxima sexta, ou segunda. Nunca hoje. */
const proximo = (semana: number, hoje: string) => somarDias(hoje, ((semana - diaDaSemana(hoje) + 7) % 7) || 7);

export function DaEscola({ l, soltas, etapas, hoje, voltar, onVoltar, onTarefa, onMarcar, onVarias, onVoltarPasso, onOutra, onPerguntar }: {
    l: LinhaDoPasseio; /** Tarefas da escola que não são do roteiro. */ soltas: Tarefa[]; etapas: EtapaDoQuadro[]; hoje: string; voltar?: string; onVoltar: () => void;
    onTarefa: (id: string) => void; onMarcar: (t: Tarefa, onde: HTMLElement) => void; onVarias: (ts: Tarefa[]) => void; onVoltarPasso: (p: Passo) => void; onOutra: () => void; onPerguntar: () => void;
}) {
    const { passeio: p, casas, pronta } = l, vencidas = casas.flatMap((c) => (c.tarefa && c.tarefa.situacao !== "feito" && c.tarefa.prazo && c.tarefa.prazo <= hoje ? [c.tarefa] : []));
    const linha = (t: Tarefa) => {
        const feita = t.situacao === "feito", atrasada = !feita && !!t.prazo && t.prazo < hoje;
        return (
            <li key={t.id} className="-mx-2 flex min-h-[50px] items-center gap-0.5 rounded-[16px] pl-0.5 transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#1e2536]">
                <Bola feita={feita} urgente={atrasada} texto={t.texto} onMarcar={(e) => onMarcar(t, e.currentTarget)} />
                <button type="button" onClick={() => onTarefa(t.id)} className={cn("flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-[12px] pr-2.5 text-left text-[14px] font-semibold", FOCO, feita && MUDO)}><span className="min-w-0 flex-1 break-words leading-5">{t.texto}</span><span className={cn("shrink-0 text-[13px] font-bold", atrasada ? "text-[#B23C0C] dark:text-[#FFB595]" : MUDO)}>{feita ? "" : t.situacao === "fazendo" ? "Fazendo" : t.prazo ? quando(t.prazo, hoje) : "Sem dia"}</span></button>
            </li>
        );
    };
    return (
        <>
            <div className="mb-3 flex items-center gap-2.5"><Voltar onClick={onVoltar} rotulo={voltar} /><h2 className={cn(TITULO, "min-w-0 flex-1")}>Roteiro</h2><Perguntar sobre="esta escola" onClick={onPerguntar} /></div>
            <div style={{ backgroundColor: pronta ? "#9AD4B4" : corDoPasseio(p, etapas) }} className="rounded-[22px] p-4 text-[#171614]">
                <p className="break-words font-titulo text-[22px] font-semibold leading-7 tracking-[-0.02em]">{p.titulo}</p><p className="break-words text-[14px] font-semibold leading-5">{p.escola.nome}</p>
                <div className="mt-3.5 flex flex-wrap items-baseline justify-between gap-x-4 font-titulo text-[15px] font-semibold leading-[22px]"><span>{maiuscula(porExtenso(p.dia))}</span><span>{faltam(p.dia, hoje)}</span></div>
            </div>
            <ul aria-label="Roteiro" className="mt-2.5">{casas.map((c) => c.tarefa ? linha(c.tarefa) : <li key={c.passo.id} className={cn("flex min-h-[50px] items-center gap-3 pl-1 text-[14px] font-semibold", MUDO)}><Minus aria-hidden className="mx-1.5 h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 break-words leading-5">{c.passo.nome}<span className="block text-[13px] font-medium">Não precisa neste passeio</span></span><button type="button" onClick={() => onVoltarPasso(c.passo)} aria-label={`Voltar a pedir ${c.passo.nome}`} className={cn("h-10 shrink-0 rounded-full px-3 text-[13px] font-bold hover:bg-[#EFE8DB] dark:hover:bg-[#2d3347]", FOCO)}>Voltar a pedir</button></li>)}</ul>
            {/* Passeio que já existia quando o roteiro chegou aparece todo atrasado: um toque resolve. */}
            {vencidas.length > 1 && <button type="button" onClick={() => onVarias(vencidas)} className={cn("mt-1 flex min-h-11 items-center gap-2 rounded-full px-1 text-left text-[13.5px] font-bold text-[#B23C0C] hover:underline dark:text-[#FFB595]", FOCO)}><Check className="h-4 w-4 shrink-0" />Os {vencidas.length} até hoje já foram feitos</button>}
            {soltas.length > 0 && <><h3 className={cn(TITULO, "mt-3 text-[14px]")}>Outras desta escola</h3><ul aria-label="Outras desta escola">{soltas.map(linha)}</ul></>}
            <div className="mt-3.5 flex gap-2"><Link href={conversa(p.escola.telefone)} className={cn(BOTAO_PRINCIPAL, "min-w-0 flex-1 px-3")}>Abrir conversa</Link><button type="button" onClick={onOutra} className={cn(BOTAO_NEUTRO, "px-4")}>Outra tarefa</button></div>
            <Link href={`/agenda?eventId=${encodeURIComponent(p.eventoId)}`} className={cn("mt-1.5 flex min-h-10 items-center justify-center rounded-full text-[13.5px] font-bold hover:underline", MUDO, FOCO)}>Ver na Agenda</Link>
        </>
    );
}

export function DoRoteiro({ passos, pessoas, onVoltar, onSalvar, onTirar }: { passos: Passo[]; pessoas: PessoaNaTela[]; onVoltar: () => void; onSalvar: (id: string | null, d: Omit<Passo, "id">, frase: string) => Promise<boolean>; onTirar: (p: Passo) => Promise<boolean> }) {
    const [novo, setNovo] = useState(""), [indo, setIndo] = useState(false), [aberto, setAberto] = useState<string | null>(null);
    async function incluir(e: React.FormEvent) {
        e.preventDefault();
        const nome = novo.trim();
        if (!nome || indo) return;
        setIndo(true);
        if (await onSalvar(null, { nome, diasAntes: 7, quem: [] }, `${nome} entrou no roteiro de todas`)) setNovo("");
        setIndo(false);
    }
    return (
        <>
            <div className="mb-2 flex items-center gap-2.5"><Voltar onClick={onVoltar} /><h2 className={TITULO}>Roteiro do passeio</h2></div>
            <p className={cn("mb-2 text-[14px] leading-5", MUDO)}>Quando um passeio entra na agenda, estas tarefas nascem sozinhas, cada uma no seu dia. Mudar aqui muda também as que estão abertas.</p>
            <ul>{passos.map((p) => <PassoDoRoteiro key={p.id} p={p} pessoas={pessoas} aberto={aberto === p.id} onAbrir={() => setAberto(aberto === p.id ? null : p.id)} onSalvar={(d, frase) => onSalvar(p.id, d, frase)} onTirar={() => onTirar(p)} />)}</ul>
            <form onSubmit={(e) => void incluir(e)} className="mt-3 flex gap-2"><input value={novo} onChange={(e) => setNovo(e.target.value)} maxLength={80} aria-label="Outro passo" placeholder="Outro passo" className={cn("h-[46px] min-w-0 flex-1 rounded-[16px] border-0 bg-[#EFE8DB] px-3.5 text-[15px] font-semibold placeholder:font-medium placeholder:text-[#676057] dark:bg-[#1e2536] dark:placeholder:text-[#a3b0c4] [@media(hover:none)]:text-[16px]", FOCO)} /><button type="submit" disabled={!novo.trim() || indo} className={cn(BOTAO_NEUTRO, "h-[46px]")}>{indo && <Loader2 className="h-4 w-4 animate-spin" />}Incluir</button></form>
        </>
    );
}
function PassoDoRoteiro({ p, pessoas, aberto, onAbrir, onSalvar, onTirar }: { p: Passo; pessoas: PessoaNaTela[]; aberto: boolean; onAbrir: () => void; onSalvar: (d: Omit<Passo, "id">, frase: string) => Promise<boolean>; onTirar: () => Promise<boolean> }) {
    // Cinco toques no "mais" são uma mudança só: salva quando a pessoa para.
    const [dias, setDias] = useState<number | null>(null), pendente = useRef<number | null>(null), relogio = useRef<ReturnType<typeof setTimeout>>(undefined), atual = useRef({ p, onSalvar });
    useEffect(() => { atual.current = { p, onSalvar }; });
    const guardar = useRef(async () => {
        clearTimeout(relogio.current);
        const n = pendente.current, { p: x, onSalvar: salvar } = atual.current;
        pendente.current = null;
        if (n !== null && n !== x.diasAntes) await salvar({ nome: x.nome, diasAntes: n, quem: x.quem }, `${x.nome}: ${n ? `${plural(n, "dia", "dias")} antes` : "no dia do passeio"}`);
        if (pendente.current === null) setDias(null);
    });
    useEffect(() => { const g = guardar.current; return () => void g(); }, []);
    const valor = dias ?? p.diasAntes, andar = (n: number) => { const v = Math.max(0, Math.min(365, (pendente.current ?? valor) + n)); setDias(pendente.current = v); clearTimeout(relogio.current); relogio.current = setTimeout(() => void guardar.current(), 800); };
    const nome = useCampoVivo(p.nome, (v) => onSalvar({ nome: v.trim(), diasAntes: valor, quem: p.quem }, "Guardado"), (v) => !!v.trim());
    return (
        <li className={cn("-mx-2 rounded-[18px] px-2 transition-colors", aberto && "bg-[#F6F1E7] pb-3 dark:bg-[#1e2536]")}>
            <div className="flex min-h-[54px] items-center gap-1.5 py-1">
                <button type="button" aria-expanded={aberto} aria-label={`Editar ${p.nome}`} onClick={onAbrir} className={cn("flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-[12px] text-left", FOCO)}><span className="min-w-0 flex-1"><span className="block break-words text-[14px] font-semibold leading-[19px]">{p.nome}</span><span className={cn("block truncate text-[13px] leading-[18px]", MUDO)}>{valor === 1 ? "dia" : "dias"} antes{p.quem.length > 0 && `, ${p.quem.flatMap((id) => pessoas.find((x) => x.id === id)?.nome ?? []).map(primeiroNome).join(" e ")}`}</span></span><ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 transition-transform", MUDO, aberto && "rotate-180")} /></button>
                <button type="button" onClick={() => andar(-1)} disabled={valor <= 0} aria-label={`Menos dias: ${p.nome}`} className={cn(REDONDO, "disabled:opacity-40 dark:bg-[#2d3347]")}><Minus className="h-4 w-4" /></button>
                <span aria-live="polite" className="min-w-[28px] text-center font-titulo text-[16px] font-semibold tabular-nums">{valor}</span>
                <button type="button" onClick={() => andar(1)} disabled={valor >= 365} aria-label={`Mais dias: ${p.nome}`} className={cn(REDONDO, "disabled:opacity-40 dark:bg-[#2d3347]")}><Plus className="h-4 w-4" /></button>
            </div>
            {aberto && (
                <div className="duration-200 animate-in fade-in motion-reduce:animate-none">
                    <input {...nome} maxLength={80} aria-label="Nome do passo" className={cn("h-11 w-full rounded-[14px] border-0 bg-white px-3 text-[14px] font-semibold dark:bg-[#141c2c] [@media(hover:none)]:text-[16px]", FOCO)} />
                    {pessoas.length > 0 && <div role="group" aria-label={`Quem faz ${p.nome}`} className="mt-2 flex flex-wrap gap-1.5">{pessoas.map((x) => { const tem = p.quem.includes(x.id); return <button key={x.id} type="button" aria-pressed={tem} onClick={() => void onSalvar({ nome: p.nome, diasAntes: valor, quem: tem ? p.quem.filter((q) => q !== x.id) : [...p.quem, x.id] }, tem ? `${p.nome}: sem ${primeiroNome(x.nome)}` : `${p.nome}: ${primeiroNome(x.nome)}`)} className={cn(opcao(tem), "pl-[5px]", !tem && "bg-white dark:bg-[#2d3347]")}><Rosto pessoa={x} />{primeiroNome(x.nome)}</button>; })}</div>}
                    <button type="button" onClick={() => void onTirar()} className={cn("mt-1.5 flex min-h-10 items-center gap-2 rounded-full px-1 text-[13.5px] font-bold text-[#B23C0C] hover:underline dark:text-[#FFB595]", FOCO)}><Trash2 className="h-4 w-4" />Tirar do roteiro de todas</button>
                </div>
            )}
        </li>
    );
}
