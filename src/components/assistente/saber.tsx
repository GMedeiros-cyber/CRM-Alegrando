"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, FileText, Loader2, Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { apagarMaterialDaIa, corrigirRegraDaIa, ensinarIa, esquecerRegraDaIa, guardarMaterialDaIa, lerArquivoParaIa, saberDaIa } from "@/lib/actions/ia";
import type { Saber } from "@/lib/ia/materiais";
import { CAMPO_IA, CARTAO_IA, Confirma, Falhou, ICONE_IA, quandoFoi } from "./partes";
import { BOTAO_IA, NEUTRO, PRINCIPAL } from "./pedidos";

const SEM_REDE = "Confira a internet e tente de novo.";
type Resultado = { ok: true } | { ok: false; error: string };
/** `antes` é o texto com que a folha abriu: só pergunta ao sair se algo mudou. */
type Folha = { tipo: "regra"; id: string | null; texto: string; antes: string } | { tipo: "material"; titulo: string; texto: string; arquivo: string | null };
const MB = 1024 * 1024;
/** Texto pela metade sobrevive a trocar de vista e a fechar o assistente. */
let guardada: Folha | null = null;
const mexida = (f: Folha) => (f.tipo === "regra" ? f.texto.trim() !== f.antes.trim() : !!(f.texto.trim() || f.titulo.trim()));

const emBase64 = (f: File) => new Promise<string>((ok, nao) => {
    const l = new FileReader();
    l.onload = () => ok(String(l.result).split(",")[1] ?? "");
    l.onerror = () => nao(l.error);
    l.readAsDataURL(f);
});

