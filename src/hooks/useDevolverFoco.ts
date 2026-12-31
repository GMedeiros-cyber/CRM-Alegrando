"use client";

import { useCallback, useRef } from "react";

/** Quem abriu algo pelo teclado volta para o botão de onde saiu. `guardar` ao abrir, `devolver` ao fechar. */
export function useDevolverFoco() {
    const veioDe = useRef<HTMLElement | null>(null);
    const guardar = useCallback(() => { if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) veioDe.current = document.activeElement; }, []);
    const devolver = useCallback(() => {
        const e = veioDe.current;
        veioDe.current = null;
        requestAnimationFrame(() => { if (e?.isConnected) e.focus({ preventScroll: true }); });
    }, []);
    return { guardar, devolver };
}
