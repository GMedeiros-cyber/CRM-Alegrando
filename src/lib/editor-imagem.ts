/** Contas do editor de imagem, sem canvas, para testar sozinhas. */

export type Traco = {
    pontos: { x: number; y: number }[];
    cor: string;
    /** Em pixels da imagem, já multiplicada pela escala da tela. */
    espessura: number;
    borracha: boolean;
};

export type EditState = {
    rotacao: 0 | 90 | 180 | 270;
    /** Em pixels da imagem JÁ ROTACIONADA. Null = sem corte. */
    corte: { x: number; y: number; w: number; h: number } | null;
    /** Relativos ao enquadramento atual (depois do corte). */
    tracos: Traco[];
};

export const EDIT_STATE_VAZIO: EditState = { rotacao: 0, corte: null, tracos: [] };

/** Nada mexido? O arquivo original passa direto, sem perder qualidade. */
export function houveEdicao(e: EditState): boolean {
    return e.rotacao !== 0 || e.corte !== null || e.tracos.length > 0;
}

/**
 * Gira levando corte e desenho junto. Antes girar apagava os dois sem avisar.
 * `inteira` é o tamanho da imagem na rotação atual, antes do corte.
 */
export function girar(e: EditState, sentido: -1 | 1, inteira: { w: number; h: number }): EditState {
    const quadro = e.corte ?? { x: 0, y: 0, ...inteira };
    const horario = sentido === 1;
    const c = e.corte;
    return {
        rotacao: ((e.rotacao + sentido * 90 + 360) % 360) as EditState["rotacao"],
        corte: c && (horario
            ? { x: inteira.h - (c.y + c.h), y: c.x, w: c.h, h: c.w }
            : { x: c.y, y: inteira.w - (c.x + c.w), w: c.h, h: c.w }),
        tracos: e.tracos.map((t) => ({
            ...t,
            pontos: t.pontos.map((p) => (horario ? { x: quadro.h - p.y, y: p.x } : { x: p.y, y: quadro.w - p.x })),
        })),
    };
}

/** Corta uma área do enquadramento atual. Seleção mínima demais não corta. */
export function cortar(e: EditState, sel: { x: number; y: number; w: number; h: number }, quadro: { w: number; h: number }): EditState {
    // Arrastar para cima ou para a esquerda dá largura negativa.
    const x = Math.max(0, Math.min(sel.x, sel.x + sel.w));
    const y = Math.max(0, Math.min(sel.y, sel.y + sel.h));
    const w = Math.min(quadro.w, Math.max(sel.x, sel.x + sel.w)) - x;
    const h = Math.min(quadro.h, Math.max(sel.y, sel.y + sel.h)) - y;
    if (w < 8 || h < 8) return e;
    const base = e.corte ?? { x: 0, y: 0 };
    return {
        ...e,
        corte: { x: base.x + x, y: base.y + y, w, h },
        tracos: e.tracos.map((t) => ({ ...t, pontos: t.pontos.map((p) => ({ x: p.x - x, y: p.y - y })) })),
    };
}
