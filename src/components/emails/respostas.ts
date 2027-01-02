import type { EmailAttachment } from "@/lib/types/email";

/** Respostas começadas, por conversa. Ficam na memória da aba: trocar de conversa ou de tela não perde o texto. */
export type Resposta = { texto: string; anexos: EmailAttachment[] };
const COMECADAS = new Map<string, Resposta>();
export const respostaDe = (conversa: string) => COMECADAS.get(conversa);
export function guardarResposta(conversa: string, r: Resposta | null) { if (r && (r.texto.trim() || r.anexos.length)) COMECADAS.set(conversa, r); else COMECADAS.delete(conversa); }
