import { segmentarLinks } from "./format";

/**
 * O e-mail que sai, montado num lugar só: a prévia da tela e o que o n8n manda
 * para o Gmail são o mesmo HTML. Tudo em estilo inline e tabela, que é o que os
 * leitores de e-mail respeitam.
 *
 * Nada do que a pessoa digita vira marcação: o texto é escapado antes.
 */
export type Botao = { texto: string; link: string };
/** O quadro do passeio. `imagem` é um desenho de ILUSTRACOES ou o endereço de uma foto enviada. */
export type Bloco = { titulo: string; itens: string[]; imagem: string | null; botao: Botao | null };
export type Conteudo = { assunto: string; texto: string; bloco: Bloco | null; fim: string };

export const ILUSTRACOES = [
    ["zoo", "Zoológico"], ["fazenda", "Fazenda"], ["trem", "Trem antigo"], ["teatro", "Teatro"], ["parque", "Parque de diversões"], ["aventura", "Acampamento e aventura"],
    ["planetario", "Planetário"], ["aquario", "Aquário"], ["museu", "Museu"], ["livros", "Livros"], ["junina", "Festa junina"], ["onibus", "Ônibus"],
] as const;
export type Ilustracao = (typeof ILUSTRACOES)[number][0];
export const ehIlustracao = (v: string): v is Ilustracao => ILUSTRACOES.some(([id]) => id === v);

/** Onde a pessoa escreve o nome de cada escola. Não é obrigatório. */
export const NOME = "{escola}";
export const temNome = (c: Pick<Conteudo, "assunto" | "texto" | "fim">) => [c.assunto, c.texto, c.fim].some((t) => t.includes(NOME));

const maiuscula = (s: string) => s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1);
/** Endereço sem nome: a frase se fecha sem ele, em vez de sair "Oi, , tudo bem?". */
const semNome = (t: string) => t.replace(/^\s*\{escola\}\s*,\s*(.)/, (_, c: string) => maiuscula(c)).replace(/,\s*\{escola\}(?=\s*[,.!?\n]|$)/g, "").replaceAll(NOME, "sua escola");
export const comNome = (t: string, nome: string | null) => (nome ? t.replaceAll(NOME, nome) : semNome(t));

const escapar = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const linkValido = (l: string) => /^https?:\/\/[^\s"<>]+\.[^\s"<>]+$/i.test(l.trim());

const TINTA = "#171614", MUDO = "#676057", FUNDO = "#F6F1E7", LARANJA = "#FF6B2C", LETRA = "'Segoe UI',Helvetica,Arial,sans-serif";
const MARCA = ["<!--corpo-->", "<!--/corpo-->"] as const;

