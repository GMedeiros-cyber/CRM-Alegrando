import type { replyToMessage, sendAudioMessage, sendFileMessage, sendMessage, sendUploadedFileMessage } from "@/lib/actions/messages";
import type { attachDriveFile } from "@/lib/actions/emails";

/**
 * Lado do navegador do envio do chat (`/api/conversas/enviar`).
 *
 * Uma fila por cliente: "Oi" e "tudo bem?" chegam nessa ordem mesmo se o
 * primeiro demorar, e a conversa de um não segura a do outro. O upload do
 * arquivo corre FORA da fila; só o envio ao WhatsApp entra nela, para um vídeo
 * subindo não prender o texto escrito depois.
 */
const filas = new Map<string, Promise<unknown>>();

export function naFila<T>(telefone: string, tarefa: () => Promise<T>): Promise<T> {
    const anterior = filas.get(telefone) ?? Promise.resolve();
    // `then(f, f)`: a falha de uma mensagem não segura as próximas.
    const atual = anterior.then(tarefa, tarefa);
    const fim = atual.catch(() => {});
    filas.set(telefone, fim);
    void fim.then(() => { if (filas.get(telefone) === fim) filas.delete(telefone); });
    return atual;
}

async function chamar<T>(acao: string, dados: unknown, form = new FormData()): Promise<T> {
    form.set("acao", acao);
    form.set("dados", JSON.stringify(dados));
    const r = await fetch("/api/conversas/enviar", { method: "POST", body: form });
    // Sessão vencida redireciona para o login: a resposta vem em HTML.
    if (!r.headers.get("content-type")?.includes("json")) {
        throw new Error(r.status === 413 ? "Arquivo grande demais para este caminho." : "Sessão expirada. Recarregue a página.");
    }
    return r.json() as Promise<T>;
}

type Retorno<F extends (...a: never[]) => Promise<unknown>> = Awaited<ReturnType<F>>;

export const enviarTexto = (d: Parameters<typeof sendMessage>[0]) =>
    naFila(d.telefone, () => chamar<Retorno<typeof sendMessage>>("texto", d));
export const enviarResposta = (d: Parameters<typeof replyToMessage>[0]) =>
    naFila(d.telefone, () => chamar<Retorno<typeof replyToMessage>>("resposta", d));
export const enviarSubido = (d: Parameters<typeof sendUploadedFileMessage>[0]) =>
    naFila(d.telefone, () => chamar<Retorno<typeof sendUploadedFileMessage>>("enviado", d));
export const enviarArquivo = (telefone: string, form: FormData) =>
    naFila(telefone, () => chamar<Retorno<typeof sendFileMessage>>("arquivo", {}, form));
export const enviarAudio = (telefone: string, form: FormData) =>
    naFila(telefone, () => chamar<Retorno<typeof sendAudioMessage>>("audio", {}, form));
export const baixarDoDrive = (fileId: string, destino?: Parameters<typeof attachDriveFile>[1]) =>
    chamar<Retorno<typeof attachDriveFile>>("drive", { fileId, destino });

/** PUT direto no R2, avisando o andamento de 0 a 1. `fetch` não informa upload. */
export function subirArquivo(url: string, file: File, aoAndar: (fracao: number) => void): Promise<void> {
    return new Promise((ok, falhou) => {
        const x = new XMLHttpRequest();
        x.open("PUT", url);
        // Precisa bater com o que foi assinado no servidor, senão o R2 recusa.
        x.setRequestHeader("Content-Type", file.type || "application/octet-stream");
        x.upload.onprogress = (e) => { if (e.lengthComputable) aoAndar(e.loaded / e.total); };
        x.onload = () => (x.status >= 200 && x.status < 300 ? ok() : falhou(new Error(`upload respondeu ${x.status}`)));
        x.onerror = () => falhou(new Error("a conexão caiu durante o upload"));
        x.send(file);
    });
}
