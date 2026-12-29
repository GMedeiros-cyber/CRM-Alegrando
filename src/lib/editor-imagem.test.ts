import test from "node:test";
import assert from "node:assert/strict";
import { cortar, EDIT_STATE_VAZIO, girar, houveEdicao, type EditState } from "./editor-imagem";

const inteira = { w: 400, h: 300 };
const base: EditState = {
    rotacao: 0,
    corte: { x: 50, y: 20, w: 200, h: 100 },
    tracos: [{ pontos: [{ x: 10, y: 30 }], cor: "#f00", espessura: 4, borracha: false }],
};

test("quatro giros voltam ao começo, com corte e desenho", () => {
    for (const s of [1, -1] as const) {
        let e = base, t = inteira;
        for (let i = 0; i < 4; i++) { e = girar(e, s, t); t = { w: t.h, h: t.w }; }
        assert.deepEqual(e, base);
    }
});

test("ida e volta anula", () => {
    assert.deepEqual(girar(girar(base, 1, inteira), -1, { w: 300, h: 400 }), base);
});

test("giro horário põe o canto de cima à esquerda no alto à direita", () => {
    const e = girar({ ...EDIT_STATE_VAZIO, tracos: [{ ...base.tracos[0], pontos: [{ x: 0, y: 0 }] }] }, 1, inteira);
    assert.deepEqual(e.tracos[0].pontos[0], { x: 300, y: 0 });
});

test("corte soma ao anterior, leva o desenho e aceita arrastar ao contrário", () => {
    const e = cortar(base, { x: 110, y: 60, w: -100, h: -50 }, { w: 200, h: 100 });
    assert.deepEqual(e.corte, { x: 60, y: 30, w: 100, h: 50 });
    assert.deepEqual(e.tracos[0].pontos[0], { x: 0, y: 20 });
});

test("corte não passa da borda e o toque sem arrastar não corta", () => {
    assert.deepEqual(cortar(EDIT_STATE_VAZIO, { x: -20, y: -20, w: 900, h: 900 }, inteira).corte, { x: 0, y: 0, w: 400, h: 300 });
    assert.equal(cortar(base, { x: 5, y: 5, w: 2, h: 2 }, { w: 200, h: 100 }), base);
    assert.equal(houveEdicao(EDIT_STATE_VAZIO), false);
});