function emLinha(texto: string, nome: string | null, marcar: boolean): string {
    const pronto = nome ? texto : semNome(texto);
    return segmentarLinks(pronto).map((s) => s.tipo === "link" ? `<a href="${escapar(s.href)}" style="color:#B23C0C">${escapar(s.valor)}</a>` : escapar(s.valor).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")).join("")
        .replaceAll(NOME, nome ? (marcar ? `<mark style="background:#FFE7DB;color:#B23C0C;border-radius:6px;padding:1px 5px;font-weight:bold">${escapar(nome)}</mark>` : escapar(nome)) : "");
}
function paragrafos(texto: string, nome: string | null, marcar: boolean): string {
    return texto.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => {
        const linhas = p.split("\n");
        return linhas.every((l) => /^[-•]\s+/.test(l))
            ? `<ul style="margin:0 0 14px;padding:0 0 0 20px">${linhas.map((l) => `<li style="margin:0 0 4px">${emLinha(l.replace(/^[-•]\s+/, ""), nome, marcar)}</li>`).join("")}</ul>`
            : `<p style="margin:0 0 14px">${linhas.map((l) => emLinha(l, nome, marcar)).join("<br>")}</p>`;
    }).join("");
}
/** O endereço público da imagem. `base` vazia serve para a prévia, dentro do CRM. */
export const enderecoDaImagem = (imagem: string | null, base: string): string | null => (!imagem ? null : ehIlustracao(imagem) ? `${base}/emails/${imagem}.png` : /^https?:\/\/[^\s"<>]+$/.test(imagem) ? imagem : null);

function quadro(b: Bloco, base: string): string {
    const foto = enderecoDaImagem(b.imagem, base), itens = b.itens.map((i) => i.trim()).filter(Boolean);
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" data-quadro style="margin:6px 0 20px;background:${FUNDO};border-radius:16px;overflow:hidden">`
        + (foto ? `<tr><td style="padding:0;font-size:0;line-height:0"><img src="${escapar(foto)}" alt="${escapar(b.titulo)}" width="552" style="display:block;width:100%;height:auto;border:0;border-radius:16px 16px 0 0"></td></tr>` : "")
        + `<tr><td style="padding:16px 18px 18px;font-family:${LETRA};color:${TINTA};font-size:15px;line-height:22px"><div style="font-size:18px;line-height:24px;font-weight:bold;margin:0 0 6px">${escapar(b.titulo)}</div>`
        + itens.map((i) => `<div style="margin:0 0 3px"><span style="color:${LARANJA}">&#9679;</span>&nbsp; ${escapar(i)}</div>`).join("")
        + (b.botao && b.botao.texto.trim() && linkValido(b.botao.link) ? `<div style="margin-top:14px"><a href="${escapar(b.botao.link.trim())}" style="display:inline-block;background:${LARANJA};color:${TINTA};text-decoration:none;font-weight:bold;font-size:15px;padding:11px 20px;border-radius:999px">${escapar(b.botao.texto.trim())}</a></div>` : "")
        + `</td></tr></table>`;
}

export type ComoMontar = {
    nome: string | null;
    /** Endereço do CRM, para as imagens. */
    base: string;
    /** Sem ele não há rodapé de lista: e-mail para uma pessoa só. */
    sair: string | null;
    /** Uma pessoa só e sem quadro: sai como um e-mail comum, sem logo. */
    simples?: boolean;
    /** Só na prévia: pinta o nome da escola. */
    marcar?: boolean;
};
export function montarEmail(c: Conteudo, { nome, base, sair, simples, marcar = false }: ComoMontar): string {
    const miolo = `${MARCA[0]}${paragrafos(c.texto, nome, marcar)}${c.bloco ? quadro(c.bloco, base) : ""}${paragrafos(c.fim, nome, marcar)}${MARCA[1]}`;
    if (simples) return `<div style="font-family:arial,helvetica,sans-serif;font-size:14px;color:#222222;line-height:1.5">${miolo}</div>`;
    return `<div style="background:#ffffff;margin:0 auto;max-width:600px;font-family:${LETRA};color:${TINTA};font-size:15px;line-height:23px">`
        + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:20px 24px 16px;border-bottom:1px solid #E6DDCD"><img src="${escapar(base)}/emails/logo.png" alt="Alegrando Eventos" width="132" style="display:block;width:132px;height:auto;border:0"></td></tr>`
        + `<tr><td style="padding:22px 24px 8px;font-family:${LETRA};color:${TINTA};font-size:15px;line-height:23px"><div style="font-size:22px;line-height:29px;font-weight:bold;letter-spacing:-.01em;margin:0 0 14px">${emLinha(c.assunto, nome, marcar)}</div>${miolo}</td></tr>`
        + (sair ? `<tr><td style="padding:14px 24px 22px;border-top:1px solid #E6DDCD;font-family:${LETRA};color:${MUDO};font-size:12px;line-height:18px">Alegrando Eventos, há 20 anos levando escolas para passear.<br>Não quer mais receber? <a href="${escapar(sair)}" style="color:${MUDO}">Sair da lista</a></td></tr>` : "")
        + `</table></div>`;
}
/** Na conversa do CRM interessa o que foi escrito, não o logo nem o rodapé. */
export function miolo(html: string): string {
    const de = html.indexOf(MARCA[0]), ate = html.indexOf(MARCA[1]);
    return de >= 0 && ate > de ? html.slice(de + MARCA[0].length, ate) : html;
}

/** O que falta para poder mandar, na ordem em que a pessoa preenche. */
export function faltaNoEmail(c: Conteudo): string | null {
    if (!c.assunto.trim()) return "Falta o assunto.";
    if (!c.texto.trim() && !c.fim.trim()) return "Falta o texto.";
    if (c.bloco?.botao?.texto.trim() && !linkValido(c.bloco.botao.link)) return "O botão está sem um link que funcione.";
    return null;
}
