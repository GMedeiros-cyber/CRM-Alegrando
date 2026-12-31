import { eventos, type EventoFalso } from "../google-de-mentira";

/** No lugar do Clerk, do cache do Next e do Google, só nos testes de função. */
export const sessao = { userId: "u1" as string | null };
export const auth = async () => sessao;
export const revalidatePath = () => {};

/** `eventos`: o que está na agenda, como o Google devolve. O apagado fica guardado, com `status: "cancelled"`. */
export const agenda = { fora: false, eventos: [] as EventoFalso[] };
export const naAgenda = () => agenda.eventos.filter((e) => e.status !== "cancelled");
const viva = () => { if (agenda.fora) throw new Error("agenda fora do ar"); };
export const google = {
    auth: { OAuth2: class { setCredentials() {} } },
    calendar: () => ({
        events: eventos({
            todos: async () => { viva(); return agenda.eventos; },
            por: async (e) => { viva(); agenda.eventos = [...agenda.eventos.filter((x) => x.id !== e.id), e]; },
        }),
    }),
};
