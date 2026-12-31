import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgendamentoEvent } from "@/lib/actions/agenda";
import { emMinutos, emQuantosDias, legendaDosContatos, mapaDosHorarios, mesesDoPeriodo, proximosPasseios, quemEspera, resumoDoFollowup, saudacao, tarefasDoDia, type FollowupLigado } from "./painel";
import type { LeadDoQuadro } from "./quadro";

const HOJE = "2026-12-31", CONTATOS = [{ mes: "2026-08", n: 51 }, { mes: "2026-10", n: 26 }, { mes: "2026-11", n: 25 }, { mes: "2026-12", n: 7 }];

test("meses: preenche o vazio, vira o ano e não inventa mês antes do primeiro contato", () => {
    assert.deepEqual(mesesDoPeriodo(CONTATOS, 6, HOJE).map((m) => [m.curto, m.n]), [["ago", 51], ["set", 0], ["out", 26], ["nov", 25], ["dez", 7]]);
    assert.deepEqual(mesesDoPeriodo(CONTATOS, 3, "2027-01-01").map((m) => [m.chave, m.n]), [["2026-11", 25], ["2026-12", 7], ["2027-01", 0]]);
    assert.deepEqual(mesesDoPeriodo([], 12, HOJE).map((m) => m.nome), ["dezembro"], "sem contato nenhum, só o mês atual");
});
test("legenda: compara só quando o período anterior existe inteiro", () => {
    const m = mesesDoPeriodo(CONTATOS, 3, HOJE);
    assert.equal(legendaDosContatos(m, 3, 129), "71 a menos que nos 3 meses anteriores");
    assert.equal(legendaDosContatos(m, 3, 50), "8 a mais que nos 3 meses anteriores");
    assert.equal(legendaDosContatos(m, 3, 58), "O mesmo que nos 3 meses anteriores");
    assert.equal(legendaDosContatos(m, 3, null), "O melhor mês foi outubro, com 26");
    assert.equal(legendaDosContatos(mesesDoPeriodo(CONTATOS, 12, HOJE), 12, null), "Desde agosto, quando o CRM começou");
    assert.equal(legendaDosContatos(mesesDoPeriodo([], 3, HOJE), 3, null), "Nenhum contato neste período");
});
test("mapa: acha o pico, ignora domingo e madrugada e não divide por zero", () => {
    const m = mapaDosHorarios([[1, 10, 100], [1, 9, 25], [5, 16, 1], [7, 10, 999], [2, 3, 999]]);
    assert.equal(m.pico?.texto, "segunda, às 10h");
    assert.deepEqual([m.linhas[0].celulas[3].nivel, m.linhas[0].celulas[2].nivel, m.linhas[4].celulas[9].nivel, m.linhas[3].celulas[0].nivel], [6, 3, 1, 0]);
    assert.equal(m.linhas.length, 6);
    const vazio = mapaDosHorarios([]);
    assert.equal(vazio.pico, null);
    assert.ok(vazio.linhas.every((l) => l.celulas.every((c) => c.nivel === 0)));
});
test("minutos, dias e saudação por extenso", () => {
    assert.deepEqual([17, 60, 80, 125].map(emMinutos), ["17 min", "1h", "1h20", "2h05"]);
    assert.deepEqual([-1, 0, 1, 20].map(emQuantosDias), ["hoje", "hoje", "amanhã", "em 20 dias"]);
    assert.deepEqual([4, 5, 11, 12, 17, 18, 23].map(saudacao), ["Boa noite", "Bom dia", "Bom dia", "Boa tarde", "Boa tarde", "Boa noite", "Boa noite"]);
});

const lead = (m: Partial<LeadDoQuadro>): LeadDoQuadro => ({ id: "x", telefone: "5511", nome: "Escola", fotoUrl: null, iaAtiva: false, criadoEm: null, etapaId: "e", etapaDesde: null, atendenteId: null, ultima: null, esperandoDesde: null, labels: [], passeio: null, tarefas: [], fora: null, ...m });
const tarefa = (id: string, prazo: string | null, done = false) => ({ id, text: id, done, prazo });

