import assert from "node:assert/strict";
import { test } from "node:test";
import { agrupar, ehOPasso, entender, montarGrade, ordemNaColuna, planejarRoteiro, prazoDoPasso, quando, type LinhaDoRoteiro, type Passeio, type Passo, type Tarefa } from "./tarefas";

const HOJE = "2027-04-12"; // segunda
const pessoas = [{ id: "a", nome: "Ana Paula" }, { id: "b", nome: "Bia" }, { id: "s", nome: "Silvana Souza" }].map((p) => ({ ...p, foto: null }));
const escola = (id: string, nome: string, telefone = id) => ({ leadId: id, telefone, nome });
const escolas = [escola("h", "Colégio Horizonte"), escola("p", "Colégio Ponte Nova"), escola("m", "Escola Mundo Azul"), escola("r1", "Escola Raio de Luz"), escola("r2", "Colégio Raio de Sol")];
const le = (f: string, ignorar?: Set<"dia" | "quem" | "escola">) => { const r = entender(f, { hoje: HOJE, pessoas, escolas, ignorar }); return [r.texto, r.dia, r.quem, r.escola?.leadId ?? null]; };

test("lê o dia, a pessoa e a escola do jeito que a equipe escreve", () => {
    assert.deepEqual(le("Ligar para o Horizonte amanhã, Ana"), ["Ligar para o Horizonte", "2027-04-13", "a", "h"]);
    assert.deepEqual(le("mandar o termo para o ponte nova quinta"), ["Mandar o termo para o ponte nova", "2027-04-15", null, "p"]);
    assert.deepEqual(le("SILVANA - PREPARAR MENSAGEM AUTOMÁTICA"), ["PREPARAR MENSAGEM AUTOMÁTICA", null, "s", null]);
    assert.deepEqual(le("Comprar copos dia 20 @bia"), ["Comprar copos", "2027-04-20", "b", null]);
    assert.deepEqual(le("Conferir ônibus 05/05, para a Ana Paula"), ["Conferir ônibus", "2027-05-05", "a", null]);
    for (const [f, dia] of [["Pagar hoje", HOJE], ["Pagar depois de amanhã", "2027-04-14"], ["Pagar segunda", "2027-04-19"], ["Pagar na sexta-feira", "2027-04-16"], ["Pagar semana que vem", "2027-04-19"], ["Pagar daqui a 10 dias", "2027-04-22"], ["Pagar dia 5", "2027-05-05"], ["Pagar até 30/04", "2027-04-30"], ["Pagar 10/01", "2028-01-10"], ["Pagar 10/01/28", "2028-01-10"]] as const) assert.deepEqual(le(f), ["Pagar", dia, null, null], f);
});
test("não inventa dia nem pessoa", () => {
    for (const f of ["Tirar a segunda via do boleto", "Turma da quinta série", "Doces para a excursão do dia 24/10", "Conferir a lista da sexta", "Levar 38 e 62 kits", "Ligar para a Ana da secretaria", "Falar com Bianca", "Ver dia 32"]) assert.deepEqual(le(f), [f, null, null, null], f);
    // Duas escolas parecidas: quem escolhe é a pessoa. O nome inteiro resolve.
    assert.equal(le("Ligar para o Raio")[3], null);
    assert.equal(le("Ligar para o raio de luz")[3], "r1");
    // O que a pessoa tirou no X fica no texto.
    assert.deepEqual(le("Ligar para o Horizonte amanhã, Ana", new Set(["dia", "escola"])), ["Ligar para o Horizonte amanhã", null, "a", null]);
});
test("o prazo do passo cai em dia útil e não nasce atrasado", () => {
    assert.equal(prazoDoPasso("2027-04-28", 10, HOJE), "2027-04-16"); // domingo volta para sexta
    assert.equal(prazoDoPasso("2027-04-30", 2, HOJE), "2027-04-28");
    assert.equal(prazoDoPasso("2027-04-16", 40, HOJE), HOJE);
    assert.equal(prazoDoPasso(HOJE, 2, HOJE), HOJE);
});
test("reconhece o passo que a equipe já digitou", () => {
    for (const [t, p] of [["FORMS", "Forms"], ["TERMO DE AGENDAMENTO", "Termo de agendamento"], ["CORREIO", "Correios"], ["VÍDEO DE ENTRADA  ACESSO C", "Vídeo de entrada"], ["E-MAIL P/ O PARQUE", "E-mail para o parque"], ["FORMS COM RESERVA DE DATA", "Forms"]]) assert.ok(ehOPasso(t, p), t);
    for (const [t, p] of [["ENTRADA DO PARQUE", "Vídeo de entrada"], ["ENTRADA DO PARQUE", "E-mail para o parque"], ["Ligar", "Contrato"]]) assert.ok(!ehOPasso(t, p), t);
});

const passos: Passo[] = [["c", "Contrato", 40], ["f", "Forms", 30], ["v", "Vídeo de entrada", 2]].map(([id, nome, diasAntes]) => ({ id: id as string, nome: nome as string, diasAntes: diasAntes as number, quem: id === "f" ? ["b"] : [] }));
const passeio = (eventoId: string, dia: string, e = escolas[0]): Passeio => ({ eventoId, dia, escola: e, titulo: "Zoo", alunos: 40, etapaId: null });
const linha = (id: string, x: Partial<LinhaDoRoteiro> = {}): LinhaDoRoteiro => ({ id, telefone: "h", text: "x", done: false, prazo: null, created_at: "2027-04-01T12:00:00Z", updated_at: "2027-04-01T12:00:00Z", passo_id: null, evento_id: null, evento_dia: null, ...x });
const plano = (passeios: Passeio[], linhas: LinhaDoRoteiro[] = [], dispensas = new Set<string>()) => planejarRoteiro({ passeios, passos, linhas, dispensas, hoje: HOJE });

