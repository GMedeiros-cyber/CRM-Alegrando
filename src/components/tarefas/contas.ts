import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import type { Tarefa } from "@/lib/tarefas";

/** Filtro de quem não tem ninguém. As pessoas são uuid: não se confundem. */
export const NINGUEM = "ninguem";
export const ehDe = (t: Tarefa, pessoa: string | null) => !pessoa || (pessoa === NINGUEM ? !t.quem.length : t.quem.includes(pessoa));
/** Feitas no dia, da mais nova para a mais antiga. */
export const feitasNoDia = (tarefas: Tarefa[], hoje: string) => tarefas.filter((t) => t.situacao === "feito" && t.feitaEm && diaEmSaoPaulo(new Date(t.feitaEm)) === hoje).sort((a, b) => b.feitaEm!.localeCompare(a.feitaEm!));
