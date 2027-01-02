import { ehIlustracao } from "@/lib/email/montar";

/**
 * A ficha do passeio, lida do texto que já está no catálogo. O texto continua
 * sendo um só: a Jade e o assistente leem ele inteiro. Aqui ele só é repartido
 * para a tela, e volta igual quando alguém muda uma parte.
 */
export type Parte = { titulo: string; texto: string };
export type Valor = { nome: string; valor: string; grupo: string | null };
export type FichaDoPasseio = { descricao: string; incluso: string[]; valores: Valor[]; /** O que não se fala para a escola: mínimo de pagantes, ônibus, comissão. */ equipe: string[]; outras: Parte[]; partes: Parte[]; deReais: number | null; falta: string | null };

const nosso = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Tira os sinais do texto: a tela mostra a palavra, não o asterisco. */
export const semMarcas = (t: string) => t.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^\*(.+)\*$/, "$1").trim();
const item = (linha: string) => semMarcas(linha.replace(/^[-*•]\s+/, ""));

export function partesDoTexto(conteudo: string): { titulo: string | null; partes: Parte[] } {
    const linhas = conteudo.replace(/\r\n/g, "\n").split("\n"), partes: Parte[] = [];
    let titulo: string | null = null, atual: Parte = { titulo: "", texto: "" };
    for (const l of linhas) {
        const h = /^(#{1,2})\s+(.+?)\s*$/.exec(l);
        if (h && h[1] === "#" && titulo === null) { titulo = h[2]; continue; }
        if (h) { partes.push(atual); atual = { titulo: h[2], texto: "" }; continue; }
        atual.texto += `${l}\n`;
    }
    partes.push(atual);
    return { titulo, partes: partes.map((p) => ({ titulo: p.titulo, texto: p.texto.trim() })).filter((p) => p.titulo || p.texto) };
}
/** O caminho de volta. O nome vai no título, que é por onde a busca acha o passeio. */
export const textoDasPartes = (nome: string, partes: Parte[]): string => `# ${nome.trim()}\n\n${partes.filter((p) => p.texto.trim()).map((p) => (p.titulo.trim() ? `## ${p.titulo.trim()}\n${p.texto.trim()}` : p.texto.trim())).join("\n\n")}`.trim();

const DE_VALOR = /^(valores?|preco|combos)\b/, DE_INCLUSO = /^(pacote|incluso|o passeio inclui|o que (esta )?incluso)/, DE_DESCRICAO = /^(descricao|sinopse|sobre)\b/, DA_EQUIPE = /^so (da|a|para a) equipe/;
const SO_DA_EQUIPE = /comissao|segundo onibus|^onibus executivo\s*:|pagantes, max|min(imo|\.)?( de)? \d+ (pagantes|alunos)/;
const DINHEIRO = /R\$\s?([\d.]+(?:,\d{2})?)/;
export const emReais = (t: string): number | null => { const m = DINHEIRO.exec(t); return m ? Number(m[1].replace(/\./g, "").replace(",", ".")) : null; };
/** O preço de professor a mais, do ônibus ou da comissão não é o do passeio. */
const DE_OUTRA_COISA = /professor|monitor|excedente|onibus|comissao|extra/;

function valorDaLinha(linha: string, grupo: string | null): Valor {
    const limpo = linha.replace(/\s+por (aluno|crianca|criança)\b/i, "").trim(), m = /^(.*?)\s*:\s*(R\$.*)$/.exec(limpo);
    if (m) return { nome: m[1], valor: m[2], grupo };
    if (/^R\$/.test(limpo)) return { nome: /por pessoa/i.test(limpo) ? "Por pessoa" : "Por aluno", valor: limpo.replace(/\s+por pessoa\b/i, ""), grupo };
    const d = /^([^:]{2,40}):\s*(.+)$/.exec(limpo);
    return d ? { nome: d[1], valor: d[2], grupo } : { nome: limpo, valor: "", grupo };
}

export function lerPasseio(conteudo: string): FichaDoPasseio {
    const { partes } = partesDoTexto(conteudo), f: FichaDoPasseio = { descricao: "", incluso: [], valores: [], equipe: [], outras: [], partes, deReais: null, falta: null };
    let temIncluso = false;
    for (const p of partes) {
        const nome = nosso(p.titulo), linhas = p.texto.split("\n").map((l) => l.trim()).filter(Boolean);
        if (!p.titulo || DE_DESCRICAO.test(nome)) { f.descricao = [f.descricao, p.texto].filter(Boolean).join("\n\n"); continue; }
        if (DA_EQUIPE.test(nome)) { f.equipe.push(...linhas.map(item)); continue; }
        if (DE_INCLUSO.test(nome)) {
            temIncluso ||= linhas.length > 0;
            for (const l of linhas) {
                const t = item(l), par = /^(.*?)\s*\((m[ií]n\..*)\)$/i.exec(t);
                // "Transporte executivo (mín. 35 pagantes…)": a primeira parte é da escola, o parêntese é nosso.
                if (par) { f.incluso.push(par[1]); f.equipe.push(par[2][0].toLocaleUpperCase("pt-BR") + par[2].slice(1)); } else if (SO_DA_EQUIPE.test(nosso(t))) f.equipe.push(t); else f.incluso.push(t);
            }
            continue;
        }
        if (DE_VALOR.test(nome)) {
            let grupo: string | null = null;
            for (const l of linhas) {
                if (/^\*\*[^*]+\*\*:?$/.test(l)) { grupo = semMarcas(l.replace(/:$/, "")); continue; }
                const t = item(l);
                if (SO_DA_EQUIPE.test(nosso(t)) && !/pagantes: R\$/i.test(t)) f.equipe.push(t); else f.valores.push(valorDaLinha(t, grupo));
            }
            continue;
        }
        f.outras.push(p);
    }
    const precos = f.valores.filter((v) => !DE_OUTRA_COISA.test(nosso(v.nome))).map((v) => emReais(v.valor)).filter((n): n is number => n !== null && n > 0);
    f.deReais = precos.length ? Math.min(...precos) : null;
    f.falta = !f.valores.some((v) => emReais(v.valor) !== null) ? "Falta o valor" : !temIncluso ? "Falta o que está incluso" : null;
    return f;
}

// ------------------------------------------------------------------ desenho
const PELO_NOME: [RegExp, string][] = [[/aquario/, "aquario"], [/planetario|fisica|astro/, "planetario"], [/zoo|animalia/, "zoo"], [/livro|catavento|sabina|lingua/, "livros"], [/museu/, "museu"], [/fazend|sitio|bichos|estancia|horta|cafe/, "fazenda"], [/paranapiacaba|trem|maria fumaca|salesopolis/, "trem"], [/timbalaia|thermas|wet|aventura|trilha|rafting/, "aventura"], [/junin/, "junina"], [/teatro|espetaculo/, "teatro"]];
const PELO_TIPO: Record<string, string> = { tematicos: "parque", fauna_e_flora: "zoo", historia_e_cultura: "museu", day_camps_e_fazendinhas: "fazenda", teatros: "teatro", museus: "museu", estudos_do_meio: "trem", institutos_de_pesquisa: "planetario" };
/** O desenho escolhido na ficha; sem escolha, o que combina com o nome ou com o tipo. */
export function desenhoDo(nome: string, categoria: string | null, escolhido?: unknown): string {
    if (typeof escolhido === "string" && ehIlustracao(escolhido)) return escolhido;
    // Peça de teatro tem nome de qualquer coisa: "Brinquedos em Ação" não é parque.
    if (categoria === "teatros") return "teatro";
    const n = nosso(nome);
    return PELO_NOME.find(([r]) => r.test(n))?.[1] ?? PELO_TIPO[categoria ?? ""] ?? "onibus";
}

// ------------------------------------------------------------------- grupos
export type PasseioLido = { id: number; nome: string; /** O que muda entre as fichas do mesmo lugar, como "Escolas Públicas". */ versao: string; categoria: string | null; desenho: string; conteudo: string; ficha: FichaDoPasseio };
export type Grupo = { chave: string; nome: string; categoria: string | null; desenho: string; itens: PasseioLido[]; deReais: number | null; falta: string | null };
const CORTE = /\s+[—–]\s+/;

/** "Neo Geo — Agências" e mais doze viram um cartão só. Nome sozinho com travessão continua inteiro. */
export function agrupar(linhas: { id: number; nome: string; categoria: string | null; conteudo: string; desenho?: unknown }[]): Grupo[] {
    const raiz = (n: string) => n.split(CORTE)[0].trim(), quantos = new Map<string, number>();
    for (const l of linhas) quantos.set(nosso(raiz(l.nome)), (quantos.get(nosso(raiz(l.nome))) ?? 0) + 1);
    const grupos = new Map<string, Grupo>();
    for (const l of linhas) {
        const r = raiz(l.nome), junto = (quantos.get(nosso(r)) ?? 0) > 1, chave = junto ? nosso(r) : `#${l.id}`, resto = l.nome.slice(r.length).replace(CORTE, "").trim();
        const p: PasseioLido = { id: l.id, nome: l.nome, versao: junto ? resto || "Principal" : "", categoria: l.categoria, desenho: desenhoDo(l.nome, l.categoria, l.desenho), conteudo: l.conteudo, ficha: lerPasseio(l.conteudo) };
        const g = grupos.get(chave) ?? { chave, nome: junto ? r : l.nome, categoria: l.categoria, desenho: p.desenho, itens: [], deReais: null, falta: null };
        g.itens.push(p);
        grupos.set(chave, g);
    }
    return [...grupos.values()].map((g) => {
        const itens = [...g.itens].sort((a, b) => Number(b.versao === "Principal") - Number(a.versao === "Principal") || a.id - b.id), precos = itens.flatMap((p) => (p.ficha.deReais === null ? [] : [p.ficha.deReais])), ruins = itens.filter((p) => p.ficha.falta);
        return { ...g, itens, desenho: itens[0].desenho, categoria: itens[0].categoria, deReais: precos.length ? Math.min(...precos) : null, falta: !ruins.length ? null : itens.length === 1 ? ruins[0].ficha.falta : `${ruins[0].ficha.falta} em ${ruins.length === 1 ? ruins[0].versao : `${ruins.length} fichas`}` };
    }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
export const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