test("o passeio ganha o roteiro inteiro, uma vez só", () => {
    const p = plano([passeio("e", "2027-05-26")]);
    assert.deepEqual(p.criar.map((c) => [c.text, c.prazo, c.quem]), [["Contrato", "2027-04-16", []], ["Forms", "2027-04-26", ["b"]], ["Vídeo de entrada", "2027-05-24", []]]);
    const prontas = p.criar.map((c, i) => linha(`n${i}`, { ...c, done: i === 0 }));
    assert.deepEqual(plano([passeio("e", "2027-05-26")], prontas), { criar: [], mudar: [] });
    // Passeio que já foi, passo dispensado.
    assert.deepEqual(plano([passeio("e", "2027-04-11")]), { criar: [], mudar: [] });
    assert.deepEqual(plano([passeio("e", "2027-05-26")], [], new Set(["e|f"])).criar.map((c) => c.passo_id), ["c", "v"]);
});
test("aproveita o que a equipe já digitou, sem confundir com o passeio do semestre passado", () => {
    const p = plano([passeio("e2", "2027-06-30"), passeio("e1", "2027-05-26")], [linha("1", { text: "FORMS" }), linha("2", { text: "CONTRATO", done: true }), linha("3", { text: "Vídeo de entrada acesso C", done: true, created_at: "2026-10-01T12:00:00Z", updated_at: "2026-10-05T12:00:00Z" })]);
    assert.deepEqual(p.mudar.map((m) => [m.id, m.valores.evento_id, m.valores.passo_id, m.valores.prazo]), [["2", "e1", "c", undefined], ["1", "e1", "f", "2027-04-26"]]);
    assert.deepEqual(p.criar.map((c) => `${c.evento_id}|${c.passo_id}`), ["e1|v", "e2|c", "e2|f", "e2|v"]);
});
test("o passeio mudou de dia: o prazo vai junto, menos o que alguém escolheu e o que já foi feito", () => {
    const base = { evento_id: "e", evento_dia: "2027-05-26" };
    const p = plano([passeio("e", "2027-06-02")], [linha("c", { ...base, passo_id: "c", prazo: "2027-04-16" }), linha("f", { ...base, passo_id: "f", prazo: "2027-04-20" }), linha("v", { ...base, passo_id: "v", prazo: "2027-05-24", done: true })]);
    assert.deepEqual(p, { criar: [], mudar: [{ id: "c", valores: { evento_dia: "2027-06-02", prazo: "2027-04-23" } }, { id: "f", valores: { evento_dia: "2027-06-02" } }, { id: "v", valores: { evento_dia: "2027-06-02" } }] });
});

const t = (id: string, x: Partial<Tarefa> = {}): Tarefa => ({ id, origem: "escola", texto: id, observacao: "", prazo: null, situacao: "fazer", quem: [], feitaEm: null, criadaEm: null, listaId: null, posicao: 0, escola: null, passoId: null, eventoId: null, ...x });
test("grupos por prazo, e no mesmo dia o passeio mais perto primeiro", () => {
    const ps = new Map([["longe", passeio("longe", "2027-05-26")], ["perto", passeio("perto", "2027-04-14")]]);
    const g = agrupar([t("sem"), t("depois", { prazo: "2027-04-20" }), t("sab", { prazo: "2027-04-17" }), t("h1", { prazo: HOJE, eventoId: "longe" }), t("h2", { prazo: HOJE, eventoId: "perto" }), t("h0", { prazo: HOJE }), t("ontem", { prazo: "2027-04-11" }), t("ok", { prazo: HOJE, situacao: "feito" })], HOJE, ps);
    assert.deepEqual(g.map((x) => [x.id, x.tarefas.map((y) => y.id)]), [["atrasadas", ["ontem"]], ["hoje", ["h2", "h1", "h0"]], ["semana", ["sab"]], ["depois", ["depois"]], ["sem-dia", ["sem"]]]);
    assert.deepEqual(["2027-04-09", "2027-04-11", HOJE, "2027-04-13", "2027-04-16", "2027-04-21", "2028-04-21"].map((d) => quando(d, HOJE)), ["há 3 dias", "Ontem", "Hoje", "Amanhã", "Sexta", "21/04", "21/04/2028"]);
    assert.deepEqual([t("b", { posicao: 2 }), t("a", { posicao: 1 }), t("c", { prazo: HOJE, posicao: 9 })].sort(ordemNaColuna).map((x) => x.id), ["c", "a", "b"]);
});
test("a grade conta só os passos que valem", () => {
    const l = montarGrade([passeio("e", "2027-05-26")], passos, [t("1", { eventoId: "e", passoId: "c", situacao: "feito" }), t("2", { eventoId: "e", passoId: "f", situacao: "feito" }), t("x", { eventoId: "outro", passoId: "v" })])[0];
    assert.deepEqual([l.feitas, l.total, l.pronta, l.casas.map((c) => c.tarefa?.id ?? null)], [2, 2, true, ["1", "2", null]]);
});
