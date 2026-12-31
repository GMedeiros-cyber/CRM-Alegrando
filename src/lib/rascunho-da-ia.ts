/**
 * O rascunho do Assistente viaja do Kanban para Conversas pela aba do
 * navegador, e não pelo endereço: texto para cliente não pode ficar no
 * histórico nem no log do servidor.
 */
const CHAVE = "crm_rascunho_da_ia";

export function guardarRascunhoDaIa(telefone: string, texto: string): boolean {
    try { sessionStorage.setItem(CHAVE, JSON.stringify({ telefone, texto })); return true; } catch { return false; }
}
/** Lê uma vez e apaga: recarregar a conversa não traz o texto de volta. */
export function pegarRascunhoDaIa(): { telefone: string; texto: string } | null {
    try {
        const cru = sessionStorage.getItem(CHAVE);
        sessionStorage.removeItem(CHAVE);
        const r = cru ? (JSON.parse(cru) as { telefone?: unknown; texto?: unknown }) : null;
        return typeof r?.telefone === "string" && typeof r.texto === "string" ? { telefone: r.telefone, texto: r.texto } : null;
    } catch { return null; }
}
