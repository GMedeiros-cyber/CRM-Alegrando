import assert from "node:assert/strict";
import fs from "node:fs";
import { beforeEach, test } from "node:test";
import { criarEvento, type DadosDoEvento } from "@/lib/actions/agenda";
import { getTarefas } from "@/lib/actions/tarefas";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { confirmar } from "@/lib/ia/executar";
import { conversar } from "@/lib/ia/modelo";
import { somarDias } from "@/lib/quadro";
import { LEITURAS_DE_TAREFAS } from "@/lib/ia/tarefas-ler";
import { MUDANCAS_DE_TAREFAS } from "@/lib/ia/tarefas-mudar";
import { mundo, TEL } from "../base";
import { ciclo, decide, ler, pedir, recusa, usadas, volta } from "./ajuda";
import { agenda, sessao } from "./falsos";

/** O assistente em Tarefas: o que ele lê e cada mudança, com pedido, clique e volta. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), EU = id("8", 1), ANA = id("8", 2), PASSO = (n: number) => id("5", n);
const HOJE = diaEmSaoPaulo(new Date()), em = (n: number) => somarDias(HOJE, n);
const PASSEIO: DadosDoEvento = { tipo: "passeio", titulo: "Zoo Safari", dia: em(60), ate: em(60), sai: 450, volta: 960, alunos: 46, observacao: "", telefone: TEL(0), convidar: false };
/** Tudo que uma mudança pode tocar, sem o que muda sozinho. */
const foto = async () => ({
    escola: (await mundo.tabela("lead_tasks")).map((t) => [String(t.telefone), t.text, t.done, t.fazendo, t.prazo, t.quem, t.observacao, t.passo_id, t.evento_id]).sort((a, b) => String(a).localeCompare(String(b))),
    equipe: (await mundo.tabela("task_cards")).map((t) => [t.id, t.title, t.list_id, t.prazo, t.assigned_user_ids, t.description]).sort((a, b) => String(a).localeCompare(String(b))),
    dispensas: (await mundo.tabela("roteiro_dispensas")).length,
});
type Foto = Awaited<ReturnType<typeof foto>>;
const roteiro = async () => (await mundo.tabela("roteiro_passos")).filter((p) => !p.tirado_em).map((p) => [p.nome, p.dias_antes, p.quem]);

beforeEach(async () => { await mundo.zerar(); sessao.userId = "u1"; agenda.fora = false; agenda.eventos = []; await mundo.inserir("users", { id: ANA, clerk_id: "u2", name: "Ana Souza", email: "a@x.com" }); });

