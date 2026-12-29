import { conteudo } from "./previa-conversa";

/**
 * Tudo que o chat faz com o TEXTO de uma mensagem: links, negrito do WhatsApp,
 * busca e o que copiar ou citar. Puro, sem React, para ser testado sozinho.
 */

type Mensagem = { content: string; mediaType?: string | null };

export const APAGADA = "__DELETED_FOR_ALL__";

/** O que a pessoa lê, em uma linha. Serve à citação, à fixada e à busca. */
export function textoVisivel(m: Mensagem): string {
    return conteudo({ texto: m.content ?? "", tipo: m.mediaType ?? "text" });
}

/** Copiar mídia copia a legenda ou, sem ela, o link. Nunca `url|||legenda`. */
export function textoParaCopiar(m: Mensagem): string {
    if (!m.mediaType || m.mediaType === "text" || m.mediaType === "contact") return m.content;
    const [url, ...resto] = m.content.split("|||");
    return resto.join("|||").trim() || url;
}

/** Citação antiga foi gravada com a URL dentro; a tela mostra o que ela era. */
export function textoDaCitacao(content: string): string {
    if (content === APAGADA) return "Mensagem apagada";
    if (!/^(https?|blob):\S+/i.test(content)) return content;
    const [url, legenda = ""] = content.split("|||");
    if (/\s/.test(url.trim())) return content;
    const ext = url.split("?")[0].split(".").pop()?.toLowerCase() ?? "";
    const tipo = ["ogg", "mp3", "m4a", "opus", "wav"].includes(ext) ? "Áudio"
        : ["jpg", "jpeg", "png", "webp", "gif"].includes(ext) ? "Foto"
        : ["mp4", "mov", "webm", "3gp"].includes(ext) ? "Vídeo"
        : ["pdf", "doc", "docx", "xls", "xlsx"].includes(ext) ? "Documento" : null;
    if (legenda.trim()) return tipo === "Documento" || !tipo ? legenda.trim() : `${tipo}: ${legenda.trim()}`;
    return tipo ?? content;
}

export type Pedaco =
    | { tipo: "texto" | "negrito" | "italico" | "riscado"; valor: string }
    | { tipo: "link"; valor: string; href: string };

const LINK = /(https?:\/\/[^\s<>]+|www\.[^\s<>]+\.[^\s<>]+)/gi;
// Marca colada ao texto por dentro e solta por fora, como no WhatsApp:
// "*oi*" é negrito, "2 * 3 * 4" e "nome_do_arquivo" não são.
const MARCA = /(^|[\s([{"'.,;:!?-])([*_~])(?=\S)([^\n]*?\S)\2(?=$|[\s)\]}"'.,;:!?-])/;
const ESTILO = { "*": "negrito", "_": "italico", "~": "riscado" } as const;

function comEstilo(texto: string): Pedaco[] {
    const saida: Pedaco[] = [];
    let resto = texto;
    for (let m = MARCA.exec(resto); m; m = MARCA.exec(resto)) {
        const antes = resto.slice(0, m.index) + m[1];
        if (antes) saida.push({ tipo: "texto", valor: antes });
        saida.push({ tipo: ESTILO[m[2] as keyof typeof ESTILO], valor: m[3] });
        resto = resto.slice(m.index + m[0].length);
    }
    if (resto) saida.push({ tipo: "texto", valor: resto });
    return saida;
}

/** Quebra o texto em pedaços que a tela desenha como nós React, sem HTML. */
export function pedacos(texto: string): Pedaco[] {
    const saida: Pedaco[] = [];
    let fim = 0;
    for (const m of texto.matchAll(LINK)) {
        // Pontuação e parêntese no fim são da frase, não do endereço.
        let valor = m[0].replace(/[.,;:!?'"*_~]+$/, "");
        if (valor.endsWith(")") && !valor.includes("(")) valor = valor.slice(0, -1);
        saida.push(...comEstilo(texto.slice(fim, m.index)));
        saida.push({ tipo: "link", valor, href: /^http/i.test(valor) ? valor : `https://${valor}` });
        fim = m.index + valor.length;
    }
    saida.push(...comEstilo(texto.slice(fim)));
    return saida;
}

const semAcento = (letra: string) => letra.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Trechos `[início, fim)` em que o termo aparece, sem ligar para acento e caixa. */
export function acharTermo(texto: string, termo: string): [number, number][] {
    const alvo = [...termo.trim()].map(semAcento).join("");
    if (!alvo) return [];
    // Cada letra sabe de onde veio: tirar o acento não desloca o destaque.
    let simples = "";
    const origem: number[] = [];
    for (let i = 0; i < texto.length; i++) {
        const s = semAcento(texto[i]);
        for (let k = 0; k < s.length; k++) origem.push(i);
        simples += s;
    }
    const achados: [number, number][] = [];
    for (let i = simples.indexOf(alvo); i !== -1; i = simples.indexOf(alvo, i + alvo.length)) {
        achados.push([origem[i], origem[i + alvo.length - 1] + 1]);
    }
    return achados;
}

/** 5511987654321 → +55 11 98765-4321. O que não é celular/fixo do Brasil volta igual. */
export function telefoneLegivel(telefone: string): string {
    const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(telefone);
    return m ? `+55 ${m[1]} ${m[2]}-${m[3]}` : telefone;
}
