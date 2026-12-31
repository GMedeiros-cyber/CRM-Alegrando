import { DIAS_LONGOS, diaDaSemana, diasEntre, maiuscula, semanaDe } from "@/lib/agenda";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { semAcento, somarDias } from "@/lib/quadro";

/**
 * Regras de Tarefas que não dependem de tela. A tarefa mora em dois lugares:
 * a de escola em `lead_tasks`, que a ficha, o Kanban e o Dashboard também
 * mostram, e a da equipe em `task_cards`. Aqui as duas viram a mesma coisa.
 */

export const SITUACOES = [{ id: "fazer", nome: "A fazer" }, { id: "fazendo", nome: "Fazendo" }, { id: "feito", nome: "Feito" }] as const;
export type Situacao = (typeof SITUACOES)[number]["id"];
export const ehSituacao = (v: unknown): v is Situacao => SITUACOES.some((s) => s.id === v);
export const nomeDaSituacao = (s: Situacao) => SITUACOES.find((x) => x.id === s)!.nome;

export type Origem = "escola" | "equipe";
export type EscolaDaTarefa = { leadId: string; telefone: string; nome: string };
export type Tarefa = {
    id: string; origem: Origem; texto: string; observacao: string;
    /** AAAA-MM-DD. Só o dia: é como a equipe combina. */
    prazo: string | null;
    situacao: Situacao;
    /** ids de quem faz. */
    quem: string[];
    feitaEm: string | null; criadaEm: string | null;
    /** Só as da equipe: a coluna e a ordem no quadro. */
    listaId: string | null; posicao: number;
    escola: EscolaDaTarefa | null;
    /** De que passo do roteiro nasceu, e para qual passeio da agenda. */
    passoId: string | null; eventoId: string | null;
};
export type Lista = { id: string; nome: string; situacao: Situacao; posicao: number };
export type Pessoa = { id: string; nome: string; foto: string | null };
export type Passo = { id: string; nome: string; diasAntes: number; quem: string[] };
/** Passeio da agenda, de hoje em diante, com escola ligada. */
export type Passeio = { eventoId: string; escola: EscolaDaTarefa; titulo: string; dia: string; alunos: number | null; etapaId: string | null };
export const primeiroNome = (n: string) => n.trim().split(/\s+/)[0] || n;

