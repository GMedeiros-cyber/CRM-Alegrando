import type { Acao } from "./executar";
import type { Rascunho } from "./kanban-ler";

/** O que a rota manda para a tela, uma linha de JSON por vez. A tela importa daqui: nada de código do servidor. */
export type EventoDaIa =
    | { tipo: "passo"; texto: string }
    | { tipo: "texto"; texto: string }
    | { tipo: "acao"; acao: Acao }
    | ({ tipo: "rascunho" } & Rascunho["rascunho"])
    /** Dias livres, para a Agenda marcar no calendário. */
    | { tipo: "dias"; dias: string[] }
    /** Passos do roteiro, para Tarefas marcar na grade de Escolas. */
    | { tipo: "roteiro"; passos: string[] }
    /** Onde a conversa ficou guardada. `null` = respondeu, mas não deu para guardar. */
    | { tipo: "conversa"; id: string | null }
    | { tipo: "erro"; texto: string }
    | { tipo: "fim" };

/** As telas em que o assistente aparece. */
export const SECOES = ["dashboard", "conversas", "kanban", "agenda", "tarefas", "emails", "modelos", "configuracoes"] as const;
export type Secao = (typeof SECOES)[number];

/** Uma fala reaberta do histórico, com as mudanças do jeito que estão hoje. */
export type FalaGuardada = { de: "pessoa" | "assistente"; texto: string; acoes: Acao[]; rascunhos: Rascunho["rascunho"][]; erro: string | null };

export type FalaDaConversa = { de: "pessoa" | "assistente"; texto: string };
export type { Acao };
