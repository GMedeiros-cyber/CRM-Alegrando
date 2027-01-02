"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDevolverFoco } from "@/hooks/useDevolverFoco";
import { useMidia } from "@/hooks/useMidia";
import { CARTAO, MUDO } from "@/components/agenda/partes";
import { PergunteAqui } from "@/components/assistente/pergunte";
import { useIa, useTelaDoAssistente, VOLTAR_PARA_OS_EMAILS } from "@/components/assistente/provedor";
import { Aviso } from "@/components/ui/aviso";
import { FOCO } from "@/components/ui/janela";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { telefoneDoLead } from "@/lib/actions/ia";
import type { Modelo, NovoEnvio as Pedido } from "@/lib/actions/correio";
import { apagarTarefa, criarTarefa } from "@/lib/actions/tarefas";
import { CANAL_ATIVO } from "@/lib/canal";
import { proximoDiaUtil, quandoSai, type Conversa, type Envio, type EnvioPronto, type Grupo, type Ponto } from "@/lib/email/correio";
import { NOME } from "@/lib/email/montar";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { pegarEnvioDaIa } from "@/lib/rascunho-da-ia";
import { Lista } from "./caixa";
import { Achados, DoEnvio, ListaDeEnvios, ResumoDosEnvios } from "./envios";
import { Leitura } from "./leitura";
import { Modelos } from "./modelos";
import { NovoEnvio } from "./novo-envio";
import { envelope, LARANJA, plural } from "./partes";
import { guardarResposta } from "./respostas";
import { daIa, guardarRascunho, novoRascunho, pegarRascunho, SEM_NINGUEM, type Rascunho } from "./rascunho";
import { useEmails } from "./use-emails";

type Vista = "caixa" | "envios" | "modelos" | "novo";
type Aberto = { tipo: "envio"; id: string } | { tipo: "achados" };
const VISTAS: [Exclude<Vista, "novo">, string][] = [["caixa", "Caixa"], ["envios", "Envios"], ["modelos", "Modelos"]];
const VAZIA: Conversa[] = [];
const SEM_BANCO = "Falta atualizar o banco de dados para usar os envios e os modelos. A caixa funciona normalmente.";

