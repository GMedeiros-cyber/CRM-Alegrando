"use client";

import { useDroppable, type CollisionDetection } from "@dnd-kit/core";

/**
 * Quem está embaixo do ponteiro, medido na hora. As medidas que o dnd-kit
 * guarda ficam velhas quando a etapa vazia do Kanban alarga e empurra as vizinhas.
 */
export const embaixo: CollisionDetection = ({ pointerCoordinates: p, droppableContainers }) => {
    if (!p) return [];
    const alvo = document.elementsFromPoint(p.x, p.y).map((e) => e.closest<HTMLElement>("[data-solta]")).find(Boolean)?.dataset.solta;
    const c = droppableContainers.find((d) => d.id === alvo);
    return c ? [{ id: c.id, data: { droppableContainer: c, value: 1 } }] : [];
};

/** O dnd-kit só aceita soltar em área registrada; a posição quem dá é `embaixo`. */
export function Area({ id }: { id: string }) {
    const { setNodeRef } = useDroppable({ id });
    return <span ref={setNodeRef} hidden />;
}
