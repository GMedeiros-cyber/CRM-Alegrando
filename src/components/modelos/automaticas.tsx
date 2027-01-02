"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Loader2, Plus, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARTAO, MUDO, TITULO } from "@/components/agenda/partes";
import { CAMPO_E, CLARO, LARANJA, Sigla, useEscrita } from "@/components/emails/partes";
import { Switch } from "@/components/ui/switch";
import { FOCO } from "@/components/ui/janela";
import { guardarTexto, mudarAutomatica, pedirMensagem, pularEnvio, type DadosDasAutomaticas } from "@/lib/actions/automaticas";
import { arrumarMensagem, desconhecidos, DIAS_PARA_ESCOLHER, HORAS_DO_ENVIO, problemaDaMensagem, type Regra, type TipoAutomatico } from "@/lib/automaticas";
import type { Fila, NaFila } from "@/lib/automaticas-dados";
import { CANAL_ATIVO } from "@/lib/canal";
import { dataCurta } from "@/lib/ficha";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { catalogoDaMensagem, inserirNoCursor, partesDaMensagem, type ChaveMensagem } from "@/lib/mensagem-placeholders";
import { Estrada, type Parada } from "./estrada";
import { CHIP_M, ESCOLHE, Recado, tentar } from "./partes";

export const PARADAS = [
    { id: "avaliacao", chave: "avaliacao_mensagem", nome: "Avaliação no Google", tipo: "avaliacao" }, { id: "fotos", chave: "pos_passeio_mensagem", nome: "Fotos do passeio", tipo: null },
    { id: "followup", chave: "followup_mensagem", nome: "Voltar a falar", tipo: "followup" }, { id: "aniversario", chave: "aniversario_mensagem", nome: "Aniversário", tipo: null },
] as const satisfies readonly { id: string; chave: ChaveMensagem; nome: string; tipo: TipoAutomatico | null }[];
export type IdDaParada = (typeof PARADAS)[number]["id"];

