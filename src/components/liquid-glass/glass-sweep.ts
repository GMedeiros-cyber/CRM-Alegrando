// Nosso, não da biblioteca. O original é o efeito de onda que vira a página
// inteira (92 KB mais três arquivos) e o CRM não usa: o botão só precisa que os
// nomes existam. `sweepPage` devolve `false`, que na biblioteca quer dizer "aqui
// não dá para tocar a onda", e o botão segue como um botão comum.
// Ver README.md desta pasta.

export type SweepFrom = "top" | "bottom" | "left" | "right" | "center";
export const SWEEP: { from: SweepFrom; colors: readonly string[] | null } = { from: "top", colors: null };

export function sweepFrom(..._a: unknown[]): Record<string, unknown> {
    return {};
}

export function sweepPage(..._a: unknown[]): boolean {
    return false;
}
