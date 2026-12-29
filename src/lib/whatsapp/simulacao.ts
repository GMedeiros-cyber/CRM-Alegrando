import { randomUUID } from "node:crypto";

/**
 * Envio simulado do WhatsApp, só para `npm run dev`.
 *
 * Com ele ligado, nenhuma chamada sai para a Z-API: a mensagem é gravada no
 * banco e aparece no chat como se tivesse sido enviada. Serve para testar a
 * tela de Conversas contra o banco de teste sem escrever para ninguém.
 *
 * Três travas, e todas precisam passar:
 *  - `WHATSAPP_SIMULADO=true` no `.env.development.local`;
 *  - `NODE_ENV=development` — `next build` fixa `production`, então um deploy
 *    com a variável esquecida continua enviando de verdade;
 *  - fora da Vercel.
 *
 * O contrário seria pior que um erro: em produção, simular significaria a
 * equipe ver "enviada" numa mensagem que o cliente nunca recebeu.
 */
export function simulacaoLigada(env: Record<string, string | undefined> = process.env): boolean {
    return env.WHATSAPP_SIMULADO === "true" && env.NODE_ENV === "development" && !env.VERCEL;
}

/** Responde no formato da Z-API, com um id reconhecível no banco. */
export function respostaSimulada(url: string): Response {
    const rota = new URL(url).pathname.split("/").pop();
    if (rota === "me") {
        return Response.json({ receiveCallbackSentByMe: true, receivedAndDeliveryCallbackUrl: "simulado" });
    }
    if (rota === "profile-picture") return Response.json({ link: null });
    return Response.json({ messageId: `simulado-${randomUUID()}` });
}
