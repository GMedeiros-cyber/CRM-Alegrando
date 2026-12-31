/**
 * Google Agenda de mentira dos cenários de tela. Entra no lugar do pacote
 * `googleapis` quando `next dev` roda com CRM_TESTE=1 (ver next.config.ts).
 * Os eventos ficam na tabela `google_agenda` do banco-falso.
 */
const ENDERECO = `${process.env.URL_BANCO}/rest/v1/google_agenda`;
async function pedir(caminho: string, init?: RequestInit) {
    const r = await fetch(`${ENDERECO}${caminho}`, { cache: "no-store", ...init });
    if (!r.ok) throw new Error("agenda fora do ar (teste)");
    return r;
}
export const google = {
    auth: { OAuth2: class { setCredentials() {} } },
    calendar: () => ({
        events: {
            list: async () => ({ data: { items: await (await pedir("")).json() } }),
            delete: async ({ eventId }: { eventId: string }) => { await pedir(`?id=eq.${eventId}`, { method: "DELETE" }); },
        },
    }),
};
