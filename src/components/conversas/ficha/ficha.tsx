"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, Check, Loader2, PanelRightClose, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCO } from "@/components/ui/janela";
import { Switch } from "@/components/ui/switch";
import { LeadEmailSection } from "@/components/conversas/lead-email-section";
import type { ClienteDetail } from "@/lib/actions/leads";
import type { KanbanColumn } from "@/lib/actions/kanban";
import type { Label } from "@/lib/types/labels";
import { telefoneLegivel } from "@/lib/texto-mensagem";
import { AbaDados } from "./aba-dados";
import { AbaGrupo } from "./aba-grupo";
import { AbaPasseio } from "./aba-passeio";
import { AbaTarefas } from "./aba-tarefas";
import { Escolha } from "./escolha";
import type { Aviso } from "./partes";
import { TagsJanela, type MudancasDeTag } from "./tags-janela";
import type { Ficha as EstadoDaFicha, Gravacao } from "./use-ficha";

type Aba = "passeio" | "grupo" | "dados" | "emails" | "tarefas";
const ROTULOS: Record<Aba, string> = { passeio: "Passeio", grupo: "Grupo", dados: "Dados", emails: "E-mails", tarefas: "Tarefas" };
const TOPO = cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-white text-[#171614] transition-colors hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:text-white dark:hover:bg-[#2d3347]", FOCO);

export interface FichaProps {
    cliente: ClienteDetail;
    grupo: boolean;
    ficha: EstadoDaFicha;
    colunas: KanbanColumn[];
    todasAsTags: Label[];
    tags: MudancasDeTag;
    carregandoAgenda: boolean;
    emailsNovos: number;
    /** Campo pedido por um link de fora (`?focus=email`). */
    campoEmFoco: string | null;
    onFocado: () => void;
    /** Coluna no computador, folha por cima no celular. */
    modo: "coluna" | "folha";
    onFechar: () => void;
    onJade: () => void;
    onAniversario: (campo: "coordenadoraAniversario" | "diretoraAniversario", valor: string) => Promise<boolean>;
    onExcluir: () => Promise<void>;
    onEmailLido: (quantidade: number) => void;
    onAviso: (a: Aviso) => void;
    /** Muda quando a IA alterou algo: o que a ficha busca sozinha, como os contratos, relê. */
    versao?: number;
}

/**
 * Ficha do lead. Monte com `key` do cliente: confirmação aberta, texto pela
 * metade e janela pertencem a quem estava na tela, e nunca ao próximo.
 */
export function Ficha({ cliente, grupo, ficha, colunas, todasAsTags, tags, carregandoAgenda, emailsNovos, campoEmFoco, onFocado, modo, onFechar, onJade, onAniversario, onExcluir, onEmailLido, onAviso, versao }: FichaProps) {
    const festas = cliente.canal === "festas";
    const abas: Aba[] = [...(grupo ? ["grupo" as const] : []), ...(festas ? [] : ["passeio" as const]), "dados", "emails", "tarefas"];
    const [aba, setAba] = useState<Aba>(campoEmFoco ? "dados" : abas[0]);
    // Aba visitada fica montada: trocar de aba não perde o e-mail pela metade.
    const [visitadas, setVisitadas] = useState<Aba[]>([aba]);
    const [tagsAbertas, setTagsAbertas] = useState(false);
    const lista = useRef<HTMLDivElement>(null);
    const rolagem = useRef<HTMLDivElement>(null);
    const { form } = ficha;
    const nome = form.nome.trim() || telefoneLegivel(cliente.telefone);
    const pendentes = ficha.tarefas.filter((t) => !t.done).length;

    function abrir(a: Aba) {
        setAba(a);
        setVisitadas((v) => (v.includes(a) ? v : [...v, a]));
        rolagem.current?.scrollTo({ top: 0 });
    }

    function focar(campo: string) {
        abrir("dados");
        // Depois do desenho: a aba pode estar sendo montada agora.
        requestAnimationFrame(() => {
            const el = document.getElementById(`lead-field-${campo}`);
            el?.scrollIntoView({ block: "center" });
            el?.focus({ preventScroll: true });
        });
    }
    // Só na chegada: o endereço continua com `focus`, e refazer a cada render roubaria o foco.
    const pedido = useRef(campoEmFoco);
    useEffect(() => {
        if (!pedido.current) return;
        focar(pedido.current);
        pedido.current = null;
        onFocado();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    function setas(e: React.KeyboardEvent) {
        const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!passo) return;
        e.preventDefault();
        const nova = abas[(abas.indexOf(aba) + passo + abas.length) % abas.length];
        abrir(nova);
        lista.current?.querySelector<HTMLElement>(`#ficha-aba-${nova}`)?.focus();
    }

    const conteudo: Record<Aba, React.ReactNode> = {
        passeio: <AbaPasseio cliente={cliente} etiquetas={cliente.labels} ficha={ficha} carregandoAgenda={carregandoAgenda} versao={versao} onAviso={onAviso} />,
        grupo: <AbaGrupo telefone={cliente.telefone} />,
        dados: <AbaDados cliente={cliente} grupo={grupo} etiquetas={cliente.labels} form={form} onMudar={ficha.mudar} onGravar={() => void ficha.gravar()} onAniversario={onAniversario} onExcluir={onExcluir} onLimpar={ficha.limparConversa} onAviso={onAviso} />,
        emails: (
            <LeadEmailSection
                telefone={cliente.telefone}
                canal={cliente.canal}
                nome={form.nome || cliente.nome}
                emails={{ email: form.email, instituicao_email: form.instituicaoEmail, coordenadora_email: form.coordenadoraEmail, diretora_email: form.diretoraEmail }}
                onToast={onAviso}
                onLidoLocal={onEmailLido}
                onAdicionar={festas ? undefined : () => focar("email")}
            />
        ),
        tarefas: <AbaTarefas tarefas={ficha.tarefas} onCriar={ficha.criarTarefa} onMarcar={(id) => void ficha.marcarTarefa(id)} onPrazo={(id, p) => void ficha.prazoDaTarefa(id, p)} onApagar={(id) => void ficha.apagarTarefa(id)} />,
    };

    return (
        <div className="flex h-full min-h-0 flex-col">
            <div className="shrink-0 px-3 pb-2.5 pt-3.5">
                <div className="flex items-center gap-2">
                    <h2 className="min-w-0 truncate font-titulo text-[18px] font-semibold tracking-[-0.01em] text-[#171614] dark:text-white">Ficha</h2>
                    <Situacao gravacao={ficha.gravacao} />
                    {/* No celular o cabeçalho da conversa não tem espaço para a chave da Jade. */}
                    {modo === "folha" && !festas && !grupo && (
                        <label title={cliente.iaAtiva ? "A Jade está respondendo" : "A equipe está respondendo"} className={cn("ml-auto flex h-10 cursor-pointer items-center gap-2 rounded-[14px] px-3 text-[13px] font-bold text-[#171614] dark:text-white", cliente.iaAtiva ? "bg-[#E3E9F9] dark:bg-[#2b3a63]" : "bg-white dark:bg-[#1e2536]")}>
                            <Bot className="h-[17px] w-[17px]" />
                            Jade
                            <Switch checked={cliente.iaAtiva} onCheckedChange={onJade} aria-label="Jade responde esta conversa" className="data-[state=checked]:bg-[#3B56A6] data-[state=unchecked]:bg-[#C9BFAD] dark:data-[state=checked]:bg-[#6D8BD9] dark:data-[state=unchecked]:bg-[#64748b]" />
                        </label>
                    )}
                    <button type="button" onClick={onFechar} aria-label={modo === "folha" ? "Fechar a ficha" : "Recolher a ficha"} title={modo === "folha" ? "Fechar" : "Recolher"} className={cn(TOPO, (modo === "coluna" || festas || grupo) && "ml-auto")}>
                        {modo === "folha" ? <X className="h-[18px] w-[18px]" /> : <PanelRightClose className="h-[18px] w-[18px]" />}
                    </button>
                </div>

                {/* Na folha, uma linha que corre: três linhas de tags empurravam a ficha para fora da tela. */}
                <div data-corre={modo === "folha" || undefined} className={cn("mt-2 flex gap-1.5", modo === "folha" ? "-mx-3 overflow-x-auto px-3 py-1 [scrollbar-width:none] [&>*]:shrink-0" : "flex-wrap")}>
                    <Escolha
                        rotulo="Etapa do funil"
                        vazio="Sem etapa"
                        valor={form.kanbanColumnId}
                        opcoes={colunas.map((c) => ({ valor: c.id, rotulo: c.name }))}
                        onEscolher={(v) => void ficha.gravar({ kanbanColumnId: v }, { desfazer: true })}
                        className="bg-[#171614] text-white hover:bg-[#2E2B27] dark:bg-white dark:text-[#171614] dark:hover:bg-[#cbd5e1]"
                    />
                    {cliente.labels.map((l) => (
                        <button key={l.id} type="button" onClick={() => setTagsAbertas(true)} aria-label={`Tag ${l.name}: mudar as tags`} title={l.name} className={cn("inline-flex h-8 min-w-0 max-w-[260px] items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-semibold text-[#171614] transition-colors hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:text-white dark:hover:bg-[#2d3347] [@media(hover:none)]:h-10", FOCO)}>
                            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/10" style={{ backgroundColor: l.color }} />
                            <span className="truncate">{l.name}</span>
                        </button>
                    ))}
                    <button type="button" onClick={() => setTagsAbertas(true)} aria-label="Mudar as tags" title="Mudar as tags" className={cn("inline-flex h-8 items-center gap-1 rounded-full bg-white px-2.5 text-[12.5px] font-semibold text-[#171614] transition-colors hover:bg-[#EFE8DB] dark:bg-[#1e2536] dark:text-white dark:hover:bg-[#2d3347] [@media(hover:none)]:h-10", FOCO)}>
                        <Plus className="h-3.5 w-3.5" />{cliente.labels.length === 0 && "Tag"}
                    </button>
                </div>

                <div ref={lista} role="tablist" aria-label="Partes da ficha" onKeyDown={setas} className="mt-3 flex rounded-[15px] bg-[#EFE8DB] p-1 dark:bg-[#1e2536]">
                    {abas.map((a) => {
                        const conta = a === "emails" ? emailsNovos : a === "tarefas" ? pendentes : 0;
                        const dito = a === "emails" ? (conta === 1 ? "novo" : "novos") : conta === 1 ? "pendente" : "pendentes";
                        return (
                            <button
                                key={a}
                                id={`ficha-aba-${a}`}
                                type="button"
                                role="tab"
                                aria-selected={aba === a}
                                aria-controls={`ficha-painel-${a}`}
                                aria-label={conta ? `${ROTULOS[a]}, ${conta} ${dito}` : ROTULOS[a]}
                                tabIndex={aba === a ? 0 : -1}
                                onClick={() => abrir(a)}
                                className={cn("relative flex h-9 min-w-0 flex-1 items-center justify-center rounded-[11px] px-0.5 text-[13px] font-semibold transition-colors [@media(hover:none)]:h-10", FOCO,
                                    aba === a ? "bg-white text-[#171614] shadow-sm dark:bg-[#3d4a60] dark:text-white" : "text-[#676057] hover:text-[#171614] dark:text-[#94a3b8] dark:hover:text-white")}
                            >
                                <span className="truncate">{ROTULOS[a]}</span>
                                {conta > 0 && <span className={cn("absolute -top-1 right-0 flex h-[17px] min-w-[17px] items-center justify-center rounded-full px-1 text-[11px] font-extrabold tabular-nums", a === "emails" ? "bg-[#FF6B2C] text-[#171614]" : "bg-[#D9CFBD] text-[#171614] dark:bg-[#64748b] dark:text-white")}>{conta > 99 ? "99+" : conta}</span>}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div ref={rolagem} className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-t-[20px] px-3 pb-[max(16px,env(safe-area-inset-bottom))]">
                {abas.filter((a) => visitadas.includes(a)).map((a) => (
                    <div key={a} id={`ficha-painel-${a}`} role="tabpanel" aria-labelledby={`ficha-aba-${a}`} hidden={aba !== a} className={cn("flex-col gap-2.5 animate-in fade-in duration-200 motion-reduce:animate-none", aba === a ? "flex" : "hidden")}>
                        {conteudo[a]}
                    </div>
                ))}
            </div>

            {tagsAbertas && <TagsJanela {...tags} telefone={cliente.telefone} canal={cliente.canal} nome={nome} doLead={cliente.labels.map((l) => l.id)} todas={todasAsTags} onFechar={() => setTagsAbertas(false)} onAviso={onAviso} />}
        </div>
    );
}

/** No lugar do aviso flutuante a cada campo. Sempre montado: região viva só é lida se já existia. */
function Situacao({ gravacao }: { gravacao: Gravacao }) {
    return (
        <span role="status" aria-label="Situação da ficha" className={cn("flex items-center gap-1 text-[12.5px] font-semibold", gravacao === "erro" ? "text-[#B3261E] dark:text-[#FFB4AB]" : "text-[#676057] dark:text-[#94a3b8]")}>
            {gravacao === "salvando" && <><Loader2 className="h-3.5 w-3.5 animate-spin" />Salvando</>}
            {gravacao === "salvo" && <><Check className="h-3.5 w-3.5" strokeWidth={3} />Salvo</>}
            {gravacao === "erro" && "Não salvou"}
        </span>
    );
}
