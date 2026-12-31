/** A parte do Google Agenda que os dois testes usam (telas e funções). Quem guarda os eventos é `cofre`. */
type Quando = { date?: string | null; dateTime?: string | null; timeZone?: string | null };
export type EventoFalso = { id: string; status?: string; summary?: string; description?: string; start: Quando; end: Quando; location?: string; colorId?: string; attendees?: { email: string; displayName?: string }[]; extendedProperties?: { private?: Record<string, string> } };
export type Cofre = { todos: () => Promise<EventoFalso[]>; por: (e: EventoFalso) => Promise<void> };

const semNulos = (q: Quando) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== null)) as Quando;
/** O Google recusa evento sem fim, com fim antes do início ou com data e hora juntas. */
function conferir(e: EventoFalso) {
    for (const q of [e.start, e.end]) if (!q || !!q.date === !!q.dateTime) throw new Error("Invalid start or end time (teste)");
    const t = (q: Quando) => Date.parse(q.date ?? q.dateTime!);
    if (!!e.start.date !== !!e.end.date || t(e.end) <= t(e.start)) throw new Error("The specified time range is empty (teste)");
}
let serie = 0;
export const eventos = (cofre: Cofre) => {
    const achar = async (id: string) => { const e = (await cofre.todos()).find((x) => x.id === id); if (!e) throw Object.assign(new Error("Not Found (teste)"), { code: 404 }); return e; };
    const comFuso = (q: Quando) => (q.dateTime && !/[+-]\d\d:\d\d$|Z$/.test(q.dateTime) ? { ...q, dateTime: `${q.dateTime}-03:00` } : q);
    return {
        list: async () => ({ data: { items: (await cofre.todos()).filter((e) => e.status !== "cancelled") } }),
        get: async ({ eventId }: { eventId: string }) => ({ data: await achar(eventId) }),
        insert: async ({ requestBody: b }: { requestBody: Omit<EventoFalso, "id"> }) => {
            const e: EventoFalso = { ...b, id: `novo${++serie}x${Date.now()}`, status: "confirmed", start: comFuso(semNulos(b.start)), end: comFuso(semNulos(b.end)) };
            conferir(e);
            await cofre.por(e);
            return { data: e };
        },
        patch: async ({ eventId, requestBody: b }: { eventId: string; requestBody: Partial<EventoFalso> }) => {
            const a = await achar(eventId), e: EventoFalso = {
                ...a, ...b, start: comFuso(semNulos({ ...a.start, ...b.start })), end: comFuso(semNulos({ ...a.end, ...b.end })),
                extendedProperties: { private: { ...a.extendedProperties?.private, ...b.extendedProperties?.private } },
            };
            if (b.start || b.end) conferir(e);
            await cofre.por(e);
            return { data: e };
        },
        delete: async ({ eventId }: { eventId: string }) => { await cofre.por({ ...(await achar(eventId)), status: "cancelled" }); },
    };
};