test("ver_tarefas: ordem, filtros, equipe e passeio", async () => {
    await mundo.inserir("lead_tasks", { telefone: TEL(0), text: "Forms", prazo: em(-3), quem: [ANA] });
    await mundo.inserir("lead_tasks", { telefone: TEL(2), text: "Feita", done: true });
    await mundo.inserir("task_cards", { list_id: id("7", 2), title: "Boleto do DAS", prazo: HOJE, assigned_user_ids: [EU], position: 0 });
    type R = { total: number; atrasadas: number; tarefas: { texto: string; situacao: string; quando?: string; quem: string[]; escola: string | null }[]; equipe: { nome: string }[] };
    const r = await ler<R>("ver_tarefas"), nomes = async (a: object) => (await ler<R>("ver_tarefas", a)).tarefas.map((t) => t.texto);
    assert.deepEqual(r.tarefas.map((t) => [t.texto, t.situacao, t.quem, t.escola]), [["Forms", "A fazer", ["Ana Souza"], "Colégio Exemplo 0"], ["Boleto do DAS", "Fazendo", ["Gabriel"], null], ["Ligar para a escola", "A fazer", [], null]]);
    assert.deepEqual([r.atrasadas, r.equipe.map((p) => p.nome), /atrasada, era para/.test(r.tarefas[0].quando!)], [1, ["Ana Souza", "Gabriel"], true]);
    assert.deepEqual([await nomes({ quais: "atrasadas" }), await nomes({ quais: "ate_hoje" }), await nomes({ quais: "sem_dia" }), await nomes({ quais: "feitas" }), await nomes({ pessoa_id: ANA }), await nomes({ pessoa_id: "ninguem" }), await nomes({ lead_id: LEAD(0) }), await nomes({ texto: "BOLETO" })],
        [["Forms"], ["Forms", "Boleto do DAS"], ["Ligar para a escola"], ["Feita"], ["Forms"], ["Ligar para a escola"], ["Forms"], ["Boleto do DAS"]]);
    await mundo.regras({ quebrar: ["lead_tasks"] });
    await recusa("ver_tarefas", {}, /Não deu para ler as tarefas/);
});
test("ver_roteiros: quem está sem o passo, e a coluna que a tela marca", async () => {
    const ev = await criarEvento(PASSEIO), ev2 = await criarEvento({ ...PASSEIO, telefone: TEL(2), dia: em(20), ate: em(20) });
    assert.ok(ev.ok && ev2.ok);
    const termo = (await mundo.tabela("lead_tasks")).find((t) => t.evento_id === ev2.id && t.text === "Termo de agendamento")!;
    await mundo.mudar("lead_tasks", termo.id, { done: true });
    type R = { total_sem: number; escolas_sem: { escola: string; falta: string }[]; escolas_com: number; marcar_na_grade: string[]; passeios: { feitos: string; faltam: unknown[] }[]; roteiro: { nome: string }[]; passo_nao_existe?: string };
    const r = await ler<R>("ver_roteiros", { passo: "termo" });
    assert.deepEqual([r.total_sem, r.escolas_sem.map((e) => e.escola), r.escolas_com, r.marcar_na_grade], [1, ["Colégio Exemplo 0"], 1, [PASSO(3)]]);
    const tudo = await ler<R>("ver_roteiros");
    assert.deepEqual([tudo.passeios.map((p) => [p.feitos, p.faltam.length]), tudo.roteiro.length, tudo.marcar_na_grade], [[["1 de 6", 5], ["0 de 6", 6]], 6, []]);
    assert.match((await ler<R>("ver_roteiros", { passo: "foguete" })).passo_nao_existe!, /foguete/);
    agenda.fora = true;
    await recusa("ver_roteiros", {}, /agenda do Google/);
    agenda.fora = false;
    await mundo.regras({ sumir: ["roteiro_passos"] });
    await recusa("ver_roteiros", {}, /ainda não foi ligado/);
});
test("criar, concluir, mudar e apagar: de escola e da equipe", async () => {
    await ciclo("criar_tarefa", { lead_id: LEAD(0), texto: "Ligar cedo", prazo: "2027-02-10", pessoas: [ANA] }, /^Nova tarefa: Ligar cedo \(.*\), com Ana Souza$/, foto, (f: Foto) => assert.deepEqual(f.escola, [[TEL(0), "Ligar cedo", false, false, "2027-02-10", [ANA], null, null, null]]));
    const a = await pedir("criar_tarefa", { texto: "Comprar copos", prazo: null, observacao: "80" });
    assert.equal(a.alvo, "Equipe");
    await decide(a);
    const equipe = (await mundo.tabela("task_cards")).find((t) => t.title === "Comprar copos")!, escola = await mundo.inserir("lead_tasks", { telefone: TEL(0), text: "Mandar proposta", created_by: "u1", fazendo: true });
    assert.equal(equipe.description, "80");
    for (const [t, dono] of [[equipe, "Equipe"], [escola, "Colégio Exemplo 0"]] as const) {
        const f = async () => JSON.stringify(await foto());
        assert.equal((await pedir("concluir_tarefa", { tarefa_id: t.id, feita: true })).alvo, dono);
        await ciclo("concluir_tarefa", { tarefa_id: t.id, feita: true }, /^Concluir: /, f, () => {});
        await ciclo("mudar_tarefa", { tarefa_id: t.id, prazo: "2027-02-11" }, /sem dia → /, f, (x: string) => assert.match(x, /2027-02-11/));
        await ciclo("mudar_tarefa", { tarefa_id: t.id, texto: "Outro nome", pessoas: [EU, ANA], observacao: "Nova", situacao: "feito" }, /texto → Outro nome; quem faz → Gabriel e Ana Souza; observação → Nova; .* → feito/, f, (x: string) => assert.match(x, /Outro nome.*/));
        await ciclo("apagar_tarefa", { tarefa_id: t.id }, /^Apagar tarefa: /, f, (x: string) => assert.ok(!x.includes(String(t.title ?? t.text))));
        await recusa("mudar_tarefa", { tarefa_id: t.id, pessoas: [] }, /já está assim/);
        await recusa("concluir_tarefa", { tarefa_id: t.id, feita: false }, /já está aberta/);
    }
    await recusa("criar_tarefa", { lead_id: LEAD(0), texto: "x", prazo: "2027-02-31" }, /dia não existe/);
    await recusa("criar_tarefa", { texto: "x", prazo: null, pessoas: [id("8", 9)] }, /não está na equipe/);
    await recusa("concluir_tarefa", { tarefa_id: id("7", 77), feita: true }, /tarefa não existe/);
});
test("a mesma mudança em várias, sem tirar quem não foi citado", async () => {
    const a = await mundo.inserir("lead_tasks", { telefone: TEL(0), text: "Forms", quem: [ANA] }), b = await mundo.inserir("task_cards", { list_id: id("7", 1), title: "Boleto", position: 1, assigned_user_ids: [ANA, EU] }), c = await mundo.inserir("lead_tasks", { telefone: TEL(2), text: "Correios", quem: [EU] });
    const ids = [a.id, b.id, c.id], quem = async () => [...(await mundo.tabela("lead_tasks")).map((t) => [t.text, t.quem, t.prazo]), ...(await mundo.tabela("task_cards")).map((t) => [t.title, t.assigned_user_ids, t.prazo])];
    // A do Gabriel já está certa: não entra na lista que a pessoa lê.
    await ciclo("mudar_varias_tarefas", { tarefa_ids: ids, tirar_de: ANA, passar_para: EU }, /^Passar para Gabriel e tirar de Ana Souza:\n\nForms, Colégio Exemplo 0\nBoleto, Equipe$/, quem, (f: unknown[]) => assert.deepEqual(f, [["Forms", [EU], null], ["Correios", [EU], null], ["Ligar para a escola", [], null], ["Boleto", [EU], null]]));
    await ciclo("mudar_varias_tarefas", { tarefa_ids: ids, prazo: em(1), situacao: "feito" }, /mudar o dia para amanhã e mudar para feito/i, foto, (f: Foto) => assert.ok(f.escola.every((t) => t[2] === true && t[4] === em(1))));
    await recusa("mudar_varias_tarefas", { tarefa_ids: ids }, /Diga o que mudar/);
    await recusa("mudar_varias_tarefas", { tarefa_ids: [c.id], passar_para: EU }, /já estão assim/);
    await recusa("mudar_varias_tarefas", { tarefa_ids: [id("7", 99)], passar_para: EU }, /não existe mais/);
    // Alguém mexeu numa delas entre o pedido e o clique.
    const p = await pedir("mudar_varias_tarefas", { tarefa_ids: ids, prazo: HOJE });
    await mundo.mudar("lead_tasks", a.id, { prazo: em(5) });
    const r = (await confirmar([p.id])) as { ok: boolean }[];
    assert.equal(r[0].ok, false);
});
test("roteiro: criar, mudar e tirar passo, com as tarefas abertas junto", async () => {
    const ev = await criarEvento(PASSEIO);
    assert.ok(ev.ok);
    await ciclo("mudar_roteiro", { passo_id: PASSO(2), dias_antes: 20, pessoas: [ANA] }, /^Forms: 30 dias antes → 20 dias antes; quem faz → Ana Souza$/, async () => [await roteiro(), await foto()], ([, f]: [unknown, Foto]) => assert.deepEqual(f.escola.find((t) => t[1] === "Forms")![5], [ANA]));
    await ciclo("mudar_roteiro", { nome: "Lista de alunos", dias_antes: 7 }, /^Novo passo: Lista de alunos, 7 dias antes$/, roteiro, (f: unknown[]) => assert.equal(f.length, 7));
    const tira = await pedir("tirar_do_roteiro", { passo_id: PASSO(5) });
    assert.match(`${tira.resumo} ${tira.aviso}`, /Tirar do roteiro: Correios 1 tarefa aberta sai da lista/);
    await decide(tira);
    assert.deepEqual([(await roteiro()).length, (await foto()).escola.length], [5, 5]);
    await volta(tira);
    await getTarefas();
    assert.deepEqual([(await roteiro()).length, (await foto()).escola.length], [6, 6]);
    // Apagar o passo de um passeio só dispensa ele ali.
    const correios = (await mundo.tabela("lead_tasks")).find((t) => t.text === "Correios")!;
    await ciclo("apagar_tarefa", { tarefa_id: correios.id }, /^Não precisa neste passeio: Correios$/, foto, (f: Foto) => assert.deepEqual([f.escola.length, f.dispensas], [5, 1]));
    await recusa("mudar_roteiro", { nome: "Sem dias" }, /quantos dias/);
    await recusa("mudar_roteiro", { passo_id: PASSO(1), dias_antes: 40 }, /já está assim/);
    await recusa("mudar_roteiro", { passo_id: id("5", 99), dias_antes: 4 }, /não está mais/);
    await recusa("tirar_do_roteiro", { passo_id: id("5", 99) }, /não está mais/);
});
test("a conversa leva quem pergunta, e a coluna do passo vai para a tela", async () => {
    await criarEvento(PASSEIO);
    await mundo.roteiro({ funcoes: [["ver_roteiros", { passo: "termo" }]] }, { texto: "Falta uma escola." });
    const eventos = [];
    for await (const e of conversar({ falas: [{ de: "pessoa", texto: "Quem está sem o termo?" }], secao: "tarefas", pedidoId: id("a", 1), pedidosAntigos: [], sinal: new AbortController().signal })) eventos.push(e);
    assert.deepEqual(eventos.filter((e) => e.tipo === "roteiro"), [{ tipo: "roteiro", passos: [PASSO(3)] }]);
    assert.match(JSON.stringify((await mundo.pedidosDaIa())[0].input), new RegExp(`Quem fala com você: .{0,6}Gabriel.{0,6}, id ${EU}`));
});
test("todas têm teste e estão no mapa", () => {
    const nomes = [...LEITURAS_DE_TAREFAS, ...MUDANCAS_DE_TAREFAS].map((f) => f.nome), mapa = fs.readFileSync("docs/ia-kanban.md", "utf8");
    assert.deepEqual([nomes.filter((n) => !usadas.has(n)), nomes.filter((n) => !mapa.includes(`\`${n}\``))], [[], []]);
});
