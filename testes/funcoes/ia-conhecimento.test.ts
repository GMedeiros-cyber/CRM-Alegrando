import assert from "node:assert/strict";
import fs from "node:fs";
import { beforeEach, test } from "node:test";
import { POST } from "@/app/api/ia/conversa/route";
import { buscarConhecimento, conferirDeNovo, emPedacos, LEITURAS_DO_CONHECIMENTO, MUDANCAS_DO_CONHECIMENTO } from "@/lib/ia/conhecimento";
import type { EventoDaIa } from "@/lib/ia/eventos";
import { FICHAS } from "@/lib/ia/fichas";
import { abrirConversa, apagarConversa, listarConversas, perguntasDaSecao } from "@/lib/ia/historico";
import { PROMPT } from "@/lib/ia/prompt";
import { mundo } from "../base";
import { ciclo, decide, ler, pedir, recusa, usadas } from "./ajuda";
import { sessao } from "./falsos";

/** O que o assistente sabe, o que aprende com a equipe e as conversas guardadas. */
type Achados = { achados: { id: string; de_onde: string; titulo: string; texto: string; quem_ensinou?: string }[]; aviso?: string };
const LEAD = (n: number) => `c0000000-0000-4000-8000-${String(n + 1).padStart(12, "0")}`;
const regras = async () => (await mundo.tabela("ia_conhecimento")).filter((l) => l.tipo === "aprendido").map((l) => l.conteudo);
const ONIBUS = "O ônibus só é reservado depois de 30 alunos confirmados.";

beforeEach(async () => { await mundo.zerar(); sessao.userId = "u1"; conferirDeNovo(); });

// ---------------------------------------------------------------- saber
test("procura no catálogo, nas respostas e no método, e diz de onde veio", async () => {
    const a = await ler<Achados>("consultar_conhecimento", { pergunta: "passeio com animais e horta para infantil", onde: ["passeio"] });
    assert.equal(a.achados[0].titulo, "Fazendinha");
    assert.equal(a.achados[0].de_onde, "catálogo de passeios");
    assert.match((await ler<Achados>("consultar_conhecimento", { pergunta: "chave pix", onde: ["resposta"] })).achados[0].texto, /Pix/);
    const m = await ler<Achados>("consultar_conhecimento", { pergunta: "acharam caro", onde: ["metodo"], quantos: 2 });
    assert.equal(m.achados.length, 2);
    assert.match((await ler<Achados>("consultar_conhecimento", { pergunta: "xyzabc" })).aviso!, /não sabe/);
});
test("resposta rápida desligada não é usada", async () => {
    assert.ok((await ler<Achados>("consultar_conhecimento", { pergunta: "recesso", onde: ["resposta"] })).achados.every((x) => !/recesso/i.test(x.titulo)));
});
test("não paga de novo pelo que não mudou, e refaz só o que mudou", async () => {
    await buscarConhecimento("fazendinha");
    const primeira = await mundo.significadosDaIa();
    assert.equal(primeira, 1 + 2 + 2 + FICHAS.length, "a pergunta, dois passeios, duas respostas e as fichas");
    conferirDeNovo();
    await buscarConhecimento("fazendinha");
    assert.equal(await mundo.significadosDaIa(), primeira + 1);
    const [l] = await mundo.tabela("respostas_rapidas");
    await mundo.mudar("respostas_rapidas", l.id as string, { conteudo: "Texto novo de boas-vindas." });
    conferirDeNovo();
    await buscarConhecimento("fazendinha");
    assert.equal(await mundo.significadosDaIa(), primeira + 3);
});
test("OpenAI fora do ar: a busca por palavra continua, e a próxima pergunta completa o índice", async () => {
    await mundo.regras({ quebrar: ["embeddings"] });
    assert.equal((await buscarConhecimento("animais e horta", ["passeio"]))[0].titulo, "Fazendinha");
    assert.ok((await mundo.tabela("ia_conhecimento")).every((l) => !l.embedding));
    await mundo.regras({ quebrar: [] });
    await buscarConhecimento("animais e horta");
    assert.ok((await mundo.tabela("ia_conhecimento")).every((l) => l.embedding));
});
test("banco fora do ar não vira 'não sei'", async () => {
    await mundo.regras({ quebrar: ["ia_buscar_conhecimento"] });
    await recusa("consultar_conhecimento", { pergunta: "fazendinha" }, /Não deu para ler/);
});
test("lista de passeios vem só com nome e categoria", async () => {
    assert.deepEqual(await ler("ver_passeios"), { total: 2, passeios: [{ nome: "Fazendinha", categoria: "day_camps_e_fazendinhas" }, { nome: "Paranapiacaba", categoria: "estudos_do_meio" }] });
});
test("exemplos da equipe vêm sem telefone nem e-mail de outro cliente", async () => {
    const por = (sender_type: string, content: string, s: number) => mundo.inserir("messages", { telefone: "5511900000001", canal: "alegrando", sender_type, content, created_at: new Date(Date.now() + s * 1000).toISOString() });
    await por("cliente", "Tem seguro viagem? Meu número é (11) 98888-7777 e o e-mail ana@escola.com.br", 1);
    await por("equipe", "Tem sim! Está incluso.", 2);
    const r = await ler<{ exemplos: { cliente: string; equipe: string }[] }>("ver_como_a_equipe_responde", { assunto: "seguro viagem" });
    assert.equal(r.exemplos[0].equipe, "Tem sim! Está incluso.");
    assert.ok(!/98888|ana@/.test(JSON.stringify(r)));
});