// ------------------------------------------------------------------ prazos
/** "Hoje", "Amanhã", "há 3 dias", "Sexta", "21/04". */
export function quando(dia: string, hoje: string): string {
    const n = diasEntre(hoje, dia);
    if (n === 0) return "Hoje";
    if (n === 1) return "Amanhã";
    if (n === -1) return "Ontem";
    if (n < 0) return `há ${-n} dias`;
    return n < 7 ? maiuscula(DIAS_LONGOS[diaDaSemana(dia)]) : diaEMes(dia, hoje);
}
export const diaEMes = (dia: string, hoje?: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}${hoje && Math.abs(diasEntre(hoje, dia)) > 300 ? `/${dia.slice(0, 4)}` : ""}`;

export type GrupoDeTarefas = { id: "atrasadas" | "hoje" | "semana" | "depois" | "sem-dia"; nome: string; tarefas: Tarefa[] };
const porPrazo = (a: Tarefa, b: Tarefa) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999");
/** As abertas, da mais urgente para a menos. No mesmo dia, a do passeio mais perto vem antes. */
export function agrupar(tarefas: Tarefa[], hoje: string, passeios: ReadonlyMap<string, Passeio> = new Map()): GrupoDeTarefas[] {
    const fimDaSemana = semanaDe(hoje)[6], passeioDe = (t: Tarefa) => (t.eventoId ? (passeios.get(t.eventoId)?.dia ?? "9999") : "9999");
    const abertas = tarefas.filter((t) => t.situacao !== "feito").sort((a, b) => porPrazo(a, b) || passeioDe(a).localeCompare(passeioDe(b)) || (a.criadaEm ?? "").localeCompare(b.criadaEm ?? ""));
    const qual = (t: Tarefa): GrupoDeTarefas["id"] => (!t.prazo ? "sem-dia" : t.prazo < hoje ? "atrasadas" : t.prazo === hoje ? "hoje" : t.prazo <= fimDaSemana ? "semana" : "depois");
    return ([["atrasadas", "Atrasadas"], ["hoje", "Hoje"], ["semana", "Esta semana"], ["depois", "Depois"], ["sem-dia", "Sem dia"]] as const)
        .map(([id, nome]) => ({ id, nome, tarefas: abertas.filter((t) => qual(t) === id) })).filter((g) => g.tarefas.length);
}
/** Ordem dentro da coluna do quadro: pelo prazo e, sem ele, como a equipe deixou. As feitas, da mais nova para a mais antiga. */
export const ordemNaColuna = (a: Tarefa, b: Tarefa) => (a.situacao === "feito" && b.situacao === "feito" ? (b.feitaEm ?? "").localeCompare(a.feitaEm ?? "") || a.posicao - b.posicao : porPrazo(a, b) || a.posicao - b.posicao || (a.criadaEm ?? "").localeCompare(b.criadaEm ?? ""));

// ----------------------------------------------------------------- roteiro
/**
 * O dia de fazer o passo. Fim de semana volta para a sexta. Passeio marcado em
 * cima da hora não nasce atrasado: o que já devia ter sido feito fica para hoje.
 */
export function prazoDoPasso(passeio: string, diasAntes: number, nasceu: string): string {
    const certo = somarDias(passeio, -diasAntes), semana = diaDaSemana(certo), util = semana === 0 ? somarDias(certo, -2) : semana === 6 ? somarDias(certo, -1) : certo;
    return util < nasceu ? (nasceu < passeio ? nasceu : passeio) : util;
}
const VAZIAS = new Set(["para", "pra", "com", "dos", "das", "uma"]);
const miolo = (t: string) => semAcento(t).replace(/e-mail/g, "email").split(/[^a-z0-9]+/).filter((p) => p.length > 2 && !VAZIAS.has(p)).map((p) => (p.length > 4 ? p.replace(/s$/, "") : p));
/** "E-MAIL P/ O PARQUE" é o passo "E-mail para o parque"; "VÍDEO DE ENTRADA ACESSO C", o "Vídeo de entrada". */
export function ehOPasso(texto: string, passo: string): boolean {
    const t = new Set(miolo(texto)), p = miolo(passo);
    return p.length > 0 && p.every((x) => t.has(x));
}

/** A linha de `lead_tasks`, com o que o roteiro precisa saber. */
export type LinhaDoRoteiro = { id: string; telefone: string; text: string; done: boolean; prazo: string | null; created_at: string; updated_at: string | null; passo_id: string | null; evento_id: string | null; evento_dia: string | null };
type ParaCriar = { telefone: string; text: string; prazo: string; quem: string[]; passo_id: string; evento_id: string; evento_dia: string };
export type PlanoDoRoteiro = { criar: ParaCriar[]; mudar: { id: string; valores: Partial<Pick<LinhaDoRoteiro, "prazo" | "passo_id" | "evento_id" | "evento_dia">> }[] };
const RECENTE_DIAS = 45;

/**
 * O que falta para cada passeio ter o roteiro inteiro. Rodar de novo não muda
 * nada: dá para chamar sempre que a tela abre, e assim o passeio marcado direto
 * no Google também ganha as tarefas.
 */
export function planejarRoteiro({ passeios, passos, linhas, dispensas, hoje }: { passeios: Pick<Passeio, "eventoId" | "dia" | "escola">[]; passos: Passo[]; linhas: LinhaDoRoteiro[]; /** "evento|passo" que a equipe tirou. */ dispensas: ReadonlySet<string>; hoje: string }): PlanoDoRoteiro {
    const plano: PlanoDoRoteiro = { criar: [], mudar: [] }, usadas = new Set<string>();
    for (const p of [...passeios].filter((x) => x.dia >= hoje).sort((a, b) => a.dia.localeCompare(b.dia))) {
        const dela = linhas.filter((l) => l.telefone === p.escola.telefone);
        for (const passo of passos) {
            const minha = linhas.find((l) => l.evento_id === p.eventoId && l.passo_id === passo.id);
            if (minha) {
                if (minha.evento_dia === p.dia) continue;
                // O passeio mudou de dia. O prazo vai junto, a não ser que alguém tenha escolhido outro.
                const nasceu = diaEmSaoPaulo(new Date(minha.created_at)), seguia = !minha.done && !!minha.evento_dia && minha.prazo === prazoDoPasso(minha.evento_dia, passo.diasAntes, nasceu);
                plano.mudar.push({ id: minha.id, valores: { evento_dia: p.dia, ...(seguia && { prazo: prazoDoPasso(p.dia, passo.diasAntes, hoje) }) } });
                continue;
            }
            if (dispensas.has(`${p.eventoId}|${passo.id}`)) continue;
            const prazo = prazoDoPasso(p.dia, passo.diasAntes, hoje);
            // A equipe já tinha digitado esta tarefa na ficha: ela entra no roteiro em vez de nascer outra igual.
            const pronta = dela.find((l) => !l.evento_id && !l.passo_id && !usadas.has(l.id) && ehOPasso(l.text, passo.nome) && (!l.done || diasEntre(diaEmSaoPaulo(new Date(l.updated_at ?? l.created_at)), hoje) <= RECENTE_DIAS));
            if (pronta) {
                usadas.add(pronta.id);
                plano.mudar.push({ id: pronta.id, valores: { passo_id: passo.id, evento_id: p.eventoId, evento_dia: p.dia, ...(!pronta.done && !pronta.prazo && { prazo }) } });
            } else plano.criar.push({ telefone: p.escola.telefone, text: passo.nome, prazo, quem: passo.quem, passo_id: passo.id, evento_id: p.eventoId, evento_dia: p.dia });
        }
    }
    return plano;
}

export type Casa = { passo: Passo; tarefa: Tarefa | null };
export type LinhaDoPasseio = { passeio: Passeio; casas: Casa[]; feitas: number; total: number; pronta: boolean };
/** A grade de Escolas. Casa sem tarefa é passo que a equipe dispensou. */
export function montarGrade(passeios: Passeio[], passos: Passo[], tarefas: Tarefa[]): LinhaDoPasseio[] {
    const de = new Map(tarefas.filter((t) => t.eventoId && t.passoId).map((t) => [`${t.eventoId}|${t.passoId}`, t]));
    return [...passeios].sort((a, b) => a.dia.localeCompare(b.dia) || a.titulo.localeCompare(b.titulo)).map((passeio) => {
        const casas = passos.map((passo) => ({ passo, tarefa: de.get(`${passeio.eventoId}|${passo.id}`) ?? null })), valem = casas.filter((c) => c.tarefa), feitas = valem.filter((c) => c.tarefa!.situacao === "feito").length;
        return { passeio, casas, feitas, total: valem.length, pronta: valem.length > 0 && feitas === valem.length };
    });
}
export const ordemDosPassos = (a: Passo, b: Passo) => b.diasAntes - a.diasAntes || a.nome.localeCompare(b.nome);

// ---------------------------------------------------- o que a pessoa escreveu
export type Entendido = { texto: string; dia: string | null; quem: string | null; escola: EscolaDaTarefa | null };
type Parte = "dia" | "quem" | "escola";
/** "Segunda via do boleto" não é segunda-feira. */
const NAO_E_DIA = "(?!-?\\s*(via|vez|parte|parcela|turma|serie|etapa|fase|chamada|opcao|versao|remessa|ano|semana)\\b)";
const FIM = "(?=$|[\\s,.;!?)])";
const SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const COMUM = new Set(["educacional", "infantil", "municipal", "estadual", "particular", "professor", "professora", "centro", "nova", "novo", "santa", "santo"]);
const nucleo = (n: string) => semAcento(n).replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/^((colegio|escola|emef|emei|emeb|cei|ceu|centro educacional|centro|instituto|educandario|municipal|estadual)\s+)+/, "");

/** Procura no texto sem acento, que tem as mesmas posições do original, e corta do original. */
function cortar(texto: string, de: number, tamanho: number): string {
    return `${texto.slice(0, de)} ${texto.slice(de + tamanho)}`;
}
/** Sem acento e do mesmo tamanho: a posição achada aqui vale no texto da pessoa. */
const raso = (t: string) => [...t].map((c) => { const s = semAcento(c); return s.length === c.length ? s : c; }).join("");

function acharDia(texto: string, hoje: string): { dia: string; de: number; tamanho: number } | null {
    const t = raso(texto);
    /** "Doces do passeio do dia 24" fala do passeio, e não de quando fazer. */
    const regra = (r: string) => { const m = new RegExp(`(^|[\\s,])${r}${FIM}`).exec(t); return m && !/(^|\s)d[aeo]s?$/.test(t.slice(0, m.index)) ? m : null; };
    const certo = (m: RegExpExecArray, dia: string) => ({ dia, de: m.index + m[1].length, tamanho: m[0].length - m[1].length });
    let m = regra("((?:para |ate |pra )?depois de amanha)");
    if (m) return certo(m, somarDias(hoje, 2));
    if ((m = regra("((?:para |ate |pra )?(hoje|amanha))"))) return certo(m, somarDias(hoje, m[3] === "hoje" ? 0 : 1));
    if ((m = regra("((?:daqui a|em) (\\d{1,2}) dias?)"))) return certo(m, somarDias(hoje, Number(m[3])));
    if ((m = regra("((?:para |ate |na |pra )?semana que vem)"))) return certo(m, somarDias(hoje, ((1 - diaDaSemana(hoje) + 7) % 7) || 7));
    if ((m = regra("((?:para |ate |pra )?(?:no |ao )?(?:dia )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?)"))) {
        const ano = m[5] ? (m[5].length === 2 ? `20${m[5]}` : m[5]) : hoje.slice(0, 4), iso = `${ano}-${m[4].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
        const dia = existe(iso) && !m[5] && iso < hoje ? `${Number(ano) + 1}${iso.slice(4)}` : iso;
        return existe(dia) ? certo(m, dia) : null;
    }
    if ((m = regra("((?:para |ate |pra )?(?:no |ao )?dia (\\d{1,2}))"))) {
        const n = m[3].padStart(2, "0");
        for (let i = 0, mes = hoje.slice(0, 7); i < 3; i++) {
            const iso = `${mes}-${n}`;
            if (existe(iso) && iso >= hoje) return certo(m, iso);
            const [a, b] = mes.split("-").map(Number);
            mes = b === 12 ? `${a + 1}-01` : `${a}-${String(b + 1).padStart(2, "0")}`;
        }
        return null;
    }
    if ((m = regra(`((?:para |ate |pra )?(?:na |no )?(?:proxim[ao] )?(${SEMANA.join("|")})${NAO_E_DIA}(?:-feira| feira)?(?: que vem)?)`))) return certo(m, somarDias(hoje, ((SEMANA.indexOf(m[3]) - diaDaSemana(hoje) + 7) % 7) || 7));
    return null;
}
const existe = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso; };

