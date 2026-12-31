import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { CANAL_ATIVO } from "@/lib/canal";

/**
 * O que uma função do assistente precisa ter. São de dois tipos:
 *
 * - `ler`: roda na hora e devolve dados.
 * - `mudar`: nunca roda a pedido do modelo. Vira um pedido em `ia_acoes`, e só
 *   o clique da pessoa executa (ver `executar.ts`).
 *
 * Seção nova do CRM entra como um arquivo novo de funções, sem mexer aqui.
 */

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/** Erro com texto para a pessoa ler. Qualquer outro vira mensagem genérica. */
export class Recusa extends Error {}
export const recusar = (texto: string): never => { throw new Recusa(texto); };

type Base<E extends z.ZodObject> = { nome: string; descricao: string; esquema: E };

/** `ditos`: o que a pessoa escreveu nesta conversa. É a única prova de um pedido dela; o resto quem diz é o modelo. */
export type Leitura = Base<z.ZodObject> & { tipo: "ler"; ler: (a: Record<string, unknown>, ditos: string) => Promise<unknown> };

/** `alvo` é o nome que a pessoa reconhece; `estado`, o que a ação vai mudar, do jeito que está agora. */
export type Visto = { alvo: string; estado: Json };
export type Proposta = { resumo: string; aviso?: string };

export type Mudanca = Base<z.ZodObject> & {
    tipo: "mudar";
    /** Apaga sem volta ou chega no cliente: não entra em confirmação em lote. */
    cuidado: boolean;
    ver: (a: Record<string, unknown>, saida?: Json) => Promise<Visto>;
    /** Texto que a pessoa lê antes de confirmar. Recusa quando não há o que mudar. */
    propor: (a: Record<string, unknown>, v: Visto) => Promise<Proposta> | Proposta;
    /** Devolve o que o desfazer precisa saber, como o id do que foi criado. */
    fazer: (a: Record<string, unknown>, antes: Json) => Promise<Json | void>;
    desfazer?: (a: Record<string, unknown>, antes: Json, saida: Json) => Promise<void>;
};
export type Ferramenta = Leitura | Mudanca;

/** Os tipos de cada função são conferidos aqui; a lista guarda todas juntas. */
export function leitura<E extends z.ZodObject>(f: Base<E> & { ler: (a: z.infer<E>, ditos: string) => Promise<unknown> }): Leitura {
    return { ...f, tipo: "ler" } as unknown as Leitura;
}
export function mudanca<E extends z.ZodObject, Estado extends Json, Saida extends Json = null>(f: Base<E> & {
    cuidado?: true;
    ver: (a: z.infer<E>, saida?: Saida) => Promise<{ alvo: string; estado: Estado }>;
    propor: (a: z.infer<E>, v: { alvo: string; estado: Estado }) => Promise<Proposta> | Proposta;
    fazer: (a: z.infer<E>, antes: Estado) => Promise<Saida | void>;
    desfazer?: (a: z.infer<E>, antes: Estado, saida: Saida) => Promise<void>;
}): Mudanca {
    return { ...f, tipo: "mudar", cuidado: f.cuidado ?? false } as unknown as Mudanca;
}

export const uuid = z.string().uuid();
export const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use o dia no formato AAAA-MM-DD.").refine((d) => {
    const t = new Date(`${d}T12:00:00Z`);
    return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
}, "Este dia não existe.");
export const leadId = uuid.describe("id do lead, como veio de ver_quadro ou ver_encerrados");

export const banco = createServerSupabaseClient;

/** Consulta que falhou nunca vira "não tem nada": o assistente afirmaria isso para a equipe. */
export function lido<T>(r: { data: T; error: { message: string } | null }, oque: string): NonNullable<T> {
    if (r.error) {
        console.error(`[ia] ${oque}:`, r.error.message);
        return recusar(`Não deu para ler ${oque} agora.`);
    }
    return r.data as NonNullable<T>;
}
/** Para as actions que respondem `{ ok }` ou `{ success }`. */
export function feito(r: { ok?: boolean; success?: boolean; error?: string } | null, falha: string): void {
    if (!r || !(r.ok ?? r.success)) recusar(r?.error ?? falha);
}

/** "Minhas tarefas" depende disto. Sem achar, ele responde do mesmo jeito e pergunta de quem é. */
export async function quemPergunta(): Promise<{ id: string; nome: string } | null> {
    const { data, error } = await banco().from("users").select("id, name").eq("clerk_id", await requireAuth()).maybeSingle();
    if (error) console.error("[ia] quem pergunta:", error.message);
    return data?.name ? { id: data.id as string, nome: data.name as string } : null;
}

export type LinhaLead = {
    id: string; telefone: string; nome: string | null; ia_ativa: boolean | null; kanban_column_id: string | null; etapa_desde: string | null;
    atendente_id: string | null; fora_do_funil_em: string | null; fora_do_funil_motivo: string | null;
    ultimo_passeio: string | null; followup_ativo: boolean | null; followup_dias: number | null; followup_hora: string | null;
    pos_passeio_enviado: boolean | null;
};
/** Só o canal ativo: os leads de festas continuam no banco e não podem aparecer. */
export const acharLead = (id: string) => buscarLead("id", id);
/** A tela de Conversas conhece o lead pelo telefone. */
export const acharLeadPorTelefone = (telefone: string) => buscarLead("telefone", telefone);
async function buscarLead(coluna: "id" | "telefone", valor: string): Promise<LinhaLead & { apelido: string }> {
    const linha = lido(await banco().from("Clientes _WhatsApp")
        .select("id, telefone, nome, ia_ativa, kanban_column_id, etapa_desde, atendente_id, fora_do_funil_em, fora_do_funil_motivo, ultimo_passeio, followup_ativo, followup_dias, followup_hora, pos_passeio_enviado")
        .eq(coluna, valor).eq("canal", CANAL_ATIVO).maybeSingle(), "o lead") as LinhaLead | null;
    if (!linha) return recusar("Este lead não existe mais.");
    const telefone = String(linha.telefone);
    if (telefone.endsWith("-group")) return recusar("Grupo de WhatsApp não entra no quadro.");
    return { ...linha, telefone, apelido: linha.nome?.trim() || telefone };
}
