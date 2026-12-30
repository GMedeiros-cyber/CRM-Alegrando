import test from "node:test";
import assert from "node:assert/strict";
import { camposMudados, contratoEmDestaque, dataCurta, FORM_VAZIO, formDe, juntarComServidor, linkCompleto, paraGravar, situacaoFollowup } from "./ficha";
import { enviaFollowup } from "./followup-regra";
import type { Contrato } from "./actions/contratos";

test("grava só o que mudou, e vazio vira null", () => {
    const salvo = { ...FORM_VAZIO, nome: "Escola", cnpj: "1", kanbanColumnId: "a" };
    const form = { ...salvo, nome: " Escola Nova ", cnpj: "" };
    const campos = camposMudados(form, salvo);
    assert.deepEqual(paraGravar(form, campos), { nome: "Escola Nova", cnpj: null });
    assert.deepEqual(camposMudados(salvo, salvo), []);
});

test("o que o servidor decide nunca é gravado pela tela", () => {
    assert.deepEqual(camposMudados({ ...FORM_VAZIO, ultimoPasseio: "2027-01-01", followupEnviado: true }, FORM_VAZIO), []);
});

test("formDe troca null pelo padrão", () => {
    const f = formDe({ nome: null, followupDias: null, email: "a@b.com" });
    assert.equal(f.nome, "");
    assert.equal(f.followupDias, 45);
    assert.equal(f.email, "a@b.com");
});

test("resposta do servidor não apaga o que está sendo digitado", () => {
    const salvo = { ...FORM_VAZIO, nome: "Antigo", endereco: "Rua 1" };
    const tela = { ...salvo, nome: "Digitan" };
    const r = juntarComServidor(tela, salvo, { ...salvo, nome: "Outra pessoa mudou", endereco: "Rua 2" }, { nome: 5 }, 10);
    assert.equal(r.form.nome, "Digitan");
    assert.equal(r.form.endereco, "Rua 2");
    assert.deepEqual(camposMudados(r.form, r.salvo), ["nome"], "continua pendente de gravar");
});

test("resposta que saiu antes da gravação não traz o valor velho de volta", () => {
    const depois = { ...FORM_VAZIO, nome: "Novo, já gravado" };
    const r = juntarComServidor(depois, depois, { ...FORM_VAZIO, nome: "Velho" }, { nome: 20 }, 10);
    assert.equal(r.form.nome, "Novo, já gravado");
    assert.deepEqual(camposMudados(r.form, r.salvo), []);
});

test("passeio em destaque", () => {
    const c = (id: string, dataPasseio: string | null) => ({ id, dataPasseio }) as Contrato;
    const id = (...l: Contrato[]) => contratoEmDestaque(l, "2027-02-01")?.id;
    assert.equal(id(c("longe", "2027-09-01"), c("perto", "2027-03-01"), c("foi", "2026-01-01")), "perto");
    assert.equal(id(c("hoje", "2027-02-01"), c("depois", "2027-02-02")), "hoje");
    assert.equal(id(c("velho", "2025-01-01"), c("recente", "2026-01-01"), c("sem", null)), "recente");
    assert.equal(id(c("sem", null)), "sem");
    assert.equal(id(), undefined);
});

test("follow-up: a tela promete exatamente o que o cron faz", () => {
    const f = { ultimoPasseio: "2027-03-13", followupDias: 45, followupEnviado: false, followupEnviadoEm: "" };
    assert.deepEqual(situacaoFollowup(f, new Date("2027-03-14T12:00:00Z")), { tipo: "programado", dia: "2027-04-27" });
    for (let d = 40; d < 60; d++) {
        const quando = new Date(Date.UTC(2027, 2, 13 + d, 15));
        const s = situacaoFollowup(f, quando).tipo;
        assert.equal(s === "perdido", d > 45 && !enviaFollowup(d, 45, false), `D+${d}`);
    }
    assert.equal(situacaoFollowup({ ...f, ultimoPasseio: "" }, new Date()).tipo, "sem-passeio");
    assert.equal(situacaoFollowup({ ...f, followupEnviado: true }, new Date()).tipo, "enviado");
});

test("textos", () => {
    assert.equal(linkCompleto(" instagram.com/x "), "https://instagram.com/x");
    assert.equal(linkCompleto("http://a.com"), "http://a.com");
    assert.equal(linkCompleto(""), "");
    assert.equal(dataCurta("2027-03-13", "2027-01-01"), "13 mar");
    assert.equal(dataCurta("2028-03-13", "2027-01-01"), "13 mar 2028");
});
