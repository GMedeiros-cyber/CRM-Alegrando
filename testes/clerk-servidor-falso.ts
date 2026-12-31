/** Login de mentira do teste automático (servidor). Ver clerk-falso.tsx. */
import { headers } from "next/headers";
import type { NextRequest } from "next/server";

const sessao = async () => {
    // O Clerk de verdade lê a sessão do pedido. Fora dele (num stream já entregue, por exemplo) dá erro: aqui também.
    await headers();
    return { userId: "u1", sessionClaims: { email: "teste@exemplo.com" } };
};
type Auth = typeof sessao & { protect: () => Promise<void> };

export const auth: Auth = Object.assign(sessao, { protect: async () => {} });
export const currentUser = async () => null;
export const clerkClient = async () => ({ users: { getUser: async () => ({ primaryEmailAddressId: null, emailAddresses: [] }) } });
export type WebhookEvent = { type: string; data: Record<string, unknown> };

export function createRouteMatcher(rotas: string[]) {
    const regras = rotas.map((r) => new RegExp(`^${r}$`));
    return (req: NextRequest) => regras.some((r) => r.test(req.nextUrl.pathname));
}
export const clerkMiddleware = (fn: (a: Auth, req: NextRequest) => unknown) => (req: NextRequest) => fn(auth, req);
