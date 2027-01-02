"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AvisoDaTela } from "@/components/ui/aviso";
import * as acoes from "@/lib/actions/correio";
import type { DadosDaCaixa, EnvioCriado, Modelo, NovoEnvio } from "@/lib/actions/correio";
import { markEmailRepliesRead, replyToEmailReply } from "@/lib/actions/emails";
import type { Conversa, Envio } from "@/lib/email/correio";
import type { Conteudo } from "@/lib/email/montar";
import { supabase } from "@/lib/supabase/client";
import type { EmailAttachment, EmailThreadMessage } from "@/lib/types/email";

const SEM_REDE = "Não deu certo agora. Confira a internet e tente de novo.";
/** O tempo de se arrepender. Depois dele o e-mail sai, e não tem volta. */
export const ESPERA_MS = 5500;
const JUNTA_MS = 700, CONFERE_MS = 4000;

type Falha = { ok: false; error: string };
export type Contatos = Extract<Awaited<ReturnType<typeof acoes.getContatos>>, { ok: true }>;
export type Envios = { envios: Envio[]; sairam: number; completo: boolean };

/**
 * Os dados de E-mails e tudo que muda neles. O que sai de verdade espera o
 * Desfazer. O aviso do Realtime só manda ler de novo: quem monta as conversas e
 * conta as bolinhas é o servidor.
 */
