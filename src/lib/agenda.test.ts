import assert from "node:assert/strict";
import { test } from "node:test";
import { andamento, contratosSemDia, diaDoContrato, diasDoMes, diasLivres, eventoDoGoogle, faltam, feriadoEm, grupoDe, horario, lerHora, lugares, noDia, outroMes, porExtenso, quandoE, semanaDe, type ContratoComData, type EventoDaAgenda, type LeadDoEvento } from "./agenda";
import type { EtapaDoQuadro } from "./quadro";

const HOJE = "2027-04-12";
const LEAD: LeadDoEvento = { id: "l1", telefone: "551190", nome: "Colégio Sol", email: null, etapaId: "e3", saiu: null };
const ev = (m: Partial<EventoDaAgenda> = {}): EventoDaAgenda => ({ id: "x", tipo: "passeio", titulo: "Zoo", escola: null, alunos: 40, observacao: "", dia: HOJE, ate: m.dia ?? HOJE, sai: 480, volta: 960, vinculo: null, lead: null, convidado: null, ...m });
const ETAPAS: EtapaDoQuadro[] = ([["e1", "LEADS", "vender"], ["e2", "AGENDAR LOCAL", "organizar"], ["e3", "AGENDAR TRANSPORTE", "organizar"], ["e4", "ENVIAR CONTRATO", "fechar"], ["e5", "REAGENDAR DATA", "fechar"], ["e6", "PÓS VENDAS", "acompanhar"]] as const).map(([id, nome, fase], posicao) => ({ id, nome, fase, posicao, diasLimite: 14 }));

