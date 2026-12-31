import { listContratos } from "@/lib/actions/contratos";
import { CANAL_ATIVO } from "@/lib/canal";
import { semAcento } from "@/lib/quadro";
import { banco, lido, recusar, type LinhaLead } from "./tipos";

/**
 * O catálogo tem dezenas de passeios e a busca sempre traz algum. Com o modelo
 * de verdade, uma escola sem passeio na ficha perguntou dos monitores e recebeu
 * um rascunho com os do Neo Geo. Aqui se confere se o passeio é mesmo dela.
 */

/** "Neo Geo — Escolas Públicas" → "Neo Geo": a ficha muda por público, o passeio é o mesmo. */
export const nomeDoPasseio = (titulo: string) => titulo.split(/\s+[—–-]\s+/)[0].trim();
const junto = (t: string) => semAcento(t).replace(/[^a-z0-9]/g, "");
/** Começo de nome que aparece em qualquer conversa não prova qual é o passeio. */
const COMUNS = new Set(["fazenda", "cidade", "parque", "jardim", "museu", "teatro", "teatros", "brinquedos", "fabrica"]);

/** Vale o nome inteiro, com ou sem espaço, ou o começo que as pessoas usam: "zoológico", "paranapiacaba". */
export function citaPasseio(texto: string, titulo: string): boolean {
    const nome = nomeDoPasseio(titulo), inteiro = junto(nome), comeco = semAcento(nome).split(/[^a-z0-9]+/)[0];
    if (inteiro.length >= 4 && junto(texto).includes(inteiro)) return true;
    return comeco.length >= 6 && !COMUNS.has(comeco) && semAcento(texto).split(/[^a-z0-9]+/).includes(comeco);
}

/** Contrato na ficha ou nome na conversa. */
export async function passeioEhDoLead(lead: Pick<LinhaLead, "id" | "telefone">, titulo: string): Promise<boolean> {
    const [contratos, mensagens] = await Promise.all([
        listContratos(lead.id),
        banco().from("messages").select("content").eq("telefone", lead.telefone).eq("canal", CANAL_ATIVO).order("created_at", { ascending: false }).limit(100),
    ]);
    if (!contratos.ok) return recusar(contratos.error);
    const ditos = [...contratos.contratos.map((c) => c.destino), ...(lido(mensagens, "a conversa") as { content: string | null }[]).map((m) => m.content)];
    return ditos.some((t) => !!t && citaPasseio(t, titulo));
}
