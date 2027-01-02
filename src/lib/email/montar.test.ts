import assert from "node:assert/strict";
import { test } from "node:test";
import { htmlParaTexto } from "./format";
import { comNome, faltaNoEmail, miolo, montarEmail, type Conteudo } from "./montar";

const C: Conteudo = { assunto: "{escola}, vamos ao Zoológico?", texto: "Oi, {escola}, tudo bem?\n\n- Um\n- Dois\n\nVeja **isto** em https://alegrando.com.br.", fim: "Um abraço,\nEquipe", bloco: { titulo: "Zoo <3", itens: ["Ingresso", " "], imagem: "zoo", botao: { texto: "Quero", link: "https://x.com/a?b=1&c=2" } } };
const montar = (c: Partial<Conteudo> = {}, como = {}) => montarEmail({ ...C, ...c }, { nome: "Colégio Sol", base: "https://crm", sair: "https://crm/sair/1", ...como });

test("o nome entra em todo lugar, e sem nome a frase se fecha", () => {
    assert.match(montar(), />Colégio Sol, vamos ao Zoológico\?<.*Oi, Colégio Sol, tudo bem\?/s);
    assert.equal(comNome(C.assunto, null), "Vamos ao Zoológico?");
    assert.equal(comNome("Oi, {escola}, tudo bem?", null), "Oi, tudo bem?");
    assert.equal(comNome("Bom dia, {escola}!", null), "Bom dia!");
    assert.equal(comNome("Para a {escola}", null), "Para a sua escola");
    assert.doesNotMatch(montar({}, { nome: null }), /\{escola\}|, ,/);
});
test("nada do que se digita vira marcação", () => {
    const h = montar({ assunto: "<b>oi</b>", texto: `<img src=x onerror=alert(1)> "aspas"`, bloco: { titulo: `"><script>`, itens: ["<i>"], imagem: `x" onerror="1`, botao: { texto: "x", link: "javascript:alert(1)" } } }, { nome: `<script>"Sol"` });
    assert.doesNotMatch(h, /<script|<img src=x|<b>oi|<i>|javascript:|onerror="1/);
    assert.match(h, /&lt;script&gt;/);
});
test("lista, negrito, link, quadro e botão", () => {
    const h = montar();
    assert.match(h, /<ul[^>]*><li[^>]*>Um<\/li><li[^>]*>Dois<\/li><\/ul>/);
    assert.match(h, /<strong>isto<\/strong> em <a href="https:\/\/alegrando\.com\.br"[^>]*>https:\/\/alegrando\.com\.br<\/a>\./);
    assert.match(h, /src="https:\/\/crm\/emails\/zoo\.png"/);
    assert.match(h, /href="https:\/\/x\.com\/a\?b=1&amp;c=2"/);
    assert.equal(h.match(/&#9679;/g)?.length, 1);
});
test("para uma pessoa só não tem logo nem rodapé; para a lista, sempre tem a saída", () => {
    assert.match(montar(), /href="https:\/\/crm\/sair\/1"/);
    const s = montar({ bloco: null }, { sair: null, simples: true });
    assert.doesNotMatch(s, /logo\.png|Sair da lista/);
});
test("a conversa do CRM mostra só o que foi escrito", () => {
    const t = htmlParaTexto(miolo(montar({ bloco: null })));
    assert.match(t, /^Oi, Colégio Sol, tudo bem\?/);
    assert.doesNotMatch(t, /Sair da lista|20 anos|vamos ao Zoológico/);
    assert.equal(miolo("<p>antigo</p>"), "<p>antigo</p>");
});
test("o que falta para mandar", () => {
    assert.equal(faltaNoEmail(C), null);
    assert.equal(faltaNoEmail({ ...C, assunto: " " }), "Falta o assunto.");
    assert.equal(faltaNoEmail({ ...C, texto: "", fim: "" }), "Falta o texto.");
    assert.equal(faltaNoEmail({ ...C, bloco: { ...C.bloco!, botao: { texto: "Quero", link: "x" } } }), "O botão está sem um link que funcione.");
});
