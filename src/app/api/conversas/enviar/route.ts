import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import {
    replyToMessage,
    sendAudioMessage,
    sendFileMessage,
    sendMessage,
    sendUploadedFileMessage,
} from "@/lib/actions/messages";
import { attachDriveFile } from "@/lib/actions/emails";

/**
 * Envio do chat por rota, e não por server action.
 *
 * O Next executa server actions do navegador UMA de cada vez: enquanto um vídeo
 * subia, abrir outra conversa esperava o upload acabar. Aqui o envio corre por
 * fora e a tela continua livre. A ordem das mensagens de cada cliente é garantida
 * pela fila em `lib/envio-chat.ts`.
 *
 * Só despacha: validação, sessão e gravação continuam nas funções de sempre.
 * Fora da lista pública do `src/proxy.ts`, então o Clerk protege; a conferência
 * abaixo é o segundo cadeado.
 */
export const maxDuration = 60;

export async function POST(req: Request) {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ success: false, error: "Sessão expirada. Entre de novo." }, { status: 401 });

    // Server action confere a origem sozinha; rota não. Sem isto, outro site
    // aberto no mesmo navegador poderia tentar enviar em nome da pessoa.
    const origem = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (origem && new URL(origem).host !== host) {
        return NextResponse.json({ success: false, error: "Origem não permitida." }, { status: 403 });
    }

    try {
        const form = await req.formData();
        const acao = form.get("acao");
        const dados = JSON.parse((form.get("dados") as string | null) ?? "{}");
        switch (acao) {
            case "texto": return NextResponse.json(await sendMessage(dados));
            case "resposta": return NextResponse.json(await replyToMessage(dados));
            case "arquivo": return NextResponse.json(await sendFileMessage(form));
            case "audio": return NextResponse.json(await sendAudioMessage(form));
            case "enviado": return NextResponse.json(await sendUploadedFileMessage(dados));
            case "drive": return NextResponse.json(await attachDriveFile(dados.fileId, dados.destino));
            default: return NextResponse.json({ success: false, error: "Ação desconhecida." }, { status: 400 });
        }
    } catch (err) {
        console.error("[api/conversas/enviar]", err instanceof Error ? err.message : err);
        return NextResponse.json({ success: false, error: "O servidor não conseguiu enviar." }, { status: 500 });
    }
}
