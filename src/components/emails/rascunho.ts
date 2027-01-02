import { escolher, lerEnderecos, PUBLICOS, type Contato, type Endereco, type EnvioPronto, type Publico, type PublicoDoEnvio } from "@/lib/email/correio";
import type { Conteudo } from "@/lib/email/montar";
import type { EmailAttachment } from "@/lib/types/email";

/** O envio que está sendo escrito, e quem ele alcança. */
export type Rascunho = {
    conteudo: Conteudo; assuntos: string[]; modeloId: string | null; anexos: EmailAttachment[];
    /** `lista`: pessoas já decididas, como quem não respondeu a outro envio. */ modo: "crm" | "cola" | "lista";
    para: PublicoDoEnvio; etapas: string[]; /** Tirados à mão. */ fora: string[]; cola: string; lista: { rotulo: string; leads: string[]; avulsos: Endereco[]; lembraId: string } | null;
    quando: "agora" | "manha" | "outro"; dia: string; hora: string; aosPoucos: boolean;
};
export const SEM_NINGUEM: PublicoDoEnvio = { publicos: [], passearam: false, etiquetas: [], leads: [], lembra: null };
export const EM_BRANCO: Conteudo = { assunto: "", texto: "", fim: "", bloco: null };
export const novoRascunho = (m: Partial<Rascunho> = {}): Rascunho => ({ conteudo: EM_BRANCO, assuntos: [], modeloId: null, anexos: [], modo: "crm", para: SEM_NINGUEM, etapas: [], fora: [], cola: "", lista: null, quando: "manha", dia: "", hora: "08:30", aosPoucos: false, ...m });
export const daIa = (e: EnvioPronto): Partial<Rascunho> => ({ conteudo: e.conteudo, assuntos: e.assuntos, para: e.para });
/** Dá para jogar fora sem perder trabalho de ninguém. */
export const vazio = (r: Rascunho) => !r.conteudo.assunto.trim() && !r.conteudo.texto.trim() && !r.cola.trim() && !r.anexos.length;

export type Pessoa = { chave: string; nome: string | null; email: string; leadId: string | null };
export type Alcance = { pessoas: Pessoa[]; /** Sem e-mail na ficha. */ sem: Contato[]; sairam: number; errados: { texto: string; certo: string | null }[]; jaNoCrm: number };
export function alcanceDe(r: Rascunho, contatos: Contato[], etiquetas: { id: string; nome: string }[]): Alcance {
    const fora = new Set(r.fora), porEmail = new Map(contatos.flatMap((c): [string, Contato][] => (c.email ? [[c.email, c]] : []))), vistos = new Set<string>();
    const juntar = (l: Pessoa[]) => l.filter((p) => !fora.has(p.chave) && !vistos.has(p.email) && vistos.add(p.email));
    if (r.modo === "crm") {
        const ids = new Set(escolher(contatos, etiquetas, r.para).map((c) => c.id)), etapas = new Set(r.etapas), alvo = contatos.filter((c) => ids.has(c.id) || (c.etapaId && etapas.has(c.etapaId))), com = alvo.filter((c) => c.email), uma = com.length === 1;
        return { pessoas: juntar(com.filter((c) => uma || !c.saiu).map((c) => ({ chave: c.id, nome: c.nome, email: c.email!, leadId: c.id }))), sem: alvo.filter((c) => !c.email), sairam: uma ? 0 : com.filter((c) => c.saiu).length, errados: [], jaNoCrm: 0 };
    }
    const colados = r.modo === "cola" ? lerEnderecos(r.cola) : { bons: [...(r.lista?.avulsos ?? []), ...(r.lista?.leads ?? []).flatMap((id): Endereco[] => { const c = contatos.find((x) => x.id === id); return c?.email ? [{ email: c.email, nome: c.nome }] : []; })], errados: [] };
    const com = colados.bons.map((e) => ({ e, c: porEmail.get(e.email) })), uma = com.length === 1;
    return { pessoas: juntar(com.filter(({ c }) => uma || !c?.saiu).map(({ e, c }) => ({ chave: c?.id ?? e.email, nome: e.nome ?? c?.nome ?? null, email: e.email, leadId: c?.id ?? null }))), sem: [], sairam: uma ? 0 : com.filter(({ c }) => c?.saiu).length, errados: colados.errados, jaNoCrm: com.filter(({ c }) => c).length };
}

const DE: Record<Publico, [string, string]> = { particular: ["escola particular", "escolas particulares"], publica: ["escola pública", "escolas públicas"], transportador: ["transportador", "transportadores"], agencia: ["agência", "agências"] };
/** "23 escolas particulares", para a equipe reconhecer o envio depois. */
export function rotuloDo(r: Rascunho, n: number): string {
    const p = r.para, so = r.modo === "crm" && p.publicos.length === 1 && !p.passearam && !p.etiquetas.length && !p.leads.length && !r.etapas.length ? DE[p.publicos[0]] : r.modo === "lista" ? ["que não respondeu", "que não responderam"] : r.modo === "cola" ? ["endereço colado", "endereços colados"] : ["contato", "contatos"];
    return `${n.toLocaleString("pt-BR")} ${so[n === 1 ? 0 : 1]}`;
}
export const nomeDoPublico = (p: Publico) => PUBLICOS.find(([id]) => id === p)![1];

const CHAVE = "crm_envio_em_escrita";
/** Sair da tela no meio não perde o texto. Vale para esta aba, e some quando ela fecha. */
export function guardarRascunho(r: Rascunho | null) { try { if (r && !vazio(r)) sessionStorage.setItem(CHAVE, JSON.stringify(r)); else sessionStorage.removeItem(CHAVE); } catch { /* sem espaço ou sem permissão: o texto continua na tela */ } }
export function pegarRascunho(): Rascunho | null { try { const r = JSON.parse(sessionStorage.getItem(CHAVE) ?? "null") as Partial<Rascunho> | null; return r?.conteudo && r.para ? novoRascunho(r) : null; } catch { return null; } }