export function useEmails() {
    const [caixa, setCaixa] = useState<DadosDaCaixa | null>(null), [envios, setEnvios] = useState<Envios | null>(null), [contatos, setContatos] = useState<Contatos | null>(null), [modelos, setModelos] = useState<Modelo[] | null>(null);
    const [erro, setErro] = useState<{ caixa?: string; envios?: string; contatos?: string; modelos?: string }>({}), [aviso, setAviso] = useState<AvisoDaTela | null>(null);
    /** Respostas no tempo do Desfazer, por conversa: já aparecem como enviadas. */
    const [saindo, setSaindo] = useState<ReadonlyMap<string, EmailThreadMessage>>(new Map());
    const vez = useRef({ caixa: 0, envios: 0 }), quantasSaindo = useRef(0);

    const ler = useCallback(async <T extends { ok: true }>(nome: keyof typeof erro, fazer: () => Promise<T | Falha>): Promise<T | null> => {
        const r = await fazer().catch(() => ({ ok: false as const, error: SEM_REDE }));
        setErro((e) => ({ ...e, [nome]: r.ok ? undefined : r.error }));
        return r.ok ? r : null;
    }, []);
    const relerCaixa = useCallback(async () => { const minha = ++vez.current.caixa, r = await ler("caixa", acoes.getCaixa); if (r && vez.current.caixa === minha) setCaixa(r); return r; }, [ler]);
    const relerEnvios = useCallback(async () => { const minha = ++vez.current.envios, r = await ler("envios", acoes.getEnvios); if (r && vez.current.envios === minha) setEnvios(r); return r; }, [ler]);
    const relerContatos = useCallback(async () => { const r = await ler("contatos", acoes.getContatos); if (r) setContatos(r); return r; }, [ler]);
    const relerModelos = useCallback(async () => { const r = await ler("modelos", acoes.getModelos); if (r) setModelos(r.modelos); return r; }, [ler]);
    const relerTudo = useCallback(async () => { await relerCaixa(); await relerEnvios(); }, [relerCaixa, relerEnvios]);

    // A caixa primeiro: é o que a pessoa está vendo. O resto chega logo atrás.
    useEffect(() => { const t = setTimeout(() => void relerCaixa().then(relerEnvios).then(relerModelos).then(relerContatos), 0); return () => clearTimeout(t); }, [relerCaixa, relerEnvios, relerModelos, relerContatos]);
    useEffect(() => {
        let t: ReturnType<typeof setTimeout> | undefined;
        const mudou = () => { clearTimeout(t); t = setTimeout(() => void relerTudo(), JUNTA_MS); };
        const canal = supabase.channel("tela-de-emails").on("postgres_changes", { event: "*", schema: "public", table: "email_replies" }, mudou).on("postgres_changes", { event: "*", schema: "public", table: "email_sends" }, mudou)
            .subscribe((s) => { if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") console.warn(`[emails] Realtime ${s}: a tela se atualiza ao voltar para ela.`); });
        const aVista = () => { if (document.visibilityState === "visible") mudou(); };
        document.addEventListener("visibilitychange", aVista);
        return () => { clearTimeout(t); document.removeEventListener("visibilitychange", aVista); void supabase.removeChannel(canal); };
    }, [relerTudo]);
    // Com envio saindo agora, confere também por conta própria: o Realtime cai calado.
    const temSaindo = !!envios?.envios.some((e) => e.saindo);
    useEffect(() => { if (!temSaindo) return; const t = setInterval(() => void relerEnvios(), CONFERE_MS); return () => clearInterval(t); }, [temSaindo, relerEnvios]);
    useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso((a) => (a === aviso ? null : a)), aviso.desfazer ? ESPERA_MS + 300 : aviso.tipo === "erro" ? 7000 : 3000); return () => clearTimeout(t); }, [aviso]);
    // A resposta ainda não está no banco: fechar a aba agora a perderia.
    useEffect(() => { const segura = (e: BeforeUnloadEvent) => { if (quantasSaindo.current) e.preventDefault(); }; window.addEventListener("beforeunload", segura); return () => window.removeEventListener("beforeunload", segura); }, []);

    const certo = useCallback((texto: string, desfazer?: () => void) => setAviso({ tipo: "certo", texto, desfazer: desfazer && (() => { setAviso(null); desfazer(); }) }), []);
    const errado = useCallback((texto: string) => setAviso({ tipo: "erro", texto }), []);
    async function gravar<T extends { ok: true }>(fazer: () => Promise<T | Falha>): Promise<T | null> {
        const r = await fazer().catch(() => ({ ok: false as const, error: SEM_REDE }));
        if (r.ok) return r;
        errado(r.error);
        return null;
    }

    // ------------------------------------------------------------ caixa
    const ler1 = useCallback((c: Conversa) => {
        if (!c.naoLidas.length) return;
        setCaixa((d) => d && { ...d, conversas: d.conversas.map((x) => (x.id === c.id ? { ...x, naoLidas: [] } : x)) });
        void markEmailRepliesRead(c.naoLidas).catch(() => console.warn("[emails] não deu para marcar como lida"));
    }, []);
    const guardarResumo = useCallback((id: string, resumo: string) => setCaixa((d) => d && { ...d, conversas: d.conversas.map((x) => (x.id === id ? { ...x, resumo } : x)) }), []);

    /** `onVolta` devolve o texto para o campo, no Desfazer e na falha. */
    function responder(c: Conversa, texto: string, anexos: EmailAttachment[], onVolta: () => void) {
        const replyId = c.respostaId;
        if (!replyId) return;
        const quem = (c.pessoa ?? c.nome).split(" ")[0], tirar = () => setSaindo((m) => { const n = new Map(m); n.delete(c.id); return n; });
        setSaindo((m) => new Map(m).set(c.id, { id: `saindo-${c.id}`, direcao: "enviado", autor: "Alegrando", at: new Date().toISOString(), bodyHtml: null, bodyText: texto, bodyTextFull: null, attachments: anexos, links: [], attachmentsMissing: 0, attachmentsPending: 0, attachmentsPendingExpired: false, status: "pending", error: null, readAt: null, devolucao: false, automatica: false }));
        quantasSaindo.current++;
        const t = setTimeout(async () => {
            const r = await replyToEmailReply({ replyId, body: texto, attachments: anexos }).catch(() => ({ ok: false as const, error: SEM_REDE }));
            quantasSaindo.current--;
            // Não saiu, mas ficou na conversa com "Tentar de novo": o texto não volta para o campo, senão sairia duas vezes.
            const nova = await relerCaixa();
            if (!r.ok) { if (!nova?.conversas.some((x) => x.id === c.id && x.erro)) onVolta(); errado(r.error); }
            tirar();
        }, ESPERA_MS);
        certo(`Enviando para ${c.pessoa ? quem : c.nome}`, () => { clearTimeout(t); quantasSaindo.current--; tirar(); onVolta(); });
    }

    // ------------------------------------------------------------ envios
    /** Espera o Desfazer e entrega ao n8n. Se a aba fechar antes, o n8n pega sozinho em até 5 minutos. */
    function soltarDepois(ids: string[]): () => void {
        const t = setTimeout(async () => { if (ids.length && !(await gravar(() => acoes.soltarEnvio(ids)))) void relerTudo(); else void relerEnvios(); }, ESPERA_MS);
        return () => clearTimeout(t);
    }
    async function enviar(novo: NovoEnvio): Promise<EnvioCriado | null> { return gravar(() => acoes.criarEnvio(novo)); }
    /** Depois da animação: o aviso, com a volta que também reabre o texto. */
    function avisarEnvio(r: EnvioCriado, frase: string, onVolta: () => void) {
        const segurar = soltarDepois(r.agora);
        certo(frase, async () => { segurar(); if (await gravar(() => acoes.desfazerEnvio(r.ids, r.envioId))) onVolta(); await relerTudo(); });
        void relerTudo();
    }
    async function parar(alvo: { envioId: string } | { id: string }, frase: string) {
        const r = await gravar(() => acoes.pararEnvio(alvo));
        await relerTudo();
        if (r) certo(frase, async () => { await gravar(() => acoes.voltarEnvio(r.ids)); await relerTudo(); });
        return !!r;
    }
    async function continuar(ids: string[]) { if (await gravar(() => acoes.voltarEnvio(ids))) certo("Voltou para a fila"); await relerTudo(); }
    async function mandarDeNovo(id: string, email: string, frase: string, onVolta: () => void) {
        const r = await gravar(() => acoes.mandarDeNovo(id, email));
        if (!r) return null;
        const segurar = soltarDepois([r.id]);
        certo(!r.campo ? frase : r.antes ? `${frase} A ficha também foi corrigida.` : `${frase} Este endereço ficou na ficha.`, async () => { segurar(); await gravar(() => acoes.desfazerDeNovo(r.id, id, r.campo, r.antes)); await relerTudo(); onVolta(); });
        await relerTudo();
        return r.id;
    }
    async function tentarFalhas(alvo: { envioId: string } | { id: string }) {
        const r = await gravar(() => acoes.tentarFalhas(alvo)), foi = !!r && !!(await gravar(() => acoes.soltarEnvio(r.ids)));
        await relerTudo();
        if (foi) certo("Mandando de novo");
        return foi;
    }
    async function testar(c: Conteudo, anexos: EmailAttachment[], nome: string | null, simples: boolean) { const r = await gravar(() => acoes.testarEmMim(c, anexos, nome, simples)); if (r) certo(`Teste enviado para ${r.para}`); }

    // ------------------------------------------------------------ contatos e modelos
    async function guardarEmails(itens: { leadId: string; email: string }[]): Promise<boolean> {
        const r = await gravar(() => acoes.guardarEmails(itens));
        await relerContatos();
        if (r) certo(r.guardados.length === 1 ? "1 e-mail guardado na ficha" : `${r.guardados.length} e-mails guardados nas fichas`, async () => { await gravar(() => acoes.tirarEmails(r.guardados)); await relerContatos(); });
        return !!r;
    }
    async function salvarModelo(id: string | null, nome: string, c: Conteudo): Promise<Modelo | null> {
        const r = await gravar(() => acoes.salvarModelo(id, nome, c));
        if (r) { setModelos((m) => (id ? (m ?? []).map((x) => (x.id === id ? r.modelo : x)) : [...(m ?? []), r.modelo])); certo(id ? `${nome}: modelo atualizado` : `${nome} guardado nos modelos`); }
        return r?.modelo ?? null;
    }
    async function tirarModelo(m: Modelo) {
        if (!(await gravar(() => acoes.tirarModelo(m.id, true)))) return;
        setModelos((l) => (l ?? []).filter((x) => x.id !== m.id));
        certo(`${m.nome}: modelo excluído`, async () => { await gravar(() => acoes.tirarModelo(m.id, false)); await relerModelos(); });
    }
    return { caixa, envios, contatos, modelos, erro, aviso, certo, errado, saindo, relerCaixa, relerEnvios, relerContatos, relerModelos, relerTudo, ler1, guardarResumo, responder, enviar, avisarEnvio, parar, continuar, mandarDeNovo, tentarFalhas, testar, guardarEmails, salvarModelo, tirarModelo };
}
export type UsoDeEmails = ReturnType<typeof useEmails>;
