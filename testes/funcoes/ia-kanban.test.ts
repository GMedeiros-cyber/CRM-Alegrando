import assert from "node:assert/strict";
import fs from "node:fs";
import { beforeEach, test } from "node:test";
import { LEITURAS_DO_CONHECIMENTO, MUDANCAS_DO_CONHECIMENTO } from "@/lib/ia/conhecimento";
import { confirmar, desfazer, FERRAMENTAS, novoPedido, paraOModelo, recusarAcoes, ultimasAcoes, usar } from "@/lib/ia/executar";
import { citaPasseio } from "@/lib/ia/passeio-do-lead";
import { mundo, TEL } from "../base";
import { ciclo, decide, ler, pedir, recusa, usadas } from "./ajuda";
import { agenda, sessao } from "./falsos";

/**
 * Cada função do assistente contra o banco de mentira, pelas actions de
 * verdade. Mudança passa sempre pelos quatro tempos: pedir (nada muda),
 * confirmar (muda), conferir no banco e desfazer (volta).
 */

const id = (grupo: string, n: number) => `${grupo}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), ETAPA = (n: number) => id("b", n), TAG = (n: number) => id("a", n), EU = id("8", 1), CONTRATO = id("9", 1);
const LEADS = "Clientes _WhatsApp";

beforeEach(async () => { await mundo.zerar(); sessao.userId = "u1"; agenda.fora = false; agenda.eventos = []; });

const linha = async (tabela: string, i: string) => (await mundo.tabela(tabela)).find((l) => l.id === i);
const lead = async (n: number) => (await linha(LEADS, LEAD(n)))!;
// ------------------------------------------------------------------- ler
test("resumo e quadro contam a mesma coisa", async () => {
    const r = await ler<{ etapas: { id: string; nome: string; leads: number; esperando_resposta: number }[] }>("ver_resumo");
    assert.equal(r.etapas.length, 3);
    for (const e of r.etapas) {
        assert.equal((await ler<{ total: number }>("ver_quadro", { etapa_id: e.id })).total, e.leads);
        assert.equal((await ler<{ total: number }>("ver_quadro", { etapa_id: e.id, situacao: "espera" })).total, e.esperando_resposta);
    }
});
test("números do Dashboard vão prontos: comparação, percentual e horário", async () => {
    type N = { contatos_novos: { total: number; por_mes: string[]; comparacao: string }; primeira_resposta: { conversas: number; respondidas_em_ate_1_hora: string; ficaram_sem_resposta: number } | string; horario_com_mais_mensagens: string | null; contatos_no_crm: number };
    const n = await ler<N>("ver_numeros", { meses: 12 });
    assert.equal(n.contatos_novos.total, 120);
    assert.equal(n.contatos_no_crm, 120);
    assert.match(n.contatos_novos.comparacao, /quando o CRM começou|O melhor mês/);
    assert.ok(typeof n.primeira_resposta === "object" && /^\d+ \(\d+%\)$/.test(n.primeira_resposta.respondidas_em_ate_1_hora));
    // Sem a função no banco ele diz o que falta, e os contatos continuam.
    await mundo.regras({ sumir: ["dashboard_numeros"] });
    const basico = await ler<N>("ver_numeros");
    assert.equal(basico.contatos_novos.total, 120);
    assert.match(String(basico.primeira_resposta), /atualização/);
    await mundo.regras({ sumir: [], quebrar: ["dashboard_numeros"] });
    await recusa("ver_numeros", {}, /números/);
    await mundo.regras({ quebrar: [] });
    await recusa("ver_numeros", { meses: 5 }, /./);
});
test("quadro filtra por busca, tag e atendente, e corta no limite", async () => {
    type Q = { total: number; mostrando: number; leads: { id: string; nome: string; tags: string[]; atendente_id: string | null }[] };
    assert.deepEqual((await ler<Q>("ver_quadro", { busca: "exemplo 10" })).leads.map((l) => l.nome).sort(), ["Colégio Exemplo 10", ...Array.from({ length: 10 }, (_, i) => `Colégio Exemplo ${100 + i}`)].sort());
    const infantil = await ler<Q>("ver_quadro", { tag: "infantil", limite: 5 });
    assert.equal(infantil.leads.length, 5);
    assert.ok(infantil.total > 5 && infantil.leads.every((l) => l.tags.includes("INFANTIL")));
    await mundo.mudar(LEADS, LEAD(0), { atendente_id: EU });
    assert.deepEqual((await ler<Q>("ver_quadro", { atendente_id: EU })).leads.map((l) => l.id), [LEAD(0)]);
    // Transportador e grupo ficam fora, como na tela.
    await mundo.mudar("labels", TAG(2), { name: "TRANSPORTADOR ESCOLAR" });
    assert.ok(!(await ler<Q>("ver_quadro", { limite: 200 })).leads.some((l) => l.id === LEAD(4) || l.id === LEAD(7)));
});
test("tempo de espera e dinheiro vão prontos: o modelo de verdade errou os dois ao deduzir", async () => {
    type Q = { leads: { id: string; cliente_espera_resposta_ha: string | null; passeio: { valor: string | null } | null }[] };
    await mundo.inserir("messages", { telefone: TEL(2), sender_type: "cliente", content: "Oi", created_at: new Date(Date.now() - 70_000).toISOString() });
    const l = (await ler<Q>("ver_quadro", { limite: 200 })).leads;
    assert.equal(l.find((x) => x.id === LEAD(2))!.cliente_espera_resposta_ha, "1 minuto");
    assert.equal(l.find((x) => x.id === LEAD(3))!.cliente_espera_resposta_ha, null);
    assert.equal(l.find((x) => x.id === LEAD(9))!.passeio!.valor, "R$ 9.676");
    const r = await ler<{ valor_total_do_quadro: string }>("ver_resumo");
    assert.equal(r.valor_total_do_quadro, "R$ 9.676");
});
test("ficha vem inteira, sem CPF nem CNPJ", async () => {
    await mundo.mudar(LEADS, LEAD(9), { cnpj: "12.345.678/0001-90", diretora_cpf: "111.222.333-44", diretora_nome: "Rosa" });
    const f = await ler<{ diretora: { nome: string }; documentos_preenchidos: Record<string, boolean>; contratos: { destino: string; link_do_word: string }[]; tags: unknown[] }>("ver_lead", { lead_id: LEAD(9) });
    assert.equal(f.diretora.nome, "Rosa");
    assert.deepEqual(f.documentos_preenchidos, { cpf: false, cnpj: true, cpf_da_diretora: true, cpf_da_coordenadora: false });
    assert.equal(f.contratos[0].destino, "Parque Vale Verde");
    assert.equal(f.contratos[0].link_do_word, `/api/contratos/${CONTRATO}/docx`);
    assert.ok(!/12\.345|111\.222/.test(JSON.stringify(f)), "documento saiu para o modelo");
});
test("conversa vem em ordem, sem link de arquivo, e continua para trás", async () => {
    type C = { tem_mais_antigas: boolean; mensagens: { em: string; texto: string }[] };
    const rica = await ler<C>("ver_conversa", { lead_id: LEAD(9) });
    assert.ok(!/\/midia\//.test(JSON.stringify(rica)));
    assert.equal(rica.mensagens.at(-1)!.texto, "mensagem apagada");
    const a = await ler<C>("ver_conversa", { lead_id: LEAD(8), quantas: 20 });
    assert.equal(a.mensagens.length, 20);
    assert.ok(a.tem_mais_antigas && a.mensagens[0].em < a.mensagens[19].em);
    const b = await ler<C>("ver_conversa", { lead_id: LEAD(8), quantas: 20, antes_de: a.mensagens[0].em });
    assert.ok(b.mensagens.at(-1)!.em < a.mensagens[0].em);
});
test("encerrados, tags, equipe e agenda", async () => {
    await mundo.mudar(LEADS, LEAD(0), { fora_do_funil_em: new Date().toISOString(), fora_do_funil_motivo: "preco", kanban_column_id: null });
    assert.equal((await ler<{ total: number }>("ver_encerrados", { motivo: "preco" })).total, 1);
    assert.equal((await ler<{ total: number }>("ver_encerrados", { motivo: "sumiu" })).total, 0);
    assert.equal((await ler<{ tags: unknown[] }>("ver_tags")).tags.length, 7);
    assert.equal((await ler<{ pessoas: { name: string }[] }>("ver_equipe")).pessoas[0].name, "Gabriel");
    agenda.eventos = [["ev1", "Colégio Exemplo 0"], ["ev2", "Outra"]].map(([i, nome]) => ({ id: i, summary: nome, start: { date: "2027-03-13" }, end: { date: "2027-03-14" }, extendedProperties: { private: { nomeEscola: nome } } }));
    assert.deepEqual((await ler<{ eventos: { id: string }[] }>("ver_agenda", { lead_id: LEAD(0) })).eventos.map((e) => e.id), ["ev1"]);
});
test("leitura que falha diz que falhou, em vez de dizer que não há nada", async () => {
    agenda.fora = true;
    await recusa("ver_agenda", {}, /agenda/);
    await mundo.regras({ quebrar: ["labels"] });
    await recusa("ver_tags", {}, /Não deu para ler as tags/);
    await mundo.regras({ quebrar: ["lead_tasks"] });
    await recusa("ver_lead", { lead_id: LEAD(0) }, /Não deu para ler as tarefas/);
});

test("rascunho volta para a tela e não envia nada", async () => {
    const r = await ler<{ rascunho: { telefone: string; texto: string } }>("rascunhar_resposta", { lead_id: LEAD(0), passeio: null, texto: "Oi!" });
    assert.deepEqual([r.rascunho.telefone, r.rascunho.texto], [TEL(0), "Oi!"]);
    assert.equal((await mundo.whatsapp()).length, 0);
});
test("rascunho não usa dado de um passeio que não é do cliente", async () => {
    type R = { rascunho: { aviso?: string } };
    const geo = "Neo Geo — Escolas Públicas", monitores = "Os monitores do parque recebem a turma.";
    const rascunho = (extra: Record<string, unknown>) => ({ lead_id: LEAD(0), passeio: geo, texto: monitores, ...extra });
    await recusa("rascunhar_resposta", rascunho({}), /Nem a ficha nem a conversa.*Neo Geo\./);
    // O que o modelo de verdade fez para passar: colou o nome no fim, ou disse que não usou o catálogo.
    await recusa("rascunhar_resposta", rascunho({ texto: `${monitores} Pelo catálogo do Neo Geo.` }), /sem o nome dele/, "Escrever uma resposta");
    await recusa("rascunhar_resposta", { lead_id: LEAD(0), texto: "Oi!" }, /./);
    // Oferecer a pedido da pessoa pode, com o nome, e ela é avisada.
    const oferta = rascunho({ texto: "No Neo Geo, os monitores recebem a turma." });
    for (const pedido of ["Ofereça um passeio para ela", "Fala do neo geo para ela", "Sugira um passeio para 4 anos\nGostei, escreve a mensagem"]) assert.match((await ler<R>("rascunhar_resposta", oferta, pedido)).rascunho.aviso!, /Neo Geo.*Confira/);
    await recusa("rascunhar_resposta", oferta, /sem o nome dele/, "Sugira uma resposta");
    await recusa("rascunhar_resposta", rascunho({}), /Escreva o nome no texto/, "Ofereça um passeio para ela");
    // Citado na conversa do jeito que as pessoas escrevem, ou no contrato: é o dele.
    await mundo.inserir("messages", { telefone: TEL(0), canal: "alegrando", sender_type: "cliente", content: "Queremos o NeoGeo em abril", created_at: new Date().toISOString() });
    assert.equal((await ler<R>("rascunhar_resposta", rascunho({}))).rascunho.aviso, undefined);
    await recusa("rascunhar_resposta", rascunho({ passeio: "Zoológico de São Paulo" }), /Zoológico de São Paulo/);
    await recusa("rascunhar_resposta", { lead_id: LEAD(0), passeio: null, texto: "Em Paranapiacaba tem monitor." }, /Paranapiacaba/);
    await mundo.inserir("contratos", { lead_id: LEAD(0), destino: "Zoologico SP", status: "rascunho" });
    assert.equal((await ler<R>("rascunhar_resposta", rascunho({ passeio: "Zoológico de São Paulo" }))).rascunho.aviso, undefined);
    // Sem conseguir ler a conversa, não afirma nada.
    await mundo.regras({ quebrar: ["messages"] });
    await recusa("rascunhar_resposta", rascunho({}), /Não deu para ler a conversa/);
});
test("nome comum não prova qual é o passeio", () => {
    assert.ok(!citaPasseio("Vamos a uma fazenda ou parque", "Fazenda do Café"));
    assert.ok(citaPasseio("quanto fica a fazenda do cafe?", "Fazenda do Café — Mini Fazendinha"));
    assert.ok(!citaPasseio("Pode ser", "Pet Zoo"));
});
test("o motivo acompanha a mudança até o registro", async () => {
    const a = await pedir("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(2), porque: "a direção aprovou" });
    assert.equal(a.porque, "a direção aprovou");
    await decide(a);
    const h = await ultimasAcoes();
    assert.ok(h.ok && h.acoes[0].porque === "a direção aprovou" && h.acoes[0].situacao === "feita");
});

// --------------------------------------------------------------- cartões
const daEtapa = (n: number) => async () => { const l = await lead(n); return { etapa: l.kanban_column_id, desde: l.etapa_desde ?? null, fora: l.fora_do_funil_em ?? null, motivo: l.fora_do_funil_motivo ?? null }; };
test("mover_lead", async () => {
    await ciclo("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(2) }, /^Novo contato → Negociação$/i, daEtapa(0), (f: { etapa: string }) => assert.equal(f.etapa, ETAPA(2)));
    await recusa("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(1) }, /já está em/);
    await recusa("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(9) }, /etapa não existe/);
    await recusa("mover_lead", { lead_id: LEAD(7), etapa_id: ETAPA(2) }, /Grupo/);
    await recusa("mover_lead", { lead_id: id("c", 999), etapa_id: ETAPA(2) }, /lead não existe/);
});
test("encerrar_lead e trazer de volta", async () => {
    await ciclo("encerrar_lead", { lead_id: LEAD(0), motivo: "sumiu" }, /parou de responder/, daEtapa(0), (f: { motivo: string; etapa: null }) => { assert.equal(f.motivo, "sumiu"); assert.equal(f.etapa, null); });
    await decide(await pedir("encerrar_lead", { lead_id: LEAD(0), motivo: "preco" }));
    await recusa("encerrar_lead", { lead_id: LEAD(0), motivo: "preco" }, /já saiu/);
    const volte = await pedir("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(1) });
    assert.match(volte.resumo, /Trazer de volta/);
    await decide(volte);
    assert.equal((await lead(0)).fora_do_funil_em, null);
});
test("definir_atendente", async () => {
    await ciclo("definir_atendente", { lead_id: LEAD(0), pessoa_id: EU }, /Gabriel/, async () => (await lead(0)).atendente_id ?? null, (f) => assert.equal(f, EU));
    await recusa("definir_atendente", { lead_id: LEAD(0), pessoa_id: id("8", 9) }, /não está na equipe/);
});

// --------------------------------------------------------------- tarefas
const tarefas = async () => (await mundo.tabela("lead_tasks")).map((t) => ({ telefone: String(t.telefone), text: t.text, done: t.done, prazo: t.prazo }));
test("criar, concluir, mudar o dia e apagar tarefa", async () => {
    await ciclo("criar_tarefa", { lead_id: LEAD(0), texto: "Ligar para a escola", prazo: "2027-02-10" }, /Ligar para a escola/, tarefas, (f: unknown[]) => assert.deepEqual(f, [{ telefone: TEL(0), text: "Ligar para a escola", done: false, prazo: "2027-02-10" }]));
    const t = await mundo.inserir("lead_tasks", { telefone: TEL(0), text: "Mandar proposta", created_by: "u1" });
    await ciclo("concluir_tarefa", { tarefa_id: t.id, feita: true }, /^Concluir: Mandar proposta$/, tarefas, (f: { done: boolean }[]) => assert.equal(f[0].done, true));
    await ciclo("mudar_prazo", { tarefa_id: t.id, prazo: "2027-02-11" }, /sem data → /, tarefas, (f: { prazo: string }[]) => assert.equal(f[0].prazo, "2027-02-11"));
    await ciclo("apagar_tarefa", { tarefa_id: t.id }, /Mandar proposta/, tarefas, (f: unknown[]) => assert.equal(f.length, 0));
    await recusa("criar_tarefa", { lead_id: LEAD(0), texto: "x", prazo: "2027-02-31" }, /dia não existe/);
    await recusa("concluir_tarefa", { tarefa_id: id("7", 77), feita: true }, /tarefa não existe/);
});

// ---------------------------------------------------------------- etapas
const quadro = async () => (await mundo.tabela("kanban_columns")).map((e) => ({ id: e.id, nome: e.name, posicao: e.position, fase: e.fase ?? null, dias: e.dias_limite ?? 14 })).sort((a, b) => Number(a.posicao) - Number(b.posicao));
test("criar, editar e reordenar etapa", async () => {
    const nomes = async () => (await quadro()).map((e) => e.nome);
    await ciclo("criar_etapa", { nome: "Visita marcada", fase: "organizar", dias_limite: 5, depois_de: ETAPA(1) }, /depois de Novo contato/i, nomes, (f: string[]) => assert.deepEqual(f, ["NOVO CONTATO", "Visita marcada", "NEGOCIAÇÃO", "EXCURSÃO CONFIRMADA"]));
    await ciclo("editar_etapa", { etapa_id: ETAPA(2), nome: "PROPOSTA", dias_limite: 3 }, /nome → PROPOSTA; limite → 3 dias/, async () => (await quadro()).map(({ nome, dias }) => [nome, dias]), (f: unknown[]) => assert.deepEqual(f[1], ["PROPOSTA", 3]));
    await ciclo("reordenar_etapas", { etapas: [ETAPA(3), ETAPA(1), ETAPA(2)] }, /Excursão confirmada, Novo contato, Negociação/i, nomes, (f: string[]) => assert.equal(f[0], "EXCURSÃO CONFIRMADA"));
    await recusa("reordenar_etapas", { etapas: [ETAPA(3), ETAPA(1)] }, /todas as etapas/);
});
test("apagar_etapa leva os leads e não promete desfazer", async () => {
    const la = (await mundo.tabela(LEADS)).filter((l) => l.kanban_column_id === ETAPA(2)).length;
    const a = await pedir("apagar_etapa", { etapa_id: ETAPA(2), destino_id: ETAPA(1) });
    assert.ok(a.cuidado && a.resumo.includes(`${la} leads`) && /desfazer/.test(a.aviso!));
    await decide(a);
    assert.ok(!(await mundo.tabela(LEADS)).some((l) => l.kanban_column_id === ETAPA(2) || !l.kanban_column_id));
    assert.equal((await desfazer(a.id)).ok, false);
    await recusa("apagar_etapa", { etapa_id: ETAPA(1), destino_id: ETAPA(1) }, /outra etapa/);
});

// ----------------------------------------------------------------- ficha
test("editar_ficha muda só o que foi pedido e avisa o que troca", async () => {
    await mundo.mudar(LEADS, LEAD(0), { cnpj: "12.345.678/0001-90" });
    const foto = async () => { const l = await lead(0); return [l.email, l.diretora_nome ?? null, l.cnpj, l.nome]; };
    const a = await ciclo("editar_ficha", { lead_id: LEAD(0), campos: { email: "nova@escola.com", diretoraNome: "Rosa", cnpj: "99.999.999/0001-99" } }, /E-mail: nova@escola.com; CNPJ: .*; Diretora: Rosa|E-mail: nova@escola.com; .*Diretora: Rosa/, foto, (f: unknown[]) => assert.deepEqual(f, ["nova@escola.com", "Rosa", "99.999.999/0001-99", "Colégio Exemplo 0"]));
    assert.match(a.aviso!, /contato0@exemplo.com/);
    assert.ok(!a.aviso!.includes("12.345"), "CNPJ antigo foi para o modelo");
    await recusa("editar_ficha", { lead_id: LEAD(0), campos: {} }, /Diga o que mudar/);
    await recusa("editar_ficha", { lead_id: LEAD(0), campos: { kanbanColumnId: ETAPA(2) } }, /campos/);
});
test("configurar_followup e ligar_jade", async () => {
    const f1 = async () => { const l = await lead(0); return [l.followup_ativo, l.followup_dias, l.followup_hora]; };
    const a = await ciclo("configurar_followup", { lead_id: LEAD(0), ativo: true, dias: 30, hora: "10:30" }, /30 dias depois do passeio, às 10:30/, f1, (f) => assert.deepEqual(f, [true, 30, "10:30"]));
    assert.ok(a.cuidado && /Sem data/.test(a.aviso!));
    const j = await ciclo("ligar_jade", { lead_id: LEAD(0), ligada: true }, /Ligar a Jade/, async () => (await lead(0)).ia_ativa, (f) => assert.equal(f, true));
    assert.ok(j.cuidado);
});

// ------------------------------------------------------------------ tags
test("marcar, desmarcar, criar, editar e apagar tag", async () => {
    const doLead = async () => (await mundo.tabela("lead_labels")).filter((x) => x.lead_id === LEAD(0)).map((x) => x.label_id).sort();
    await ciclo("marcar_tag", { lead_id: LEAD(0), tag_id: TAG(6) }, /Pôr a tag ZOO/, doLead, (f: string[]) => assert.ok(f.includes(TAG(6))));
    await ciclo("desmarcar_tag", { lead_id: LEAD(0), tag_id: TAG(1) }, /Tirar a tag ESCOLA PARTICULAR/, doLead, (f: string[]) => assert.equal(f.length, 0));
    await recusa("desmarcar_tag", { lead_id: LEAD(0), tag_id: TAG(6) }, /não tem a tag/);
    const todas = async () => (await mundo.tabela("labels")).map((t) => [t.name, t.color]);
    await ciclo("criar_tag", { nome: "MUSEU", cor: "#ABCDEF" }, /MUSEU/, todas, (f: string[][]) => assert.deepEqual(f.at(-1), ["MUSEU", "#abcdef"]));
    await ciclo("editar_tag", { tag_id: TAG(6), nome: "ZOOLÓGICO" }, /ZOOLÓGICO/, todas, (f: string[][]) => assert.ok(f.some(([n]) => n === "ZOOLÓGICO")));
    const a = await pedir("apagar_tag", { tag_id: TAG(1) });
    assert.match(a.resumo, /Apagar a tag de \d+ leads/);
    await decide(a);
    assert.ok(!(await todas()).some(([n]) => n === "ESCOLA PARTICULAR"));
});

// ------------------------------------------------- contratos, passeios, agenda
test("criar, editar e apagar contrato", async () => {
    const todos = async () => (await mundo.tabela("contratos")).map((c) => [c.lead_id, c.destino ?? null, c.qtd_alunos ?? null, Number(c.valor_total ?? 0), c.status]);
    await ciclo("criar_contrato", { lead_id: LEAD(0), campos: { destino: "Zoológico", qtdAlunos: 40, valorTotal: 4720, dataPasseio: "2027-04-02" } }, /Destino Zoológico; Alunos 40/, todos, (f: unknown[]) => assert.deepEqual(f[1], [LEAD(0), "Zoológico", 40, 4720, "rascunho"]));
    await ciclo("editar_contrato", { contrato_id: CONTRATO, campos: { qtdAlunos: 90, status: "enviado" } }, /Alunos: 82 → 90; Situação: rascunho → enviado/, todos, (f: unknown[][]) => assert.equal(f[0][2], 90));
    await mundo.mudar("contratos", CONTRATO, { status: "assinado" });
    const a = await pedir("apagar_contrato", { contrato_id: CONTRATO });
    assert.match(a.aviso!, /assinado/);
    await decide(a);
    assert.equal((await todos()).length, 0);
});
test("adicionar e apagar passeio, com o último passeio junto", async () => {
    const foto = async () => [(await lead(0)).ultimo_passeio, (await mundo.tabela("passeios_historico")).map((p) => [String(p.telefone), p.destino, p.data_passeio])];
    await ciclo("adicionar_passeio", { lead_id: LEAD(0), destino: "Aquário", data: "2026-11-20" }, /Aquário, 20\/11\/2026/, foto, (f: unknown[]) => assert.equal(f[0], "2026-11-20"));
    await decide(await pedir("adicionar_passeio", { lead_id: LEAD(0), destino: "Aquário", data: "2026-11-20" }));
    const p = (await mundo.tabela("passeios_historico"))[0];
    await ciclo("apagar_passeio", { lead_id: LEAD(0), passeio_id: p.id }, /Aquário/, foto, (f: unknown[]) => assert.deepEqual(f, [null, []]));
    await recusa("apagar_passeio", { lead_id: LEAD(1), passeio_id: (await mundo.tabela("passeios_historico"))[0].id }, /não está no histórico/);
});
test("apagar_agendamento", async () => {
    agenda.eventos = [{ id: "ev1", summary: "Colégio Exemplo 0", start: { date: "2027-03-13" }, end: { date: "2027-03-14" }, extendedProperties: { private: {} } }];
    const a = await pedir("apagar_agendamento", { evento_id: "ev1" });
    assert.ok(a.cuidado && a.resumo.includes("13/03/2027"));
    assert.equal(agenda.eventos.length, 1);
    await decide(a);
    assert.equal(agenda.eventos.length, 0);
});

// ------------------------------------------------------- sai para o cliente
test("follow-up e pós-passeio mostram o texto e só saem no clique", async () => {
    await recusa("enviar_followup", { lead_id: LEAD(0) }, /sem data de último passeio/);
    await mundo.mudar(LEADS, LEAD(0), { ultimo_passeio: "2026-10-01" });
    const f = await pedir("enviar_followup", { lead_id: LEAD(0) });
    assert.ok(f.cuidado && f.resumo.includes("Olá Colégio Exemplo 0!") && /WhatsApp do cliente/.test(f.aviso!));
    assert.equal((await mundo.whatsapp()).length, 0);
    await decide(f);
    const p = await pedir("enviar_pos_passeio", { lead_id: LEAD(0), link: "https://fotos.exemplo.com/a" });
    assert.ok(p.resumo.includes("https://fotos.exemplo.com/a"));
    await decide(p);
    const saiu = await mundo.whatsapp("send-text");
    assert.deepEqual(saiu.map((s) => s.corpo.phone), [TEL(0), TEL(0)]);
    // O que a pessoa leu é o que o cliente recebeu.
    assert.ok(f.resumo.endsWith(String(saiu[0].corpo.message)) && p.resumo.endsWith(String(saiu[1].corpo.message)));
    assert.equal((await desfazer(f.id)).ok, false);
    await recusa("enviar_pos_passeio", { lead_id: LEAD(0), link: "http://x.com" }, /https/);
});
test("texto de Modelos mudou depois do pedido: não envia o que a pessoa não leu", async () => {
    await mundo.mudar(LEADS, LEAD(0), { ultimo_passeio: "2026-10-01" });
    const f = await pedir("enviar_followup", { lead_id: LEAD(0) });
    await mundo.inserir("crm_settings", { chave: "followup_mensagem", valor: "Outro texto" });
    const r = await confirmar([f.id]);
    assert.ok(Array.isArray(r) && !r[0].ok && /mudou depois do pedido/.test(r[0].error));
    assert.equal((await mundo.whatsapp()).length, 0);
});

// ------------------------------------------------------------------ regras
test("várias de uma vez; as que pedem cuidado, só uma por vez", async () => {
    const p = await Promise.all([0, 3, 6].map((n) => pedir("mover_lead", { lead_id: LEAD(n), etapa_id: ETAPA(2) })));
    const j = await pedir("ligar_jade", { lead_id: LEAD(0), ligada: true });
    assert.deepEqual(await confirmar([p[0].id, j.id]), { ok: false, error: "Envio ao cliente e exclusão são confirmados um por vez." });
    assert.equal((await lead(0)).kanban_column_id, ETAPA(1));
    const r = await confirmar(p.map((a) => a.id));
    assert.ok(Array.isArray(r) && r.every((x) => x.ok));
    for (const n of [0, 3, 6]) assert.equal((await lead(n)).kanban_column_id, ETAPA(2));
});
test("dois cliques rodam uma vez só", async () => {
    const a = await pedir("criar_tarefa", { lead_id: LEAD(0), texto: "Uma vez", prazo: null });
    const r = (await Promise.all([confirmar([a.id]), confirmar([a.id])])).flat() as { ok: boolean }[];
    assert.deepEqual(r.map((x) => x.ok).sort(), [false, true]);
    assert.equal((await tarefas()).length, 1);
});
test("se outra pessoa mexeu no meio, nem executa nem desfaz por cima", async () => {
    const a = await pedir("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(2) });
    await mundo.mudar(LEADS, LEAD(0), { kanban_column_id: ETAPA(3) });
    const r = await confirmar([a.id]);
    assert.ok(Array.isArray(r) && !r[0].ok && /mudou depois do pedido/.test(r[0].error));
    assert.equal((await lead(0)).kanban_column_id, ETAPA(3));
    const b = await pedir("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(2) });
    await decide(b);
    await mundo.mudar(LEADS, LEAD(0), { kanban_column_id: ETAPA(1) });
    const d = await desfazer(b.id);
    assert.ok(!d.ok && /mudou depois disso/.test(d.error));
    assert.equal((await lead(0)).kanban_column_id, ETAPA(1));
});
test("só quem pediu decide; recusada e vencida não rodam", async () => {
    const a = await pedir("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(2) });
    sessao.userId = "outra";
    const r = await confirmar([a.id]);
    assert.ok(Array.isArray(r) && !r[0].ok);
    await recusarAcoes([a.id]);
    sessao.userId = "u1";
    assert.equal((await linha("ia_acoes", a.id))!.situacao, "pendente");
    await recusarAcoes([a.id]);
    assert.ok(!((await confirmar([a.id])) as { ok: boolean }[])[0].ok);
    const b = await pedir("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(2) });
    await mundo.mudar("ia_acoes", b.id, { created_at: new Date(Date.now() - 2 * 3_600_000).toISOString() });
    const v = (await confirmar([b.id])) as { ok: boolean; error: string }[];
    assert.match(v[0].error, /mais de uma hora/);
    assert.equal((await lead(0)).kanban_column_id, ETAPA(1));
    sessao.userId = null;
    await assert.rejects(usar("ver_resumo", {}, novoPedido()), /Não autenticado/);
    await assert.rejects(confirmar([b.id]), /Não autenticado/);
});
test("banco recusou: fica registrado, com motivo, e nada finge que deu certo", async () => {
    const a = await pedir("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(2) });
    await mundo.regras({ quebrar: ["PATCH Clientes"] });
    const r = (await confirmar([a.id])) as { ok: boolean; error: string }[];
    assert.match(r[0].error, /não foi salva/);
    const h = await ultimasAcoes();
    assert.ok(h.ok && h.acoes[0].situacao === "falhou" && /não foi salva/.test(h.acoes[0].erro!));
    // Sem a tabela de pedidos não há como confirmar: melhor não propor.
    await mundo.regras({ quebrar: ["ia_acoes"] });
    await recusa("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(2) }, /não foi guardado/);
});
test("função inventada, campo a mais e id torto são recusados", async () => {
    assert.deepEqual(await usar("apagar_banco", {}, novoPedido()), { ok: false, error: "Esta função não existe." });
    await recusa("mover_lead", { lead_id: LEAD(0), etapa_id: ETAPA(2), etapaDesde: null }, /etapaDesde/);
    await recusa("mover_lead", { lead_id: "1; drop table", etapa_id: ETAPA(2) }, /lead_id/);
});
test("excluir contato e apagar conversa não existem para o assistente", () => {
    for (const nome of FERRAMENTAS.keys()) assert.ok(!/cliente|contato|conversa$/.test(nome) || nome === "ver_conversa", nome);
});
test("todas as funções têm teste, estão no mapa e no formato que o modelo recebe", () => {
    const mapa = fs.readFileSync("docs/ia-kanban.md", "utf8");
    assert.deepEqual([...FERRAMENTAS.keys()].filter((n) => !mapa.includes(`\`${n}\``)), [], "falta no docs/ia-kanban.md");
    const outras = new Set([...LEITURAS_DO_CONHECIMENTO, ...MUDANCAS_DO_CONHECIMENTO].map((f) => f.nome)); // têm o teste delas
    assert.deepEqual([...FERRAMENTAS.keys()].filter((n) => !usadas.has(n) && !outras.has(n)), []);
    for (const f of paraOModelo()) {
        assert.match(f.nome, /^[a-z_]{3,40}$/);
        assert.equal((f.parametros as { type: string }).type, "object");
        assert.ok(f.descricao.length > 15);
    }
});
