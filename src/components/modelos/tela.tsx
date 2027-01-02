"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTelaDoAssistente } from "@/components/assistente/provedor";
import { Modelos as CartoesDeEmail } from "@/components/emails/modelos";
import { dispensarRepetida, getAutomaticas, getRepetidas, type DadosDasAutomaticas } from "@/lib/actions/automaticas";
import { getEnvios, getModelos, tirarModelo, type Modelo } from "@/lib/actions/correio";
import { enviarModeloContrato, getModeloDoContrato, voltarModeloAnterior, type DadosDoModelo } from "@/lib/actions/modelos";
import { createRespostaRapida, deleteRespostaRapida, listRespostasRapidas, updateRespostaRapida, voltarRespostaRapida } from "@/lib/actions/respostas-rapidas";
import { desconhecidos, problemaDaMensagem } from "@/lib/automaticas";
import { LIMITE_MODELO_BYTES } from "@/lib/contrato-campos";
import type { Envio } from "@/lib/email/correio";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import type { Repetida } from "@/lib/ia/modelos-escrever";
import type { ChaveMensagem } from "@/lib/mensagem-placeholders";
import type { RespostaRapida } from "@/lib/respostas-rapidas";
import { Automaticas, PARADAS, type IdDaParada } from "./automaticas";
import { Contrato } from "./contrato";
import { Esqueleto, Falhou, Moldura, porAbaNoEndereco, SEM_REDE, tentar, useAviso } from "./partes";
import { Respostas, type NovaResposta } from "./respostas";

const VISTAS = [["automaticas", "Automáticas"], ["respostas", "Respostas"], ["emails", "E-mails"], ["contrato", "Contrato"]] as const;
type Vista = (typeof VISTAS)[number][0];
const ehVista = (v: string | null): v is Vista => VISTAS.some(([x]) => x === v);
/** O que veio do servidor, ou o motivo de não ter vindo. Nulo: ainda buscando. */
type Dado<T> = T | { erro: string } | null;
const caiu = (d: unknown): d is { erro: string } => typeof d === "object" && d !== null && "erro" in d;
const comProblema = (d: DadosDasAutomaticas) => PARADAS.filter((p) => desconhecidos(p.chave, d.textos[p.chave]).length || problemaDaMensagem(p.chave, d.textos[p.chave])?.grave);
const nova = (l: RespostaRapida[]) => [...l].sort((a, b) => b.ordem - a.ordem || a.titulo.localeCompare(b.titulo, "pt-BR"));

