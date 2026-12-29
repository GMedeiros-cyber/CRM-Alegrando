/**
 * Reduz uma foto antes de subir. Foto de contato sai do celular com 4 a 12 MB e
 * aparece num círculo de 42px; acima de 4,5 MB a Vercel nem deixava chegar.
 * Formato que o navegador não abre (HEIC) volta como veio, para o erro ser do
 * servidor e não um silêncio daqui.
 */
export async function reduzirFoto(file: File, lado = 640): Promise<File> {
    try {
        const foto = await createImageBitmap(file);
        const escala = Math.min(1, lado / Math.max(foto.width, foto.height));
        const tela = document.createElement("canvas");
        tela.width = Math.round(foto.width * escala);
        tela.height = Math.round(foto.height * escala);
        const ctx = tela.getContext("2d");
        if (!ctx) return file;
        // PNG transparente viraria preto no JPEG.
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, tela.width, tela.height);
        ctx.drawImage(foto, 0, 0, tela.width, tela.height);
        foto.close();
        const blob = await new Promise<Blob | null>((ok) => tela.toBlob(ok, "image/jpeg", 0.86));
        return blob ? new File([blob], "foto.jpg", { type: "image/jpeg" }) : file;
    } catch {
        return file;
    }
}
