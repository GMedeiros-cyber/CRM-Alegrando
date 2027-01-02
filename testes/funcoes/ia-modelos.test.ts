import assert from "node:assert/strict";
import fs from "node:fs";
import { beforeEach, test } from "node:test";
import { desfazer } from "@/lib/ia/executar";
import { LEITURAS_DE_MODELOS, MUDANCAS_DE_MODELOS } from "@/lib/ia/modelos";
import { mundo } from "../base";
import { ciclo, decide, ler, pedir, recusa, usadas, volta } from "./ajuda";
import { agenda, sessao } from "./falsos";

/** O assistente em Modelos e Configurações: lê o que está errado, propõe e só muda com o clique. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`, LEAD = (n: number) => id("c", n + 1), OI = id("f", 1);
const set = async (chave: string) => (await mundo.tabela("crm_settings")).find((l) => l.chave === chave)?.valor ?? null;
const dia = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const respostas = async () => (await mundo.tabela("respostas_rapidas")).map((r) => [r.atalho, r.titulo, r.conteudo, r.ativo]).sort();
const ficha = async (n: number) => (await mundo.tabela("documents")).find((d) => Number(d.id) === n)?.content ?? null;
beforeEach(async () => { await mundo.zerar(); sessao.userId = "u1"; agenda.fora = false; agenda.eventos = []; });

type Auto = { mensagens: { qual: string; texto: string; ligada?: boolean; dias?: number; problema?: string; e_erro?: boolean; campos_que_pode_usar: string; fila?: { total: number; com_passeio_mas_desligadas_na_ficha: number; proximas: { envio_id: string; lead_id: string; pulada?: boolean }[] } }[] };
test("lê as automáticas com o erro apontado e a fila; conserta, e o conserto volta atrás", async () => {
    const ruim = "Olá {nome}! Avalie: {https://forms.gle/X}";
    await mundo.inserir("crm_settings", { chave: "pos_passeio_mensagem", valor: ruim });
    await mundo.mudar("Clientes _WhatsApp", LEAD(0), { ultimo_passeio: dia(0), followup_ativo: true });
    const r = await ler<Auto>("ver_mensagens_automaticas"), de = (q: string) => r.mensagens.find((m) => m.qual === q)!;
    assert.deepEqual([r.mensagens.length, de("fotos").e_erro, de("avaliacao").problema, de("avaliacao").ligada, de("avaliacao").dias, de("avaliacao").fila!.total], [4, true, undefined, true, 1, 1]);
    assert.match(de("fotos").problema!, /não reconhece \{https.*entre chaves/);
    assert.equal((await ler<Auto>("ver_mensagens_automaticas", { qual: "fotos" })).mensagens.length, 1);
    await recusa("mudar_mensagem_automatica", { qual: "fotos", texto: "Oi, {nome}! Fotos: {link} {https://x}" }, /não reconhece \{https/);
    await recusa("mudar_mensagem_automatica", { qual: "fotos", texto: "Oi, {nome}! Obrigado." }, /link das fotos/);
    // O texto de antes tinha erro, e por isso o Desfazer não consegue pôr de volta: ele diz.
    const a = await pedir("mudar_mensagem_automatica", { qual: "fotos", texto: "Oi, {nome}! As fotos: {link}" });
    assert.match(a.resumo, /As fotos: \{link\}/);
    assert.equal(await set("pos_passeio_mensagem"), ruim);
    await decide(a);
    assert.equal(await set("pos_passeio_mensagem"), "Oi, {nome}! As fotos: {link}");
    const d = await desfazer(a.id);
    assert.ok(!d.ok && /Não reconheço/.test(d.error));
    await ciclo("mudar_mensagem_automatica", { qual: "fotos", texto: "Oi, {nome}! {link}" }, /Trocar o texto/, () => set("pos_passeio_mensagem"), (t: string) => assert.equal(t, "Oi, {nome}! {link}"));
    const envio = de("avaliacao").fila!.proximas[0].envio_id, pulada = async () => (await ler<Auto>("ver_mensagens_automaticas", { qual: "avaliacao" })).mensagens[0].fila!.proximas[0].pulada ?? false;
    await ciclo("pular_envio", { envio_id: envio, pular: true }, /Não mandar "Avaliação no Google"/, pulada, (p: boolean) => assert.equal(p, true));
    await recusa("pular_envio", { envio_id: envio, pular: false }, /já vai sair/);
    await recusa("pular_envio", { envio_id: "x", pular: true }, /não está mais na fila/);
});

test("liga, desliga e muda o prazo para todas", async () => {
    const regra = async () => { const m = (await ler<Auto>("ver_mensagens_automaticas", { qual: "voltar_a_falar" })).mensagens[0]; return [m.ligada, m.dias]; };
    await ciclo("configurar_automatica", { qual: "voltar_a_falar", dias: 60 }, /60 dias depois do passeio, às 09:00/, regra, (r) => assert.deepEqual(r, [true, 60]));
    const a = await ciclo("configurar_automatica", { qual: "voltar_a_falar", ligada: false }, /Desligar para todas/, regra, (r) => assert.deepEqual(r, [false, 45]));
    assert.ok(a.cuidado && a.aviso);
    await recusa("configurar_automatica", { qual: "voltar_a_falar", ligada: true }, /Já está assim/);
    await recusa("configurar_automatica", { qual: "avaliacao", dias: 30 }, /de 1 a 7 dias/);
});

test("respostas prontas: cria, muda e apaga, cada uma com volta", async () => {
    const l = await ler<{ total: number; respostas: { id: string; atalho: string }[] }>("ver_respostas_prontas", { procurar: "boas" });
    assert.deepEqual(l.respostas.map((r) => [r.id, r.atalho]), [[OI, "/oi"]]);
    await ciclo("criar_resposta_pronta", { atalho: "/lanche", nome: "Lanche", texto: "Pode levar, sim." }, /\/lanche.*Pode levar/s, respostas, (r: unknown[]) => assert.equal(r.length, 4));
    await recusa("criar_resposta_pronta", { atalho: "oi", nome: "Outra", texto: "Oi!" }, /já é de "Boas-vindas"/);
    await ciclo("mudar_resposta_pronta", { id: OI, texto: "Oi, {nome}!", escondida: true }, /Esconder da conversa.*Oi, \{nome\}!/s, respostas, (r) => assert.ok(JSON.stringify(r).includes('["/oi","Boas-vindas","Oi, {nome}!",false]')));
    await recusa("mudar_resposta_pronta", { id: OI, nome: "Boas-vindas" }, /já está assim/);
    await ciclo("apagar_resposta_pronta", { id: OI }, /Apagar \/oi/, respostas, (r: unknown[]) => assert.equal(r.length, 2));
});

test("catálogo: lê a ficha, muda só a parte pedida, cria e tira", async () => {
    type F = { achados: number; fichas: { id: number; nome: string; falta: string | null; partes: { titulo: string; texto: string }[] }[] };
    const f = await ler<F>("ver_ficha_do_passeio", { passeio: "fazendinha" });
    assert.deepEqual([f.achados, f.fichas[0].id, f.fichas[0].falta], [1, 1, "Falta o valor"]);
    await recusa("ver_ficha_do_passeio", { passeio: "marte" }, /Não achei/);
    const lista = await ler<{ passeios: { id: number; falta?: string }[] }>("ver_passeios");
    assert.deepEqual(lista.passeios.map((p) => [p.id, p.falta]), [[1, "Falta o valor"], [2, "Falta o valor"]]);
    await ciclo("mudar_passeio_do_catalogo", { passeio_id: 1, partes: [{ titulo: "Valores", texto: "- R$ 120,00 por aluno" }, { titulo: "Pacote Incluso", texto: "- Ingresso" }] }, /Valores:\n- R\$ 120,00/, () => ficha(1), (t: string) => assert.equal(t, "# Fazendinha\n\nOrdenha, horta e animais para a educação infantil. Mínimo de 35 pagantes.\n\n## Valores\n- R$ 120,00 por aluno\n\n## Pacote Incluso\n- Ingresso"));
    await recusa("mudar_passeio_do_catalogo", { passeio_id: 1, nome: "Fazendinha" }, /já está assim/);
    await recusa("mudar_passeio_do_catalogo", { passeio_id: 99, nome: "X1" }, /não está mais/);
    const novo = { nome: "Sítio do Lago", tipo: "Fazendinhas", partes: [{ titulo: "Descrição", texto: "Trilha e horta." }] }, a = await pedir("criar_passeio_no_catalogo", novo);
    assert.match(a.aviso!, /Falta o valor/);
    await decide(a);
    assert.deepEqual((await mundo.tabela("documents")).filter((d) => d.tipo_passeio === novo.nome).map((d) => [d.categoria, d.content]), [["day_camps_e_fazendinhas", "# Sítio do Lago\n\n## Descrição\nTrilha e horta."]]);
    await recusa("criar_passeio_no_catalogo", { ...novo, nome: "sitio do lago" }, /Já existe/);
    await volta(a);
    assert.equal((await mundo.tabela("documents")).length, 2);
    await ciclo("tirar_passeio_do_catalogo", { passeio_id: 2 }, /Tirar do catálogo/, () => ficha(2), (t) => assert.equal(t, null));
});

test("conexões: diz o que está com problema e como resolver", async () => {
    const r = await ler<{ conexoes: { nome: string; situacao: string; como_resolver?: string[] }[] }>("ver_conexoes");
    assert.ok(r.conexoes.find((c) => c.nome === "Google Drive")!.como_resolver!.length);
    assert.equal(r.conexoes.find((c) => c.nome === "WhatsApp")!.situacao, "funcionando");
});

test("toda função daqui tem teste e está no mapa", () => {
    const nomes = [...LEITURAS_DE_MODELOS, ...MUDANCAS_DE_MODELOS].map((f) => f.nome), mapa = fs.readFileSync("docs/ia-kanban.md", "utf8");
    assert.deepEqual([nomes.filter((n) => !usadas.has(n)), nomes.filter((n) => !mapa.includes(`\`${n}\``))], [[], []]);
});