export function Modelos() {
    const pedida = useSearchParams().get("aba"), router = useRouter(), { aviso, certo, errado } = useAviso();
    const [vista, setVista] = useState<Vista>(ehVista(pedida) ? pedida : "automaticas");
    const [auto, setAuto] = useState<Dado<DadosDasAutomaticas>>(null), [respostas, setRespostas] = useState<Dado<RespostaRapida[]>>(null), [emails, setEmails] = useState<Dado<{ modelos: Modelo[]; envios: Envio[]; completo: boolean }>>(null), [contrato, setContrato] = useState<Dado<DadosDoModelo>>(null);
    const [parada, setParada] = useState<IdDaParada | null>(null), [rascunhos, setRascunhos] = useState<Partial<Record<ChaveMensagem, string>>>({}), [repetidas, setRepetidas] = useState<Repetida[] | null | "erro">(null), [edita, setEdita] = useState<string | null>(null), [caiuAqui, setCaiuAqui] = useState<string | null>(null), [lendo, setLendo] = useState<string | null>(null);

    const lerAuto = useCallback(async () => {
        const r = await tentar(getAutomaticas());
        // Abre na que precisa de atenção. Só na primeira vez: depois quem escolhe é a pessoa.
        if (r.ok) setParada((p) => p ?? comProblema(r)[0]?.id ?? "avaliacao");
        setAuto((a) => (r.ok ? r : a && !caiu(a) ? a : { erro: r.error }));
    }, []);
    const lerRespostas = useCallback(async () => { const r = await listRespostasRapidas(true).catch(() => null); setRespostas((a) => (r ? nova(r) : a && !caiu(a) ? a : { erro: "Não deu para carregar as respostas." })); }, []);
    const lerRepetidas = useCallback(async () => { const r = await tentar(getRepetidas()); setRepetidas(r.ok ? r.lista : "erro"); }, []);
    const lerEmails = useCallback(async () => { const [m, e] = [await tentar(getModelos()), await tentar(getEnvios())]; setEmails((a) => (m.ok ? { modelos: m.modelos, envios: e.ok ? e.envios : [], completo: m.completo } : a && !caiu(a) ? a : { erro: m.error })); }, []);
    const lerContrato = useCallback(async () => { const r = await tentar(getModeloDoContrato()); setContrato((a) => (r.ok ? r : a && !caiu(a) ? a : { erro: r.error })); }, []);
    // A aba aberta busca o que é dela. O que já veio continua na mão ao voltar.
    const falta = { automaticas: !auto, respostas: !respostas, emails: !emails, contrato: !contrato }[vista];
    useEffect(() => {
        if (!falta) return;
        const t = setTimeout(() => void { automaticas: lerAuto, respostas: () => lerRespostas().then(lerRepetidas), emails: lerEmails, contrato: lerContrato }[vista](), 0);
        return () => clearTimeout(t);
    }, [vista, falta, lerAuto, lerRespostas, lerRepetidas, lerEmails, lerContrato]);

    // O assistente mudou algo: relê o que já foi aberto.
    useTelaDoAssistente({ onMudou: () => { if (auto) void lerAuto(); if (respostas) void lerRespostas(); } });
    const vivas = useMemo(() => (auto && !caiu(auto) && comProblema(auto).length ? [{ rotulo: "Qual mensagem está com erro?", pergunta: "Qual mensagem automática está com erro, e como conserto?" }] : []), [auto]);

    function ir(v: Vista) { setVista(v); setEdita(null); porAbaNoEndereco(v); window.scrollTo({ top: 0 }); }

    // ------------------------------------------------------------ respostas
    const mudarLista = (f: (l: RespostaRapida[]) => RespostaRapida[]) => setRespostas((l) => (l && !caiu(l) ? nova(f(l)) : l));
    const cair = (id: string) => { setCaiuAqui(id); setTimeout(() => setCaiuAqui((c) => (c === id ? null : c)), 900); };
    async function guardarResposta(id: string | null, r: NovaResposta): Promise<boolean> {
        const era = respostas && !caiu(respostas) ? respostas.find((x) => x.id === id) : undefined;
        const s = await (id ? updateRespostaRapida({ id, ...r }) : createRespostaRapida(r)).catch(() => ({ ok: false as const, error: SEM_REDE }));
        if (!s.ok) { errado(s.error); return false; }
        mudarLista((l) => (id ? l.map((x) => (x.id === id ? s.resposta : x)) : [s.resposta, ...l]));
        setEdita(null);
        cair(s.resposta.id);
        certo(`${s.resposta.atalho} guardada`, async () => {
            const v = await (era ? updateRespostaRapida(era) : deleteRespostaRapida(s.resposta.id)).catch(() => ({ ok: false as const, error: SEM_REDE }));
            if (!v.ok) return errado(v.error);
            mudarLista((l) => (era ? l.map((x) => (x.id === era.id ? era : x)) : l.filter((x) => x.id !== s.resposta.id)));
        });
        return true;
    }
    async function excluirResposta(r: RespostaRapida) {
        setEdita(null);
        mudarLista((l) => l.filter((x) => x.id !== r.id));
        const s = await deleteRespostaRapida(r.id).catch(() => ({ ok: false as const, error: SEM_REDE }));
        if (!s.ok) { mudarLista((l) => [...l, r]); return errado(s.error); }
        certo(`${r.atalho} excluída`, async () => { const v = await voltarRespostaRapida(r).catch(() => ({ ok: false as const, error: SEM_REDE })); if (!v.ok) return errado(v.error); mudarLista((l) => [...l, r]); cair(r.id); });
    }
    const tirarRepetida = (r: Repetida) => setRepetidas((l) => (Array.isArray(l) ? l.filter((x) => x.atalho !== r.atalho) : l));
    async function usarRepetida(r: Repetida) { if (await guardarResposta(null, { atalho: `/${r.atalho}`, titulo: r.titulo, conteudo: r.texto, ativo: true })) tirarRepetida(r); }
    async function dispensar(r: Repetida) {
        const era = repetidas;
        tirarRepetida(r);
        const s = await tentar(dispensarRepetida(r.atalho, true));
        if (!s.ok) { setRepetidas(era); return errado(s.error); }
        certo("Não aparece mais", async () => { const v = await tentar(dispensarRepetida(r.atalho, false)); if (v.ok) setRepetidas(era); else errado(v.error); });
    }

    // ------------------------------------------------------------ e-mails e contrato
    async function tirarEmail(m: Modelo) {
        const por = (tirar: boolean) => setEmails((e) => (e && !caiu(e) ? { ...e, modelos: tirar ? e.modelos.filter((x) => x.id !== m.id) : [...e.modelos, m] } : e));
        por(true);
        const r = await tentar(tirarModelo(m.id, true));
        if (!r.ok) { por(false); return errado(r.error); }
        certo(`${m.nome}: excluído`, async () => { const v = await tentar(tirarModelo(m.id, false)); if (v.ok) por(false); else errado(v.error); });
    }
    async function enviarContrato(f: File) {
        if (!/\.docx$/i.test(f.name)) return errado("O modelo precisa ser um arquivo do Word (.docx).");
        if (f.size > LIMITE_MODELO_BYTES) return errado("O arquivo passa de 4 MB.");
        setLendo(f.name);
        const dados = new FormData(), tinha = !!(contrato && !caiu(contrato) && contrato.info.atual);
        dados.set("arquivo", f);
        // A leitura é rápida demais para se ver: a folha mostra que os campos foram conferidos.
        const [r] = await Promise.all([tentar(enviarModeloContrato(dados)), new Promise((ok) => setTimeout(ok, 1100))]);
        if (r.ok) await lerContrato();
        setLendo(null);
        if (!r.ok) return errado(r.error);
        certo("Modelo novo em uso. Os campos estão certos.", tinha ? () => void voltarContrato("Voltou para o modelo de antes") : undefined);
    }
    async function voltarContrato(diz: string) {
        const r = await tentar(voltarModeloAnterior());
        if (!r.ok) return errado(r.error);
        await lerContrato();
        certo(diz, diz.includes("anterior") ? () => void voltarContrato("Voltou para o modelo de antes") : undefined);
    }
    const copiar = (campo: string) => void navigator.clipboard.writeText(`{${campo}}`).then(() => certo(`{${campo}} copiado`), () => errado("O navegador não deixou copiar. Escreva o campo no Word, entre chaves."));

    const abrirEmail = (id: string) => router.push(`/emails?modelo=${id}`);
    return (
        <Moldura titulo="Modelos" vistas={VISTAS} vista={vista} onVista={ir} vivas={vivas} aviso={aviso} botao={vista === "respostas" && respostas && !caiu(respostas) ? { texto: "Nova resposta", onClick: () => { setEdita("nova"); window.scrollTo({ top: 0 }); } } : undefined}>
            {vista === "automaticas" ? (!auto ? <Esqueleto rotulo="Carregando as mensagens" altos={["190px", "420px"]} /> : caiu(auto) ? <Falhou texto={auto.erro} onDeNovo={() => void lerAuto()} /> : (
                <Automaticas dados={auto} rascunhos={rascunhos} onRascunho={(c, t) => setRascunhos((r) => { const n = { ...r }; if (t === null) delete n[c]; else n[c] = t; return n; })} aberta={parada ?? "avaliacao"} onAbrir={setParada} onDados={(f) => setAuto((a) => (a && !caiu(a) ? f(a) : a))} certo={certo} errado={errado} />
            )) : vista === "respostas" ? (!respostas ? <Esqueleto rotulo="Carregando as respostas" altos={["46px", "140px", "140px", "140px"]} /> : caiu(respostas) ? <Falhou texto={respostas.erro} onDeNovo={() => void lerRespostas()} /> : (
                <Respostas lista={respostas} repetidas={repetidas} edita={edita} nova={caiuAqui} onEditar={setEdita} onGuardar={guardarResposta} onExcluir={(r) => void excluirResposta(r)} onRepetida={(r) => void usarRepetida(r)} onDispensar={(r) => void dispensar(r)} />
            )) : vista === "emails" ? (!emails ? <Esqueleto rotulo="Carregando os modelos de e-mail" altos={["290px"]} /> : caiu(emails) ? <Falhou texto={emails.erro} onDeNovo={() => void lerEmails()} /> : !emails.completo ? <p role="alert" className="mx-auto max-w-[420px] py-24 text-center text-[15px] font-semibold leading-6">Falta atualizar o banco de dados para guardar modelos de e-mail.</p> : (
                <CartoesDeEmail modelos={emails.modelos} envios={emails.envios} onUsar={(m) => abrirEmail(m.id)} onNovo={() => abrirEmail("novo")} onTirar={(m) => void tirarEmail(m)} />
            )) : !contrato ? <Esqueleto rotulo="Carregando o contrato" altos={["520px"]} /> : caiu(contrato) ? <Falhou texto={contrato.erro} onDeNovo={() => void lerContrato()} /> : (
                <Contrato key={contrato.info.atual?.atualizadoEm ?? "nenhum"} dados={contrato} hoje={diaEmSaoPaulo(new Date())} lendo={lendo} onEnviar={(f) => void enviarContrato(f)} onVoltar={() => void voltarContrato("Voltou para o modelo anterior")} onCopiar={copiar} />
            )}
        </Moldura>
    );
}
