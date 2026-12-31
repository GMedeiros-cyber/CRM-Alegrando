"use server";

import { confirmar, desfazer, recusarAcoes, ultimasAcoes } from "@/lib/ia/executar";

/**
 * O que a TELA do assistente pode chamar: decidir pedidos que já existem.
 *
 * `usar` fica de fora de propósito. Função exportada daqui vira endereço
 * público, e quem cria pedido é só o servidor, a mando do modelo.
 */
export async function confirmarAcoesDaIa(ids: string[]) { return confirmar(ids); }
export async function recusarAcoesDaIa(ids: string[]) { return recusarAcoes(ids); }
export async function desfazerAcaoDaIa(id: string) { return desfazer(id); }
export async function acoesDaIa() { return ultimasAcoes(); }