/** O que o assistente sabe da Alegrando: a pessoa vê, ensina, corrige e apaga. */
export function OQueEuSei({ onTexto }: { /** Como sair do texto aberto; `null` sem texto aberto. */ onTexto: (sair: (() => void) | null) => void }) {
    const [saber, setSaber] = useState<Saber | null>(null);
    const [falha, setFalha] = useState<string | null>(null);
    const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null);
    const [folha, setFolha] = useState<Folha | null>(() => guardada);
    const [saindo, setSaindo] = useState(false);
    useEffect(() => { guardada = folha; }, [folha]);
    const descartar = useCallback(() => { setSaindo(false); setFolha(null); setAviso(null); }, []);
    const sair = useCallback(() => { if (folha && mexida(folha)) setSaindo(true); else descartar(); }, [folha, descartar]);
    useEffect(() => { onTexto(folha ? sair : null); return () => onTexto(null); }, [folha, sair, onTexto]);
    const [confirma, setConfirma] = useState<string | null>(null);
    const [indo, setIndo] = useState<string | null>(null);
    const arquivo = useRef<HTMLInputElement>(null);

    const carregar = useCallback(async () => {
        const r = await saberDaIa().catch(() => ({ ok: false as const, error: `Não deu para carregar o que eu sei. ${SEM_REDE}` }));
        setFalha(r.ok ? null : r.error);
        if (r.ok) setSaber(r);
    }, []);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- busca ao abrir
    useEffect(() => { void carregar(); }, [carregar]);

    async function fazer(qual: string, acao: () => Promise<Resultado>, certo: string) {
        setIndo(qual);
        setAviso(null);
        const r = await acao().catch(() => ({ ok: false as const, error: `Não deu certo. ${SEM_REDE}` }));
        setIndo(null);
        setConfirma(null);
        // Com erro a folha continua aberta: o texto da pessoa não se perde.
        setAviso({ erro: !r.ok, texto: r.ok ? certo : r.error });
        if (!r.ok) return;
        setFolha(null);
        await carregar();
    }
    async function ler(f: File) {
        if (f.size > 3 * MB) return setAviso({ erro: true, texto: "O arquivo passa de 3 MB. Diminua ou cole o texto." });
        setIndo("arquivo");
        setAviso(null);
        const r = await emBase64(f).then((base64) => lerArquivoParaIa({ nome: f.name, tipo: f.type, base64 })).catch(() => ({ ok: false as const, error: `Não deu para enviar o arquivo. ${SEM_REDE}` }));
        setIndo(null);
        if (!r.ok) return setAviso({ erro: true, texto: r.error });
        setFolha({ tipo: "material", titulo: f.name.replace(/\.\w+$/, "").replace(/[_-]+/g, " "), texto: r.texto, arquivo: f.name });
    }
    function salvar() {
        if (folha?.tipo === "regra") void fazer("folha", () => (folha.id ? corrigirRegraDaIa(folha.id, folha.texto) : ensinarIa(folha.texto)), folha.id ? "Regra corrigida." : "Regra guardada para toda a equipe.");
        else if (folha) void fazer("folha", () => guardarMaterialDaIa(folha), "Material guardado.");
    }

    const faixa = aviso && <p role={aviso.erro ? "alert" : "status"} className={cn("mb-2.5 rounded-[14px] px-3.5 py-2.5 text-[13px] font-semibold", aviso.erro ? "bg-[#4d2a2c] text-[#FFB4AC]" : "bg-[#1f3a2c] text-[#A9E5C1]")}>{aviso.texto}</p>;
    if (falha && !saber) return <Falhou texto={falha} onTentar={() => void carregar()} />;
    if (folha) {
        const regra = folha.tipo === "regra";
        return (
            <form onSubmit={(e) => { e.preventDefault(); salvar(); }} className="flex min-h-0 flex-1 flex-col px-3.5 pb-3.5">
                {faixa}
                <h3 className="font-titulo text-[17px] font-semibold">{!regra ? "Conferir o material" : folha.id ? "Corrigir a regra" : "Ensinar uma regra"}</h3>
                <p className="mb-3 mt-1 text-[13px] leading-[19px] text-[#C9C1B3]">{regra ? "Uma frase completa, que qualquer pessoa da equipe entenda. Sem nome de cliente." : folha.arquivo ? "Este é o texto que li no arquivo. Corrija números e nomes antes de guardar." : "Cole o texto. Títulos começando com ## ajudam a achar cada assunto."}</p>
                {!regra && <input type="text" value={folha.titulo} maxLength={200} onChange={(e) => setFolha({ ...folha, titulo: e.target.value })} aria-label="Nome do material" placeholder="Nome, como Política de cancelamento" className={cn(CAMPO_IA, "mb-2 h-11 shrink-0")} />}
                <textarea autoFocus value={folha.texto} maxLength={regra ? 400 : 200_000} onChange={(e) => setFolha({ ...folha, texto: e.target.value })} aria-label={regra ? "Regra" : "Texto do material"} placeholder={regra ? "O ônibus só é reservado depois de 30 alunos confirmados." : "Texto do material"} className={cn(CAMPO_IA, "resize-none py-3 leading-[21px]", regra ? "h-32" : "min-h-0 flex-1")} />
                {saindo ? <div className="mt-3"><Confirma pergunta="Sair sem guardar este texto?" sim="Sair" onSim={descartar} onNao={() => setSaindo(false)} /></div> : <div className="mt-3 flex flex-wrap gap-2">
                    <button type="submit" disabled={indo === "folha" || !folha.texto.trim() || (!regra && !folha.titulo.trim())} className={cn(BOTAO_IA, PRINCIPAL)}>{indo === "folha" && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />}Guardar</button>
                    <button type="button" disabled={indo === "folha"} onClick={sair} className={cn(BOTAO_IA, NEUTRO)}>Cancelar</button>
                </div>}
            </form>
        );
    }
    if (!saber) return <p role="status" className="m-auto flex items-center gap-2 text-[13.5px] text-[#C9C1B3]"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />Carregando</p>;

    const titulo = "font-titulo text-[14.5px] font-semibold";
    return (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 pb-4 [scrollbar-color:#4a463f_transparent] [scrollbar-width:thin]">
            {faixa}
            <section aria-label="Material da Alegrando">
                <h3 className={cn(titulo, "mb-2 mt-1 px-1")}>Material da Alegrando</h3>
                <ul className="space-y-1.5">
                    {[["Catálogo de passeios", `${saber.passeios} ${saber.passeios === 1 ? "passeio" : "passeios"}, de Configurações`], ["Respostas rápidas", `${saber.respostas} ${saber.respostas === 1 ? "texto" : "textos"} que a equipe usa em Conversas`]].map(([nome, texto]) => (
                        <li key={nome} className={cn(CARTAO_IA, "flex items-center gap-3 px-3.5 py-2.5")}><BookOpen aria-hidden className="h-[18px] w-[18px] shrink-0 text-[#FF6B2C]" /><div className="min-w-0"><p className="text-[14px] font-semibold leading-5">{nome}</p><p className="text-[12.5px] leading-[18px] text-[#C9C1B3]">{texto}</p></div></li>
                    ))}
                    {saber.materiais.map((m) => (
                        <li key={m.id}>
                            {confirma === m.id ? <Confirma pergunta={`Apagar ${m.titulo}?`} sim="Apagar" ocupado={indo === m.id} onSim={() => void fazer(m.id, () => apagarMaterialDaIa(m.id), "Material apagado.")} onNao={() => setConfirma(null)} /> : (
                                <div className={cn(CARTAO_IA, "flex items-center gap-3 py-1.5 pl-3.5 pr-1")}>
                                    <FileText aria-hidden className="h-[18px] w-[18px] shrink-0 text-[#FF6B2C]" />
                                    <div className="min-w-0 flex-1"><p className="truncate text-[14px] font-semibold leading-5">{m.titulo}</p><p className="text-[12.5px] leading-[18px] text-[#C9C1B3]">{m.quem ? `${m.quem}, ` : ""}{quandoFoi(m.em)}</p></div>
                                    <button type="button" onClick={() => setConfirma(m.id)} aria-label={`Apagar ${m.titulo}`} title="Apagar" className={ICONE_IA}><Trash2 className="h-[17px] w-[17px]" /></button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
                <input ref={arquivo} type="file" accept=".pdf,.docx,.txt,.md,.csv,image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void ler(f); }} />
                <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" disabled={!!indo} onClick={() => arquivo.current?.click()} className={cn(BOTAO_IA, NEUTRO, "flex-1 whitespace-nowrap max-[359px]:px-2")}>{indo === "arquivo" ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Paperclip className="h-4 w-4" />}{indo === "arquivo" ? "Lendo o arquivo" : "Enviar arquivo"}</button>
                    <button type="button" disabled={!!indo} onClick={() => { setAviso(null); setFolha({ tipo: "material", titulo: "", texto: "", arquivo: null }); }} className={cn(BOTAO_IA, NEUTRO, "flex-1 whitespace-nowrap max-[359px]:px-2")}><Pencil className="h-4 w-4" />Escrever</button>
                </div>
            </section>
            <section aria-label="Aprendido com a equipe" className="mt-5">
                <div className="mb-1.5 flex items-center justify-between pl-1">
                    <h3 className={titulo}>Aprendido com a equipe</h3>
                    <button type="button" onClick={() => { setAviso(null); setFolha({ tipo: "regra", id: null, texto: "", antes: "" }); }} className={cn("flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold text-[#FFB595] hover:bg-white/10", FOCO)}><Plus className="h-4 w-4" />Ensinar</button>
                </div>
                {!saber.regras.length && <p className={cn(CARTAO_IA, "px-3.5 py-3 text-[13.5px] leading-[20px] text-[#C9C1B3]")}>Nada ainda. Explique uma regra na conversa, como &ldquo;a gente só reserva o ônibus com 30 confirmados&rdquo;, e eu pergunto se posso guardar.</p>}
                <ul className="space-y-1.5">
                    {saber.regras.map((r) => (
                        <li key={r.id}>
                            {confirma === r.id ? <Confirma pergunta="Esquecer esta regra?" sim="Esquecer" ocupado={indo === r.id} onSim={() => void fazer(r.id, () => esquecerRegraDaIa(r.id), "Regra esquecida.")} onNao={() => setConfirma(null)} /> : (
                                <div className={cn(CARTAO_IA, "flex items-start gap-1 py-2 pl-3.5 pr-1")}>
                                    <div className="min-w-0 flex-1 py-0.5"><p className="break-words text-[14px] font-semibold leading-5">{r.texto}</p><p className="mt-0.5 text-[12.5px] leading-[18px] text-[#C9C1B3]">{r.quem ? `${r.quem}, ` : ""}{quandoFoi(r.em)}</p></div>
                                    <button type="button" onClick={() => { setAviso(null); setFolha({ tipo: "regra", id: r.id, texto: r.texto, antes: r.texto }); }} aria-label={`Corrigir: ${r.texto}`} title="Corrigir" className={ICONE_IA}><Pencil className="h-4 w-4" /></button>
                                    <button type="button" onClick={() => setConfirma(r.id)} aria-label={`Esquecer: ${r.texto}`} title="Esquecer" className={ICONE_IA}><Trash2 className="h-[17px] w-[17px]" /></button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
