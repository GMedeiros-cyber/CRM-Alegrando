import PizZip from "pizzip";

/**
 * O modelo do Word virado em folha na tela: os parágrafos na ordem, com cada
 * campo no lugar. É para conferir o texto e ver o que será trocado; a
 * aparência exata continua sendo a do Word.
 */
export type Pedaco = { t: string } | { campo: string };
export type Linha = { tipo: "titulo" | "texto" | "item"; centro: boolean; partes: Pedaco[] };

const SOLTA = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, "&");
const TAG = /\{([#^/]?)\s*([^{}]+?)\s*\}/g;

/**
 * Cada campo do modelo vem com o aviso de quando falta: `{#cnpj}{cnpj}{/cnpj}{^cnpj}[PREENCHER]{/cnpj}`.
 * Na folha só interessa o campo, então o que está dentro do `{^…}` sai. O
 * aberto de um parágrafo pode fechar em outro: a pilha atravessa a folha.
 */
function pedacos(texto: string, abertas: { nome: string; falta: boolean }[]): Pedaco[] {
    const r: Pedaco[] = [], visivel = () => !abertas.some((a) => a.falta);
    const por = (t: string) => { if (t && visivel()) r.push({ t }); };
    let desde = 0;
    for (const m of texto.matchAll(TAG)) {
        por(texto.slice(desde, m.index));
        desde = m.index + m[0].length;
        if (m[1] === "#" || m[1] === "^") abertas.push({ nome: m[2], falta: m[1] === "^" });
        else if (m[1] === "/") { if (abertas.at(-1)?.nome === m[2]) abertas.pop(); }
        else if (visivel()) r.push({ campo: m[2] });
    }
    por(texto.slice(desde));
    return r;
}

export function folhaDoModelo(modelo: Uint8Array): Linha[] {
    const xml = new PizZip(modelo).file("word/document.xml")?.asText() ?? "", abertas: { nome: string; falta: boolean }[] = [], linhas: Linha[] = [];
    for (const [, dentro = ""] of xml.matchAll(/<w:p(?:\s[^>]*[^>/])?>([\s\S]*?)<\/w:p>/g)) {
        const estilo = /<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(dentro)?.[1] ?? "", corpo = dentro.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/, "");
        const texto = SOLTA(corpo.replace(/<w:(br|cr)\b[^>]*\/>/g, "\n").replace(/<w:tab\b[^>]*\/>/g, " ").replace(/<w:(?:instrText|delText)\b[^>]*>[\s\S]*?<\/w:(?:instrText|delText)>/g, "").replace(/<[^>]+>/g, ""));
        const partes = pedacos(texto, abertas);
        if (!partes.some((p) => "campo" in p || p.t.trim())) continue;
        const letras = [...corpo.matchAll(/<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g)].filter((r) => /<w:t\b/.test(r[1])), negrito = letras.length > 0 && letras.every((r) => /<w:b(?:\s+w:val="(?:1|true|on)")?\s*\/>/.test(r[1]));
        linhas.push({ tipo: /w:pStyle w:val="(Heading|T[ií]tulo|Title)/i.test(estilo) || (negrito && texto.trim().length < 120) ? "titulo" : /<w:numPr>/.test(estilo) ? "item" : "texto", centro: /<w:jc w:val="center"/.test(estilo), partes });
    }
    return linhas;
}
export const camposDaFolha = (folha: Linha[]) => [...new Set(folha.flatMap((l) => l.partes.flatMap((p) => ("campo" in p ? [p.campo] : []))))];
