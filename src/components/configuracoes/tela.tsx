"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { CARTAO, MUDO } from "@/components/agenda/partes";
import { useIa, useTelaDoAssistente, VOLTAR_PARA_OS_PASSEIOS } from "@/components/assistente/provedor";
import { Busca, Esqueleto, Falhou, Moldura, porAbaNoEndereco, tentar, useAviso } from "@/components/modelos/partes";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useDevolverFoco } from "@/hooks/useDevolverFoco";
import { useMidia } from "@/hooks/useMidia";
import { getConexoes } from "@/lib/actions/conexoes";
import { apagarPasseio, getPasseios, guardarPasseio, guardarTipo, lerMaterialDoPasseio, tirarTipo, voltarPasseio, type LinhaDoPasseio, type NovaFicha, type Tipo } from "@/lib/actions/passeios";
import type { Conexao } from "@/lib/conexoes";
import { reduzirFoto } from "@/lib/imagem";
import { agrupar, desenhoDo, type PasseioLido } from "@/lib/passeio";
import { semAcento } from "@/lib/quadro";
import { Conexoes } from "./conexoes";
import { Edicao, Ficha, Revisao } from "./ficha";
import { filtrar, Filtros, Grade, NovoPasseio, Tipos, type Filtro } from "./passeios";

const VISTAS = [["passeios", "Passeios"], ["conexoes", "Conexões"]] as const;
type Vista = (typeof VISTAS)[number][0];
type Dados = { passeios: LinhaDoPasseio[]; tipos: Tipo[] };
/** O que está aberto ao lado da grade. */
type Lado = { tipo: "ficha"; id: number } | { tipo: "mudar"; id: number } | { tipo: "novo" } | { tipo: "conferir" } | { tipo: "escrever" };
const EM_BRANCO: NovaFicha = { nome: "", categoria: null, desenho: null, partes: [] };
const MAXIMO_DO_PDF = 3 * 1024 * 1024;
const comoTexto = (f: File) => new Promise<string>((ok, ruim) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ruim(r.error); r.readAsDataURL(f); });
const SEM_BUSCA = "Guardado, mas a Jade ainda não acha o texto novo. Abra e guarde de novo daqui a pouco.";

