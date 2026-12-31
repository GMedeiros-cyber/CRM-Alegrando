"use server";

import { confirmar, desfazer, recusarAcoes, ultimasAcoes } from "@/lib/ia/executar";
import { SECOES, type Secao } from "@/lib/ia/eventos";
import { abrirConversa, apagarConversa, apagarTodasAsConversas, listarConversas, perguntasDaSecao } from "@/lib/ia/historico";
import { apagarMaterial, corrigirRegra, ensinarRegra, esquecerRegra, guardarMaterial, lerArquivo, oQueEuSei } from "@/lib/ia/materiais";
import { acharLead, Recusa } from "@/lib/ia/tipos";
import { requireAuth } from "@/lib/auth";

/**
 * O que a TELA do assistente pode chamar: decidir pedidos que já existem
 * e reabrir as próprias conversas,
 * e cuidar do que ele sabe.
 *
 * `usar` fica de fora de propósito. Função exportada daqui vira endereço
 * público, e quem cria pedido é só o servidor, a mando do modelo.
 */
export async function confirmarAcoesDaIa(ids: string[]) { return confirmar(ids); }
export async function recusarAcoesDaIa(ids: string[]) { return recusarAcoes(ids); }
export async function desfazerAcaoDaIa(id: string) { return desfazer(id); }
export async function acoesDaIa() { return ultimasAcoes(); }

export async function historicoDaIa(busca?: string) { return listarConversas(busca); }
export async function abrirConversaDaIa(id: string) { return abrirConversa(id); }
export async function apagarConversaDaIa(id: string) { return apagarConversa(id); }
export async function perguntasFrequentesDaIa(secao: Secao) { return SECOES.includes(secao) ? perguntasDaSecao(secao) : []; }
export async function apagarHistoricoDaIa() { return apagarTodasAsConversas(); }

/** Lead citado fora do Kanban abre em Conversas, que conhece pelo telefone. */
export async function telefoneDoLead(id: string): Promise<{ ok: true; telefone: string } | { ok: false; error: string }> {
    await requireAuth();
    try { return { ok: true, telefone: (await acharLead(id)).telefone }; } catch (e) { return { ok: false, error: e instanceof Recusa ? e.message : "Não deu para abrir este lead agora." }; }
}

export async function saberDaIa() { return oQueEuSei(); }
export async function ensinarIa(texto: string) { return ensinarRegra(texto); }
export async function corrigirRegraDaIa(id: string, texto: string) { return corrigirRegra(id, texto); }
export async function esquecerRegraDaIa(id: string) { return esquecerRegra(id); }
export async function lerArquivoParaIa(a: { nome: string; tipo: string; base64: string }) { return lerArquivo(a); }
export async function guardarMaterialDaIa(m: { titulo: string; texto: string; arquivo?: string | null }) { return guardarMaterial(m); }
export async function apagarMaterialDaIa(id: string) { return apagarMaterial(id); }
