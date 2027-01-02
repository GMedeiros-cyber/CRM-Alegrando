import { test } from "node:test";
import assert from "node:assert/strict";
import { arrumarMensagem, chaveDoEnvio, chaveValida, DE_FABRICA, desconhecidos, horaEscolhida, lerPuladas, lerRegras, prazoDoLead, problemaDaMensagem, quandoSai, textoDasFotos, textoParaEscola, type Automaticas, type LeadAutomatico } from "./automaticas";
import { enviaAvaliacao, enviaFollowup } from "./followup-regra";
import { dentroDaJanelaFollowup, diasDesdeOPasseio } from "./hora-sao-paulo";
import { SETTING_DEFAULTS } from "./settings_helper";

const ID = "30000000-0000-4000-8000-000000000001";
const lead = (m: Partial<LeadAutomatico> = {}): LeadAutomatico => ({ id: ID, ultimo_passeio: "2027-03-10", followup_dias: 45, followup_hora: "09:00", followup_enviado: false, ...m });
const regras = (m: Partial<Automaticas> = {}): Automaticas => ({ ...DE_FABRICA, ...m });
/** 8h30 em São Paulo. */
const cedo = (dia: string) => new Date(`${dia}T11:30:00Z`), tarde = (dia: string) => new Date(`${dia}T15:00:00Z`);

test("sem nada guardado, vale o que o CRM sempre fez", () => {
    assert.deepEqual(lerRegras(null), DE_FABRICA);
    assert.deepEqual(lerRegras('{"avaliacao":{"ligada":false,"dias":2,"hora":"10:00"}}'), { avaliacao: { ligada: false, dias: 2, hora: "10:00" }, followup: DE_FABRICA.followup });
});

test("texto estragado lança, e não religa o que foi desligado", () => {
    for (const ruim of ["{", '{"followup":{"ligada":"sim","dias":45,"hora":"09:00"}}', '{"followup":{"ligada":true,"dias":0,"hora":"09:00"}}', '{"followup":{"ligada":true,"dias":45,"hora":"11:00"}}', '{"followup":null}']) assert.throws(() => lerRegras(ruim), ruim);
    assert.throws(() => lerPuladas("{}"));
});

test("escola sem prazo próprio acompanha o geral; com prazo próprio, não", () => {
    const r = regras({ avaliacao: { ligada: true, dias: 1, hora: "18:00" }, followup: { ligada: true, dias: 60, hora: "14:00" } });
    assert.deepEqual(prazoDoLead(lead(), r), { dias: 60, hora: "14:00", horaDaAvaliacao: "18:00" });
    assert.deepEqual(prazoDoLead(lead({ followup_dias: null, followup_hora: null }), r), { dias: 60, hora: "14:00", horaDaAvaliacao: "18:00" });
    assert.deepEqual(prazoDoLead(lead({ followup_dias: 30, followup_hora: "10:00:00" }), r), { dias: 30, hora: "10:00", horaDaAvaliacao: "10:00" });
    assert.equal(prazoDoLead(lead({ followup_hora: horaEscolhida("09:00") }), r).hora, "09:00", "quem escolhe 9h na ficha fica com 9h");
});

test("avaliação: aparece na fila até a hora do dia dela, e some depois", () => {
    assert.deepEqual(quandoSai("avaliacao", lead(), DE_FABRICA, tarde("2027-03-10")), { dia: "2027-03-11", hora: "09:00" });
    assert.deepEqual(quandoSai("avaliacao", lead(), DE_FABRICA, cedo("2027-03-11")), { dia: "2027-03-11", hora: "09:00" });
    assert.equal(quandoSai("avaliacao", lead(), DE_FABRICA, tarde("2027-03-11")), null);
});

test("voltar a falar: no vencimento, na rodada seguinte enquanto dá, e nunca depois da tolerância", () => {
    assert.deepEqual(quandoSai("followup", lead(), DE_FABRICA, tarde("2027-03-20")), { dia: "2027-04-24", hora: "09:00" });
    assert.deepEqual(quandoSai("followup", lead(), DE_FABRICA, cedo("2027-04-26")), { dia: "2027-04-26", hora: "09:00" });
    assert.deepEqual(quandoSai("followup", lead(), DE_FABRICA, tarde("2027-04-26")), { dia: "2027-04-27", hora: "09:00" });
    assert.deepEqual(quandoSai("followup", lead(), DE_FABRICA, cedo("2027-05-01")), { dia: "2027-05-01", hora: "09:00" });
    assert.equal(quandoSai("followup", lead(), DE_FABRICA, tarde("2027-05-01")), null);
    assert.equal(quandoSai("followup", lead({ followup_enviado: true }), DE_FABRICA, tarde("2027-03-20")), null);
});

