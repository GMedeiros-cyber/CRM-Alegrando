import { test } from "node:test";
import assert from "node:assert/strict";
import PizZip from "pizzip";
import { camposDaFolha, folhaDoModelo } from "./contrato-previa";

const word = (corpo: string) => { const z = new PizZip(); z.file("word/document.xml", `<w:document><w:body>${corpo}</w:body></w:document>`); return z.generate({ type: "uint8array" }); };
const r = (t: string, b = false) => `<w:r>${b ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${t}</w:t></w:r>`;

test("a folha traz o texto e os campos no lugar, sem o aviso de quando falta", () => {
    const f = folhaDoModelo(word([
        `<w:p w:rsidR="1"><w:pPr><w:jc w:val="center"/></w:pPr>${r("CONTRATO", true)}</w:p>`,
        `<w:p>${r("De um lado, {#esc")}${r("ola}{escola}{/escola}{^escola}")}${r("[PREENCHER]")}${r("{/escola}, CNPJ {cnpj} &amp; cia.")}</w:p>`,
        "<w:p><w:pPr/></w:p>", `<w:p>${r("   ")}</w:p>`,
        `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr>${r("Ingresso")}</w:p>`,
        `<w:tbl><w:tr><w:tc><w:p>${r("Na tabela: {destino}")}</w:p></w:tc></w:tr></w:tbl>`,
    ].join("")));
    assert.deepEqual(f, [
        { tipo: "titulo", centro: true, partes: [{ t: "CONTRATO" }] },
        { tipo: "texto", centro: false, partes: [{ t: "De um lado, " }, { campo: "escola" }, { t: ", CNPJ " }, { campo: "cnpj" }, { t: " & cia." }] },
        { tipo: "item", centro: false, partes: [{ t: "Ingresso" }] },
        { tipo: "texto", centro: false, partes: [{ t: "Na tabela: " }, { campo: "destino" }] },
    ]);
    assert.deepEqual(camposDaFolha(f), ["escola", "cnpj", "destino"]);
});

test("um trecho aberto num parágrafo e fechado em outro", () => {
    assert.deepEqual(folhaDoModelo(word(`<w:p>${r("{#observacoes}Obs.:")}</w:p><w:p>${r("{observacoes}{/observacoes}{^observacoes}")}</w:p><w:p>${r("Sem observações")}</w:p><w:p>${r("{/observacoes}Fim")}</w:p>`)).map((l) => l.partes), [[{ t: "Obs.:" }], [{ campo: "observacoes" }], [{ t: "Fim" }]]);
});
