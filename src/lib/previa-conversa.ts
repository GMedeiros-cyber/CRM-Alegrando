/**
 * O que o card da lista de Conversas mostra além do nome: a última mensagem em
 * uma linha, há quanto tempo o cliente espera e a etapa do funil.
 *
 * Módulo puro, sem React nem banco, para ser testado sozinho.
 */

/** O mesmo 7 da migration 20261229190000 (`contar_aguardando` e a aba da lista). */
export const DIAS_AGUARDANDO = 7;

export type UltimaMensagem = {
    texto: string;
    tipo: string | null;
    remetente: string;
    remetenteNome: string | null;
};

const ROTULO_MIDIA: Record<string, string> = {
    audio: "Áudio",
    image: "Foto",
    video: "Vídeo",
    document: "Documento",
    sticker: "Figurinha",
    location: "Localização",
    contact: "Contato",
};

/** Mídia é gravada como `url|||legenda`; a URL nunca interessa a quem lê. */
export function conteudo({ texto, tipo }: Pick<UltimaMensagem, "texto" | "tipo">): string {
    if (texto === "__DELETED_FOR_ALL__") return "Mensagem apagada";
    const rotulo = tipo ? ROTULO_MIDIA[tipo] : undefined;
    if (!rotulo) return texto.replace(/\s+/g, " ").trim();
    const sep = texto.indexOf("|||");
    const legenda = sep === -1 ? "" : texto.slice(sep + 3).replace(/\s+/g, " ").trim();
    if (!legenda) return rotulo;
    return tipo === "document" ? legenda : `${rotulo}: ${legenda}`;
}

export function textoDaPrevia(m: UltimaMensagem, grupo = false): string {
    const texto = conteudo(m);
    if (m.remetente !== "cliente" && m.remetente !== "lead") return `Você: ${texto}`;
    const nome = grupo ? m.remetenteNome?.trim().split(/\s+/)[0] : null;
    return nome ? `${nome}: ${texto}` : texto;
}

export function estaAguardando(
    c: { esperandoDesde: Date | null; lastMessageAt: Date | null },
    grupo: boolean,
    agora = Date.now(),
): boolean {
    if (grupo || !c.esperandoDesde || !c.lastMessageAt) return false;
    return agora - new Date(c.lastMessageAt).getTime() < DIAS_AGUARDANDO * 86_400_000;
}

export function tempoDeEspera(desde: Date, agora = Date.now()): string {
    const min = Math.max(0, Math.floor((agora - new Date(desde).getTime()) / 60_000));
    if (min < 1) return "agora";
    if (min < 60) return `${min}min`;
    if (min < 1440) return `${Math.floor(min / 60)}h`;
    return `${Math.floor(min / 1440)}d`;
}

/** As etapas são cadastradas em maiúsculas; no card isso grita. */
export function nomeDaEtapa(etapa: string): string {
    const t = etapa.trim().toLocaleLowerCase("pt-BR");
    return t.charAt(0).toLocaleUpperCase("pt-BR") + t.slice(1);
}