// -------------------------------------------------------------- aprender
test("aprende só depois do clique, usa na pergunta seguinte e esquece ao desfazer", async () => {
    await ciclo("guardar_aprendizado", { assunto: "Reserva de ônibus", regra: ONIBUS }, /toda a equipe: O ônibus só/, regras, (r: string[]) => assert.deepEqual(r, [ONIBUS]));
    await decide(await pedir("guardar_aprendizado", { assunto: "Reserva de ônibus", regra: ONIBUS }));
    const [a] = (await ler<Achados>("consultar_conhecimento", { pergunta: "quando reservar o ônibus", onde: ["aprendido"] })).achados;
    assert.equal(a.texto, ONIBUS);
    assert.equal(a.quem_ensinou, "Gabriel");
    sessao.userId = "u2";
    assert.equal((await buscarConhecimento("reservar ônibus", ["aprendido"])).length, 1, "vale para a equipe toda");
    await recusa("guardar_aprendizado", { assunto: "Reserva de ônibus", regra: ONIBUS }, /já está guardada/);
});
test("corrige e esquece uma regra, com volta", async () => {
    await decide(await pedir("guardar_aprendizado", { assunto: "Reserva de ônibus", regra: ONIBUS }));
    const regra_id = (await mundo.tabela("ia_conhecimento")).find((l) => l.tipo === "aprendido")!.id;
    const nova = "O ônibus só é reservado depois de 25 alunos confirmados.";
    await ciclo("corrigir_aprendizado", { regra_id, regra: nova }, /30 alunos.*25 alunos/, regras, (r: string[]) => assert.deepEqual(r, [nova]));
    await ciclo("esquecer_aprendizado", { regra_id }, /Esquecer: O ônibus/, regras, (r: string[]) => assert.deepEqual(r, []));
    await recusa("esquecer_aprendizado", { regra_id: LEAD(0) }, /não existe mais/);
});
test("regra ensinada não some quando o catálogo é refeito", async () => {
    await decide(await pedir("guardar_aprendizado", { assunto: "Reserva de ônibus", regra: ONIBUS }));
    conferirDeNovo();
    await buscarConhecimento("ônibus");
    assert.deepEqual(await regras(), [ONIBUS]);
});
test("arquivo longo é cortado por assunto, sem perder texto", () => {
    const p = emPedacos(`# Regras\n\n${"Texto da regra. ".repeat(20)}\n\n## Pagamento\n\nPix.\n\n${"palavra ".repeat(400)}`, 500);
    assert.ok(p.length > 3 && p.every((x) => x.length <= 500));
    assert.ok(p.some((x) => x.startsWith("## Pagamento")));
    assert.equal(p.join(" ").match(/palavra/g)!.length, 400);
});

