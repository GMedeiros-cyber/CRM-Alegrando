import type { Acao } from "./executar";
import type { Rascunho } from "./kanban-ler";

/** O que a rota manda para a tela, uma linha de JSON por vez. Só tipos: a tela importa daqui. */
export type EventoDaIa =
    | { tipo: "passo"; texto: string }
    | { tipo: "texto"; texto: string }
    | { tipo: "acao"; acao: Acao }
    | ({ tipo: "rascunho" } & Rascunho["rascunho"])
    | { tipo: "erro"; texto: string }
    | { tipo: "fim" };

export type FalaDaConversa = { de: "pessoa" | "assistente"; texto: string };
export type { Acao };
