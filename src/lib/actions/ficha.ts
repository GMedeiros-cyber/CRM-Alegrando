"use server";

import { getClienteByTelefone, getPasseiosHistorico, type ClienteDetail, type PasseioHistorico } from "./leads";
import { getKanbanColumns, getLeadTasks, type KanbanColumn } from "./kanban";
import type { TaskItem } from "@/lib/ficha";

/**
 * Tudo que a conversa aberta precisa do banco, numa ida só.
 *
 * O Next põe as actions de um navegador em fila: chamadas "em paralelo" do lado
 * do cliente saem uma depois da outra. Eram cinco idas até a conversa aparecer.
 */
export async function abrirFicha(telefone: string, canal: string): Promise<{
    cliente: ClienteDetail | null;
    tarefas: TaskItem[];
    passeios: PasseioHistorico[];
    colunas: KanbanColumn[];
}> {
    const numero = parseInt(telefone, 10);
    // Cada uma confere a sessão por conta própria.
    const [cliente, tarefas, passeios, colunas] = await Promise.all([
        getClienteByTelefone(telefone, canal),
        isNaN(numero) ? [] : getLeadTasks(numero),
        getPasseiosHistorico(telefone),
        getKanbanColumns(canal),
    ]);
    return { cliente, tarefas, passeios, colunas };
}
