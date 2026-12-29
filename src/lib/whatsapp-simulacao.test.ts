import test from "node:test";
import assert from "node:assert/strict";
import { respostaSimulada, simulacaoLigada, zapiDeMentira } from "./whatsapp/simulacao";

const LIGADA = { WHATSAPP_SIMULADO: "true", NODE_ENV: "development" };

test("liga só em desenvolvimento e com a variável", () => {
    assert.equal(simulacaoLigada(LIGADA), true);
    assert.equal(simulacaoLigada({ NODE_ENV: "development" }), false);
    assert.equal(simulacaoLigada({ ...LIGADA, WHATSAPP_SIMULADO: "1" }), false);
});

test("nunca liga em produção nem na Vercel, mesmo com a variável esquecida", () => {
    assert.equal(simulacaoLigada({ ...LIGADA, NODE_ENV: "production" }), false);
    assert.equal(simulacaoLigada({ ...LIGADA, VERCEL: "1" }), false);
    assert.equal(simulacaoLigada({ WHATSAPP_SIMULADO: "true" }), false);
});

test("a Z-API de mentira só existe na própria máquina e em desenvolvimento", () => {
    const url = "http://127.0.0.1:5000";
    assert.equal(zapiDeMentira({ ...LIGADA, WHATSAPP_SIMULADO_URL: url }), url);
    assert.equal(zapiDeMentira({ ...LIGADA, WHATSAPP_SIMULADO_URL: "http://exemplo.com" }), null);
    assert.equal(zapiDeMentira({ ...LIGADA, WHATSAPP_SIMULADO_URL: "http://127.0.0.1:5000@exemplo.com" }), null);
    assert.equal(zapiDeMentira({ ...LIGADA, NODE_ENV: "production", WHATSAPP_SIMULADO_URL: url }), null);
    assert.equal(zapiDeMentira({ NODE_ENV: "development", WHATSAPP_SIMULADO_URL: url }), null);
});

test("cada envio devolve um messageId diferente", async () => {
    const url = "https://api.z-api.io/instances/x/token/y/send-text";
    const a = await respostaSimulada(url).json();
    const b = await respostaSimulada(url).json();
    assert.match(a.messageId, /^simulado-/);
    assert.notEqual(a.messageId, b.messageId);
});

test("a edição passa na conferência de configuração e a foto vem vazia", async () => {
    const base = "https://api.z-api.io/instances/x/token/y";
    const me = await respostaSimulada(`${base}/me`).json();
    assert.equal(me.receiveCallbackSentByMe, true);
    assert.ok(me.receivedAndDeliveryCallbackUrl);
    assert.equal((await respostaSimulada(`${base}/profile-picture?phone=5511`).json()).link, null);
});