// ------------------------------------------------------------- histórico
async function perguntar(texto: string, extra: object = {}): Promise<{ id: string | null; eventos: EventoDaIa[] }> {
    const r = await POST(new Request("http://x/api/ia/conversa", { method: "POST", body: JSON.stringify({ falas: [{ de: "pessoa", texto }], secao: "agenda", ...extra }) }));
    assert.equal(r.status, 200);
    const eventos = (await r.text()).trim().split("\n").map((l) => JSON.parse(l) as EventoDaIa);
    const c = eventos.find((e) => e.tipo === "conversa");
    return { id: c && "id" in c ? c.id : null, eventos };
}
test("a conversa fica guardada, continua na mesma e reabre com o que foi proposto", async () => {
    await mundo.roteiro({ funcoes: [["criar_tarefa", { lead_id: LEAD(0), texto: "Reservar o ônibus", prazo: null }]] }, { texto: "Deixei a tarefa para você conferir." }, { texto: "Está tudo em dia." });
    const { id } = await perguntar("Quem está sem ônibus?");
    assert.ok(id);
    assert.equal((await perguntar("E a agenda?", { conversaId: id })).id, id);
    const l = await listarConversas();
    assert.ok(l.ok && l.conversas.length === 1 && l.conversas[0].titulo === "Quem está sem ônibus?" && l.conversas[0].previa === "Está tudo em dia.");
    const a = await abrirConversa(id);
    assert.ok(a.ok);
    assert.deepEqual(a.falas.map((f) => f.texto), ["Quem está sem ônibus?", "Deixei a tarefa para você conferir.", "E a agenda?", "Está tudo em dia."]);
    assert.equal(a.falas[1].acoes[0].situacao, "pendente");
    const b = await listarConversas("ONIBUS");
    assert.ok(b.ok && b.conversas.length === 1);
    const n = await listarConversas("girafa");
    assert.ok(n.ok && !n.conversas.length);
});
test("ninguém vê, continua ou apaga a conversa de outra pessoa", async () => {
    await mundo.roteiro({ texto: "Oi." }, { texto: "Oi de novo." });
    const { id } = await perguntar("Quem está sem ônibus?");
    sessao.userId = "u2";
    assert.ok(!(await abrirConversa(id!)).ok);
    const l = await listarConversas();
    assert.ok(l.ok && !l.conversas.length);
    assert.notEqual((await perguntar("Oi", { conversaId: id })).id, id, "vira conversa nova, em nome dela");
    await apagarConversa(id!);
    sessao.userId = "u1";
    assert.ok((await abrirConversa(id!)).ok, "continua lá");
    assert.ok((await apagarConversa(id!)).ok);
    assert.ok(!(await abrirConversa(id!)).ok);
});
test("histórico fora do ar não impede a resposta", async () => {
    await mundo.regras({ quebrar: ["ia_conversas"] });
    await mundo.roteiro({ texto: "Respondi do mesmo jeito." });
    const { id, eventos } = await perguntar("Tudo bem?");
    assert.equal(id, null);
    assert.ok(eventos.some((e) => e.tipo === "fim"));
    assert.ok(!(await listarConversas()).ok, "e a lista avisa que não carregou, em vez de parecer vazia");
});
test("pergunta que se repete vira sugestão da tela dela", async () => {
    for (let i = 0; i < 3; i++) { await mundo.roteiro({ texto: "Ok." }); await perguntar("Quem está sem ônibus?"); }
    assert.deepEqual(await perguntasDaSecao("agenda"), ["Quem está sem ônibus?"]);
    assert.deepEqual(await perguntasDaSecao("kanban"), []);
});

// ---------------------------------------------------------------- prompt
test("o prompt junta vendas, marketing e aprendizado, e a tela vai na pergunta", async () => {
    for (const t of ["# Como vender excursão escolar", "# Marketing", "# Aprender com a equipe", "# O que você sabe da Alegrando"]) assert.ok(PROMPT.includes(t), t);
    await mundo.roteiro({ texto: "Ok." });
    await perguntar("Oi, tudo bem?");
    assert.match(JSON.stringify((await mundo.pedidosDaIa())[0].input), /está na tela Agenda/);
});
test("fichas: os 14 conceitos do vídeo estão lá, sem repetir id e no tamanho de um trecho", () => {
    assert.equal(new Set(FICHAS.map((f) => f.id)).size, FICHAS.length);
    for (const c of ["4ps", "swot", "aida", "stp", "ansoff", "95-5", "circulo", "jtbd", "vaca-roxa", "valor", "pipoca", "5cs", "proposta-valor", "funil"]) assert.ok(FICHAS.some((f) => f.id === `mkt-${c}`), c);
    for (const f of FICHAS) assert.ok(f.conteudo.length > 200 && f.conteudo.length < 1400, f.id);
});
test("todas as funções daqui têm teste e estão no mapa", () => {
    const nomes = [...LEITURAS_DO_CONHECIMENTO, ...MUDANCAS_DO_CONHECIMENTO].map((f) => f.nome), mapa = fs.readFileSync("docs/ia-kanban.md", "utf8");
    assert.deepEqual(nomes.filter((n) => !usadas.has(n)), []);
    assert.deepEqual(nomes.filter((n) => !mapa.includes(`\`${n}\``)), [], "falta no docs/ia-kanban.md");
});
