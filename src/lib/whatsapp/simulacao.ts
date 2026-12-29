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

/**
 * No teste automático, o endereço local que faz papel de Z-API: recebe o que
 * sairia para o cliente (para conferir) e pode recusar (para testar a falha).
 * Só vale dentro das travas acima e só para a própria máquina.
 */
export function zapiDeMentira(env: Record<string, string | undefined> = process.env): string | null {
    if (!simulacaoLigada(env)) return null;
    const url = env.WHATSAPP_SIMULADO_URL ?? "";
    return /^http:\/\/127\.0\.0\.1:\d+$/.test(url) ? url : null;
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
