import { test } from "node:test";
import assert from "node:assert/strict";
import { agrupar, desenhoDo, lerPasseio, partesDoTexto, textoDasPartes } from "./passeio";

// O formato do catálogo de verdade, com nomes e preços inventados.
const ZOO = `# Zoo do Bosque

## Descrição
São 40 hectares. Indicado para todas as idades.

## Pacote Incluso
- Ingresso
- Transporte executivo (mín. 35 pagantes, máx. 42 por ônibus — 46 lugares)
- Para abrir segundo ônibus: mínimo 30 alunos
- 1 professor cortesia a cada 10 alunos

## Valores
- Visita livre: R$ 166,90 por aluno
- Visita guiada (2h) + passeio livre: R$ 1.186,90 por aluno
- Professores excedentes (até 5): R$ 77,00 | Mais de 5: R$ 110,00
- Ônibus executivo: R$ 1.700,00 (46 lugares)`;

test("reparte a ficha e separa o que é só da equipe", () => {
    const f = lerPasseio(ZOO);
    assert.equal(f.descricao, "São 40 hectares. Indicado para todas as idades.");
    assert.deepEqual(f.incluso, ["Ingresso", "Transporte executivo", "1 professor cortesia a cada 10 alunos"]);
    assert.deepEqual(f.equipe, ["Mín. 35 pagantes, máx. 42 por ônibus — 46 lugares", "Para abrir segundo ônibus: mínimo 30 alunos", "Ônibus executivo: R$ 1.700,00 (46 lugares)"]);
    assert.deepEqual(f.valores.map((v) => [v.nome, v.valor]), [["Visita livre", "R$ 166,90"], ["Visita guiada (2h) + passeio livre", "R$ 1.186,90"], ["Professores excedentes (até 5)", "R$ 77,00 | Mais de 5: R$ 110,00"]]);
    assert.equal(f.deReais, 166.9, "professor a mais não é o preço do passeio");
    assert.equal(f.falta, null);
});

test("valores por semestre, por pessoa, com recado e com comissão", () => {
    const f = lerPasseio("# X\n\n## Pacote Incluso\n- Ingresso\n\n## Valores\n**1º semestre (até junho)**\n- Acima de 40 pagantes: R$ 278,00 por aluno\n**2º semestre**\n- R$ 290,00 por aluno\n- R$ 89,00 por pessoa\n- Funcionamento: somente aos sábados\n- Comissão para agência: R$ 10,00 por criança");
    assert.deepEqual(f.valores, [
        { nome: "Acima de 40 pagantes", valor: "R$ 278,00", grupo: "1º semestre (até junho)" }, { nome: "Por aluno", valor: "R$ 290,00", grupo: "2º semestre" },
        { nome: "Por pessoa", valor: "R$ 89,00", grupo: "2º semestre" }, { nome: "Funcionamento", valor: "somente aos sábados", grupo: "2º semestre" },
    ]);
    assert.deepEqual(f.equipe, ["Comissão para agência: R$ 10,00 por criança"]);
});

test("diz o que falta", () => {
    assert.equal(lerPasseio("# X\n\n## Descrição\nOi\n\n## Pacote Incluso\n- Ingresso").falta, "Falta o valor");
    assert.equal(lerPasseio("# X\n\n## Valores\n- R$ 10,00 por aluno").falta, "Falta o que está incluso");
    assert.equal(lerPasseio("# X\n\n## O Passeio Inclui\n- Ingresso\n\n## Combos\n- R$ 10,00 por aluno").falta, null);
});

test("mudar uma parte não mexe nas outras", () => {
    const { titulo, partes } = partesDoTexto(ZOO);
    assert.equal(titulo, "Zoo do Bosque");
    assert.equal(textoDasPartes(titulo!, partes), ZOO);
    assert.equal(textoDasPartes(titulo!, partes.map((p) => (p.titulo === "Descrição" ? { ...p, texto: "Mudou." } : p))), ZOO.replace("São 40 hectares. Indicado para todas as idades.", "Mudou."));
    assert.equal(textoDasPartes("Novo", [{ titulo: "", texto: "Solto" }, { titulo: "Vazia", texto: " " }]), "# Novo\n\nSolto");
});

test("fichas do mesmo lugar viram um cartão; travessão sozinho não junta nada", () => {
    const g = agrupar([
        { id: 1, nome: "Neo — Agências", categoria: "tematicos", conteudo: ZOO }, { id: 2, nome: "Neo — Escolas Públicas", categoria: "tematicos", conteudo: "# X\n\n## Pacote Incluso\n- Ingresso\n\n## Valores\n- R$ 99,00 por aluno" },
        { id: 3, nome: "Fazenda do Café — Mini", categoria: "historia_e_cultura", conteudo: "# X\n\n## Valores\n- R$ 10,00 por aluno" }, { id: 4, nome: "Fazenda do Café", categoria: "historia_e_cultura", conteudo: ZOO },
        { id: 5, nome: "Show da Física — USP", categoria: "institutos_de_pesquisa", conteudo: ZOO, desenho: "livros" },
    ]);
    assert.deepEqual(g.map((x) => [x.nome, x.itens.map((i) => i.versao), x.deReais, x.falta, x.desenho]), [
        ["Fazenda do Café", ["Principal", "Mini"], 10, "Falta o que está incluso em Mini", "fazenda"],
        ["Neo", ["Agências", "Escolas Públicas"], 99, null, "parque"],
        ["Show da Física — USP", [""], 166.9, null, "livros"],
    ]);
});

test("o desenho combina com o passeio", () => {
    assert.deepEqual([["Aquário de São Paulo", "tematicos"], ["Brinquedos em Ação", "teatros"], ["Hopi Hari", "tematicos"], ["Pet Zoo", "day_camps_e_fazendinhas"], ["Sitiolândia", "day_camps_e_fazendinhas"], ["Lugar novo", "outro"]].map(([n, c]) => desenhoDo(n, c)), ["aquario", "teatro", "parque", "zoo", "fazenda", "onibus"]);
    assert.equal(desenhoDo("Hopi Hari", "tematicos", "../../etc"), "parque", "desenho que não existe não vira endereço de imagem");
});
