import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { apagarEvento, criarEvento, devolverEvento, mudarEvento, type DadosDoEvento } from "@/lib/actions/agenda";
import { deleteLeadTask } from "@/lib/actions/kanban";
import { apagarLista, apagarTarefa, criarTarefa, devolverTarefa, getTarefas, mudarTarefa, ordenarListas, salvarLista, salvarPasso, situarTarefa, tirarPasso, voltarPasso, type DadosDeTarefas } from "@/lib/actions/tarefas";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { somarDias } from "@/lib/quadro";
import { agrupar, prazoDoPasso } from "@/lib/tarefas";
import { mundo, TEL } from "../base";
import { agenda, sessao } from "./falsos";

/** Tarefas e o roteiro do passeio, contra o Google e o banco de mentira. */
const id = (grupo: string, n: number) => `${grupo}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), LISTA = (n: number) => id("7", n), PASSO = (n: number) => id("5", n);
const HOJE = diaEmSaoPaulo(new Date()), em = (n: number) => somarDias(HOJE, n);
const DADOS: DadosDoEvento = { tipo: "passeio", titulo: "Zoo Safari", dia: em(60), ate: em(60), sai: 450, volta: 960, alunos: 46, observacao: "", telefone: TEL(0), convidar: false };
type Linha = { id: string; telefone: string; text: string; done: boolean; prazo: string | null; quem: string[]; created_by: string; evento_id: string | null; passo_id: string | null; feita_em: string | null };
const linhas = async () => (await mundo.tabela("lead_tasks")) as unknown as Linha[];
const doPasseio = async (evento: string) => (await linhas()).filter((l) => l.evento_id === evento);
const certo = async <T extends { ok: boolean }>(r: Promise<T>) => { const x = await r; assert.ok(x.ok, JSON.stringify(x)); return x as Extract<T, { ok: true }>; };
const tela = async () => (await certo(getTarefas())) as DadosDeTarefas;

beforeEach(async () => { await mundo.zerar(); sessao.userId = "u1"; agenda.fora = false; agenda.eventos = []; });

test("o passeio entra na agenda e as tarefas nascem, cada uma no seu dia; sair leva junto o que ninguém fez", async () => {
    const { id: ev } = await certo(criarEvento(DADOS));
    const nasceram = await doPasseio(ev);
    assert.deepEqual(nasceram.map((l) => [l.text, l.prazo, String(l.telefone), l.created_by]), [["Contrato", 40], ["Forms", 30], ["Termo de agendamento", 21], ["E-mail para o parque", 14], ["Correios", 10], ["Vídeo de entrada", 2]].map(([t, n]) => [t, prazoDoPasso(em(60), n as number, HOJE), TEL(0), "roteiro"]));
    await certo(situarTarefa(nasceram[0].id, "escola", "feito"));
    // Mudou de dia: os prazos vão junto. Mudou só o horário: nada.
    await certo(mudarEvento(ev, { dia: em(74), ate: em(74) }));
    assert.deepEqual((await doPasseio(ev)).map((l) => l.prazo), [prazoDoPasso(em(60), 40, HOJE), ...[30, 21, 14, 10, 2].map((n) => prazoDoPasso(em(74), n, HOJE))]);
    // Trocou de escola: a antiga fica só com o que já tinha feito.
    await certo(mudarEvento(ev, { telefone: TEL(2) }));
    assert.deepEqual([(await doPasseio(ev)).length, new Set((await doPasseio(ev)).map((l) => String(l.telefone)))], [6, new Set([TEL(2)])]);
    assert.deepEqual((await linhas()).filter((l) => String(l.telefone) === TEL(0)).map((l) => [l.text, l.done, l.evento_id]), [["Contrato", true, null]]);
    await certo(apagarEvento(ev));
    assert.equal((await linhas()).length, 1);
    await certo(devolverEvento(ev, { ...DADOS, telefone: TEL(2) }));
    assert.equal((await doPasseio(ev)).length, 6);
    // Compromisso e passeio sem escola não têm roteiro.
    await certo(criarEvento({ ...DADOS, tipo: "compromisso" })); await certo(criarEvento({ ...DADOS, telefone: null }));
    assert.equal((await linhas()).length, 7);
});
test("falha no roteiro não derruba a agenda, e a tela completa ao abrir", async () => {
    await mundo.regras({ quebrar: ["roteiro_passos"] });
    const { id: ev } = await certo(criarEvento(DADOS));
    assert.equal((await linhas()).length, 0);
    await mundo.regras({ quebrar: [] });
    const t = await tela();
    assert.equal(t.tarefas.filter((x) => x.eventoId === ev).length, 6);
    assert.equal((await tela()).tarefas.length, t.tarefas.length);
});
test("passeio marcado direto no Google ganha o roteiro; apagado lá, some; Google fora do ar não apaga nada", async () => {
    const noGoogle = { id: "g1", summary: "Zoo, Colégio Exemplo 0", start: { date: em(30) }, end: { date: em(31) }, extendedProperties: { private: { destino: "Zoo", leadId: TEL(0) } } };
    agenda.eventos = [noGoogle, { ...noGoogle, id: "foi", start: { date: em(-3) }, end: { date: em(-2) } }];
    const t = await tela();
    assert.deepEqual([t.passeios!.map((p) => [p.eventoId, p.escola.nome, p.titulo]), t.tarefas.filter((x) => x.origem === "escola").length], [[["g1", "Colégio Exemplo 0", "Zoo"]], 6]);
    agenda.fora = true;
    const f = await tela();
    assert.deepEqual([f.passeios, f.tarefas.filter((x) => x.eventoId === "g1").length], [null, 6]);
    agenda.fora = false;
    agenda.eventos = [];
    assert.equal((await tela()).tarefas.filter((x) => x.origem === "escola").length, 0);
});
test("grupo de WhatsApp ligado a um passeio não derruba as tarefas dos outros", async () => {
    const doGrupo = (await mundo.tabela("Clientes _WhatsApp")).find((l) => String(l.telefone).endsWith("-group"))!;
    agenda.eventos = [["g1", String(doGrupo.telefone)], ["g2", TEL(0)]].map(([i, tel]) => ({ id: i, summary: "Zoo", start: { date: em(30) }, end: { date: em(31) }, extendedProperties: { private: { destino: "Zoo", leadId: tel } } }));
    const t = await tela();
    assert.deepEqual([t.passeios!.map((p) => p.eventoId), t.tarefas.filter((x) => x.origem === "escola").length], [["g2"], 6]);
});
test("passo apagado num passeio não nasce de novo, nem pela ficha, e volta se a pessoa quiser", async () => {
    const { id: ev } = await certo(criarEvento(DADOS)), [a, b] = await doPasseio(ev);
    const { apagada } = await certo(apagarTarefa(a.id, "escola"));
    assert.ok((await deleteLeadTask(b.id)).success);
    await tela();
    assert.equal((await doPasseio(ev)).length, 4);
    await certo(devolverTarefa(apagada));
    await certo(voltarPasso(ev, PASSO(2)));
    await tela();
    assert.deepEqual([(await doPasseio(ev)).length, (await doPasseio(ev)).some((l) => l.id === a.id), (await mundo.tabela("roteiro_dispensas")).length], [6, true, 0]);
});
test("mudar o roteiro ajusta as abertas; tirar um passo leva as abertas dele", async () => {
    const { id: ev } = await certo(criarEvento(DADOS)), [contrato, forms] = await doPasseio(ev);
    await certo(situarTarefa(contrato.id, "escola", "feito"));
    await certo(salvarPasso(PASSO(2), { nome: "Formulário", diasAntes: 25, quem: [id("8", 1)] }));
    const f = (await doPasseio(ev)).find((l) => l.id === forms.id)!;
    assert.deepEqual([f.text, f.prazo, f.quem], ["Formulário", prazoDoPasso(em(60), 25, HOJE), [id("8", 1)]]);
    await certo(tirarPasso(PASSO(1), true)); await certo(tirarPasso(PASSO(2), true));
    assert.deepEqual((await doPasseio(ev)).map((l) => l.text).sort(), ["Contrato", "Correios", "E-mail para o parque", "Termo de agendamento", "Vídeo de entrada"]);
    assert.equal((await tela()).passos.length, 4);
    await certo(tirarPasso(PASSO(2), false));
    await certo(salvarPasso(null, { nome: "Lista de alunos", diasAntes: 7, quem: [] }));
    assert.deepEqual((await tela()).tarefas.filter((t) => t.eventoId === ev).map((t) => t.texto).sort(), ["Contrato", "Correios", "E-mail para o parque", "Formulário", "Lista de alunos", "Termo de agendamento", "Vídeo de entrada"]);
    assert.ok(!(await salvarPasso(PASSO(3), { nome: " ", diasAntes: 3, quem: [] })).ok);
});
test("tarefa de escola e da equipe: criar, mudar, situar, apagar e desfazer", async () => {
    const G = id("8", 1);
    for (const telefone of [TEL(0), null]) {
        const { tarefa: t } = await certo(criarTarefa({ texto: "  Ligar ", prazo: em(1), quem: [G], telefone })), origem = t.origem;
        assert.deepEqual([t.texto, t.prazo, t.quem, t.situacao, t.escola?.leadId ?? null, origem], ["Ligar", em(1), [G], "fazer", telefone ? LEAD(0) : null, telefone ? "escola" : "equipe"]);
        await certo(mudarTarefa(t.id, origem, { texto: "Ligar cedo", prazo: null, quem: [], observacao: "Falar com a Bia" }));
        await certo(situarTarefa(t.id, origem, "fazendo"));
        let agora = (await tela()).tarefas.find((x) => x.id === t.id)!;
        assert.deepEqual([agora.texto, agora.prazo, agora.quem, agora.observacao, agora.situacao, agora.feitaEm], ["Ligar cedo", null, [], "Falar com a Bia", "fazendo", null]);
        await certo(situarTarefa(t.id, origem, "feito"));
        agora = (await tela()).tarefas.find((x) => x.id === t.id)!;
        assert.ok(agora.situacao === "feito" && agora.feitaEm);
        const { apagada } = await certo(apagarTarefa(t.id, origem));
        assert.ok(!(await tela()).tarefas.some((x) => x.id === t.id));
        await certo(devolverTarefa(apagada));
        assert.deepEqual((await tela()).tarefas.find((x) => x.id === t.id), agora);
        for (const r of [mudarTarefa(LEAD(99), origem, { texto: "x" }), situarTarefa(LEAD(99), origem, "feito"), apagarTarefa(LEAD(99), origem), mudarTarefa(t.id, origem, { texto: " " }), mudarTarefa(t.id, origem, { prazo: "amanhã" })]) assert.equal((await r).ok, false);
    }
    assert.equal((await criarTarefa({ texto: "", prazo: null, quem: [], telefone: null })).ok, false);
});
test("quem saiu do funil não traz tarefa para a tela", async () => {
    await mundo.inserir("lead_tasks", { telefone: TEL(0), text: "x" });
    await mundo.inserir("lead_tasks", { telefone: "5511999999999", text: "de ninguém" });
    assert.equal((await tela()).tarefas.filter((t) => t.origem === "escola").length, 1);
    await mundo.mudar("Clientes _WhatsApp", LEAD(0), { fora_do_funil_em: new Date().toISOString() });
    assert.equal((await tela()).tarefas.filter((t) => t.origem === "escola").length, 0);
});
test("colunas: criar, renomear, ordenar, e apagar sem perder tarefa", async () => {
    const { id: nova } = await certo(salvarLista(null, "Ideias", "fazer"));
    await certo(salvarLista(nova, "Para pensar", "fazer"));
    const { tarefa } = await certo(criarTarefa({ texto: "Uma ideia", prazo: null, quem: [], telefone: null, listaId: nova }));
    assert.equal(tarefa.listaId, nova);
    await certo(ordenarListas([nova, LISTA(1), LISTA(2), LISTA(3)]));
    assert.deepEqual((await tela()).listas.map((l) => l.nome), ["Para pensar", "A fazer", "Fazendo", "Feito"]);
    // Soltou na coluna certa, e não só na situação.
    assert.equal((await certo(situarTarefa(tarefa.id, "equipe", "fazer", LISTA(1)))).listaId, LISTA(1));
    assert.equal((await certo(situarTarefa(tarefa.id, "equipe", "fazer", nova))).listaId, nova);
    assert.equal((await apagarLista(nova, nova)).ok, false);
    await certo(apagarLista(nova, LISTA(1)));
    assert.equal((await tela()).tarefas.find((t) => t.id === tarefa.id)!.listaId, LISTA(1));
    // Quadro sem nenhuma coluna ganha as três ao criar a primeira tarefa.
    for (const n of [1, 2]) await certo(apagarLista(LISTA(n), LISTA(3)));
    const { tarefa: t2 } = await certo(criarTarefa({ texto: "De novo", prazo: null, quem: [], telefone: null }));
    assert.equal(t2.situacao, "fazer");
    await certo(situarTarefa(t2.id, "equipe", "fazendo"));
    assert.deepEqual((await tela()).listas.map((l) => l.situacao), ["feito", "fazer", "fazendo"]);
});
test("sem a migration a tela abre e o básico funciona", async () => {
    await mundo.regras({ sumir: ["roteiro_passos", "roteiro_dispensas", "evento_id", "passo_id", "evento_dia", "fazendo", "quem", "feita_em"] });
    const { id: ev } = await certo(criarEvento(DADOS));
    assert.ok(ev);
    const { tarefa } = await certo(criarTarefa({ texto: "Ligar", prazo: null, quem: [], telefone: TEL(0) }));
    await certo(situarTarefa(tarefa.id, "escola", "feito"));
    const t = await tela();
    assert.deepEqual([t.completo, t.passos, t.tarefas.find((x) => x.id === tarefa.id)?.situacao], [false, [], "feito"]);
});
test("as do mesmo passeio vêm na ordem do roteiro, seja qual for a do banco", async () => {
    agenda.eventos = [{ id: "g1", summary: "Zoo", start: { date: em(5) }, end: { date: em(6) }, extendedProperties: { private: { destino: "Zoo", leadId: TEL(0) } } }];
    for (const n of [5, 2, 6, 1, 4, 3]) await mundo.inserir("lead_tasks", { telefone: TEL(0), text: `p${n}`, prazo: HOJE, created_by: "roteiro", passo_id: PASSO(n), evento_id: "g1", evento_dia: em(5), created_at: "2027-01-01T10:00:00Z" });
    assert.deepEqual(agrupar((await tela()).tarefas, HOJE)[0].tarefas.map((t) => t.texto), ["p1", "p2", "p3", "p4", "p5", "p6"]);
});
test("banco fora do ar vira erro, nunca lista vazia", async () => {
    await mundo.regras({ quebrar: ["lead_tasks"] });
    const r = await getTarefas();
    assert.ok(!r.ok && /carregar as tarefas/.test(r.error));
});
