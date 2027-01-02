import PizZip from "pizzip";
import { expect, foto, mundo, TEL, test, type Page } from "../base";

const NOVE = TEL(9);
const PDF = { name: "Proposta 2027.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 teste") };
const parado = (page: Page) => expect(page.getByText("Enviando")).toHaveCount(0);

test.describe("anexos", () => {
    test("foto, PDF e legenda saem na ordem", async ({ c, page }) => {
        await c.abrir(9);
        await c.anexar(await foto(page, 800, 600, "patio.jpg"), PDF);
        await page.getByRole("textbox", { name: "Legenda de patio.jpg" }).fill("Pátio da entrada");
        await expect(c.caixa).toBeDisabled();
        await page.getByRole("button", { name: "Enviar", exact: true }).click();
        await expect(c.caixa).toBeEnabled();
        await expect.poll(async () => (await mundo.whatsapp()).filter((s) => s.rota !== "messages").length).toBe(2);
        const [a, b] = await mundo.whatsapp();
        expect(a).toMatchObject({ rota: "send-image", corpo: { phone: NOVE, caption: "Pátio da entrada", image: expect.stringMatching(/^http.+\/midia\/.+\.(jpe?g|webp|png)$/) } });
        expect(b).toMatchObject({ rota: "pdf", corpo: { phone: NOVE, fileName: PDF.name } });
        await parado(page);
        await expect(c.balao("Pátio da entrada")).toHaveCount(1);
        await expect(c.balao("Proposta 2027.pdf")).toHaveCount(1);
        const novas = (await mundo.conversa(NOVE)).slice(-2);
        expect(novas.map((m) => m.media_type)).toEqual(["image", "document"]);
    });

    test("arquivo acima de 4 MB sobe direto e o texto escrito depois não espera", async ({ c, page }) => {
        await c.abrir(9);
        const video = { name: "tour.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(9 * 1024 * 1024, 1) };
        let corpoNoServidor = 0;
        page.on("request", (r) => { if (r.url().includes("/api/conversas/enviar")) corpoNoServidor = Math.max(corpoNoServidor, r.postDataBuffer()?.length ?? 0); });
        await c.anexar(video);
        await page.getByRole("button", { name: "Enviar", exact: true }).click();
        await c.enviar("texto logo depois");
        await expect.poll(async () => (await mundo.whatsapp()).map((s) => s.rota).sort()).toEqual(["send-text", "send-video"]);
        await parado(page);
        expect((await mundo.arquivos()).some((a) => a.tamanho === video.buffer.length)).toBe(true);
        expect(corpoNoServidor, "o arquivo grande não passa pelo servidor da Vercel").toBeLessThan(4_000_000);
    });

    test("WhatsApp recusa o arquivo: o balão avisa e o reenvio funciona", async ({ c, page, erros }) => {
        erros.permitir(/recusado pelo teste/);
        await mundo.regras({ recusar: ["send-image"] });
        await c.abrir(9);
        await c.anexar(await foto(page, 400, 300, "a.jpg"));
        await page.getByRole("button", { name: "Enviar", exact: true }).click();
        await expect(page.getByText("Não foi enviada.")).toBeVisible();
        await mundo.regras({ recusar: [] });
        await page.getByRole("button", { name: "Tentar de novo" }).click();
        await expect(page.getByText("Não foi enviada.")).toHaveCount(0);
        await parado(page);
        await expect.poll(async () => (await mundo.conversa(NOVE)).at(-1)!.media_type).toBe("image");
    });

    test("um arquivo recusado não derruba os outros", async ({ c, page }) => {
        await c.abrir(9);
        await c.anexar({ name: "vazio.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(0) }, PDF);
        await expect(c.aviso(/"vazio\.pdf" está vazio/)).toBeVisible();
        await expect(page.getByRole("button", { name: `Tirar ${PDF.name}` })).toBeVisible();
        await expect(page.getByText(/^1 arquivo,/)).toBeVisible();
    });

    test("arrastar do computador e colar com Ctrl+V vão para a bandeja, sem enviar", async ({ c, page }) => {
        await c.abrir(9);
        const dados = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(["x"], "solto.pdf", { type: "application/pdf" })); return d; });
        await c.historico.dispatchEvent("dragenter", { dataTransfer: dados });
        await expect(page.getByText("Solte para anexar")).toBeVisible();
        await c.historico.dispatchEvent("drop", { dataTransfer: dados });
        await expect(page.getByText("Solte para anexar")).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Tirar solto.pdf" })).toBeVisible();
        await page.getByRole("button", { name: "Tirar solto.pdf" }).click();
        await c.caixa.evaluate((e) => {
            const d = new DataTransfer();
            d.items.add(new File(["x"], "print.png", { type: "image/png" }));
            e.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
        });
        await expect(page.getByRole("button", { name: "Tirar print.png" })).toBeVisible();
        expect(await mundo.whatsapp()).toEqual([]);
    });
});

