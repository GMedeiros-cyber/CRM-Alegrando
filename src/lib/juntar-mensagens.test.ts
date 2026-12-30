import test from "node:test";
import assert from "node:assert/strict";
import type { LeadMessage } from "@/lib/actions/leads";
import { juntarMensagens, type Mexidas } from "./juntar-mensagens";

const m = (id: string, content: string, seg = 0, extra: Partial<LeadMessage> = {}) =>
    ({ id, content, senderType: "equipe", senderName: null, mediaType: "text", createdAt: new Date(1_000_000 + seg * 1000), createdBy: "u", ...extra }) as LeadMessage;
const textos = (l: LeadMessage[]) => l.map((x) => x.content);
const DESDE = 100_000;
const mexidas = (...x: [string, number, "tela" | "aviso" | "apagada"][]): Mexidas => new Map(x.map(([id, em, por]) => [id, { em, por }]));
const juntar = (tela: LeadMessage[], pagina: LeadMessage[], mx: Mexidas = new Map(), paginaCheia = false) => juntarMensagens(tela, pagina, { paginaCheia, mexidas: mx, desde: DESDE });

test("edição feita pouco antes ou durante a leitura não volta ao texto antigo", () => {
    const antes = m("a", "Que lindo"), depois = m("a", "Que lindo, adorei");
    assert.deepEqual(textos(juntar([depois], [antes], mexidas(["a", DESDE - 150, "tela"]))), ["Que lindo, adorei"]);
    assert.deepEqual(textos(juntar([depois], [antes], mexidas(["a", DESDE + 50, "aviso"]))), ["Que lindo, adorei"]);
});

test("mudança antiga perde para o servidor, que pode ter algo mais novo", () => {
    const tela = m("a", "velho"), servidor = m("a", "novo");
    assert.deepEqual(textos(juntar([tela], [servidor])), ["novo"]);
    assert.deepEqual(textos(juntar([tela], [servidor], mexidas(["a", DESDE - 60_000, "tela"]))), ["novo"]);
    assert.deepEqual(textos(juntar([tela], [servidor], mexidas(["a", DESDE - 1, "aviso"]))), ["novo"]);
});

test("mensagem que chegou durante a leitura fica; a que sumiu do banco sai", () => {
    const pagina = [m("a", "oi")];
    assert.deepEqual(textos(juntar([m("a", "oi"), m("b", "cheguei", 5)], pagina, mexidas(["b", DESDE + 10, "aviso"]))), ["oi", "cheguei"]);
    assert.deepEqual(textos(juntar([m("a", "oi"), m("b", "apagada no celular", 5)], pagina)), ["oi"]);
});

test("mensagem apagada não reaparece com uma leitura de antes", () => {
    assert.deepEqual(textos(juntar([m("a", "oi")], [m("a", "oi"), m("b", "apagada", 5)], mexidas(["b", DESDE + 10, "apagada"]))), ["oi"]);
});

test("página cheia guarda as antigas já carregadas, sem repetir", () => {
    const pagina = [m("b", "dois", 10), m("c", "três", 20)];
    assert.deepEqual(textos(juntar([m("a", "um"), m("b", "dois", 10)], pagina, new Map(), true)), ["um", "dois", "três"]);
});

test("cada gravada fecha um balão só, e o que falhou continua", () => {
    const tela = [m("optimistic-1", "Ok"), m("optimistic-2", "Ok"), m("optimistic-3", "Ok", 0, { _failed: true })];
    assert.deepEqual(juntar(tela, [m("a", "Ok")]).map((x) => x.id), ["a", "optimistic-2", "optimistic-3"]);
});
