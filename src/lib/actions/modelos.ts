"use server";

import { requireAuth } from "@/lib/auth";
import { CANAL_ATIVO } from "@/lib/canal";
import { dadosDoContrato, LIMITE_MODELO_BYTES, validarModeloContrato, type LeadParaContrato } from "@/lib/contrato-docx";
import { folhaDoModelo, type Linha } from "@/lib/contrato-previa";
import { infoModelos, lerModelo, trocarModelo, voltarParaAnterior, type InfoModelos } from "@/lib/modelo-contrato-storage";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// Arquivo "use server": só funções async exportadas (SKILL §8, item 11).

/** `info: null` = gravou, mas a releitura do bucket falhou agora. */
type Resultado = { ok: true; info: InfoModelos | null } | { ok: false; error: string };

const releitura = () => infoModelos().catch((e) => { console.error("[modelos]", e instanceof Error ? e.message : e); return null; });

/** Uma escola com contrato, para ver a folha com os dados dela. `dados` traz vazio o que falta na ficha. */
export type ContratoNaFolha = { id: string; leadId: string; telefone: string; escola: string; destino: string | null; dia: string | null; dados: Record<string, string> };
export type DadosDoModelo = { info: InfoModelos; /** Nulo: nenhum modelo enviado. */ folha: Linha[] | null; contratos: ContratoNaFolha[] };

const numero = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
type LinhaDoContrato = { id: string; lead_id: string; data_passeio: string | null; destino: string | null; qtd_alunos: number | null; qtd_professores: number | null; valor_por_aluno: unknown; valor_total: unknown; forma_pagamento: string | null; observacoes: string | null };
/** Os últimos contratos, com o valor de cada campo pela mesma conta que gera o Word. */
async function contratosRecentes(): Promise<ContratoNaFolha[]> {
    const banco = createServerSupabaseClient(), { data, error } = await banco.from("contratos").select("id, lead_id, data_passeio, destino, qtd_alunos, qtd_professores, valor_por_aluno, valor_total, forma_pagamento, observacoes").order("created_at", { ascending: false }).limit(40);
    if (error) throw new Error(error.message);
    const linhas = data as LinhaDoContrato[];
    if (!linhas.length) return [];
    const r = await banco.from("Clientes _WhatsApp").select("id, telefone, nome, cnpj, endereco, responsavel, diretora_nome, coordenadora_nome").eq("canal", CANAL_ATIVO).in("id", [...new Set(linhas.map((l) => l.lead_id))]);
    if (r.error) throw new Error(r.error.message);
    const donos = new Map((r.data as (LeadParaContrato & { id: string; telefone: string | number })[]).map((l) => [l.id, l])), agora = new Date();
    return linhas.flatMap((c) => {
        const l = donos.get(c.lead_id);
        return l ? [{ id: c.id, leadId: l.id, telefone: String(l.telefone), escola: l.nome?.trim() || String(l.telefone), destino: c.destino, dia: c.data_passeio, dados: dadosDoContrato(l, { ...c, valor_por_aluno: numero(c.valor_por_aluno), valor_total: numero(c.valor_total) }, agora) }] : [];
    });
}

export async function getModeloDoContrato(): Promise<({ ok: true } & DadosDoModelo) | { ok: false; error: string }> {
    await requireAuth();
    try {
        const info = await infoModelos(), bytes = info.atual ? await lerModelo("atual") : null;
        // Sem a lista, a folha continua servindo para conferir o texto.
        const contratos = bytes ? await contratosRecentes().catch((e) => { console.error("[modelos] contratos:", e instanceof Error ? e.message : e); return []; }) : [];
        return { ok: true, info, folha: bytes ? folhaDoModelo(bytes) : null, contratos };
    } catch (e) {
        console.error("[modelos] contrato:", e instanceof Error ? e.message : e);
        return { ok: false, error: "Não deu para ler o modelo de contrato agora." };
    }
}

/**
 * Recebe um modelo novo. Analisado pelo docxtemplater ANTES de aceitar: tag
 * quebrada ou campo desconhecido é recusado, dizendo qual. Só então o atual
 * vira o anterior e o novo entra.
 */
export async function enviarModeloContrato(form: FormData): Promise<Resultado> {
    await requireAuth();
    const arquivo = form.get("arquivo");
    if (!(arquivo instanceof File) || arquivo.size === 0) return { ok: false, error: "Escolha um arquivo .docx." };
    if (!/\.docx$/i.test(arquivo.name)) return { ok: false, error: "O modelo precisa ser um arquivo do Word (.docx)." };
    if (arquivo.size > LIMITE_MODELO_BYTES) return { ok: false, error: "O arquivo passa de 4 MB." };
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const motivo = validarModeloContrato(bytes);
    if (motivo) return { ok: false, error: motivo };
    try {
        await trocarModelo(bytes);
    } catch (e) {
        console.error("[modelos] falha ao gravar modelo de contrato:", e instanceof Error ? e.message : e);
        return { ok: false, error: "Não foi possível guardar o modelo agora. Tente de novo." };
    }
    return { ok: true, info: await releitura() };
}

export async function voltarModeloAnterior(): Promise<Resultado> {
    await requireAuth();
    try {
        if (!(await voltarParaAnterior())) return { ok: false, error: "Não há versão anterior guardada." };
    } catch (e) {
        console.error("[modelos] falha ao voltar o modelo:", e instanceof Error ? e.message : e);
        return { ok: false, error: "Não foi possível voltar para a versão anterior agora." };
    }
    return { ok: true, info: await releitura() };
}