test.describe("editor de imagem", () => {
    async function abrirEditor(page: Page, c: { abrir(n: number): Promise<void>; anexar(...a: unknown[]): Promise<void> }, w = 1200, h = 800) {
        await c.abrir(9);
        await c.anexar(await foto(page, w, h, "patio.jpg"));
        await page.getByRole("button", { name: "Editar patio.jpg" }).click();
        await expect(page.getByLabel("Área de desenho")).toBeVisible();
    }
    async function riscar(page: Page, de = [0.3, 0.3], ate = [0.6, 0.6]) {
        const r = (await page.getByLabel("Área de desenho").boundingBox())!;
        await page.mouse.move(r.x + r.width * de[0], r.y + r.height * de[1]);
        await page.mouse.down();
        await page.mouse.move(r.x + r.width * ate[0], r.y + r.height * ate[1], { steps: 8 });
        await page.mouse.up();
    }
    /** Tamanho e quanto de vermelho (o traço) existe na imagem que saiu. */
    const medir = (page: Page, url: string) => page.evaluate(async (u) => {
        const b = await createImageBitmap(await (await fetch(u)).blob());
        const k = document.createElement("canvas"); k.width = b.width; k.height = b.height;
        const x = k.getContext("2d")!; x.drawImage(b, 0, 0);
        const d = x.getImageData(0, 0, b.width, b.height).data;
        let v = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 110 && d[i + 2] < 110) v++;
        return { w: b.width, h: b.height, vermelho: v };
    }, url);

    test("desenhar, girar e cortar mantêm o desenho na foto enviada", async ({ c, page }) => {
        await abrirEditor(page, c as never);
        await riscar(page);
        await page.getByRole("button", { name: "Girar à direita" }).click();
        await page.getByRole("button", { name: "Cortar", exact: true }).click();
        await riscar(page, [0.1, 0.1], [0.9, 0.9]);
        await page.getByRole("button", { name: "Aplicar corte" }).click();
        await page.getByRole("textbox", { name: "Legenda", exact: true }).fill("Entrada marcada");
        await page.getByRole("dialog").locator("button", { hasText: /Pronto|Salvar|Usar|Concluir/ }).last().click();
        await expect(page.getByRole("textbox", { name: "Legenda de patio.jpg" })).toHaveValue("Entrada marcada");
        await page.getByRole("button", { name: "Enviar", exact: true }).click();
        await expect.poll(async () => (await mundo.whatsapp("send-image")).length).toBe(1);
        const [s] = await mundo.whatsapp("send-image");
        expect(s.corpo.caption).toBe("Entrada marcada");
        const m = await medir(page, String(s.corpo.image));
        expect(m.h, "girada: ficou em pé").toBeGreaterThan(m.w);
        expect(Math.abs(m.w - 640)).toBeLessThan(12);
        expect(Math.abs(m.h - 960)).toBeLessThan(12);
        expect(m.vermelho, "o risco continua na foto").toBeGreaterThan(500);
        await parado(page);
    });

    test("desfazer volta passo a passo e sair pergunta antes de perder", async ({ c, page }) => {
        await abrirEditor(page, c as never);
        const desfazer = page.getByRole("button", { name: "Desfazer" });
        await expect(desfazer).toBeDisabled();
        await riscar(page);
        await page.getByRole("button", { name: "Girar à esquerda" }).click();
        await page.keyboard.press("Control+z");
        await expect(desfazer).toBeEnabled();
        await desfazer.click();
        await expect(desfazer).toBeDisabled();
        await riscar(page);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("alertdialog")).toBeVisible();
        await page.getByRole("button", { name: "Continuar editando" }).click();
        await expect(page.getByRole("alertdialog")).toHaveCount(0);
        await page.getByRole("button", { name: "Fechar sem salvar" }).click();
        await page.getByRole("button", { name: "Descartar", exact: true }).click();
        await expect(page.getByLabel("Área de desenho")).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Tirar patio.jpg" })).toBeVisible();
    });
});