const depois = (dias: number) => `${dias} ${dias === 1 ? "dia" : "dias"} depois`;
const horaCurta = (h: string) => h.slice(0, 5).replace(/^0/, "").replace(":00", "h").replace(":", "h");
/** "Hoje, 9h", "Segunda, 9h", "20 jan, 9h". */
function quando(dia: string, hora: string, hoje: string): string {
    const d = new Date(`${dia}T12:00:00Z`), faltam = Math.round((d.getTime() - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000), semana = d.toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" }).replace("-feira", "");
    return `${faltam <= 0 ? "Hoje" : faltam === 1 ? "Amanhã" : faltam < 7 ? semana[0].toLocaleUpperCase("pt-BR") + semana.slice(1) : dataCurta(dia, hoje)}, ${horaCurta(hora)}`;
}
const CHAVE_OK = (c: ChaveMensagem) => `crm_modelos_ok_${c}`;
const lerOk = (c: ChaveMensagem) => { try { return localStorage.getItem(CHAVE_OK(c)); } catch { return null; } };

export function Automaticas({ dados, rascunhos, onRascunho, aberta, onAbrir, onDados, certo, errado }: {
    dados: DadosDasAutomaticas; /** Textos mexidos e ainda não guardados. Ficam quando a pessoa troca de aba. */ rascunhos: Partial<Record<ChaveMensagem, string>>; onRascunho: (c: ChaveMensagem, t: string | null) => void;
    aberta: IdDaParada; onAbrir: (id: IdDaParada) => void; onDados: (f: (d: DadosDasAutomaticas) => DadosDasAutomaticas) => void; certo: (t: string, desfazer?: () => void) => void; errado: (t: string) => void;
}) {
    const parada = PARADAS.find((p) => p.id === aberta)!, { chave, tipo } = parada, salvo = dados.textos[chave], texto = rascunhos[chave] ?? salvo, regra = tipo ? dados.regras[tipo] : null, fila = tipo ? dados.filas?.[tipo] : undefined, hoje = diaEmSaoPaulo(new Date());
    const [pedido, setPedido] = useState(""), [pensando, setPensando] = useState(false), [ocupado, setOcupado] = useState(false), [aceitos, setAceitos] = useState<Partial<Record<ChaveMensagem, string>>>({}), caixa = useRef<HTMLTextAreaElement>(null), vez = useRef(0), { escrever, parar } = useEscrita(16, 3);
    const campos = catalogoDaMensagem(chave, dados.linkGoogle), ruins = desconhecidos(chave, texto), mudou = texto !== salvo, problema = problemaDaMensagem(chave, texto), deixou = problema && !problema.grave && (aceitos[chave] ?? lerOk(chave)) === texto;
    const exemplo = { nome: fila?.itens.find((i) => !i.pulada && /[a-z]/i.test(i.nome))?.nome ?? (aberta === "aniversario" ? "Maria Fernanda" : "Colégio Exemplo") };

    const paradas = PARADAS.map((p): Parada => {
        const r = p.tipo ? dados.regras[p.tipo] : null, t = rascunhos[p.chave] ?? dados.textos[p.chave];
        return { id: p.id, nome: p.nome, ligada: r ? r.ligada : p.id === "fotos", quando: p.id === "fotos" ? "Quando você mandar" : r?.ligada ? depois(r.dias) : "Desligada", comErro: !!desconhecidos(p.chave, t).length || !!problemaDaMensagem(p.chave, t)?.grave };
    });

    function abrir(id: string) { vez.current++; parar(); setPensando(false); setPedido(""); onAbrir(id as IdDaParada); }
    const por = (t: string) => onRascunho(chave, t === salvo ? null : t);
    /** O texto novo aparece sendo escrito, na caixa e no telefone. Campo pela metade não conta como erro. */
    function mostrar(t: string) { escrever(t, (ate, fim) => por(fim ? t : ate.replace(/\{[^{}]*$/, ""))); }
    async function pedir(oque: string) {
        if (!oque.trim() || pensando) return;
        const minha = ++vez.current;
        setPensando(true);
        const r = await tentar(pedirMensagem(chave, texto, oque));
        if (vez.current !== minha) return;
        setPensando(false);
        if (!r.ok) return errado(r.error);
        setPedido("");
        mostrar(r.texto);
    }
    async function guardar(c: ChaveMensagem, nome: string, t: string, desfaz = true) {
        const era = dados.textos[c];
        setOcupado(true);
        const r = await tentar(guardarTexto(c, t));
        setOcupado(false);
        if (!r.ok) return errado(r.error);
        onDados((d) => ({ ...d, textos: { ...d.textos, [c]: t } }));
        onRascunho(c, null);
        // O texto de antes com erro não volta: o servidor não aceitaria.
        certo(desfaz ? `${nome}: guardada` : `${nome}: voltou ao texto de antes`, desfaz && !desconhecidos(c, era).length ? () => void guardar(c, nome, era, false) : undefined);
    }
    async function mudarRegra(t: TipoAutomatico, parte: Partial<Regra>, diz: string | null) {
        const era = dados.regras[t];
        onDados((d) => ({ ...d, regras: { ...d.regras, [t]: { ...era, ...parte } } }));
        const r = await tentar(mudarAutomatica(t, parte));
        if (!r.ok) { onDados((d) => ({ ...d, regras: { ...d.regras, [t]: era } })); return errado(r.error); }
        onDados((d) => ({ ...d, regras: { ...d.regras, [t]: r.regra }, filas: r.filas }));
        certo(diz ?? "Voltou ao que era", diz === null ? undefined : () => void mudarRegra(t, era, null));
    }
    async function pular(i: NaFila) {
        if (!tipo) return;
        const por1 = (pulada: boolean) => onDados((d) => ({ ...d, filas: d.filas && { ...d.filas, [tipo]: { ...d.filas[tipo], itens: d.filas[tipo].itens.map((x) => (x.chave === i.chave ? { ...x, pulada } : x)) } } }));
        por1(!i.pulada);
        const r = await tentar(pularEnvio(i.chave, !i.pulada));
        if (!r.ok) { por1(i.pulada); errado(r.error); }
    }
    function inserir(campo: string) {
        const el = caixa.current, a = el?.selectionStart ?? texto.length, n = inserirNoCursor(texto, a, el?.selectionEnd ?? a, `{${campo}}`);
        por(n.texto);
        requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(n.cursor, n.cursor); });
    }

    return (
        <>
            <Estrada paradas={paradas} aberta={aberta} onAbrir={abrir} />
            <div className="grid items-start gap-3.5 @min-[900px]:grid-cols-[minmax(0,1fr)_300px] @min-[1180px]:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0">
                    <section aria-label={parada.nome} className={CARTAO}>
                        <div className="flex flex-wrap items-start justify-between gap-x-3">
                            <h2 className="font-titulo text-[21px] font-semibold leading-[27px] tracking-[-0.02em]">{parada.nome}</h2>
                            {tipo && regra && <label className="flex min-h-10 cursor-pointer items-center gap-[11px] text-[14px] font-bold">{regra.ligada ? "Ligada" : "Desligada"}<Switch checked={regra.ligada} aria-label={`${parada.nome}: ligada para todas as escolas`} onCheckedChange={(v) => void mudarRegra(tipo, { ligada: v }, v ? `${parada.nome}: ligada` : `${parada.nome}: desligada. Ninguém recebe`)} className="data-[state=checked]:bg-[#FF6B2C]" /></label>}
                        </div>
                        <div className="mb-3.5 mt-2.5 flex flex-wrap items-center gap-2 text-[14px] font-semibold leading-5">
                            {aberta === "fotos" ? "Sai quando alguém cola o link do álbum na ficha da escola." : aberta === "aniversario" ? "O envio no dia do aniversário ainda não existe. O texto já pode ficar pronto." : tipo && regra && <>
                                <select aria-label="Quando sai" value={regra.dias} onChange={(e) => void mudarRegra(tipo, { dias: Number(e.target.value) }, `${parada.nome}: ${depois(Number(e.target.value))} do passeio`)} className={ESCOLHE}>{[...new Set([...DIAS_PARA_ESCOLHER[tipo], regra.dias])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{depois(d)} do passeio</option>)}</select>
                                <select aria-label="Horário" value={regra.hora} onChange={(e) => void mudarRegra(tipo, { hora: e.target.value }, `${parada.nome}: às ${horaCurta(e.target.value)}`)} className={ESCOLHE}>{HORAS_DO_ENVIO.map((h) => <option key={h} value={h}>{horaCurta(h)}</option>)}</select>
                            </>}
                        </div>
                        {problema && !deixou && !pensando && <Recado className="mb-3" botao={problema.botao} onBotao={() => (problema.como === "arrumar" ? mostrar(arrumarMensagem(chave, texto)) : void pedir("Deixe bem mais curta, com no máximo 3 parágrafos de uma ou duas frases."))} onFechar={problema.grave ? undefined : () => { setAceitos((a) => ({ ...a, [chave]: texto })); try { localStorage.setItem(CHAVE_OK(chave), texto); } catch { /* vale só até recarregar */ } }}>{problema.texto}</Recado>}
                        <form onSubmit={(e) => { e.preventDefault(); void pedir(pedido); }} className="mb-3 flex items-center gap-2.5 rounded-[24px] bg-[#FFE7DB] py-[5px] pl-[15px] pr-[5px] ring-[1.5px] ring-inset ring-[#FFCDB3] focus-within:ring-[2.5px] focus-within:ring-[#FF6B2C] dark:bg-[#4d3024] dark:ring-[#6b4230]">
                            <Sparkles aria-hidden className="h-5 w-5 shrink-0 text-[#B23C0C] dark:text-[#FFB595]" />
                            <input value={pedido} onChange={(e) => setPedido(e.target.value)} disabled={pensando} aria-label="Pedir uma mudança para a IA" placeholder="Peça: mais curta e sem emoji" className="h-11 min-w-0 flex-1 bg-transparent text-[15px] font-semibold outline-none placeholder:font-medium placeholder:text-[#676057] dark:placeholder:text-[#d9b8a8] [@media(hover:none)]:text-[16px]" />
                            <button type="submit" disabled={pensando || !pedido.trim()} className={cn(LARANJA, "min-w-[88px] shrink-0")}>{pensando ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" /><span className="sr-only">Escrevendo</span></> : "Mudar"}</button>
                        </form>
                        <textarea ref={caixa} value={texto} onChange={(e) => { parar(); por(e.target.value); }} aria-label="Texto da mensagem" aria-invalid={!!ruins.length} maxLength={4000} className={cn(CAMPO_E, "field-sizing-content max-h-[50dvh] min-h-[150px] resize-y rounded-[20px] px-4 py-3.5 font-medium leading-[23px]", pensando && "opacity-60")} />
                        <div className="mt-2.5 flex flex-wrap gap-1.5">{campos.map((c) => <button key={c.chave} type="button" onClick={() => inserir(c.chave)} className={CHIP_M}><Plus aria-hidden className="h-[15px] w-[15px]" />{c.rotulo}</button>)}</div>
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                            <button type="button" disabled={!mudou || !!ruins.length || ocupado || pensando || !texto.trim()} onClick={() => void guardar(chave, parada.nome, texto)} className={cn(LARANJA, "max-@min-[760px]:flex-1")}>Guardar</button>
                            {mudou && <button type="button" onClick={() => { parar(); onRascunho(chave, null); }} className={CLARO}>Voltar ao de antes</button>}
                            <span role="status" className={cn("ml-auto text-[13.5px] font-semibold", ruins.length ? "text-[#B23C0C] dark:text-[#FFB595]" : MUDO)}>{ruins.length ? `Não reconheço ${ruins[0].slice(0, 26)}${ruins[0].length > 26 ? "…" : ""}` : !texto.trim() ? "Escreva a mensagem" : mudou ? "Ainda não guardado" : "Guardado"}</span>
                        </div>
                    </section>
                    {tipo && (regra?.ligada ? <Proximas key={tipo} fila={dados.filas === null ? null : fila} hoje={hoje} onPular={(i) => void pular(i)} /> : <p className={cn("px-2 pt-4 text-[14px] font-semibold", MUDO)}>Desligada, nenhuma escola recebe. Quem passar do dia enquanto isso fica de fora.</p>)}
                </div>

                <div aria-label="Como a escola recebe" role="group" className={cn("mx-auto w-full max-w-[340px] rounded-[38px] bg-[#171614] p-[9px] duration-500 animate-in fade-in slide-in-from-bottom-4 motion-reduce:animate-none @min-[900px]:sticky @min-[900px]:top-4 dark:bg-[#0c1220]")}>
                    <div className="flex min-h-[330px] flex-col overflow-hidden rounded-[30px] bg-[#EDE4D3] text-[#171614] @min-[900px]:h-[min(560px,calc(100dvh-60px))] @min-[900px]:min-h-[400px]">
                        <div className="flex items-center gap-2.5 bg-white px-3.5 py-3"><Sigla nome={exemplo.nome} pequena /><span className="min-w-0"><b className="block truncate text-[14px] font-bold leading-[18px]">{exemplo.nome}</b><small className="block text-[12.5px] leading-4 text-[#676057]">Como a escola recebe</small></span></div>
                        <div className="flex flex-1 flex-col overflow-y-auto px-3 py-3.5 [scrollbar-width:none]">
                            <div key={aberta} className="ml-[26px] mt-auto whitespace-pre-wrap rounded-[18px] rounded-br-[5px] bg-[#DDF3CF] px-3 pb-2 pt-2.5 text-[14px] leading-5 [overflow-wrap:anywhere] motion-safe:origin-bottom-right motion-safe:animate-[balao-chega_.5s_cubic-bezier(.2,1.4,.4,1)_both]">
                                {partesDaMensagem(texto, campos).map((p, i) => p.tipo === "texto" ? p.valor : p.tipo === "desconhecido" ? <mark key={i} className="box-decoration-clone rounded-[6px] bg-[#B3261E] px-[3px] font-bold text-white">{p.valor}</mark> : /^https?:/.test(p.valor) ? <u key={i} className="text-[#1d4fa3] underline-offset-[3px]">{p.valor}</u> : <mark key={i} className="rounded-[6px] bg-[#FFE7DB] px-[3px] font-bold text-[#B23C0C]">{exemplo.nome}</mark>)}
                                <span className="float-right ml-2.5 mt-1.5 text-[11.5px] font-semibold leading-[14px] text-[#47603A]">{regra ? horaCurta(regra.hora) : aberta === "fotos" ? "15h20" : "9h"}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
}

const A_VISTA = 5;
function Proximas({ fila, hoje, onPular }: { fila: Fila | null | undefined; hoje: string; onPular: (i: NaFila) => void }) {
    const [todas, setTodas] = useState(false);
    if (!fila) return <p role="alert" className={cn("px-2 pt-4 text-[14px] font-semibold", MUDO)}>Não deu para contar quem está na fila agora.</p>;
    const vao = fila.itens.filter((i) => !i.pulada).length, d = fila.desligadas, tem = fila.itens.length > 0;
    const desligadas = d > 0 && ` ${d === 1 ? `${tem ? "Outra" : "Uma"} escola com passeio está` : `${tem ? "Outras " : ""}${d} escolas com passeio estão`} com o envio desligado na ficha.`;
    return (
        <section aria-label="Próximas escolas" className={cn(CARTAO, "mt-3.5")}>
            <h3 className={TITULO}>Próximas escolas</h3>
            <p className={cn("text-[14px] leading-5", MUDO)}>{fila.itens.length ? `${vao === 1 ? "1 escola está" : `${vao} escolas estão`} na fila. Dá para pular uma.` : "Nenhuma escola na fila agora."}{desligadas}</p>
            <ul className="mt-1">
                {(todas ? fila.itens : fila.itens.slice(0, A_VISTA)).map((i) => (
                    <li key={i.chave} className={cn("flex min-h-[54px] items-center gap-3 transition-opacity", i.pulada && "opacity-55")}>
                        <Sigla nome={i.nome} pequena />
                        <Link href={`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(i.telefone)}`} className={cn("min-w-0 flex-1 rounded-lg py-1", FOCO)}><b className={cn("block truncate text-[14px] font-bold leading-5", i.pulada && "line-through")}>{i.nome}</b><span className={cn("block truncate text-[13px] leading-[18px]", MUDO)}>{i.destino ? `${i.destino}, ` : "Passeio em "}{dataCurta(i.passeio, hoje)}</span><span className={cn("block truncate text-[13px] font-bold leading-[18px] @min-[460px]:hidden", MUDO)}>{i.pulada ? "Não vai" : quando(i.dia, i.hora, hoje)}</span></Link>
                        <span className={cn("hidden shrink-0 text-right text-[13px] font-bold @min-[460px]:block", MUDO)}>{i.pulada ? "Não vai" : quando(i.dia, i.hora, hoje)}</span>
                        <button type="button" onClick={() => onPular(i)} aria-label={`${i.pulada ? "Mandar para" : "Pular"} ${i.nome}`} className={cn(CHIP_M, "text-[13px]")}>{i.pulada ? "Mandar" : "Pular"}</button>
                    </li>
                ))}
            </ul>
            {fila.itens.length > A_VISTA && <button type="button" onClick={() => setTodas((t) => !t)} aria-expanded={todas} className={cn(CHIP_M, "mt-2")}>{todas ? "Ver menos" : `Ver as ${fila.itens.length}`}</button>}
        </section>
    );
}
