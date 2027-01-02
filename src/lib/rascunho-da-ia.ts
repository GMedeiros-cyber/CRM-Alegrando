import type { EnvioPronto } from "@/lib/email/correio";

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

const ENVIO = "crm_envio_da_ia";
/** O e-mail em massa que o assistente preparou, a caminho da tela de Novo envio. */
export function guardarEnvioDaIa(e: EnvioPronto): boolean {
    try { sessionStorage.setItem(ENVIO, JSON.stringify(e)); return true; } catch { return false; }
}
export function pegarEnvioDaIa(): EnvioPronto | null {
    try {
        const cru = sessionStorage.getItem(ENVIO);
        sessionStorage.removeItem(ENVIO);
        const e = cru ? (JSON.parse(cru) as Partial<EnvioPronto>) : null;
        return e?.conteudo && e.para ? (e as EnvioPronto) : null;
    } catch { return null; }
}