test.describe("respostas rápidas", () => {
    test("criar, usar na conversa, editar, desligar e apagar", async ({ c, page }) => {
        await c.abrir(9);
        await c.mais("Respostas rápidas");
        const j = page.getByRole("dialog");
        await j.getByRole("button", { name: "Nova resposta" }).click();
        await j.getByLabel("Atalho").fill("/zoo");
        await j.getByLabel("Título").fill("Passeio no zoo");
        await j.getByLabel("Texto", { exact: true }).fill("Oi, ");
        await j.getByRole("button", { name: "Nome do cliente" }).click();
        await expect(j.getByLabel("Texto", { exact: true })).toHaveValue("Oi, {nome}");
        await expect(j.getByText(/^Oi, [^{]+$/)).toBeVisible();
        await j.getByRole("button", { name: "Salvar" }).click();
        await expect(c.aviso("Resposta criada")).toBeVisible();
        expect((await mundo.tabela("respostas_rapidas")).find((r) => r.atalho === "/zoo")).toMatchObject({ titulo: "Passeio no zoo", conteudo: "Oi, {nome}", ativo: true });

        await j.getByRole("button", { name: "Nova resposta" }).click();
        await j.getByLabel("Atalho").fill("/zoo");
        await j.getByLabel("Título").fill("Repetida");
        await j.getByLabel("Texto", { exact: true }).fill("x");
        await j.getByRole("button", { name: "Salvar" }).click();
        await expect(j.getByRole("alert")).toContainText(/atalho/i);

        await page.keyboard.press("Escape");
        await expect(j).toHaveCount(0);
        await c.caixa.pressSequentially("/zoo");
        await expect(page.getByText("Passeio no zoo")).toBeVisible();
        await c.caixa.press("Enter");
        await expect(c.caixa).toHaveValue(/^Oi, [^{]+$/);

        await c.mais("Respostas rápidas");
        await j.getByText("Passeio no zoo").click();
        await j.getByRole("switch").click();
        await j.getByRole("button", { name: "Salvar" }).click();
        await expect.poll(async () => (await mundo.tabela("respostas_rapidas")).find((r) => r.atalho === "/zoo")?.ativo).toBe(false);
        await j.getByRole("button", { name: "Apagar Passeio no zoo" }).click();
        await j.getByRole("button", { name: "Confirmar: apagar Passeio no zoo" }).click();
        await expect.poll(async () => (await mundo.tabela("respostas_rapidas")).some((r) => r.atalho === "/zoo")).toBe(false);
    });
});

test.describe("novo lead", () => {
    test("cria com o 55, guarda a foto e abre a conversa", async ({ c, page }) => {
        await c.abrir();
        await page.getByRole("button", { name: "Novo lead" }).click();
        const j = page.getByRole("dialog");
        await j.getByLabel("Telefone").fill("123");
        await j.getByRole("button", { name: "Criar lead" }).click();
        await expect(j.getByRole("alert")).toContainText("Confira o telefone");
        await j.getByLabel("Telefone").fill("(11) 97777-6666");
        await j.getByLabel("Nome").fill("Escola Nova");
        await j.getByLabel("Responsável").fill("Dona Lúcia");
        await j.locator("input[type=file]").setInputFiles(await foto(page, 2000, 1500, "fachada.jpg"));
        await j.getByRole("button", { name: "Criar lead" }).click();
        await expect(j).toHaveCount(0);
        await expect(c.card("Escola Nova")).toHaveAttribute("aria-current", "true");
        expect(new URL(page.url()).searchParams.get("telefone")).toBe("5511977776666");
        expect(await mundo.lead("5511977776666")).toMatchObject({ nome: "Escola Nova", responsavel: "Dona Lúcia", canal: "alegrando", foto_url: expect.stringContaining("/avatars/") });
        const guardada = (await mundo.arquivos()).find((a) => a.chave.startsWith("avatars/"))!;
        expect(guardada.tamanho, "a foto foi reduzida").toBeLessThan(200_000);
    });

    test("número que já existe oferece abrir a conversa", async ({ c, page }) => {
        await c.abrir();
        await page.getByRole("button", { name: "Novo lead" }).click();
        const j = page.getByRole("dialog");
        await j.getByLabel("Telefone").fill("11900000012");
        await j.getByRole("button", { name: "Criar lead" }).click();
        await j.getByRole("button", { name: "Abrir a conversa" }).click();
        await expect(c.card("Colégio Exemplo 12")).toHaveAttribute("aria-current", "true");
        expect((await mundo.tabela("Clientes _WhatsApp")).length).toBe(120);
    });

    test("sem internet a janela explica e continua aberta", async ({ c, page, erros }) => {
        erros.permitir(/ERR_FAILED|Failed to fetch|novo-lead/);
        await c.abrir();
        await page.getByRole("button", { name: "Novo lead" }).click();
        const j = page.getByRole("dialog");
        await j.getByLabel("Telefone").fill("11977776666");
        await page.route("**/conversas*", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
        await j.getByRole("button", { name: "Criar lead" }).click();
        await expect(j.getByRole("alert")).toContainText("Não deu para criar agora");
        await expect(j.getByRole("button", { name: "Criar lead" })).toBeEnabled();
    });
});

test("tag: criar, recusar repetida e editar", async ({ c, page }) => {
    await c.abrir();
    await c.mais("Criar tag");
    const j = page.getByRole("dialog");
    await j.getByLabel("Nome").fill("Fazendinha");
    await j.getByRole("radio").nth(3).click();
    await j.getByRole("button", { name: "Criar tag", exact: true }).click();
    await expect(c.aviso("Tag criada")).toBeVisible();
    await expect(j.getByRole("button", { name: "Editar tag Fazendinha" })).toBeVisible();
    await j.getByLabel("Nome").fill("ZOO");
    await j.getByRole("button", { name: "Criar tag", exact: true }).click();
    await expect(c.aviso(/já existe|existe uma tag/i)).toBeVisible();
    await j.getByRole("button", { name: "Editar tag Fazendinha" }).click();
    await j.getByLabel("Nome").fill("Fazenda");
    await j.getByRole("button", { name: "Salvar" }).click();
    await expect.poll(async () => (await mundo.tabela("labels")).map((l) => l.name)).toContain("Fazenda");
});

test.describe("botões de vidro", () => {
    test("gerar contrato baixa o Word, e sem modelo o botão volta com o motivo", async ({ c, page, erros }) => {
        erros.permitir(/409|contrato/i);
        await c.abrir(9);
        const botao = page.getByRole("button", { name: /Gerar contrato de Parque Vale Verde/ });
        await botao.scrollIntoViewIfNeeded();
        await botao.click();
        await expect(c.aviso(/Nenhum modelo de contrato/).or(page.getByText(/Nenhum modelo de contrato/)).first()).toBeVisible();
        const zip = new PizZip();
        zip.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
        zip.file("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
        zip.file("word/document.xml", '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Passeio: {destino}</w:t></w:r></w:p></w:body></w:document>');
        await mundo.arquivo("modelos/contrato/atual.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", zip.generate({ type: "nodebuffer" }));
        await page.waitForTimeout(3000); // o botão volta ao começo sozinho
        const [baixado] = await Promise.all([page.waitForEvent("download"), botao.click()]);
        expect(baixado.suggestedFilename()).toBe("Contrato - Colégio Exemplo 9 - 13-03-2027.docx");
        const { readFileSync } = await import("node:fs");
        expect(new PizZip(readFileSync(await baixado.path())).file("word/document.xml")!.asText()).toContain("Parque Vale Verde");
    });

    test("e-mail em massa: só sai depois de arrastar até o fim", async ({ c, page, erros }) => {
        erros.permitir(/n8n|recusado/);
        await c.abrir();
        await page.locator('[aria-label^="Ordenar e filtrar"]').click();
        await page.getByRole("textbox", { name: "Buscar tag" }).fill("infantil");
        await page.locator("[data-slot=popover-content]").getByRole("checkbox").first().click();
        await page.keyboard.press("Escape");
        await page.locator('[aria-label^="Tirar filtro"]').click();
        await page.locator('[aria-label^="Ordenar e filtrar"]').click();
        await page.getByRole("textbox", { name: "Buscar tag" }).fill("particular");
        await page.locator("[data-slot=popover-content]").getByRole("checkbox").first().click();
        await page.keyboard.press("Escape");
        await page.getByText("Enviar e-mail para esta tag").click();
        const j = page.getByRole("dialog");
        await j.getByLabel("Assunto").fill("Passeios de março");
        await j.locator("[contenteditable=true]").fill("Olá! Seguem os roteiros.");
        await j.getByRole("button", { name: /^Enviar para \d+ leads$/ }).click();
        // Voltar da conferência mostrava a mensagem vazia, com o texto antigo ainda valendo.
        await j.getByRole("button", { name: "Voltar" }).click();
        await expect(j.locator("[contenteditable=true]")).toHaveText("Olá! Seguem os roteiros.");
        await j.getByRole("button", { name: /^Enviar para \d+ leads$/ }).click();
        const trilho = j.getByRole("slider");
        await expect(trilho).toBeVisible();
        await page.waitForTimeout(500);
        const arrastar = async (ate: number, passos = 15) => {
            const r = (await trilho.boundingBox())!; // o aviso de erro move a janela
            await page.mouse.move(r.x + 22, r.y + r.height / 2);
            await page.mouse.down();
            await page.mouse.move(r.x + r.width * ate, r.y + r.height / 2, { steps: passos });
            await page.mouse.up();
        };
        // Puxão rápido também não: a biblioteca confirmava pela velocidade a partir da metade.
        for (const [ate, passos] of [[0.5, 15], [0.6, 2], [0.8, 2]]) {
            await arrastar(ate, passos);
            await page.waitForTimeout(900);
            expect((await mundo.saidas()).filter((s) => s.para === "n8n"), `soltar em ${ate * 100}% não envia`).toEqual([]);
        }

        await mundo.regras({ recusar: ["email"] });
        await arrastar(1.05);
        await expect(j.getByText(/O e-mail não saiu: o serviço de e-mail respondeu com erro 400/)).toBeVisible();
        await mundo.regras({ recusar: [] });
        await page.waitForTimeout(3000);
        await arrastar(1.05);
        await expect(j).toHaveCount(0, { timeout: 15_000 });
        const lotes = (await mundo.saidas()).filter((s) => s.para === "n8n" && s.rota === "email");
        expect(lotes.length).toBe(2);
        const itens = lotes[1].corpo.items as { to?: string }[];
        expect(itens.length).toBeGreaterThan(5);
        expect(new Set(itens.map((i) => JSON.stringify(i))).size, "ninguém recebe repetido").toBe(itens.length);
    });
});
