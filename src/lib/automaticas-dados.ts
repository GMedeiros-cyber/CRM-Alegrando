import { createServerSupabaseClient } from "@/lib/supabase/server";
import { CANAL_ATIVO } from "@/lib/canal";
import { chaveDoEnvio, CHAVE_AUTOMATICAS, CHAVE_PULADAS, chaveValida, DE_FABRICA, lerPuladas, lerRegras, prazoDoLead, quandoSai, regraCerta, TIPOS, type Automaticas, type LeadAutomatico, type Regra, type TipoAutomatico } from "@/lib/automaticas";

/**
 * As regras gerais e os envios pulados, no banco. Sem "use server": quem chama é
 * o cron, que não tem sessão, ou uma action que já conferiu.
 */
const banco = createServerSupabaseClient;
export type Situacao = { regras: Automaticas; puladas: Set<string> };

async function linhas(): Promise<Map<string, string>> {
    const { data, error } = await banco().from("crm_settings").select("chave, valor").in("chave", [CHAVE_AUTOMATICAS, CHAVE_PULADAS]);
    if (error) throw new Error(error.message);
    return new Map((data as { chave: string; valor: string }[]).map((l) => [l.chave, l.valor]));
}
/** Lança se não der para ler: sem saber o que a equipe desligou, o certo é não mandar. */
export async function lerAutomaticas(): Promise<Situacao> {
    const l = await linhas();
    return { regras: lerRegras(l.get(CHAVE_AUTOMATICAS)), puladas: lerPuladas(l.get(CHAVE_PULADAS)) };
}
/** Para telas que só mostram o prazo: com o banco ruim, o de fábrica. */
export const automaticasParaMostrar = (): Promise<Situacao> => lerAutomaticas().catch((e) => {
    console.error("[automaticas] ler:", e instanceof Error ? e.message : e);
    return { regras: DE_FABRICA, puladas: new Set<string>() };
});

/**
 * Lê, muda e grava só se ninguém gravou no meio. Duas pessoas pulando escolas ao
 * mesmo tempo apagariam a escolha uma da outra.
 */
async function trocar(chave: string, mudar: (valor: string | undefined) => string): Promise<void> {
    for (let vez = 0; vez < 4; vez++) {
        const antes = (await linhas()).get(chave), valor = mudar(antes), updated_at = new Date().toISOString();
        if (antes === undefined) {
            const { error } = await banco().from("crm_settings").insert({ chave, valor, updated_at });
            if (!error) return;
            if (error.code !== "23505") throw new Error(error.message);
        } else {
            const { data, error } = await banco().from("crm_settings").update({ valor, updated_at }).eq("chave", chave).eq("valor", antes).select("chave");
            if (error) throw new Error(error.message);
            if (data?.length) return;
        }
    }
    throw new Error(`${chave}: mudou quatro vezes seguidas`);
}
/** Devolve a regra como ficou. Só o que veio muda. */
export async function guardarRegra(tipo: TipoAutomatico, parte: Partial<Regra>): Promise<Regra> {
    let nova: Regra = DE_FABRICA[tipo];
    await trocar(CHAVE_AUTOMATICAS, (v) => {
        const regras = lerRegras(v);
        nova = regraCerta(tipo, { ...regras[tipo], ...parte });
        return JSON.stringify({ ...regras, [tipo]: nova });
    });
    return nova;
}
/** Um ano e pouco: depois disso nenhum envio daquele passeio sai mesmo. */
const GUARDA_POR_DIAS = 400;
export async function pularOuMandar(chave: string, pular: boolean): Promise<void> {
    if (!chaveValida(chave)) throw new Error("envio desconhecido");
    const velho = new Date(Date.now() - GUARDA_POR_DIAS * 86_400_000).toISOString().slice(0, 10);
    await trocar(CHAVE_PULADAS, (v) => {
        const s = new Set([...lerPuladas(v)].filter((c) => c.slice(-10) >= velho));
        if (pular) s.add(chave); else s.delete(chave);
        return JSON.stringify([...s]);
    });
}

export type NaFila = { chave: string; leadId: string; telefone: string; nome: string; destino: string | null; passeio: string; dia: string; hora: string; pulada: boolean };
export type Fila = { itens: NaFila[]; /** Escolas que teriam a mensagem pela frente, mas estão com o envio desligado na ficha. */ desligadas: number };
type Linha = LeadAutomatico & { telefone: string | number; nome: string | null; followup_ativo: boolean | null };

/** Quem recebe o quê, e quando, pela mesma conta do cron. */
export async function lerFilas({ regras, puladas }: Situacao, agora: Date): Promise<Record<TipoAutomatico, Fila>> {
    const { data, error } = await banco().from("Clientes _WhatsApp")
        .select("id, telefone, nome, ultimo_passeio, followup_dias, followup_hora, followup_enviado, followup_ativo").eq("canal", CANAL_ATIVO).not("ultimo_passeio", "is", null).limit(2000);
    if (error) throw new Error(error.message);
    const leads = data as unknown as Linha[], r = { avaliacao: { itens: [], desligadas: 0 }, followup: { itens: [], desligadas: 0 } } as Record<TipoAutomatico, Fila>;
    for (const tipo of TIPOS) for (const l of leads) {
        const q = quandoSai(tipo, l, regras, agora);
        if (!q) continue;
        if (!l.followup_ativo) { r[tipo].desligadas++; continue; }
        const chave = chaveDoEnvio(tipo, l.id, l.ultimo_passeio);
        r[tipo].itens.push({ chave, leadId: l.id, telefone: String(l.telefone), nome: l.nome?.trim() || String(l.telefone), destino: null, passeio: l.ultimo_passeio.slice(0, 10), ...q, pulada: puladas.has(chave) });
    }
    const todos = TIPOS.flatMap((t) => r[t].itens);
    if (todos.length) {
        // Sem o nome do passeio a fila continua valendo.
        const { data: h, error: e } = await banco().from("passeios_historico").select("telefone, destino, data_passeio").in("telefone", [...new Set(todos.map((t) => t.telefone))]);
        if (e) console.error("[automaticas] passeios:", e.message);
        const nomes = new Map((h ?? []).map((x: { telefone: string | number; destino: string; data_passeio: string }) => [`${x.telefone}|${x.data_passeio.slice(0, 10)}`, x.destino]));
        for (const t of todos) t.destino = nomes.get(`${t.telefone}|${t.passeio}`) ?? null;
    }
    for (const t of TIPOS) r[t].itens.sort((a, b) => a.dia.localeCompare(b.dia) || a.hora.localeCompare(b.hora) || a.nome.localeCompare(b.nome, "pt-BR"));
    return r;
}

/** O que a ficha e o Dashboard precisam saber para não prometer um envio que não vem. */
export function regraDaFicha(l: { id: string; ultimo_passeio: string | null; followup_dias: number | null; followup_hora: string | null }, { regras, puladas }: Situacao) {
    const p = prazoDoLead(l, regras);
    return {
        followupDias: p.dias, followupHora: p.hora, followupGeral: regras.followup.ligada, followupGeralDias: regras.followup.dias, avaliacaoDias: regras.avaliacao.dias,
        followupPulado: l.ultimo_passeio && puladas.has(chaveDoEnvio("followup", l.id, l.ultimo_passeio)) ? l.ultimo_passeio.slice(0, 10) : "",
    };
}
