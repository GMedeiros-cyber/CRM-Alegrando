/**
 * Baixa o Word do contrato. fetch, e não <a href>: sem modelo enviado, um link
 * abriria a página de erro em texto puro; assim o motivo volta para a tela.
 */
export async function baixarContrato(id: string): Promise<void> {
    let r: Response;
    try {
        r = await fetch(`/api/contratos/${id}/docx`);
    } catch {
        throw new Error("Não deu para gerar o contrato agora. Confira a internet e tente de novo.");
    }
    if (!r.ok) throw new Error((await r.text()) || "Não deu para gerar o contrato agora. Tente de novo.");
    const nome = decodeURIComponent((r.headers.get("Content-Disposition") ?? "").match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? "Contrato.docx");
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
