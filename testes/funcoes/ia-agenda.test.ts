import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { buscarEscolas, criarEvento, devolverEvento, getAgenda, getAgendamentosOuErro, mudarEvento, type DadosDoEvento } from "@/lib/actions/agenda";
import { contratosSemDia, diaDaSemana, feriadoEm } from "@/lib/agenda";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { LEITURAS_DA_AGENDA } from "@/lib/ia/agenda-ler";
import { MUDANCAS_DA_AGENDA } from "@/lib/ia/agenda-mudar";
import { conversar } from "@/lib/ia/modelo";
import { contexto } from "@/lib/ia/prompt";
import { somarDias } from "@/lib/quadro";
import { mundo, TEL } from "../base";
import { ciclo, decide, ler, pedir, recusa, usadas } from "./ajuda";
import { agenda, naAgenda, sessao } from "./falsos";

/** A Agenda contra um Google de mentira que recusa o que o de verdade recusa: fim antes do início, data e hora juntas. */
const id = (grupo: string, n: number) => `${grupo}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), ETAPA = (n: number) => id("b", n);
const HOJE = diaEmSaoPaulo(new Date()), em = (n: number) => somarDias(HOJE, n);
/** Um dia de aula, sem feriado, de `n` dias em diante. */
const deAula = (n: number) => { let d = em(n); while (diaDaSemana(d) % 6 === 0 || feriadoEm(d)) d = somarDias(d, 1); return d; };
const passeio = (i: string, dia: string, p: Record<string, string> = {}, extra: object = {}) => ({ id: i, summary: "Zoo Safari, Colégio Exemplo 0", start: { dateTime: `${dia}T07:30:00-03:00` }, end: { dateTime: `${dia}T16:00:00-03:00` }, extendedProperties: { private: { destino: "Zoo Safari", nomeEscola: "Colégio Exemplo 0", leadId: TEL(0), quantidadeAlunos: "46", ...p } }, ...extra });
const DADOS: DadosDoEvento = { tipo: "passeio", titulo: "Zoo Safari", dia: em(20), ate: em(20), sai: 450, volta: 960, alunos: 46, observacao: "", telefone: TEL(0), convidar: false };
const hora = ({ date, dateTime }: { date?: string | null; dateTime?: string | null }) => (date ? { date } : { dateTime });
const foto = async () => naAgenda().map((e) => ({ s: e.summary, de: hora(e.start), ate: hora(e.end), p: e.extendedProperties?.private?.quantidadeAlunos }));
const cru = (i: string) => agenda.eventos.find((e) => e.id === i)!;
const certo = async (r: Promise<{ ok: true; id: string } | { ok: false; error: string }>) => { const x = await r; assert.ok(x.ok, "error" in x ? x.error : ""); return x.id; };

beforeEach(async () => {
    await mundo.zerar();
    sessao.userId = "u1"; agenda.fora = false; agenda.eventos = [];
    for (const [n, fase] of [[1, "organizar"], [2, "fechar"], [3, "acompanhar"]] as const) await mundo.mudar("kanban_columns", ETAPA(n), { fase });
});

// ------------------------------------------------------------------- a tela
test("a tela recebe eventos com a escola, etapas, contratos e nomes de passeio", async () => {
    agenda.eventos = [passeio("a", em(5)), { id: "antigo", summary: "Colégio Exemplo 3", start: { date: em(6) }, end: { date: em(6) } }, { id: "solto", summary: "Reunião", start: { date: em(7) }, end: { date: em(8) } }, passeio("porId", em(8), { leadId: LEAD(2) })];
    const r = await getAgenda();
    assert.ok(r.ok);
    assert.deepEqual(r.eventos.map((e) => [e.id, e.lead?.nome ?? null, e.dia]), [["a", "Colégio Exemplo 0", em(5)], ["antigo", "Colégio Exemplo 3", em(6)], ["solto", null, em(7)], ["porId", "Colégio Exemplo 2", em(8)]]);
    assert.deepEqual(r.passeios, ["Fazendinha", "Paranapiacaba"]);
    assert.equal(r.etapas.length, 3);
    // O contrato do lead 9 tem data e nada na agenda, até alguém marcar.
    await mundo.mudar("contratos", id("9", 1), { data_passeio: em(40) });
    const c = await getAgenda();
    assert.ok(c.ok);
    assert.deepEqual(contratosSemDia(c.contratos, c.eventos, HOJE).map((x) => [x.escola, x.destino, x.alunos]), [["Colégio Exemplo 9", "Parque Vale Verde", 82]]);
    await certo(criarEvento({ ...DADOS, telefone: TEL(9), titulo: "Parque Vale Verde" }));
    const d = await getAgenda();
    assert.ok(d.ok && contratosSemDia(d.contratos, d.eventos, HOJE).length === 0);
});
test("a ficha traz o que está na agenda, e o passeio marcado vale para o rascunho", async () => {
    type Ficha = { na_agenda: { titulo: string; dia: string }[] | string };
    type Rascunho = { rascunho: { aviso?: string } };
    const rascunho = { lead_id: LEAD(0), passeio: "Zoo Safari — Escolas", texto: "Os monitores do parque recebem a turma." };
    await recusa("rascunhar_resposta", rascunho, /a ficha não diz qual é o passeio/);
    agenda.eventos = [passeio("a", em(5)), passeio("foi", em(-5)), passeio("outra", em(6), { leadId: TEL(2), nomeEscola: "Colégio Exemplo 2" })];
    assert.deepEqual(((await ler<Ficha>("ver_lead", { lead_id: LEAD(0) })).na_agenda as { titulo: string; dia: string }[]).map((e) => [e.titulo, e.dia]), [["Zoo Safari", em(5)]]);
    assert.equal((await ler<Rascunho>("rascunhar_resposta", rascunho)).rascunho.aviso, undefined);
    // Google fora do ar não derruba a ficha, e ela diz que não sabe.
    agenda.fora = true;
    assert.match((await ler<Ficha>("ver_lead", { lead_id: LEAD(0) })).na_agenda as string, /não respondeu/);
});
test("\"este mês\" é o do calendário aberto, só na Agenda", () => {
    const base = { agora: new Date(), decididas: [] };
    assert.match(contexto({ ...base, secao: "agenda", mes: "2027-01" }), /O calendário mostra janeiro de 2027/);
    assert.doesNotMatch(contexto({ ...base, secao: "kanban", mes: "2027-01" }), /calendário/);
});
test("Google ou banco fora do ar vira erro, nunca agenda vazia", async () => {
    agenda.fora = true;
    const r = await getAgenda();
    assert.ok(!r.ok && /Google/.test(r.error));
    agenda.fora = false;
    agenda.eventos = [passeio("a", em(5))];
    await mundo.regras({ quebrar: ["Clientes"] });
    assert.equal((await getAgenda()).ok, false);
    await mundo.regras({ quebrar: ["documents"] });
    assert.ok((await getAgenda()).ok, "sem o catálogo a agenda abre");
});
test("sem as colunas novas do quadro a agenda abre do mesmo jeito", async () => {
    agenda.eventos = [passeio("a", em(5))];
    await mundo.regras({ sumir: ["fora_do_funil_em", "fase"] });
    const r = await getAgenda();
    assert.ok(r.ok && r.eventos[0].lead?.nome === "Colégio Exemplo 0" && r.etapas.length === 3);
});
test("busca de escola: nome sem acento curinga, telefone e o contrato junto", async () => {
    const nomes = async (t: string) => { const r = await buscarEscolas(t); assert.ok(r.ok); return r.escolas; };
    assert.deepEqual((await nomes("exemplo 9")).slice(0, 1).map((e) => [e.nome, e.telefone, e.contrato?.destino]), [["Colégio Exemplo 9", TEL(9), "Parque Vale Verde"]]);
    assert.equal((await nomes("(11) 90000-0009"))[0].telefone, TEL(9));
    assert.equal((await nomes("%")).length, 0);
    assert.equal((await nomes("100%")).length, 0);
    await mundo.regras({ quebrar: ["Clientes"] });
    assert.equal((await buscarEscolas("exemplo")).ok, false);
});
test("criar grava no formato do Google: hora, dia inteiro, mais de um dia e convite", async () => {
    await mundo.mudar("Clientes _WhatsApp", LEAD(0), { email: "sol@escola.com" });
    const a = cru(await certo(criarEvento(DADOS)));
    assert.deepEqual([a.summary, a.start.dateTime, a.end.dateTime, a.attendees], ["Zoo Safari, Colégio Exemplo 0", `${em(20)}T07:30:00-03:00`, `${em(20)}T16:00:00-03:00`, undefined]);
    assert.equal(a.extendedProperties!.private!.leadId, TEL(0));
    const b = cru(await certo(criarEvento({ ...DADOS, sai: null, volta: null, ate: em(22), convidar: true })));
    assert.deepEqual([b.start, b.end, b.attendees], [{ date: em(20) }, { date: em(23) }, [{ email: "sol@escola.com", displayName: "Colégio Exemplo 0" }]]);
    const c = cru(await certo(criarEvento({ ...DADOS, tipo: "compromisso", titulo: "Reunião", telefone: null, sai: 1380, volta: 1440, alunos: null })));
    assert.deepEqual([c.summary, c.end.dateTime], ["Reunião", `${em(21)}T00:00:00-03:00`]);
    for (const [m, erro] of [[{ dia: em(-1), ate: em(20) }, /já passou/], [{ titulo: " " }, /Diga o que é/], [{ volta: 400 }, /depois da saída/], [{ ate: em(19) }, /antes do primeiro/], [{ dia: "2027-02-31", ate: "2027-02-31" }, /não existe/]] as const) {
        const r = await criarEvento({ ...DADOS, ...m });
        assert.ok(!r.ok && erro.test(r.error), JSON.stringify(m));
    }
    assert.equal(naAgenda().length, 3);
});
test("mudar mexe só no que veio e preserva o que foi posto direto no Google", async () => {
    await mundo.mudar("Clientes _WhatsApp", LEAD(0), { email: "sol@escola.com" });
    agenda.eventos = [passeio("a", em(5), { emailConvidado: "sol@escola.com" }, { location: "Itupeva", colorId: "5", description: "levar lanche", attendees: [{ email: "sol@escola.com" }, { email: "motorista@x.com" }] })];
    await certo(mudarEvento("a", { dia: em(9), ate: em(9) }));
    assert.deepEqual([cru("a").start.dateTime, cru("a").end.dateTime, cru("a").location, cru("a").colorId, cru("a").description, cru("a").attendees!.length, cru("a").summary], [`${em(9)}T07:30:00-03:00`, `${em(9)}T16:00:00-03:00`, "Itupeva", "5", "levar lanche", 2, "Zoo Safari, Colégio Exemplo 0"]);
    // Vira dia inteiro sem sobrar o horário antigo, e volta a ter hora.
    await certo(mudarEvento("a", { sai: null, volta: null }));
    assert.deepEqual([cru("a").start, cru("a").end], [{ date: em(9) }, { date: em(10) }]);
    await certo(mudarEvento("a", { sai: 480, volta: 600 }));
    assert.equal(cru("a").start.date, undefined);
    // Tirar o convite tira só a escola; trocar a escola troca o nome.
    await certo(mudarEvento("a", { convidar: false }));
    assert.deepEqual(cru("a").attendees, [{ email: "motorista@x.com" }]);
    await certo(mudarEvento("a", { telefone: TEL(2) }));
    assert.deepEqual([cru("a").summary, cru("a").extendedProperties!.private!.nomeEscola], ["Zoo Safari, Colégio Exemplo 2", "Colégio Exemplo 2"]);
    // Escola que não está mais no CRM: mudar os alunos não apaga o nome dela.
    agenda.eventos = [passeio("b", em(5), { leadId: "5500000000000", nomeEscola: "Colégio Antigo" })];
    await certo(mudarEvento("b", { alunos: 30 }));
    assert.deepEqual([cru("b").extendedProperties!.private!.nomeEscola, cru("b").extendedProperties!.private!.leadId, cru("b").extendedProperties!.private!.quantidadeAlunos], ["Colégio Antigo", "5500000000000", "30"]);
    for (const [i, m, erro] of [["nada", { alunos: 3 }, /salvar/], ["b", { dia: em(-2), ate: em(-2) }, /já passou/], ["b", { volta: 100 }, /depois da saída/]] as const) { const r = await mudarEvento(i, m); assert.ok(!r.ok && erro.test(r.error)); }
});
test("apagado volta igual; se o Google não devolver, nasce outro com os mesmos dados", async () => {
    agenda.eventos = [passeio("a", em(5), {}, { status: "cancelled", colorId: "5" })];
    assert.equal(await certo(devolverEvento("a", DADOS)), "a");
    assert.equal(cru("a").colorId, "5");
    const outro = await certo(devolverEvento("sumiu", { ...DADOS, dia: em(-3), ate: em(-3) }));
    assert.equal(cru(outro).summary, "Zoo Safari, Colégio Exemplo 0");
});
test("Conversas e Dashboard continuam lendo o que a Agenda nova grava", async () => {
    await certo(criarEvento(DADOS));
    await certo(criarEvento({ ...DADOS, tipo: "compromisso", titulo: "Reunião", alunos: null }));
    const r = await getAgendamentosOuErro();
    assert.ok(r.ok);
    assert.deepEqual(r.eventos.map((e) => [e.title, e.extendedProps.nomeEscola, e.extendedProps.destino, e.extendedProps.quantidadeAlunos, e.extendedProps.tipo]), [["Zoo Safari, Colégio Exemplo 0", "Colégio Exemplo 0", "Zoo Safari", 46, "passeio"], ["Reunião", "Colégio Exemplo 0", null, 0, "compromisso"]]);
});

// --------------------------------------------------------------- o assistente
type VerAgenda = { total: number; eventos: { id: string; falta?: string; horario: string; atencao?: string; escola: string | null; passos_que_faltam?: string[] }[]; contratos_com_data_fora_da_agenda: { escola: string }[] };
test("ver_agenda diz o que falta, filtra por escola e período, e avisa do contrato com outro dia", async () => {
    agenda.eventos = [passeio("a", em(5)), passeio("b", em(12), { leadId: TEL(9), nomeEscola: "Colégio Exemplo 9" }), { id: "c", summary: "Reunião", start: { date: em(6) }, end: { date: em(7) }, extendedProperties: { private: { tipo: "compromisso" } } }, passeio("longe", em(200)), passeio("foi", em(-30))];
    await mundo.mudar("contratos", id("9", 1), { data_passeio: em(15) });
    const r = await ler<VerAgenda>("ver_agenda");
    assert.deepEqual(r.eventos.map((e) => [e.id, e.falta ?? null, e.horario]), [["a", "Falta novo contato", "7h30 às 16h"], ["c", null, "Dia inteiro"], ["b", "Falta novo contato", "7h30 às 16h"]]);
    assert.match(r.eventos[2].atencao!, /outro dia/);
    assert.deepEqual(r.contratos_com_data_fora_da_agenda, []);
    assert.deepEqual((await ler<VerAgenda>("ver_agenda", { lead_id: LEAD(0) })).eventos.map((e) => e.id), ["foi", "a", "longe"]);
    assert.deepEqual((await ler<VerAgenda>("ver_agenda", { de: em(6), ate: em(6) })).eventos.map((e) => e.id), ["c"]);
    agenda.fora = true;
    await recusa("ver_agenda", {}, /agenda/);
});
test("ver_dias_livres não conta passeio, feriado nem fim de semana, e a tela recebe os mesmos dias", async () => {
    const cheio = deAula(10);
    agenda.eventos = [passeio("a", cheio)];
    const r = await ler<{ dias: string[]; total: number; dias_com_passeio: string[] }>("ver_dias_livres", { de: em(1), ate: em(30) });
    assert.ok(r.total > 10 && r.total === r.dias.length && !r.dias.includes(cheio));
    assert.ok(r.dias.every((d) => diaDaSemana(d) % 6 !== 0 && !feriadoEm(d)));
    assert.equal(r.dias_com_passeio.length, 1);
    await recusa("ver_dias_livres", { de: em(1), ate: em(200) }, /3 meses/);
    await recusa("ver_dias_livres", { de: em(5), ate: em(1) }, /antes do primeiro/);
    await recusa("ver_dias_livres", { de: em(-20), ate: em(-2) }, /já passou/);
    await mundo.roteiro({ funcoes: [["ver_dias_livres", { de: em(1), ate: em(30) }]] }, { texto: "Tem vários dias." });
    const vistos: string[][] = [];
    for await (const e of conversar({ falas: [{ de: "pessoa", texto: "Que dias estão livres?" }], pedidoId: id("d", 1), pedidosAntigos: [], sinal: new AbortController().signal })) if (e.tipo === "dias") vistos.push(e.dias);
    assert.deepEqual(vistos, [r.dias]);
});
test("agendar: com escola, com o tempo padrão, avisando do dia cheio, e com volta", async () => {
    const dia = deAula(20);
    await ciclo("agendar", { tipo: "passeio", lead_id: LEAD(0), titulo: "Zoo Safari", dia, sai: "7:30", alunos: 46 }, /^Agendar Zoo Safari: .*, 7h30 às 15h30, 46 alunos$/, foto, (f: { s: string; p: string }[]) => assert.deepEqual(f.map((e) => [e.s, e.p]), [["Zoo Safari, Colégio Exemplo 0", "46"]]));
    agenda.eventos = [passeio("a", dia)];
    assert.match((await pedir("agendar", { tipo: "passeio", titulo: "Museu", dia })).aviso!, /Já tem um passeio neste dia: Zoo Safari/);
    assert.equal((await pedir("agendar", { tipo: "compromisso", titulo: "Visita", dia, sai: "14:00" })).aviso, null);
    assert.match((await pedir("agendar", { tipo: "compromisso", titulo: "Plantão", dia: `${Number(HOJE.slice(0, 4)) + 1}-05-01` })).aviso!, /feriado: Dia do Trabalho/);
    await recusa("agendar", { tipo: "passeio", titulo: "Zoo", dia: em(-1) }, /já passou/);
    await recusa("agendar", { tipo: "passeio", titulo: "Zoo", dia, sai: "14:00", volta: "9:00" }, /depois da saída/);
    await recusa("agendar", { tipo: "passeio", titulo: "Zoo", dia, sai: "25:00" }, /HH:MM/);
    await recusa("agendar", { tipo: "passeio", lead_id: id("c", 999), titulo: "Zoo", dia }, /não existe/);
});
test("mudar_agendamento: só o dia mantém o horário, a saída leva a volta junto, e desfaz", async () => {
    agenda.eventos = [passeio("a", em(5))];
    await ciclo("mudar_agendamento", { evento_id: "a", dia: em(9) }, /^Zoo Safari: .* → .*7h30 às 16h$/, foto, (f: { de: { dateTime: string }; ate: { dateTime: string } }[]) => assert.deepEqual([f[0].de.dateTime, f[0].ate.dateTime], [`${em(9)}T07:30:00-03:00`, `${em(9)}T16:00:00-03:00`]));
    await ciclo("mudar_agendamento", { evento_id: "a", sai: "8:30", alunos: 50 }, /8h30 às 17h; 50 alunos/, foto, (f: { p: string }[]) => assert.equal(f[0].p, "50"));
    await ciclo("mudar_agendamento", { evento_id: "a", dia_inteiro: true }, /dia inteiro/, foto, (f: { de: object }[]) => assert.deepEqual(f[0].de, { date: em(5) }));
    await recusa("mudar_agendamento", { evento_id: "a", alunos: 46 }, /já está assim/);
    await recusa("mudar_agendamento", { evento_id: "x", alunos: 4 }, /não está na agenda/);
    await recusa("mudar_agendamento", { evento_id: "a", dia: em(-3) }, /já passou/);
    // Alguém mudou no Google depois do pedido: não passa por cima.
    const p = await pedir("mudar_agendamento", { evento_id: "a", dia: em(9) });
    await certo(mudarEvento("a", { alunos: 10 }));
    await assert.rejects(decide(p), /mudou depois do pedido/);
});
test("apagar_agendamento pede cuidado e tem volta", async () => {
    agenda.eventos = [passeio("a", em(5))];
    const a = await ciclo("apagar_agendamento", { evento_id: "a" }, /^Apagar da agenda: Zoo Safari, /, foto, (f: unknown[]) => assert.equal(f.length, 0));
    assert.ok(a.cuidado && a.temVolta);
    await recusa("apagar_agendamento", { evento_id: "x" }, /não está na agenda/);
});
test("todas as funções da agenda têm teste", () => {
    assert.deepEqual([...LEITURAS_DA_AGENDA, ...MUDANCAS_DA_AGENDA].map((f) => f.nome).filter((n) => !usadas.has(n)), []);
});
