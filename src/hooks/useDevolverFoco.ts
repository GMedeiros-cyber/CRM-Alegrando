"use client";

import { useCallback, useRef } from "react";

/**
 * Quem abriu algo pelo teclado volta para o botão de onde saiu. `guardar` ao abrir, `devolver` ao fechar.
 * `reserva`: seletor do mesmo item, para quando ele mudou de lugar na lista e o botão é outro.
 */
export function useDevolverFoco() {
    const veioDe = useRef<HTMLElement | null>(null);
    const guardar = useCallback(() => { if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) veioDe.current = document.activeElement; }, []);
    const devolver = useCallback((reserva?: string) => {
        const e = veioDe.current;
        veioDe.current = null;
        if (e) requestAnimationFrame(() => (e.isConnected ? e : reserva ? document.querySelector<HTMLElement>(reserva) : null)?.focus({ preventScroll: true }));
    }, []);
    return { guardar, devolver };
}
