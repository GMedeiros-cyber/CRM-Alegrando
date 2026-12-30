import test from "node:test";
import assert from "node:assert/strict";
import { buscaNoQuadro, comFases, estaEsfriando, estaParado, esperaResposta, ordemDoQuadro, passaNoFiltro, proximoPasso, reais, reordenar, rotuloDoPrazo, situacaoDoPrazo, somarDias, somaDosPasseios, type LeadDoQuadro } from "./quadro";

const AGORA = Date.parse("2026-12-30T15:00:00-03:00"), HOJE = "2026-12-30", HORA = 3_600_000, DIA = 24 * HORA;
const ha = (msAtras: number) => new Date(AGORA - msAtras).toISOString();
const lead = (m: Partial<LeadDoQuadro> = {}): LeadDoQuadro => ({
    id: "a", telefone: "5511900000001", nome: "Colégio Água Viva", fotoUrl: null, iaAtiva: false, criadoEm: ha(200 * DIA), etapaId: "e", etapaDesde: null, atendenteId: null,
    ultima: null, esperandoDesde: null, labels: [], passeio: null, tarefas: [], fora: null, ...m,
});
const msg = (atras: number, remetente = "equipe") => ({ texto: "oi", tipo: "text", remetente, remetenteNome: null, em: ha(atras) });
const cliente = (atras: number) => ({ ultima: msg(atras, "cliente"), esperandoDesde: ha(atras) });
const tarefa = (id: string, prazo: string | null = null, done = false) => ({ id, text: id, done, prazo });

test("etapa sem fase herda a da esquerda", () => {
    const r = comFases([{ posicao: 2, fase: null }, { posicao: 0, fase: null }, { posicao: 1, fase: "fechar" as const }, { posicao: 3, fase: "acompanhar" as const }]);
    assert.deepEqual(r.map((e) => e.fase), ["vender", "fechar", "fechar", "acompanhar"]);
});

test("esfria sem conversa nem mudança de etapa, e quem espera resposta nunca está frio", () => {
    assert.equal(estaEsfriando(lead({ ultima: msg(15 * DIA) }), 14, AGORA), true);
    assert.equal(estaEsfriando(lead({ ultima: msg(13 * DIA) }), 14, AGORA), false);
    assert.equal(estaEsfriando(lead({ ultima: msg(15 * DIA), etapaDesde: ha(2 * DIA) }), 14, AGORA), false);
    assert.equal(estaEsfriando(lead(cliente(3 * DIA)), 1, AGORA), false);
    // Depois de 7 dias não conta mais como espera (regra de Conversas) e volta a esfriar.
    assert.equal(esperaResposta(lead(cliente(8 * DIA)), AGORA), false);
    assert.equal(estaEsfriando(lead(cliente(8 * DIA)), 7, AGORA), true);
});

test("parado: 90 dias sem conversa, mas tarefa aberta segura o lead à vista", () => {
    assert.equal(estaParado(lead({ ultima: msg(91 * DIA) }), AGORA), true);
    assert.equal(estaParado(lead({ ultima: msg(89 * DIA) }), AGORA), false);
    assert.equal(estaParado(lead(), AGORA), true);
    assert.equal(estaParado(lead({ criadoEm: ha(DIA) }), AGORA), false);
    assert.equal(estaParado(lead({ ultima: msg(91 * DIA), tarefas: [tarefa("t")] }), AGORA), false);
    assert.equal(estaParado(lead({ ultima: msg(91 * DIA), tarefas: [tarefa("t", null, true)] }), AGORA), true);
});

test("prazo em português", () => {
    const r = (d: number) => rotuloDoPrazo(somarDias(HOJE, d), HOJE);
    assert.deepEqual([-3, -1, 0, 1, 2, 6].map(r), ["venceu há 3 dias", "venceu ontem", "hoje", "amanhã", "sexta", "terça"]);
    assert.equal(r(7), "6 jan 2027");
    assert.deepEqual([null, "2026-12-29", HOJE, "2027-01-01"].map((p) => situacaoDoPrazo(p, HOJE)), ["sem-data", "atrasada", "hoje", "futura"]);
});

test("próximo passo é a tarefa aberta que vence antes; sem prazo, a mais antiga", () => {
    assert.equal(proximoPasso([tarefa("a"), tarefa("b", "2027-01-05"), tarefa("c", "2027-01-02"), tarefa("d", "2026-01-01", true)])?.id, "c");
    assert.equal(proximoPasso([tarefa("a"), tarefa("b")])?.id, "a");
    assert.equal(proximoPasso([tarefa("a", null, true)]), null);
});

test("ordem: quem espera há mais tempo, atrasada, de hoje, conversa mais recente", () => {
    const l = [
        lead({ id: "antigo", ultima: msg(9 * DIA) }), lead({ id: "recente", ultima: msg(HORA) }), lead({ id: "hoje", ultima: msg(5 * DIA), tarefas: [tarefa("t", HOJE)] }),
        lead({ id: "atrasada", ultima: msg(6 * DIA), tarefas: [tarefa("t", "2026-12-01")] }), lead({ id: "espera1", ...cliente(HORA) }), lead({ id: "espera5", ...cliente(5 * HORA) }),
    ];
    assert.deepEqual(l.sort(ordemDoQuadro(AGORA)).map((x) => x.id), ["espera5", "espera1", "atrasada", "hoje", "recente", "antigo"]);
});

test("alertas", () => {
    assert.equal(passaNoFiltro(lead(cliente(HORA)), "espera", 14, AGORA), true);
    assert.equal(passaNoFiltro(lead(), "sem-passo", 14, AGORA), true);
    assert.equal(passaNoFiltro(lead({ tarefas: [tarefa("t")] }), "sem-passo", 14, AGORA), false);
    assert.equal(passaNoFiltro(lead({ tarefas: [tarefa("t", HOJE)] }), "atrasada", 14, AGORA), false);
    // 22h30 em São Paulo já é amanhã em UTC: a tarefa de hoje não pode virar atrasada.
    assert.equal(passaNoFiltro(lead({ tarefas: [tarefa("t", HOJE)] }), "atrasada", 14, Date.parse("2026-12-30T22:30:00-03:00")), false);
});

test("busca sem acento e por telefone", () => {
    assert.equal(buscaNoQuadro(lead(), "agua"), true);
    assert.equal(buscaNoQuadro(lead(), "(11) 90000"), true);
    assert.equal(buscaNoQuadro(lead(), "9 ano"), false);
    assert.equal(buscaNoQuadro(lead({ nome: null }), ""), true);
});

test("soma e ordem das etapas", () => {
    const p = (valor: number | null) => ({ passeio: { destino: null, data: null, alunos: null, valor } });
    assert.equal(somaDosPasseios([p(100.5), p(null), { passeio: null }]), 100.5);
    assert.equal(reais(118520.4), "R$ 118.520");
    assert.deepEqual(reordenar(["a", "b", "c"], "c", null), ["c", "a", "b"]);
    assert.deepEqual(reordenar(["a", "b", "c"], "a", "b"), ["b", "a", "c"]);
});