export function Emails() {
    const uso = useEmails(), { caixa, envios, contatos, modelos, erro, certo, errado } = uso, router = useRouter(), pedido = useSearchParams();
    const dupla = useMidia("(min-width: 900px)"), larga = useMidia("(min-width: 1180px)"), celular = useMidia("(max-width: 767px)");
    const [agora, setAgora] = useState(() => new Date());
    useEffect(() => { const t = setInterval(() => setAgora(new Date()), 30_000); return () => clearInterval(t); }, []);
    const hoje = diaEmSaoPaulo(agora);

    const [vista, setVista] = useState<Vista>("caixa"), [filtro, setFiltro] = useState<Grupo | null>(null), [escolhida, setEscolhida] = useState<string | null>(null), [lado, setLado] = useState<Aberto | null>(null);
    const [subiu, setSubiu] = useState<string | null>(null), [nasceu, setNasceu] = useState<string | null>(null), [enviando, setEnviando] = useState(false), [rascunho, setRascunho] = useState<Rascunho | null>(null), [vez, setVez] = useState(0);
    const [volta, setVolta] = useState(0), { aberta: iaAberta, abrir: abrirIa, fechar: fecharIa } = useIa(), { guardar: guardarFoco, devolver: devolverFoco } = useDevolverFoco();
    const depois = (ms: number, f: () => void) => void setTimeout(f, ms);

    // ------------------------------------------------------------ caixa
    const conversas = caixa?.conversas ?? VAZIA, visiveis = filtro ? conversas.filter((c) => c.grupo === filtro) : conversas;
    // No computador sempre há uma aberta; no celular, só a que a pessoa tocou.
    const aberta: Conversa | undefined = conversas.find((c) => c.id === escolhida) ?? (dupla && vista === "caixa" ? (visiveis.find((c) => c.grupo === "responder") ?? visiveis[0]) : undefined), lendo = vista === "caixa" && !!aberta && !!escolhida && !dupla;
    const { ler1 } = uso;
    useEffect(() => { if (vista === "caixa" && aberta?.naoLidas.length && (dupla || escolhida)) { const t = setTimeout(() => ler1(aberta), 600); return () => clearTimeout(t); } }, [vista, aberta, dupla, escolhida, ler1]);
    // Lendo no celular, a conversa usa a tela inteira, como em Conversas.
    useEffect(() => { const raiz = document.documentElement; raiz.toggleAttribute("data-conversa-aberta", lendo); return () => raiz.removeAttribute("data-conversa-aberta"); }, [lendo]);
    function abrirConversa(id: string) { if (!dupla) guardarFoco(); setEscolhida(id); }
    function fecharConversa() { const id = escolhida; setEscolhida(null); devolverFoco(id ? `[data-conversa="${id}"]` : undefined); }
    function filtrar(g: Grupo | null) { setFiltro(g); if (dupla) setEscolhida(null); }
    const destacar = (id: string) => { setSubiu(id); depois(900, () => setSubiu((s) => (s === id ? null : s))); };
    async function virarTarefa(c: Conversa) {
        const r = await criarTarefa({ texto: c.grupo === "responder" ? `Responder o e-mail: ${c.assunto}` : `Ver o e-mail: ${c.assunto}`, prazo: proximoDiaUtil(hoje), quem: [], telefone: c.telefone, ...(c.resumo && { observacao: c.resumo }) }).catch(() => null);
        if (!r?.ok) return errado(r?.error ?? "Não deu para criar a tarefa. Confira a internet.");
        certo(`Tarefa criada: ${c.nome}, ${quandoSai(`${proximoDiaUtil(hoje)}T12:00:00-03:00`, agora).split(",")[0]}`, () => void apagarTarefa(r.tarefa.id, r.tarefa.origem).then((x) => { if (!x.ok) errado(x.error); }));
    }

    // ------------------------------------------------------------ novo envio
    function ir(v: Vista) { setVista(v); setLado(null); window.scrollTo({ top: 0 }); }
    const escreverEnvio = useCallback((m: Partial<Rascunho> | null) => { setRascunho(m ? novoRascunho(m) : (pegarRascunho() ?? novoRascunho())); setVez((x) => x + 1); setVista("novo"); setLado(null); window.scrollTo({ top: 0 }); }, []);
    useEffect(() => { if (!rascunho || enviando) return; const t = setTimeout(() => guardarRascunho(rascunho), 500); return () => clearTimeout(t); }, [rascunho, enviando]);
    const mudarRascunho = useCallback((f: (r: Rascunho) => Rascunho) => setRascunho((r) => r && f(r)), []);
    async function mandar(p: Pedido, papel: Element | null) {
        setEnviando(true);
        const r = await uso.enviar(p), antes = rascunho;
        if (!r) return setEnviando(false);
        guardarRascunho(null);
        const paraOnde: Vista = r.envioId ? "envios" : "caixa";
        envelope(papel, document.querySelector(`[data-vista="${paraOnde}"]`), () => {
            setEnviando(false);
            setRascunho(null);
            if (r.envioId) { setNasceu(r.envioId); depois(1600, () => setNasceu(null)); } else { setFiltro(null); setEscolhida(r.ids[0]); destacar(r.ids[0]); }
            ir(paraOnde);
            uso.avisarEnvio(r, r.quando ? `Marcado para ${quandoSai(r.quando, new Date())}` : r.quantos === 1 ? "Enviando" : `Enviando para ${r.agora.length}${r.agora.length < r.quantos ? " hoje" : ""}`, () => { if (antes) escreverEnvio(antes); });
        });
    }
    const pessoasDe = (pontos: Ponto[]) => ({ leads: pontos.flatMap((p) => p.leadId ?? []), avulsos: pontos.filter((p) => !p.leadId).map((p) => ({ email: p.email, nome: p.nome === p.email ? null : p.nome })) });
    function lembrar(e: Envio) {
        const sem = e.pontos.filter((p) => p.s === "chegou");
        escreverEnvio({
            modo: "lista", lista: { rotulo: `${plural(sem.length, "pessoa que não respondeu", "pessoas que não responderam")}: ${e.titulo}`, ...pessoasDe(sem), lembraId: e.id }, quando: "manha", assuntos: [],
            conteudo: { assunto: `Ainda dá tempo: ${e.titulo.charAt(0).toLocaleLowerCase("pt-BR")}${e.titulo.slice(1)}`.slice(0, 200), texto: `Oi, ${NOME}, tudo bem?\n\nPassando para saber se vocês viram o nosso convite. Se fizer sentido para a turma, eu já separo as datas.`, bloco: e.conteudo.bloco, fim: "Qualquer dúvida, é só responder este e-mail.\n\nUm abraço,\nEquipe Alegrando" },
        });
    }
    const daMaoDaIa = useCallback((e: EnvioPronto) => {
        const alvo = e.para.lembra ? envios?.envios.find((x) => x.id === e.para.lembra) : undefined, sem = alvo?.pontos.filter((p) => p.s === "chegou") ?? [];
        escreverEnvio({ ...daIa(e), ...(alvo && { modo: "lista" as const, lista: { rotulo: `${plural(sem.length, "pessoa que não respondeu", "pessoas que não responderam")}: ${alvo.titulo}`, leads: sem.flatMap((p) => p.leadId ?? []), avulsos: sem.filter((p) => !p.leadId).map((p) => ({ email: p.email, nome: p.nome })), lembraId: alvo.id } }) });
    }, [envios, escreverEnvio]);

    // ------------------------------------------------------------ links e assistente
    const chegou = useRef(false);
    useEffect(() => {
        if (chegou.current || !caixa) return;
        const novo = pedido.get("novo"), para = pedido.get("para"), lead = pedido.get("lead"), envio = pedido.get("envio"), modelo = pedido.get("modelo");
        // O lembrete que a IA preparou precisa saber quem ainda não respondeu.
        if ((novo === "ia" || envio) && !envios && !erro.envios) return;
        if (modelo && modelo !== "novo" && !modelos && !erro.modelos) return;
        chegou.current = true;
        if (!novo && !para && !lead && !envio && !modelo) return;
        router.replace("/emails", { scroll: false });
        requestAnimationFrame(() => {
            const pronto = novo === "ia" ? pegarEnvioDaIa() : null;
            if (pronto) daMaoDaIa(pronto);
            else if (modelo) { const m = modelos?.find((x) => x.id === modelo); if (m || modelo === "novo") escreverEnvio(m ? { conteudo: m.conteudo, modeloId: m.id } : {}); else errado("Este modelo não existe mais."); }
            else if (para) escreverEnvio({ para: { ...SEM_NINGUEM, leads: [para] } });
            else if (novo) escreverEnvio(null);
            else if (envio && envios?.envios.some((e) => e.id === envio)) { setVista("envios"); setLado({ tipo: "envio", id: envio }); }
            else if (lead) { const c = caixa.conversas.find((x) => x.leadId === lead); if (c) setEscolhida(c.id); else errado("Este contato não tem e-mail na caixa."); }
        });
    }, [caixa, envios, modelos, erro.envios, erro.modelos, pedido, router, daMaoDaIa, escreverEnvio, errado]);
    async function abrirCitado(leadId: string) {
        const c = conversas.find((x) => x.leadId === leadId);
        if (c) { if (!larga) fecharIa(false); setVista("caixa"); setFiltro(null); setEscolhida(c.id); return; }
        const r = await telefoneDoLead(leadId).catch(() => null);
        if (r?.ok) router.push(`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(r.telefone)}`);
        else errado(r?.error ?? "Não deu para abrir este contato. Confira a internet.");
    }
    const naFrente = vista === "caixa" && aberta?.leadId ? { id: aberta.leadId, nome: aberta.nome } : null;
    useTelaDoAssistente({
        lead: lendo || dupla ? naFrente : null, volta: lendo || (lado && !larga) ? VOLTAR_PARA_OS_EMAILS : null,
        onMudou: () => void uso.relerTudo().then(uso.relerContatos), onLead: (id) => void abrirCitado(id),
        onRascunho: (r) => { if (!r.envio) return false; daMaoDaIa(r.envio); return true; },
    });
    const vivas = useMemo(() => { const n = conversas.filter((c) => c.grupo === "responder").length; return n ? [{ rotulo: plural(n, "escola espera resposta", "escolas esperam resposta"), pergunta: "Quem espera resposta por e-mail?" }] : []; }, [conversas]);

    // ------------------------------------------------------------ ao lado
    const achados = useMemo(() => contatos?.contatos.filter((c) => c.achado) ?? null, [contatos]), envioAberto = lado?.tipo === "envio" ? envios?.envios.find((e) => e.id === lado.id) : undefined;
    function abrirLado(a: Aberto) { if (!lado) guardarFoco(); if (iaAberta) fecharIa(false); setLado(a); }
    function fecharLado() { const id = lado?.tipo === "envio" ? lado.id : null; setLado(null); devolverFoco(id ? `[data-envio="${id}"]` : undefined); }
    async function abrirPonto(p: Ponto) {
        const c = conversas.find((x) => x.mensagens.some((m) => m.id === p.id));
        if (c) { setLado(null); setVista("caixa"); setFiltro(null); setEscolhida(c.id); return; }
        if (p.leadId) { const r = await telefoneDoLead(p.leadId).catch(() => null); if (r?.ok) return router.push(`/conversas?canal=${CANAL_ATIVO}&telefone=${encodeURIComponent(r.telefone)}`); return errado(r?.error ?? "Não deu para abrir este contato. Confira a internet."); }
        certo(`${p.email} ainda não respondeu e não tem ficha no CRM.`);
    }
    const conteudo = lado && (
        <div key={lado.tipo === "envio" ? lado.id : "achados"} className="duration-300 animate-in fade-in slide-in-from-right-3 motion-reduce:animate-none">
            {lado.tipo === "achados" ? (achados?.length ? <Achados contatos={achados} onVoltar={fecharLado} onGuardar={async (itens) => { const ok = await uso.guardarEmails(itens); if (ok) fecharLado(); return ok; }} /> : <Sumiu texto="Nenhum endereço para guardar" onVoltar={fecharLado} />)
                : envioAberto ? <DoEnvio e={envioAberto} lembrete={envios?.envios.find((x) => x.lembraId === envioAberto.id)} agora={agora} onVoltar={fecharLado} onPonto={(p) => void abrirPonto(p)} onLembrar={() => lembrar(envioAberto)} onParar={() => void uso.parar({ envioId: envioAberto.id }, "O envio parou")} onContinuar={() => void uso.continuar(envioAberto.pontos.filter((p) => p.s === "parado").map((p) => p.id))} onTentar={() => void uso.tentarFalhas({ envioId: envioAberto.id })} onUsar={() => escreverEnvio({ conteudo: envioAberto.conteudo, modeloId: envioAberto.modeloId, anexos: envioAberto.anexos })} />
                    : <Sumiu texto="Este envio não existe mais" onVoltar={fecharLado} />}
        </div>
    );
    const resumo = (classe: string) => envios && <ResumoDosEnvios envios={envios.envios} sairam={envios.sairam} achados={achados?.length ?? null} comEmail={contatos?.contatos.filter((c) => c.email).length ?? 0} agora={agora} onAchados={() => abrirLado({ tipo: "achados" })} className={classe} />;
    const usar = (m: Modelo) => escreverEnvio({ conteudo: m.conteudo, modeloId: m.id }), semBanco = envios?.completo === false, falhou = vista === "caixa" ? (!caixa && erro.caixa) : vista === "envios" ? (!envios && erro.envios) : vista === "modelos" ? (!modelos && erro.modelos) : undefined;

    return (
        // `data-tela-cheia` tira a margem e pinta o fundo no layout do app.
        <div data-tela-cheia className={cn("overflow-x-clip bg-[#F6F1E7] text-[#171614] dark:bg-[#141c2c] dark:text-white", vista === "caixa" ? "min-h-[calc(100dvh-var(--menu-baixo))] min-[900px]:h-dvh min-[900px]:overflow-hidden" : "min-h-[calc(100dvh-var(--menu-baixo))]", lendo && "h-dvh overflow-hidden")}>
            <Aviso aviso={uso.aviso} />
            <div className={cn("mx-auto flex max-w-[1640px] flex-col px-3.5 pb-6 pt-4 md:pl-1 md:pr-5", vista === "caixa" && "min-[900px]:h-full min-[900px]:pb-4", lendo && "h-full p-2.5 md:pl-1")}>
                <header className={cn("mb-3 flex flex-wrap items-center gap-2.5", lendo && "hidden")}>
                    <h1 className="mr-auto font-titulo text-[26px] font-semibold leading-[34px] tracking-[-0.03em] max-md:w-full min-[880px]:text-[30px] min-[880px]:leading-[38px]">{vista === "novo" ? "Novo envio" : "E-mails"}</h1>
                    <div role="group" aria-label="Ver" className="flex gap-[3px] rounded-[16px] bg-[#EFE8DB] p-[3px] max-md:min-w-0 max-md:flex-1 dark:bg-[#192131]">
                        {VISTAS.map(([v, nome]) => <button key={v} type="button" data-vista={v} aria-pressed={vista === v} onClick={() => ir(v)} className={cn("h-10 rounded-[13px] px-3.5 text-[13.5px] font-bold transition-colors max-md:flex-1 max-md:px-1.5", FOCO, vista === v ? "bg-[#171614] text-white dark:bg-white dark:text-[#171614]" : "hover:bg-[#E6DDCD] dark:hover:bg-[#2d3347]")}>{nome}</button>)}
                    </div>
                    <PergunteAqui vivas={vivas} className="hidden min-w-11 max-w-[300px] grow basis-0 md:block" />
                    {vista !== "novo" && <button type="button" onClick={() => escreverEnvio(null)} aria-label="Novo envio" className={cn("flex h-[46px] shrink-0 items-center gap-2.5 rounded-full bg-[#171614] text-[14px] font-bold text-white transition-colors hover:bg-[#2E2B27] max-md:w-[46px] max-md:justify-center md:px-[18px] dark:bg-white dark:text-[#171614] dark:hover:bg-[#EFE8DB]", FOCO)}><Plus aria-hidden className="h-5 w-5" /><span className="max-md:hidden">Novo envio</span></button>}
                </header>

                {falhou ? (
                    <div role="alert" className="mx-auto max-w-sm px-6 py-24 text-center"><p className="font-titulo text-[18px] font-semibold">{falhou}</p><p className={cn("mt-1 text-[14px]", MUDO)}>Nada foi perdido. Confira a internet e tente de novo.</p><button type="button" onClick={() => void (vista === "caixa" ? uso.relerCaixa() : vista === "envios" ? uso.relerEnvios() : uso.relerModelos())} className={cn(LARANJA, "mx-auto mt-4")}>Tentar de novo</button></div>
                ) : vista !== "caixa" && semBanco ? <p role="alert" className="mx-auto max-w-[420px] py-24 text-center text-[15px] font-semibold leading-6">{SEM_BANCO}</p>
                    : vista === "caixa" ? (!caixa ? <Esqueleto /> : (
                        <div className={cn("min-h-0 flex-1 min-[900px]:grid min-[900px]:grid-cols-[minmax(280px,364px)_minmax(0,1fr)] min-[900px]:gap-3.5", lendo && "flex")}>
                            <section aria-label="Caixa" className={cn("flex min-h-0 min-w-0 flex-col", lendo && "hidden")}><Lista conversas={conversas} filtro={filtro} onFiltro={filtrar} aberta={dupla ? (aberta?.id ?? null) : null} subiu={subiu} agora={agora} onAbrir={abrirConversa} /></section>
                            {(dupla || lendo) && (aberta ? (
                                <div className="flex min-h-0 min-w-0 flex-1" onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented && lendo) fecharConversa(); }}>
                                    <Leitura key={`${aberta.id}-${volta}`} c={aberta} saindo={uso.saindo.get(aberta.id)} etapas={caixa.etapas} passeio={caixa.passeios.find((p) => p.leadId === aberta.leadId)} hoje={hoje} agora={agora} onVoltar={fecharConversa} onResumo={(t) => uso.guardarResumo(aberta.id, t)} onTarefa={() => void virarTarefa(aberta)} onPerguntar={() => abrirIa()} onErro={errado}
                                        onResponder={(texto, anexos) => { const c = aberta; uso.responder(c, texto, anexos, () => { guardarResposta(c.id, { texto, anexos }); setVolta((v) => v + 1); }); }}
                                        onDeNovo={async (email) => {
                                            if (!email) return uso.tentarFalhas({ id: aberta.ultimoEnvio });
                                            // Virou outra conversa: a pessoa continua vendo o que mandou.
                                            const antiga = aberta.id, novo = await uso.mandarDeNovo(aberta.ultimoEnvio, email, `Mandando de novo para ${email}.`, () => setEscolhida(antiga));
                                            if (novo) { if (filtro) setFiltro(null); setEscolhida(novo); destacar(novo); }
                                            return !!novo;
                                        }} onParar={() => void uso.parar({ id: aberta.ultimoEnvio }, "Não vai mais sair")} onOutro={() => escreverEnvio({ para: { ...SEM_NINGUEM, leads: [aberta.leadId!] } })} />
                                </div>
                            ) : <div className={cn("grid flex-1 place-items-center rounded-[28px] bg-white p-8 text-center text-[14px] dark:bg-[#192131]", MUDO)}><p className="max-w-[300px]"><b className="mb-1 block font-titulo text-[21px] font-semibold leading-7 text-[#171614] dark:text-white">{conversas.length ? "Nada neste filtro" : "A caixa está vazia"}</b>{conversas.length ? "Escolha outro filtro ao lado." : "Os e-mails trocados com as escolas aparecem aqui."}</p></div>)}
                        </div>
                    )) : vista === "envios" ? (!envios ? <Esqueleto /> : (
                        <div onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented && lado && larga) fecharLado(); }} className={cn("grid items-start gap-3.5", larga && !iaAberta && "grid-cols-[minmax(0,1fr)_356px]")}>
                            <section aria-label="Envios" className="min-w-0"><ListaDeEnvios envios={envios.envios} aberto={envioAberto?.id ?? null} nasceu={nasceu} agora={agora} onAbrir={(id) => abrirLado({ tipo: "envio", id })} onNovo={() => escreverEnvio(null)} /></section>
                            {larga ? <aside aria-label={lado ? "Aberto agora" : "Resumo"} hidden={iaAberta} className={cn("min-w-0 rounded-[28px]", lado && "sticky top-4 max-h-[calc(100dvh-32px)] overflow-y-auto [scrollbar-width:none]")}>{lado ? <div className={CARTAO}>{conteudo}</div> : resumo("flex flex-col")}</aside> : resumo("grid items-start sm:grid-cols-2")}
                        </div>
                    )) : vista === "modelos" ? (!modelos ? <Esqueleto /> : <Modelos modelos={modelos} envios={envios?.envios ?? []} onUsar={usar} onNovo={() => escreverEnvio({})} onTirar={(m) => void uso.tirarModelo(m)} />)
                        : rascunho && <NovoEnvio key={vez} r={rascunho} onMudar={mudarRascunho} contatos={contatos} erroContatos={erro.contatos} modelos={modelos ?? []} agora={agora} enviando={enviando} onContatos={() => void uso.relerContatos()} onAchados={() => abrirLado({ tipo: "achados" })} onEnviar={(p, papel) => void mandar(p, papel)} onTestar={(c, nome, simples) => uso.testar(c, rascunho.anexos, nome, simples)} onSalvarModelo={uso.salvarModelo} onErro={errado} onZerar={() => { guardarRascunho(null); escreverEnvio({}); }} />}
            </div>

            <Sheet open={!!lado && (!larga || vista === "novo")} onOpenChange={(v) => { if (!v) fecharLado(); }}>
                <SheetContent side={celular ? "bottom" : "right"} showCloseButton={false} aria-describedby={undefined} onCloseAutoFocus={(e) => e.preventDefault()} className={cn("gap-0 overflow-hidden border-0 bg-white p-0 text-[#171614] dark:bg-[#192131] dark:text-white", celular ? "max-h-[calc(100dvh-48px)] rounded-t-[26px]" : "w-[400px] max-w-[92vw] sm:max-w-[400px]")}>
                    <SheetTitle className="sr-only">{lado?.tipo === "achados" ? "Endereços achados" : "Envio"}</SheetTitle>
                    <div className="min-h-0 flex-1 overflow-y-auto"><div className="p-[18px] pb-[calc(18px+env(safe-area-inset-bottom))]">{conteudo}</div></div>
                </SheetContent>
            </Sheet>
        </div>
    );
}
const Sumiu = ({ texto, onVoltar }: { texto: string; onVoltar: () => void }) => <div className="py-6 text-center"><p className="font-titulo text-[17px] font-semibold">{texto}</p><button type="button" onClick={onVoltar} className={cn("mt-3 h-11 rounded-full bg-[#EFE8DB] px-5 text-[14px] font-bold dark:bg-[#2d3347]", FOCO)}>Voltar</button></div>;
function Esqueleto() {
    return <div role="status" aria-label="Carregando os e-mails" className="min-h-0 flex-1 animate-pulse gap-3.5 motion-reduce:animate-none min-[900px]:grid min-[900px]:grid-cols-[minmax(280px,364px)_minmax(0,1fr)]"><div>{Array.from({ length: 6 }, (_, i) => <div key={i} className="mb-1.5 h-[79px] rounded-[22px] bg-white dark:bg-[#192131]" />)}</div><div className="hidden rounded-[28px] bg-white min-[900px]:block dark:bg-[#192131]" /></div>;
}
