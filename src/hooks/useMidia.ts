"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * `true` quando a tela casa com a consulta. No servidor é sempre `false`.
 *
 * Só para quando o CSS não basta: montar a MESMA ficha em dois lugares e
 * esconder um duplicava campos, buscas e avisos.
 */
export function useMidia(consulta: string): boolean {
    const assinar = useCallback((avisar: () => void) => {
        const m = window.matchMedia(consulta);
        m.addEventListener("change", avisar);
        return () => m.removeEventListener("change", avisar);
    }, [consulta]);
    return useSyncExternalStore(assinar, () => window.matchMedia(consulta).matches, () => false);
}
