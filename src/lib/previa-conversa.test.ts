import test from "node:test";
import assert from "node:assert/strict";
import { estaAguardando, nomeDaEtapa, tempoDeEspera, textoDaPrevia, type UltimaMensagem } from "./previa-conversa";

const msg = (p: Partial<UltimaMensagem>): UltimaMensagem => ({ texto: "Oi", tipo: "text", remetente: "cliente", remetenteNome: "Bia Souza", ...p });
const AGORA = Date.parse("2026-12-29T15:00:00Z");
const ha = (min: number) => new Date(AGORA - min * 60_000);

test("texto: quem falou e em uma linha só", () => {
    assert.equal(textoDaPrevia(msg({ texto: "Oi,\n\ntudo  bem?" })), "Oi, tudo bem?");
    assert.equal(textoDaPrevia(msg({ remetente: "equipe" })), "Você: Oi");
    assert.equal(textoDaPrevia(msg({}), true), "Bia: Oi");
    assert.equal(textoDaPrevia(msg({ remetenteNome: null }), true), "Oi");
});

test("mídia nunca mostra a URL", () => {
    assert.equal(textoDaPrevia(msg({ tipo: "image", texto: "https://x.dev/a.jpg|||Pátio" })), "Foto: Pátio");
    assert.equal(textoDaPrevia(msg({ tipo: "image", texto: "https://x.dev/a.jpg" })), "Foto");
    assert.equal(textoDaPrevia(msg({ tipo: "document", texto: "https://x.dev/a|||Proposta.pdf" })), "Proposta.pdf");
    assert.equal(textoDaPrevia(msg({ tipo: "audio", texto: "https://x.dev/a.ogg", remetente: "equipe" })), "Você: Áudio");
    assert.equal(textoDaPrevia(msg({ texto: "__DELETED_FOR_ALL__" })), "Mensagem apagada");
});

test("aguardando: só cliente, até 7 dias, nunca grupo", () => {
    const c = { esperandoDesde: ha(60), lastMessageAt: ha(30) };
    assert.equal(estaAguardando(c, false, AGORA), true);
    assert.equal(estaAguardando(c, true, AGORA), false);
    assert.equal(estaAguardando({ ...c, esperandoDesde: null }, false, AGORA), false);
    assert.equal(estaAguardando({ esperandoDesde: ha(12_000), lastMessageAt: ha(8 * 1440) }, false, AGORA), false);
});

test("tempo de espera", () => {
    assert.deepEqual([0, 5, 59, 60, 119, 1439, 1440, 4400].map((m) => tempoDeEspera(ha(m), AGORA)), ["agora", "5min", "59min", "1h", "1h", "23h", "1d", "3d"]);
});

test("etapa sai das maiúsculas sem perder acento", () => {
    assert.equal(nomeDaEtapa("NEGOCIAÇÃO"), "Negociação");
    assert.equal(nomeDaEtapa(" EXCURSÃO CONFIRMADA "), "Excursão confirmada");
});
