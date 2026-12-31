"use server";

import { confirmar, desfazer, recusarAcoes, ultimasAcoes } from "@/lib/ia/executar";
import { SECOES, type Secao } from "@/lib/ia/eventos";
import { abrirConversa, apagarConversa, listarConversas, perguntasDaSecao } from "@/lib/ia/historico";

/**
 * O que a TELA do assistente pode chamar: decidir pedidos que já existem
 * e reabrir as próprias conversas.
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