test("tarefas do dia: vencidas primeiro, sem as feitas e as futuras", () => {
    const r = tarefasDoDia([lead({ id: "a", tarefas: [tarefa("hoje", HOJE), tarefa("feita", HOJE, true), tarefa("solta", null)] }), lead({ id: "b", tarefas: [tarefa("velha", "2026-12-20"), tarefa("futura", "2027-01-04"), tarefa("solta2", null)] })], HOJE);
    assert.deepEqual(r.lista.map((t) => [t.lead.id, t.tarefa.id]), [["b", "velha"], ["a", "hoje"]]);
    assert.equal(r.semData, 2);
});
test("quem espera: há mais tempo primeiro, só quem espera", () => {
    const agora = Date.parse("2026-12-31T15:00:00Z"), em = (h: number) => new Date(agora - h * 3_600_000).toISOString();
    const espera = (id: string, h: number) => lead({ id, esperandoDesde: em(h), ultima: { texto: "oi", tipo: "text", remetente: "cliente", remetenteNome: null, em: em(h) } });
    assert.deepEqual(quemEspera([espera("novo", 1), lead({ id: "respondido" }), espera("velho", 70)], agora).map((l) => l.id), ["velho", "novo"]);
});

const evento = (id: string, start: string, title: string, x: Partial<AgendamentoEvent["extendedProps"]> = {}): AgendamentoEvent => ({ id, title, start, end: start, backgroundColor: "", borderColor: "", textColor: "", extendedProps: { leadId: "", nomeEscola: title, destino: null, quantidadeAlunos: null, status: "", googleEventId: id, description: "", ...x } });
test("próximos passeios: ordem, dia em São Paulo e o lead pelo vínculo ou pelo nome", () => {
    const leads = [lead({ id: "l1", nome: "Colégio São Bento", telefone: "551190" }), lead({ id: "l2", nome: "Escola Girassol", telefone: "551191" })];
    const p = proximosPasseios([
        evento("tarde", "2027-01-20T01:30:00Z", "Passeio", { nomeEscola: "colegio sao bento ", destino: "Museu", quantidadeAlunos: 24 }),
        evento("inteiro", "2027-01-02", "Reunião", {}),
        evento("vinculo", "2026-12-31", "Zoo", { leadId: "551191", nomeEscola: "Outro nome" }),
        evento("ontem", "2026-12-30", "Passou"),
        evento("compromisso", "2027-01-03", "Visita ao sítio", { tipo: "compromisso" }),
    ], leads, HOJE);
    assert.deepEqual(p.map((x) => [x.id, x.dia, x.titulo, x.escola, x.faltam, x.lead?.id ?? null]), [
        ["vinculo", "2026-12-31", "Zoo", "Outro nome", 0, "l2"],
        ["inteiro", "2027-01-02", "Reunião", null, 2, null],
        ["tarde", "2027-01-19", "Museu", "colegio sao bento ", 19, "l1"], // 22h30 do dia 19 em São Paulo
    ]);
    assert.equal(p[2].alunos, 24);
});
test("follow-up: o texto diz o que o envio automático vai fazer", () => {
    const f = (m: Partial<FollowupLigado>): FollowupLigado => ({ telefone: "1", nome: "A", ultimoPasseio: "2026-11-20", followupDias: 45, followupHora: "09:00", followupEnviado: false, ...m }), agora = new Date("2026-12-31T15:00:00Z");
    assert.equal(resumoDoFollowup(f({}), agora).texto, "Passeio em 20 nov, envia em 4 jan, às 9h");
    assert.equal(resumoDoFollowup(f({ ultimoPasseio: "2026-11-15", followupHora: "14:30:00" }), agora).texto, "Passeio em 15 nov, envia na próxima rodada, às 14h30");
    assert.equal(resumoDoFollowup(f({ ultimoPasseio: "2026-10-01" }), agora).texto, "Passeio em 1 out, passou do prazo");
    assert.equal(resumoDoFollowup(f({ ultimoPasseio: null }), agora).texto, "Sem data de passeio: não envia");
    assert.equal(resumoDoFollowup(f({ followupEnviado: true }), agora).texto, "Passeio em 20 nov, já enviado");
    const ordem = [f({ followupEnviado: true, nome: "enviado" }), f({ ultimoPasseio: null, nome: "sem" }), f({ nome: "logo" }), f({ ultimoPasseio: "2026-11-28", nome: "depois" })].sort((a, b) => resumoDoFollowup(a, agora).ordem.localeCompare(resumoDoFollowup(b, agora).ordem));
    assert.deepEqual(ordem.map((x) => x.nome), ["logo", "depois", "sem", "enviado"]);
});