export function Configuracoes() {
    const pedida = useSearchParams().get("aba"), { aviso, certo, errado } = useAviso(), larga = useMidia("(min-width: 1180px)"), celular = useMidia("(max-width: 767px)"), { aberta: iaAberta, fechar: fecharIa } = useIa(), { guardar: guardarFoco, devolver: devolverFoco } = useDevolverFoco();
    const [vista, setVista] = useState<Vista>(pedida === "conexoes" ? "conexoes" : "passeios"), [dados, setDados] = useState<Dados | null>(null), [erro, setErro] = useState<string | null>(null), [conexoes, setConexoes] = useState<Conexao[] | null>(null), [conferindo, setConferindo] = useState(false), [conferidoEm, setConferidoEm] = useState(() => new Date());
    const [busca, setBusca] = useState(""), [filtro, setFiltro] = useState<Filtro>(null), [lado, setLado] = useState<Lado | null>(null), [mexendoTipos, setMexendoTipos] = useState(false), [ocupado, setOcupado] = useState(false), [entrou, setEntrou] = useState<string | null>(null);
    const [texto, setTexto] = useState(""), [lendo, setLendo] = useState<string | null>(null), [pronta, setPronta] = useState<{ ficha: NovaFicha; faltam: string[] } | null>(null), leitura = useRef(0), [mexendo, setMexendo] = useState(false);

    const ler = useCallback(async () => { const r = await tentar(getPasseios()); if (r.ok) { setDados(r); setErro(null); } else setErro(r.error); }, []);
    const conferir = useCallback(async () => { setConferindo(true); const r = await getConexoes().catch(() => null); setConferindo(false); setConferidoEm(new Date()); if (r) setConexoes(r); else errado("Não deu para conferir agora. Veja a internet."); }, [errado]);
    useEffect(() => { const t = setTimeout(() => void (vista === "passeios" ? !dados && !erro && ler() : !conexoes && conferir()), 0); return () => clearTimeout(t); // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao trocar de aba: conferir falhando não pode virar laço
    }, [vista]);

    const grupos = useMemo(() => (dados ? agrupar(dados.passeios) : []), [dados]), q = semAcento(busca.trim());
    const vistos = useMemo(() => filtrar(grupos, filtro, dados?.tipos ?? []).filter((g) => !q || g.itens.some((i) => semAcento(i.nome).includes(q)) || (q.length > 3 && g.itens.some((i) => semAcento(i.conteudo).includes(q)))), [grupos, filtro, dados, q]);
    const qualId = lado && "id" in lado ? lado.id : null, grupo = qualId === null ? null : (grupos.find((g) => g.itens.some((i) => i.id === qualId)) ?? null), qual = grupo?.itens.find((i) => i.id === qualId) ?? null;
    const aoLado = larga && !iaAberta;

    function ir(v: Vista) { setVista(v); setLado(null); porAbaNoEndereco(v); window.scrollTo({ top: 0 }); }
    /** Texto pela metade não some com um clique fora do lugar. */
    const editando = lado?.tipo === "mudar" || lado?.tipo === "escrever";
    function abrir(l: Lado) { if (editando && mexendo) return errado("Guarde ou cancele a mudança antes de abrir outro."); setMexendo(false); if (!lado) guardarFoco(); if (iaAberta && !larga) fecharIa(false); setLado(l); }
    function fechar() { const chave = grupo?.chave; leitura.current++; setLendo(null); setLado(null); devolverFoco(chave ? `[data-passeio="${CSS.escape(chave)}"]` : undefined); }
    useTelaDoAssistente({ volta: lado && !aoLado ? VOLTAR_PARA_OS_PASSEIOS : null, onMudou: () => void ler() });
    const semValor = grupos.filter((g) => g.falta).length, ruins = conexoes?.filter((c) => c.estado === "ruim").length ?? 0, vivas = useMemo(() => (vista === "conexoes" ? (ruins ? [{ rotulo: ruins === 1 ? "1 precisa de você" : `${ruins} precisam de você`, pergunta: "Alguma conexão do CRM está com problema? O que eu faço?" }] : []) : semValor ? [{ rotulo: semValor === 1 ? "1 incompleto" : `${semValor} incompletos`, pergunta: "Quais passeios estão com a ficha incompleta, e o que falta em cada um?" }] : []), [semValor, ruins, vista]);

    const trocar = (l: LinhaDoPasseio) => setDados((d) => d && { ...d, passeios: d.passeios.some((p) => p.id === l.id) ? d.passeios.map((p) => (p.id === l.id ? l : p)) : [...d.passeios, l] });
    const tirar = (id: number) => setDados((d) => d && { ...d, passeios: d.passeios.filter((p) => p.id !== id) });
    async function guardar(ficha: NovaFicha, antes: PasseioLido | null) {
        setOcupado(true);
        const era = antes && dados?.passeios.find((p) => p.id === antes.id), r = await tentar(guardarPasseio(antes?.id ?? null, ficha, antes?.conteudo));
        setOcupado(false);
        if (!r.ok) return errado(r.error);
        trocar(r.passeio);
        setLado({ tipo: "ficha", id: r.passeio.id });
        setPronta(null); setTexto("");
        if (!antes) { setFiltro(null); setBusca(""); const chave = agrupar([...(dados?.passeios ?? []), r.passeio]).find((g) => g.itens.some((i) => i.id === r.passeio.id))?.chave ?? null; setEntrou(chave); setTimeout(() => setEntrou(null), 900); }
        if (!r.naBusca) return errado(SEM_BUSCA);
        certo(antes ? `${r.passeio.nome}: guardado` : `${r.passeio.nome} entrou no catálogo. A IA já sabe responder.`, async () => {
            const volta = era ? await tentar(guardarPasseio(era.id, { nome: era.nome, categoria: era.categoria, desenho: era.desenho, partes: antes.ficha.partes }, r.passeio.conteudo)) : await tentar(apagarPasseio(r.passeio.id));
            if (!volta.ok) return errado(volta.error);
            if ("passeio" in volta) trocar(volta.passeio); else { tirar(r.passeio.id); setLado(null); }
        });
    }
    async function excluir(p: PasseioLido) {
        const linha = dados?.passeios.find((x) => x.id === p.id);
        fechar();
        tirar(p.id);
        const r = await tentar(apagarPasseio(p.id));
        if (!r.ok) { if (linha) trocar(linha); return errado(r.error); }
        certo(`${p.nome}: excluído. A IA não fala mais dele`, async () => { const v = await tentar(voltarPasseio(r.apagado)); if (!v.ok) return errado(v.error); if (linha) trocar(linha); });
    }
    async function montar(nome: string, material: () => Promise<Parameters<typeof lerMaterialDoPasseio>[0]>) {
        const minha = ++leitura.current;
        setLendo(nome);
        const m = await material().catch(() => null), r = m ? await tentar(lerMaterialDoPasseio(m)) : { ok: false as const, error: "Não deu para abrir o arquivo." };
        if (leitura.current !== minha) return;
        setLendo(null);
        if (!r.ok) return errado(r.error);
        setPronta({ ficha: { nome: r.nome, categoria: r.categoria, desenho: r.desenho ?? desenhoDo(r.nome, r.categoria), partes: r.partes }, faltam: r.faltam });
        setLado({ tipo: "conferir" });
    }
    function lerArquivo(f: File) {
        const pdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
        if (!pdf && !f.type.startsWith("image/")) return errado("Use um PDF ou uma foto (JPG ou PNG).");
        if (pdf && f.size > MAXIMO_DO_PDF) return errado("O PDF passa de 3 MB. Mande uma foto das páginas ou cole o texto.");
        void montar(f.name, async () => { const a = pdf ? f : await reduzirFoto(f, 2000); return { folheto: { nome: f.name, tipo: pdf ? "application/pdf" : a.type, dados: (await comoTexto(a)).replace(/^data:[^;]*;/, `data:${pdf ? "application/pdf" : a.type};`) } }; });
    }
    async function mudarTipo(fazer: () => ReturnType<typeof guardarTipo>): Promise<boolean> {
        setOcupado(true);
        const r = await tentar(fazer());
        setOcupado(false);
        if (!r.ok) { errado(r.error); return false; }
        setDados((d) => d && { ...d, tipos: r.tipos });
        return true;
    }

    const conteudo = lado && (
        <div key={lado.tipo === "ficha" ? grupo?.chave : lado.tipo}>
            {lado.tipo === "novo" ? <NovoPasseio lendo={lendo} texto={texto} onTexto={setTexto} onArquivo={lerArquivo} onLer={() => void montar("o texto", async () => ({ texto }))} onEmBranco={() => { setPronta({ ficha: EM_BRANCO, faltam: [] }); setLado({ tipo: "escrever" }); }} onVoltar={() => (lendo ? (leitura.current++, setLendo(null)) : fechar())} />
                : lado.tipo === "conferir" && pronta ? <Revisao ficha={pronta.ficha} faltam={pronta.faltam} ocupado={ocupado} onVoltar={() => setLado({ tipo: "novo" })} onMudar={() => { setMexendo(false); setLado({ tipo: "escrever" }); }} onGuardar={() => void guardar(pronta.ficha, null)} />
                    : lado.tipo === "escrever" && pronta ? <Edicao inicial={pronta.ficha} tipos={dados?.tipos ?? []} nova onMexer={() => setMexendo(true)} ocupado={ocupado} onVoltar={() => setLado(pronta.ficha.partes.length ? { tipo: "conferir" } : { tipo: "novo" })} onGuardar={(f) => void guardar(f, null)} />
                        : grupo && qual && lado.tipo === "mudar" ? <Edicao key={qual.id} inicial={{ nome: qual.nome, categoria: dados?.tipos.some((t) => t.slug === qual.categoria) ? qual.categoria : null, desenho: qual.desenho, partes: qual.ficha.partes }} tipos={dados?.tipos ?? []} nova={false} onMexer={() => setMexendo(true)} ocupado={ocupado} onVoltar={() => setLado({ tipo: "ficha", id: qual.id })} onGuardar={(f) => void guardar(f, qual)} />
                            : grupo && qual ? <Ficha grupo={grupo} qual={qual} onQual={(id) => setLado({ tipo: "ficha", id })} onVoltar={fechar} onMudar={() => { setMexendo(false); setLado({ tipo: "mudar", id: qual.id }); }} onExcluir={() => void excluir(qual)} />
                                : <p className={cn("py-10 text-center text-[14px] font-semibold", MUDO)}>Este passeio não existe mais.</p>}
        </div>
    );

    return (
        <Moldura titulo="Configurações" vistas={VISTAS} vista={vista} onVista={ir} vivas={vivas} aviso={aviso} botao={vista === "passeios" && dados ? { texto: "Novo passeio", onClick: () => abrir({ tipo: "novo" }) } : undefined}>
            {vista === "conexoes" ? (conexoes ? <Conexoes lista={conexoes} agora={conferidoEm} conferindo={conferindo} onConferir={() => void conferir()} /> : conferindo ? <Esqueleto rotulo="Conferindo as conexões" altos={["210px", "210px"]} /> : <Falhou texto="Não deu para conferir as conexões." onDeNovo={() => void conferir()} />)
                : !dados ? (erro ? <Falhou texto={erro} onDeNovo={() => { setErro(null); void ler(); }} /> : <Esqueleto rotulo="Carregando os passeios" altos={["46px", "190px", "190px"]} />) : (
                    <>
                        <Busca valor={busca} onMudar={setBusca} rotulo="Procurar um passeio" />
                        <Filtros grupos={grupos} tipos={dados.tipos} filtro={filtro} onFiltro={setFiltro} onTipos={() => setMexendoTipos(true)} />
                        <div onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented && lado && aoLado && lado.tipo === "ficha") fechar(); }} className={cn("grid items-start gap-3.5", aoLado && lado && "grid-cols-[minmax(0,1fr)_400px]")}>
                            <div className="@container min-w-0">
                                <Grade grupos={vistos} tipos={dados.tipos} aberto={grupo?.chave ?? null} novo={entrou} onAbrir={(g) => abrir({ tipo: "ficha", id: g.itens[0].id })} onNovo={() => abrir({ tipo: "novo" })} />
                                {!vistos.length && <p className={cn("pt-6 text-center text-[14px] font-semibold", MUDO)}>{dados.passeios.length ? "Nenhum passeio com isso." : "O catálogo está vazio. Comece pelo folheto de um parque."}</p>}
                            </div>
                            {aoLado && lado && <aside aria-label="Passeio aberto" className="sticky top-4 max-h-[calc(100dvh-32px)] min-w-0 overflow-y-auto rounded-[28px] [scrollbar-width:none]"><div className={cn(CARTAO, "duration-300 animate-in fade-in slide-in-from-right-3 motion-reduce:animate-none")}>{conteudo}</div></aside>}
                        </div>
                        {mexendoTipos && <Tipos tipos={dados.tipos} usados={new Set(dados.passeios.map((p) => p.categoria ?? ""))} ocupado={ocupado} onGuardar={(n, s) => mudarTipo(() => guardarTipo(n, s))} onTirar={(s) => void mudarTipo(() => tirarTipo(s))} onFechar={() => setMexendoTipos(false)} />}
                    </>
                )}
            <Sheet open={!!lado && !aoLado} onOpenChange={(v) => { if (!v) fechar(); }}>
                <SheetContent side={celular ? "bottom" : "right"} showCloseButton={false} aria-describedby={undefined} onCloseAutoFocus={(e) => e.preventDefault()} onPointerDownOutside={(e) => { if (editando || lendo) e.preventDefault(); }} onEscapeKeyDown={(e) => { if (editando || lendo) e.preventDefault(); }} className={cn("gap-0 overflow-hidden border-0 bg-white p-0 text-[#171614] dark:bg-[#192131] dark:text-white", celular ? "max-h-[calc(100dvh-48px)] rounded-t-[26px]" : "w-[420px] max-w-[92vw] sm:max-w-[420px]")}>
                    <SheetTitle className="sr-only">{qual?.nome ?? "Novo passeio"}</SheetTitle>
                    <div className="min-h-0 flex-1 overflow-y-auto"><div className="p-[18px] max-md:pb-[calc(18px+env(safe-area-inset-bottom))]">{conteudo}</div></div>
                </SheetContent>
            </Sheet>
        </Moldura>
    );
}
