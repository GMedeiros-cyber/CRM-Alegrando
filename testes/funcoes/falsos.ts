/** No lugar do Clerk, do cache do Next e do Google, só nos testes de função. */
export const sessao = { userId: "u1" as string | null };
export const auth = async () => sessao;
export const revalidatePath = () => {};

type Evento = { id: string; summary: string; start: { date: string }; end: { date: string }; extendedProperties: { private: Record<string, string> } };
export const agenda = { fora: false, eventos: [] as Evento[] };
const naAgenda = () => { if (agenda.fora) throw new Error("agenda fora do ar"); };
export const google = {
    auth: { OAuth2: class { setCredentials() {} } },
    calendar: () => ({
        events: {
            list: async () => { naAgenda(); return { data: { items: agenda.eventos } }; },
            delete: async ({ eventId }: { eventId: string }) => { naAgenda(); agenda.eventos = agenda.eventos.filter((e) => e.id !== eventId); },
        },
    }),
};
