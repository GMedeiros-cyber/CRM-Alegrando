import test from "node:test";
import assert from "node:assert/strict";
import { acharTermo, pedacos, telefoneLegivel, textoDaCitacao, textoParaCopiar, textoVisivel } from "./texto-mensagem";

test("copiar e citar nunca levam url|||legenda", () => {
    const foto = { content: "https://x.dev/a.jpg|||Pátio", mediaType: "image" };
    assert.equal(textoParaCopiar(foto), "Pátio");
    assert.equal(textoParaCopiar({ content: "https://x.dev/a.ogg", mediaType: "audio" }), "https://x.dev/a.ogg");
    assert.equal(textoParaCopiar({ content: "a\nb", mediaType: "text" }), "a\nb");
    assert.equal(textoVisivel(foto), "Foto: Pátio");
    assert.equal(textoDaCitacao("https://x.dev/a.jpg|||Pátio"), "Foto: Pátio");
    assert.equal(textoDaCitacao("https://x.dev/a.ogg"), "Áudio");
    assert.equal(textoDaCitacao("https://x.dev/h|||Proposta.pdf"), "Proposta.pdf");
    assert.equal(textoDaCitacao("https://alegrando.com.br"), "https://alegrando.com.br");
    assert.equal(textoDaCitacao("Veja https://x.dev/a.jpg"), "Veja https://x.dev/a.jpg");
});

test("links: pontuação da frase fica fora", () => {
    assert.deepEqual(pedacos("Veja https://a.com/b. Ok"), [
        { tipo: "texto", valor: "Veja " },
        { tipo: "link", valor: "https://a.com/b", href: "https://a.com/b" },
        { tipo: "texto", valor: ". Ok" },
    ]);
    assert.deepEqual(pedacos("(www.a.com.br)")[1], { tipo: "link", valor: "www.a.com.br", href: "https://www.a.com.br" });
    assert.equal(pedacos("https://a.com/x_(1)")[0].valor, "https://a.com/x_(1)");
    assert.equal(pedacos("javascript:alert(1)")[0].tipo, "texto");
});

test("negrito, itálico e riscado como no WhatsApp", () => {
    assert.deepEqual(pedacos("Total: *R$ 118* por _aluno_"), [
        { tipo: "texto", valor: "Total: " },
        { tipo: "negrito", valor: "R$ 118" },
        { tipo: "texto", valor: " por " },
        { tipo: "italico", valor: "aluno" },
    ]);
    for (const t of ["2 * 3 * 4", "nome_do_arquivo_final", "* item", "a*b*c"]) {
        assert.deepEqual(pedacos(t), [{ tipo: "texto", valor: t }], t);
    }
    assert.equal(pedacos("x_y https://a.com/p_q_r").at(-1)?.valor, "https://a.com/p_q_r");
});

test("nenhuma letra se perde, exceto as marcas", () => {
    const t = "Oi *tudo* bem? https://a.com, ok\n~não~ _sim_";
    assert.equal(pedacos(t).map((p) => p.valor).join(""), "Oi tudo bem? https://a.com, ok\nnão sim");
});

test("busca ignora acento e caixa, e destaca o trecho certo", () => {
    const t = "Excursão da EXCURSAO";
    assert.deepEqual(acharTermo(t, "excursão").map(([a, b]) => t.slice(a, b)), ["Excursão", "EXCURSAO"]);
    assert.deepEqual(acharTermo("ação", "cao").map(([a, b]) => "ação".slice(a, b)), ["ção"]);
    assert.deepEqual(acharTermo("abc", "  "), []);
    assert.deepEqual(acharTermo("a.b", "."), [[1, 2]]);
});

test("telefone legível", () => {
    assert.equal(telefoneLegivel("5511987654321"), "+55 11 98765-4321");
    assert.equal(telefoneLegivel("551134567890"), "+55 11 3456-7890");
    assert.equal(telefoneLegivel("120363000-group"), "120363000-group");
});