/** "Ligar para a Ana" pode ser a Ana da escola: só vale depois de vírgula ou arroba, ou no começo, como "Ana: ligar". */
function acharQuem(texto: string, pessoas: Pessoa[]): { id: string; de: number; tamanho: number } | null {
    const t = raso(texto);
    for (const p of [...pessoas].sort((a, b) => b.nome.length - a.nome.length)) {
        const nomes = [...new Set([semAcento(p.nome.trim()), semAcento(primeiroNome(p.nome))])].filter((n) => n.length > 1).map((n) => n.replace(/[^a-z0-9 ]/g, "."));
        // Dois "Gabriel" na equipe: o primeiro nome sozinho não diz qual.
        const so = pessoas.filter((x) => semAcento(primeiroNome(x.nome)) === semAcento(primeiroNome(p.nome))).length === 1 ? nomes : nomes.slice(0, 1);
        for (const n of so) {
            const m = new RegExp(`(?:,\\s*(?:para |pra |com )?(?:a |o )?|@)${n}${FIM}`).exec(t) ?? new RegExp(`^${n}\\s*(?::|-\\s)\\s*`).exec(t);
            if (m) return { id: p.id, de: m.index, tamanho: m[0].length };
        }
    }
    return null;
}
function acharEscola(texto: string, escolas: EscolaDaTarefa[]): EscolaDaTarefa | null {
    const t = ` ${semAcento(texto).replace(/[^a-z0-9]+/g, " ").trim()} `, achadas = new Map<string, { escola: EscolaDaTarefa; peso: number }>();
    for (const e of escolas) {
        const n = nucleo(e.nome), primeira = n.split(" ").find((p) => p.length >= 5 && !COMUM.has(p));
        const peso = n.length >= 3 && t.includes(` ${n} `) ? 1000 + n.length : primeira && t.includes(` ${primeira} `) ? primeira.length : 0;
        if (peso) achadas.set(e.leadId, { escola: e, peso });
    }
    const [a, b] = [...achadas.values()].sort((x, y) => y.peso - x.peso);
    // Duas servem igual: quem escolhe é a pessoa.
    return a && a.peso !== b?.peso ? a.escola : null;
}

/** Lê dia, pessoa e escola na frase. O dia e a pessoa saem do texto; a escola fica, porque faz parte dele. */
export function entender(frase: string, { hoje, pessoas, escolas, ignorar }: { hoje: string; pessoas: Pessoa[]; escolas: EscolaDaTarefa[]; /** O que a pessoa tirou tocando no X. */ ignorar?: ReadonlySet<Parte> }): Entendido {
    let texto = frase.replace(/\s+/g, " ").trim();
    const q = ignorar?.has("quem") ? null : acharQuem(texto, pessoas);
    if (q) texto = cortar(texto, q.de, q.tamanho);
    const d = ignorar?.has("dia") ? null : acharDia(texto, hoje);
    if (d) texto = cortar(texto, d.de, d.tamanho);
    texto = texto.replace(/\s+/g, " ").replace(/\s+([,.;!?])/g, "$1").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "").replace(/,\s*,/g, ",");
    return { texto: maiuscula(texto), dia: d?.dia ?? null, quem: q?.id ?? null, escola: ignorar?.has("escola") ? null : acharEscola(texto, escolas) };
}
