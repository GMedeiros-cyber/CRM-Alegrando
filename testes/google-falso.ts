/**
 * Google Agenda de mentira dos cenários de tela. Entra no lugar do pacote
 * `googleapis` quando `next dev` roda com CRM_TESTE=1 (ver next.config.ts).
 * Os eventos ficam na tabela `google_agenda` do banco-falso. Como no Google, o
 * apagado continua guardado, com `status: "cancelled"`.
 */
import { eventos, type EventoFalso } from "./google-de-mentira";

const ENDERECO = `${process.env.URL_BANCO}/rest/v1/google_agenda`;
async function pedir(caminho: string, init?: RequestInit) {
    const r = await fetch(`${ENDERECO}${caminho}`, { cache: "no-store", ...init, headers: { "content-type": "application/json" } });
    if (!r.ok) throw new Error("agenda fora do ar (teste)");
    return r;
}
const todos = async () => (await (await pedir("")).json()) as EventoFalso[];
export const google = {
    auth: { OAuth2: class { setCredentials() {} } },
    calendar: () => ({
        events: eventos({
            todos,
            por: async (e) => { const existe = (await todos()).some((x) => x.id === e.id); await pedir(existe ? `?id=eq.${e.id}` : "", { method: existe ? "PATCH" : "POST", body: JSON.stringify(e) }); },
        }),
    }),
};
