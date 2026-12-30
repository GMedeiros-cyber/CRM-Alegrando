import type { LeadMessage } from "@/lib/actions/leads";

export const ehOtimista = (m: LeadMessage) => m.id.startsWith("optimistic-");

/** O que mudou na tela, e quando. `tela`: a pessoa mexeu. `aviso`: o Realtime contou. */
export type Mexidas = Map<string, { em: number; por: "tela" | "aviso" | "apagada" }>;

/** Mudança feita na tela pode ainda não ter chegado ao banco quando a leitura saiu. */
const FOLGA_DA_TELA = 15_000;

/**
 * Encaixa uma página lida do servidor no que está na tela.
 *
 * A leitura é uma foto de quando ela SAIU (`desde`), e o que mudou de lá para cá
 * vale mais: sem isto, editar logo depois de enviar voltava ao texto antigo, a
 * mensagem apagada reaparecia e a recém-chegada sumia.
 */
export function juntarMensagens(tela: LeadMessage[], pagina: LeadMessage[], { paginaCheia, mexidas, desde }: { paginaCheia: boolean; mexidas: Mexidas; desde: number }): LeadMessage[] {
    const daqui = new Map(tela.map((m) => [m.id, m]));
    const maisNovaAqui = (id: string) => {
        const x = mexidas.get(id);
        return !!x && x.em >= desde - (x.por === "tela" ? FOLGA_DA_TELA : 0);
    };
    const lidas = pagina
        .filter((m) => mexidas.get(m.id)?.por !== "apagada")
        .map((m) => (maisNovaAqui(m.id) ? daqui.get(m.id) ?? m : m));

    const ids = new Set(pagina.map((m) => m.id));
    const inicio = pagina[0]?.createdAt?.getTime() ?? 0;
    const foraDaPagina = tela.filter((m) => !ehOtimista(m) && !ids.has(m.id));
    const antigas = paginaCheia ? foraDaPagina.filter((m) => (m.createdAt?.getTime() ?? 0) < inicio) : [];
    // Chegou pelo Realtime depois que a leitura saiu.
    const recentes = foraDaPagina.filter((m) => !antigas.includes(m) && maisNovaAqui(m.id));

    // Cada mensagem gravada fecha UM balão igual a ela, nunca dois.
    const livres = lidas.filter((m) => !daqui.has(m.id));
    const pendentes = tela.filter((m) => {
        if (!ehOtimista(m)) return false;
        const i = m._failed ? -1 : livres.findIndex((l) => l.senderType !== "cliente" && l.content === m.content);
        if (i === -1) return true;
        livres.splice(i, 1);
        return false;
    });
    return [...antigas, ...lidas, ...recentes, ...pendentes];
}