test("evento do Google: hora no fuso de São Paulo e dia inteiro sem um dia a mais", () => {
    const e = eventoDoGoogle({ id: "a", summary: "Zoo, Colégio Sol", start: { dateTime: "2027-04-14T10:30:00Z" }, end: { dateTime: "2027-04-14T16:00:00-03:00" }, extendedProperties: { private: { destino: "Zoo", nomeEscola: "Colégio Sol", quantidadeAlunos: "46", leadId: "551190", emailConvidado: "a@b.c" } }, attendees: [{ email: "a@b.c" }] })!;
    assert.deepEqual([e.titulo, e.escola, e.alunos, e.dia, e.ate, e.sai, e.volta, e.convidado, e.tipo], ["Zoo", "Colégio Sol", 46, "2027-04-14", "2027-04-14", 450, 960, "a@b.c", "passeio"]);
    assert.equal(horario(e), "7h30 às 16h");
    const dia = (start: string, end: string) => { const x = eventoDoGoogle({ id: "a", start: { date: start }, end: { date: end } })!; return [x.dia, x.ate, x.sai]; };
    assert.deepEqual(dia("2027-04-14", "2027-04-15"), ["2027-04-14", "2027-04-14", null]);
    assert.deepEqual(dia("2027-04-14", "2027-04-14"), ["2027-04-14", "2027-04-14", null]); // como o CRM antigo gravava
    assert.deepEqual(dia("2027-04-14", "2027-04-17"), ["2027-04-14", "2027-04-16", null]);
    // Título repetido no lugar da escola não é escola; convite de quem saiu da lista não vale.
    const solto = eventoDoGoogle({ id: "b", summary: "Reunião", start: { dateTime: "2027-04-14T22:00:00-03:00" }, end: { dateTime: "2027-04-15T00:00:00-03:00" }, extendedProperties: { private: { nomeEscola: "Reunião", quantidadeAlunos: "0", emailConvidado: "a@b.c" } } })!;
    assert.deepEqual([solto.escola, solto.alunos, solto.ate, solto.volta, solto.convidado], [null, null, "2027-04-14", 1440, null]);
    assert.equal(eventoDoGoogle({ id: "c" }), null);
});
test("o que falta sai da etapa do lead", () => {
    const a = (etapaId: string | null, saiu: string | null = null) => andamento({ ...LEAD, etapaId, saiu }, ETAPAS);
    assert.deepEqual(a("e3")!.passos, [{ nome: "Agendar local", feito: true }, { nome: "Agendar transporte", feito: false }, { nome: "Enviar contrato", feito: false }]);
    assert.equal(a("e3")!.texto, "Falta agendar transporte");
    assert.deepEqual([a("e1")!.texto, a("e1")!.passos.some((p) => p.feito)], ["Ainda em Leads", false]);
    assert.deepEqual([a("e6")!.texto, a("e6")!.pronto, a("e6")!.passos.every((p) => p.feito)], ["Tudo pronto", true, true]);
    assert.deepEqual([a("e5")!.texto, a("e5")!.pronto], ["Precisa de nova data", false]);
    assert.equal(a("sumiu")!.texto, "Ainda em Leads");
    assert.equal(a("e3", "concluido")!.pronto, true);
    assert.equal(a("e3", "preco"), null);
    assert.equal(andamento(null, ETAPAS), null);
    assert.deepEqual([grupoDe(ev({ lead: LEAD }), ETAPAS), grupoDe(ev(), ETAPAS), grupoDe(ev({ tipo: "compromisso", lead: LEAD }), ETAPAS)], ["organizar", "sem-escola", "compromisso"]);
    // Banco sem as fases ainda: tudo fica em Vender, sem passos inventados.
    assert.deepEqual(andamento(LEAD, ETAPAS.map((e) => ({ ...e, fase: "vender" as const })))!.passos, []);
});
test("feriados: a Páscoa e os que dependem dela", () => {
    for (const p of ["2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2028-04-16", "2038-04-25"]) assert.equal(feriadoEm(p), "Páscoa", p);
    assert.deepEqual([feriadoEm("2027-02-08"), feriadoEm("2027-02-09"), feriadoEm("2027-03-26"), feriadoEm("2027-05-27"), feriadoEm("2027-04-21"), feriadoEm("2027-04-22")], ["Carnaval", "Carnaval", "Sexta santa", "Corpus Christi", "Tiradentes", null]);
});
test("dias livres: só dia de aula, de hoje em diante, sem passeio", () => {
    const eventos = [ev({ dia: "2027-04-14" }), ev({ dia: "2027-04-19", ate: "2027-04-20" }), ev({ dia: "2027-04-15", tipo: "compromisso" })];
    assert.deepEqual(diasLivres(eventos, "2027-04-01", "2027-04-23", HOJE), ["2027-04-12", "2027-04-13", "2027-04-15", "2027-04-16", "2027-04-22", "2027-04-23"]); // 21 é Tiradentes
    assert.deepEqual(diasLivres([], "2027-03-01", "2027-03-31", HOJE), []);
});
test("calendário: mês fechado em semanas, semana de domingo a sábado e virada de ano", () => {
    const abril = diasDoMes("2027-04-12");
    assert.deepEqual([abril.length, abril[0], abril.at(-1)], [35, "2027-03-28", "2027-05-01"]);
    assert.equal(diasDoMes("2027-05-01").length, 42);
    assert.deepEqual([semanaDe("2027-01-01")[0], semanaDe("2027-01-01")[6]], ["2026-12-27", "2027-01-02"]);
    assert.deepEqual([outroMes("2026-12-31", 1), outroMes("2027-01-31", -1)], ["2027-01-01", "2026-12-01"]);
    assert.equal(porExtenso("2027-04-22"), "quinta, 22 de abril");
    assert.deepEqual([quandoE(ev({ dia: "2027-04-22" })), quandoE(ev({ dia: "2027-04-22", ate: "2027-04-24" })), quandoE(ev({ dia: "2027-04-30", ate: "2027-05-01" }))], ["Quinta, 22 de abril", "22 a 24 de abril", "30 de abril a 1 de maio"]);
    assert.deepEqual([faltam(HOJE, HOJE), faltam("2027-04-13", HOJE), faltam("2027-05-02", HOJE), faltam("2027-04-11", HOJE)], ["hoje", "amanhã", "em 20 dias", "já foi"]);
    assert.deepEqual(noDia([ev({ id: "tarde", sai: 800 }), ev({ id: "inteiro", sai: null }), ev({ id: "dois", dia: "2027-04-11", ate: "2027-04-13", sai: 500 }), ev({ id: "fora", dia: "2027-04-13" })], HOJE).map((e) => e.id), ["inteiro", "dois", "tarde"]);
});
test("hora do jeito que a pessoa digita", () => {
    for (const [t, m] of [["7", 420], ["7h", 420], ["7h30", 450], ["730", 450], ["0730", 450], ["07:30", 450], ["14.15", 855], [" 9 00 ", 540], ["23:59", 1439]] as const) assert.equal(lerHora(t), m, t);
    for (const t of ["", "24", "7h3", "7:75", "oito", "12345", "-7"]) assert.equal(lerHora(t), null, t);
});
test("quem se cruza no horário fica lado a lado", () => {
    const l = lugares([ev({ id: "a", sai: 480, volta: 900 }), ev({ id: "b", sai: 540, volta: 600 }), ev({ id: "c", sai: 620, volta: 700 }), ev({ id: "d", sai: 900, volta: 960 }), ev({ id: "e", sai: null })]);
    assert.deepEqual([...l], [["a", { coluna: 0, de: 2 }], ["b", { coluna: 1, de: 2 }], ["c", { coluna: 1, de: 2 }], ["d", { coluna: 0, de: 1 }]]);
});
test("contrato com data e sem passeio na agenda aparece; com outro dia, avisa no passeio", () => {
    const c = (id: string, leadId: string, dia: string): ContratoComData => ({ id, leadId, telefone: "1", escola: "Colégio Sol", destino: "Zoo", dia, alunos: 40 });
    const cs = [c("c1", "l1", "2027-04-29"), c("c2", "l2", "2027-05-06"), c("c3", "l3", "2027-04-01")], doSol = ev({ lead: LEAD, dia: "2027-04-22" });
    assert.deepEqual(contratosSemDia(cs, [doSol], HOJE).map((x) => x.id), ["c2"]);
    // Compromisso com a escola não é o passeio, e passeio que já foi não conta.
    assert.deepEqual(contratosSemDia(cs, [{ ...doSol, tipo: "compromisso" }, ev({ lead: LEAD, dia: "2027-04-01" })], HOJE).map((x) => x.id), ["c1", "c2"]);
    assert.equal(diaDoContrato(doSol, cs, HOJE), "2027-04-29");
    assert.equal(diaDoContrato({ ...doSol, dia: "2027-04-29", ate: "2027-04-29" }, cs, HOJE), null);
});
