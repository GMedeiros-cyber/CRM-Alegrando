import assert from "node:assert/strict";
import { test } from "node:test";
import type { EmailThreadMessage } from "@/lib/types/email";
import { ehAutomatica, ehDevolucao, emailNoTexto, enderecoCerto, escolher, grupoDaConversa, horarios, lerEnderecos, proximaManha, proximoDiaUtil, publicoDaEtiqueta, quandoSai, situacaoDoEnvio, type Contato } from "./correio";

test("quem devolve e quem responde sozinho não conta como resposta", () => {
    assert.ok(ehDevolucao("Mailer-Daemon@googlemail.com", null) && ehDevolucao("x@y.com", "Undeliverable: convite") && !ehDevolucao("marina@escola.com.br", "Re: convite"));
    assert.ok(ehAutomatica("Resposta automática: férias") && ehAutomatica("Automatic reply: Convite") && !ehAutomatica("Re: resposta automática do portão"));
    const r = (from_email: string, subject: string) => [{ from_email, subject }];
    assert.equal(situacaoDoEnvio("sent", r("a@b.com", "Re: oi")), "respondeu");
    assert.equal(situacaoDoEnvio("sent", r("a@b.com", "Resposta automática: oi")), "chegou");
    assert.equal(situacaoDoEnvio("sent", r("mailer-daemon@x.com", "falha")), "nao");
    // Voltou de um endereço e respondeu de outro: respondeu.
    assert.equal(situacaoDoEnvio("sent", [...r("mailer-daemon@x.com", "falha"), ...r("a@b.com", "Re: oi")]), "respondeu");
    assert.deepEqual((["pending", "scheduled", "failed", "canceled", "sent"] as const).map((s) => situacaoDoEnvio(s, [])), ["fila", "fila", "nao", "parado", "chegou"]);
});
test("a conversa cai no grupo de quem tem de agir", () => {
    const m = (direcao: "enviado" | "recebido", x: Partial<EmailThreadMessage> = {}) => ({ direcao, devolucao: false, automatica: false, ...x }) as EmailThreadMessage, g = (status: "sent" | "scheduled" | "failed" | "canceled", ...messages: EmailThreadMessage[]) => grupoDaConversa({ status, messages });
    assert.equal(g("sent", m("enviado")), "escola");
    assert.equal(g("sent", m("enviado"), m("recebido")), "responder");
    assert.equal(g("sent", m("enviado"), m("recebido"), m("enviado")), "escola");
    assert.equal(g("sent", m("enviado"), m("recebido", { automatica: true })), "escola");
    assert.equal(g("sent", m("enviado"), m("recebido", { devolucao: true })), "voltou");
    assert.equal(g("failed", m("enviado")), "voltou");
    assert.equal(g("scheduled", m("enviado")), "programado");
    assert.equal(g("canceled", m("enviado")), null);
});
test("endereços colados de qualquer jeito, com o nome quando vem junto", () => {
    const r = lerEnderecos(`Colégio Sol; direcao@sol.com.br
"Escola Lua" <contato@lua.com.br>, Ana <ana@lua.com.br>
E-mail: secretaria@mar.com.br\tEscola do Mar
DIRECAO@sol.com.br   solto@x.com, outro@y.com.br;
vila@gmial.com  escola@terra.con.br`);
    assert.deepEqual(r.bons, [
        { email: "direcao@sol.com.br", nome: "Colégio Sol" }, { email: "contato@lua.com.br", nome: "Escola Lua" }, { email: "ana@lua.com.br", nome: "Ana" }, { email: "secretaria@mar.com.br", nome: "Escola do Mar" }, { email: "solto@x.com", nome: null }, { email: "outro@y.com.br", nome: null },
    ]);
    assert.deepEqual(r.errados, [{ texto: "vila@gmial.com", certo: "vila@gmail.com" }, { texto: "escola@terra.con.br", certo: "escola@terra.com.br" }]);
    assert.deepEqual(lerEnderecos("nada aqui"), { bons: [], errados: [] });
});
test("só corrige erro conhecido", () => {
    for (const [errado, certo] of [["a@gmail.con", "a@gmail.com"], ["a@gmail.com.br", "a@gmail.com"], ["a@hotmal.com", "a@hotmail.com"], ["a@outlok.com", "a@outlook.com"], ["a@yaho.com.br", "a@yahoo.com.br"], ["a@escola.combr", "a@escola.com.br"], ["a@escola..com.br", "a@escola.com.br"]]) assert.equal(enderecoCerto(errado), certo);
    for (const bom of ["a@gmail.com", "a@hotmail.com.br", "a@yahoo.com.br", "a@conexao.com.br", "a@escola.sp.gov.br", "A@Gmail.com"]) assert.equal(enderecoCerto(bom), null, bom);
});
test("o e-mail dentro de uma mensagem do WhatsApp", () => {
    assert.equal(emailNoTexto("Pode mandar em *Direcao@Sol.com.br*, obrigada!"), "direcao@sol.com.br");
    assert.equal(emailNoTexto("anota: vila@gmial.com."), "vila@gmail.com");
    assert.equal(emailNoTexto("manda no contato@alegrando.com.br"), null);
    assert.equal(emailNoTexto("vejo vocês @ amanhã"), null);
});
test("a manhã seguinte pula fim de semana e feriado", () => {
    assert.equal(proximoDiaUtil("2027-01-01"), "2027-01-04");
    assert.equal(proximoDiaUtil("2027-04-20"), "2027-04-22");
    // Uma da manhã de sábado em UTC ainda é sexta em São Paulo.
    assert.equal(proximaManha(new Date("2027-01-09T01:00:00Z")).toISOString(), "2027-01-11T11:30:00.000Z");
});
test("aos poucos: o tanto por dia, só em dia útil e na mesma hora", () => {
    const h = horarios(5, new Date("2027-01-08T17:00:00Z"), 2).map((d) => d!.toISOString());
    assert.deepEqual(h, ["2027-01-08T17:00:00.000Z", "2027-01-08T17:00:00.000Z", "2027-01-11T17:00:00.000Z", "2027-01-11T17:00:00.000Z", "2027-01-12T17:00:00.000Z"]);
    const agora = horarios(3, null, 2);
    assert.deepEqual(agora.map((d) => d === null), [true, true, false]);
    assert.match(agora[2]!.toISOString(), /T11:30:00/);
});
test("quando sai, do jeito que se fala", () => {
    const agora = new Date("2027-01-04T12:00:00Z"), d = (s: string) => quandoSai(s, agora);
    assert.deepEqual([d("2027-01-04T18:30:00Z"), d("2027-01-05T11:30:00Z"), d("2027-01-08T11:00:00Z"), d("2027-02-10T11:30:00Z"), d("2026-12-30T11:30:00Z")], ["hoje, 15h30", "amanhã, 8h30", "sexta, 8h", "10 de fevereiro, 8h30", "30 de dezembro, 8h30"]);
});
test("as etiquetas da equipe viram públicos, e as escolhas somam", () => {
    assert.deepEqual(["GUARULHOS  - PARTICULAR", "ESCOLA PÚBLICA - BARUERI", "POÁ  PÚBLICA", "TRANSPORTADOR ESCOLAR", "AGÊNCIA", "NOVO LEAD"].map(publicoDaEtiqueta), ["particular", "publica", "publica", "transportador", "agencia", null]);
    const c = (id: string, etiquetas: string[], passeou = false) => ({ id, etiquetas, passeou }) as Contato, todos = [c("a", ["e1"]), c("b", ["e2"]), c("c", ["e3"], true), c("d", [])], nomes = [{ id: "e1", nome: "POÁ - PARTICULAR" }, { id: "e2", nome: "AGÊNCIA" }, { id: "e3", nome: "NOVO LEAD" }], base = { publicos: [], passearam: false, etiquetas: [], leads: [], lembra: null };
    const ids = (p: object) => escolher(todos, nomes, { ...base, ...p }).map((x) => x.id).join("");
    assert.deepEqual([ids({}), ids({ publicos: ["particular"] }), ids({ publicos: ["particular", "agencia"] }), ids({ passearam: true, leads: ["d"] }), ids({ etiquetas: ["e3"] })], ["", "a", "ab", "cd", "c"]);
});