test("o que a fila promete é o que o cron faz naquele dia e hora", () => {
    for (const r of [DE_FABRICA, regras({ avaliacao: { ligada: true, dias: 3, hora: "16:00" }, followup: { ligada: true, dias: 30, hora: "18:00" } })]) for (const l of [lead(), lead({ followup_dias: 20, followup_hora: "12:00" })]) {
        const p = prazoDoLead(l, r);
        for (const tipo of ["avaliacao", "followup"] as const) {
            const q = quandoSai(tipo, l, r, tarde("2027-03-10"))!, quando = new Date(`${q.dia}T${q.hora}:00-03:00`), dias = diasDesdeOPasseio(l.ultimo_passeio, quando);
            assert.ok(tipo === "avaliacao" ? enviaAvaliacao(dias, r.avaliacao.dias) && dentroDaJanelaFollowup(p.horaDaAvaliacao, quando) : enviaFollowup(dias, p.dias, false) && dentroDaJanelaFollowup(p.hora, quando), `${tipo} em ${q.dia} ${q.hora}`);
        }
    }
});

test("pular vale para um passeio só, e a lista ignora o que não é envio", () => {
    const c = chaveDoEnvio("avaliacao", ID, "2027-03-10T00:00:00");
    assert.equal(c, `avaliacao|${ID}|2027-03-10`);
    assert.ok(chaveValida(c));
    assert.ok(!chaveValida("followup|1|2027-03-10"));
    assert.deepEqual([...lerPuladas(JSON.stringify([c, "lixo", 3]))], [c]);
    assert.notEqual(c, chaveDoEnvio("avaliacao", ID, "2027-05-02"));
});

// O formato do texto que está no ar hoje, com o endereço trocado por um inventado.
const FOTOS_DE_HOJE = "Olá {nome}! 😊\nFoi um prazer receber o seu grupo.\nDeixe uma avaliação, o link está aqui: {https://forms.gle/EXEMPLO}";

test("fotos: o link que a equipe cola sempre chega, mesmo com o modelo sem ele", () => {
    const t = textoDasFotos(FOTOS_DE_HOJE, "Escola Monte Verde", "https://drive.google.com/abc")!;
    assert.match(t, /As fotos do passeio estão aqui: https:\/\/drive\.google\.com\/abc$/);
    assert.match(t, /o link está aqui: https:\/\/forms\.gle\/EXEMPLO\n/, "sem as chaves em volta");
    assert.equal(textoDasFotos(SETTING_DEFAULTS.pos_passeio_mensagem, "Escola Monte Verde", "https://x"), "Olá Escola Monte Verde! 🎉 Foi um prazer ter você no passeio! Caso queira ver as fotos ou deixar uma avaliação, o link está aqui: https://x", "modelo certo não muda");
    assert.equal(textoDasFotos("Olá {nome}! {link}", "  ", "https://x"), null, "sem nome sairia 'Olá !'");
});

test("contato sem nome recebe o cumprimento inteiro, sem buraco", () => {
    assert.equal(textoParaEscola("Olá {{nome}}! 😊\n{link_google}", null, "https://g"), "Olá! 😊\nhttps://g");
    assert.equal(textoParaEscola("Oi, {nome}, tudo bem?", " ", "https://g"), "Oi, tudo bem?");
    assert.equal(textoParaEscola("Oi, {nome}!", "Colégio Sol", "https://g"), "Oi, Colégio Sol!");
});

test("aponta o que está errado e o conserto resolve", () => {
    const p = problemaDaMensagem("pos_passeio_mensagem", FOTOS_DE_HOJE)!;
    assert.equal(p.como, "arrumar");
    assert.match(p.texto, /entre chaves.*link das fotos/);
    assert.equal(problemaDaMensagem("pos_passeio_mensagem", arrumarMensagem("pos_passeio_mensagem", FOTOS_DE_HOJE)), null);
    assert.match(problemaDaMensagem("avaliacao_mensagem", "Oi, {nome}! Avalie a gente.")!.texto, /link do Google/);
    assert.equal(problemaDaMensagem("avaliacao_mensagem", "Oi, {{nome}}! {{link}}"), null, "os dois nomes do link valem");
    assert.equal(problemaDaMensagem("followup_mensagem", "Oi, {nome}! Já pensaram no próximo?"), null);
    assert.match(problemaDaMensagem("followup_mensagem", `Olá {nome}!${"\n\nSua opinião é importante para nós."  .repeat(6)}`)!.texto, /7 parágrafos.*já foi pedida/);
    assert.equal(problemaDaMensagem("avaliacao_mensagem", SETTING_DEFAULTS.avaliacao_mensagem), null, "o texto de fábrica não leva puxão de orelha");
    assert.deepEqual(desconhecidos("aniversario_mensagem", "Oi {nome} {nmoe} {link}"), ["{nmoe}", "{link}"]);
});
