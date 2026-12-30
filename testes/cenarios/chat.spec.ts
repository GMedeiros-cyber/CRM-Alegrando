import { clienteManda, expect, mundo, TEL, test } from "../base";

const NOVE = TEL(9);
const ultima = async (tel = NOVE) => (await mundo.conversa(tel)).at(-1)!;

test.describe("enviar", () => {
    test("texto chega ao WhatsApp e ao banco uma vez só", async ({ c }) => {
        await c.abrir(9);
        expect(await c.distanciaDoFim()).toBeLessThan(4);
        await c.caixa.fill("Linha 1");
        await c.caixa.press("Shift+Enter");
        await c.caixa.pressSequentially("Linha 2");
        await c.caixa.press("Enter");
        await expect(c.balao("Linha 1")).toHaveCount(1);
        await expect(c.caixa).toHaveValue("");
        await expect.poll(async () => (await mundo.whatsapp("send-text")).map((s) => s.corpo)).toEqual([{ phone: NOVE, message: "Linha 1\nLinha 2" }]);
        await expect(c.page.getByText("Enviando")).toHaveCount(0);
        await expect(c.balao("Linha 1")).toHaveCount(1);
        expect(await ultima()).toMatchObject({ sender_type: "equipe", content: "Linha 1\nLinha 2", canal: "alegrando" });
        await expect.poll(() => c.distanciaDoFim()).toBeLessThan(4);
    });

    test("várias seguidas chegam na ordem, mesmo com o WhatsApp lento", async ({ c }) => {
        await mundo.regras({ lento: 400 });
        await c.abrir(9);
        for (const t of ["um", "dois", "Ok", "Ok"]) await c.enviar(t);
        await expect.poll(async () => (await mundo.whatsapp("send-text")).map((s) => s.corpo.message)).toEqual(["um", "dois", "Ok", "Ok"]);
        await expect(c.page.getByText("Enviando")).toHaveCount(0);
        await expect(c.page.locator("[data-msg] p").getByText("Ok", { exact: true })).toHaveCount(2);
    });

    test("trocar de conversa com o envio em andamento não trava nem mistura", async ({ c }) => {
        await mundo.regras({ lento: 1500 });
        await c.abrir(9);
        await c.enviar("Para o nove");
        await c.card("Colégio Exemplo 4").click();
        await expect(c.balao("Combinado").or(c.balao("Consegue me responder")).first()).toBeVisible({ timeout: 4000 });
        await c.enviar("Para o quatro");
        await expect.poll(async () => (await mundo.whatsapp("send-text")).map((s) => `${s.corpo.phone} ${s.corpo.message}`).sort()).toEqual([`${TEL(4)} Para o quatro`, `${NOVE} Para o nove`]);
        await expect(c.balao("Para o nove")).toHaveCount(0);
        await c.card("Colégio Exemplo 9").click();
        await expect(c.balao("Para o nove")).toHaveCount(1);
    });

    test("confirma mesmo sem o aviso em tempo real", async ({ c }) => {
        await mundo.regras({ surdo: true });
        await c.abrir(9);
        await c.enviar("Sem aviso");
        await expect(c.balao("Sem aviso")).toHaveCount(1);
        await expect(c.page.getByText("Enviando")).toHaveCount(0);
        await expect(c.balao("Sem aviso")).toHaveCount(1);
    });

    test("WhatsApp recusa: avisa, não grava e deixa tentar de novo", async ({ c, erros }) => {
        erros.permitir(/recusado pelo teste/);
        await mundo.regras({ recusar: ["send-text"] });
        await c.abrir(9);
        const antes = (await mundo.conversa(NOVE)).length;
        await c.enviar("Vai falhar");
        await expect(c.page.getByText("Não foi enviada.")).toBeVisible();
        expect((await mundo.conversa(NOVE)).length).toBe(antes);
        await mundo.regras({ recusar: [] });
        await c.page.getByRole("button", { name: "Tentar de novo" }).click();
        await expect(c.page.getByText("Não foi enviada.")).toHaveCount(0);
        await expect.poll(async () => (await mundo.conversa(NOVE)).length).toBe(antes + 1);
        await expect(c.balao("Vai falhar")).toHaveCount(1);
    });

    test("sem internet: descartar tira só a que falhou", async ({ c, erros }) => {
        erros.permitir(/ERR_FAILED|Failed to fetch/);
        await c.abrir(9);
        await c.page.route("**/api/conversas/enviar", (r) => r.abort());
        await c.enviar("Perdida");
        await expect(c.page.getByText("Não foi enviada.")).toBeVisible();
        await c.page.getByRole("button", { name: "Descartar" }).click();
        await expect(c.balao("Perdida")).toHaveCount(0);
    });

    test("falha em outra conversa avisa com o nome", async ({ c, erros }) => {
        erros.permitir(/recusado pelo teste/);
        await mundo.regras({ recusar: ["send-text"], lento: 1200 });
        await c.abrir(9);
        await c.enviar("Longe");
        await c.card("Colégio Exemplo 4").click();
        await expect(c.aviso("Não foi enviada para Colégio Exemplo 9")).toBeVisible();
    });
});

test.describe("rascunho", () => {
    test("cada conversa guarda o seu texto, a citação e os anexos", async ({ c, page }) => {
        await c.abrir(9);
        await c.caixa.fill("Rascunho do nove");
        await c.menu("Fechamos com", "Responder");
        await expect(page.getByText("Respondendo a Bia Souza").or(page.getByText("Respondendo a Colégio Exemplo 9"))).toBeVisible();
        await c.anexar({ name: "prop.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
        await c.card("Colégio Exemplo 4").click();
        await expect(c.caixa).toHaveValue("");
        await expect(c.caixa).toBeEnabled();
        await c.caixa.fill("Texto do quatro");
        await c.card("Colégio Exemplo 9").click();
        await expect(c.caixa).toHaveValue("Rascunho do nove");
        await expect(page.getByRole("button", { name: "Tirar prop.pdf" })).toBeVisible();
        await page.goBack();
        await expect(c.caixa).toHaveValue("Texto do quatro");
        await c.card("Colégio Exemplo 9").click();
        await page.getByRole("button", { name: "Tirar prop.pdf" }).click();
        await expect(c.caixa).toBeEnabled();
        await c.caixa.press("Escape");
        await expect(page.getByText(/^Respondendo a/)).toHaveCount(0);
        await expect(c.caixa).toHaveValue("Rascunho do nove");
    });
});

test.describe("mensagem", () => {
    test("responder cita a original no WhatsApp", async ({ c }) => {
        await c.abrir(9);
        const original = (await mundo.conversa(NOVE)).find((m) => String(m.content).includes("pátio da escola"))!;
        await c.menu("Olha o pátio", "Responder");
        await c.enviar("Que lindo");
        await expect.poll(async () => (await mundo.whatsapp("send-text")).map((s) => s.corpo)).toEqual([{ phone: NOVE, message: "Que lindo", messageId: (original.metadata as { messageId: string }).messageId }]);
        await expect(c.balao("Que lindo")).toContainText("Foto: Olha o pátio");
        await expect(c.balao("Que lindo")).not.toContainText("http");
    });

    test("copiar leva só o texto, e formatação aparece", async ({ c, page }) => {
        await c.abrir(9);
        await c.menu("Olha o pátio", "Copiar");
        await expect(c.aviso("Copiado")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Olha o pátio da escola");
        const m = c.balao("Fechamos com");
        await expect(m.locator("strong")).toHaveText("82 alunos");
        await expect(m.locator("em")).toHaveText("6 professores");
        await expect(m.locator("a")).toHaveAttribute("href", /^https:\/\/alegrando\.com\.br/);
    });

    test("reagir e tirar a reação", async ({ c, page }) => {
        await c.abrir(9);
        await c.menu("Fechamos com", "Reagir com 👍");
        const minha = c.balao("Fechamos com").locator("button[aria-pressed=true]");
        await expect(minha).toHaveCount(1);
        await expect.poll(async () => (await mundo.whatsapp("send-reaction")).map((s) => s.corpo.reaction)).toEqual(["👍"]);
        await page.waitForTimeout(400);
        await minha.click();
        await expect(minha).toHaveCount(0);
        await expect.poll(async () => (await mundo.whatsapp()).filter((s) => /reaction/.test(s.rota)).length).toBe(2);
    });

    test("fixar por prazo e desafixar", async ({ c, page }) => {
        await c.abrir(9);
        await c.menu("Fechamos com", "Fixar");
        await page.getByRole("radio", { name: "24 horas" }).click();
        await page.getByRole("dialog").getByRole("button", { name: "Fixar" }).click();
        await expect(page.getByText("2 fixadas:")).toBeVisible();
        await expect.poll(async () => (await mundo.whatsapp("pin-message")).map((s) => s.corpo.messageAction)).toEqual(["pin"]);
        await page.getByRole("button", { name: /2 fixadas:/ }).click();
        await page.getByRole("button", { name: "Desafixar" }).click();
        await expect(page.getByText("fixadas:")).toHaveCount(0);
        await expect.poll(async () => (await mundo.whatsapp("pin-message")).length).toBe(2);
    });

    test("apagar para todos, só do CRM e com o WhatsApp recusando", async ({ c, page, erros }) => {
        erros.permitir(/recusado pelo teste/);
        await c.abrir(9);
        await c.enviar("Apagar esta");
        await c.enviar("Tirar esta");
        await expect.poll(async () => (await mundo.whatsapp("send-text")).length).toBe(2);
        await expect(page.getByText("Enviando")).toHaveCount(0);
        await mundo.regras({ recusar: ["messages"] });
        await c.menu("Apagar esta", "Apagar");
        await page.getByRole("button", { name: "Apagar para todos" }).click();
        await expect(c.aviso("não aceitou apagar")).toBeVisible();
        await expect(c.balao("Apagar esta")).toHaveCount(1);
        await mundo.regras({ recusar: [] });
        await c.menu("Apagar esta", "Apagar");
        await page.getByRole("button", { name: "Apagar para todos" }).click();
        await expect(c.balao("Apagar esta")).toHaveCount(0);
        await expect.poll(async () => (await mundo.conversa(NOVE)).some((m) => m.content === "Apagar esta")).toBe(false);
        const pedidos = (await mundo.whatsapp("messages")).length;
        await c.menu("Tirar esta", "Apagar");
        await page.getByRole("button", { name: "Apagar só do CRM" }).click();
        await expect(c.balao("Tirar esta")).toHaveCount(0);
        expect((await mundo.whatsapp("messages")).length).toBe(pedidos);
    });

    test("editar troca no WhatsApp e devolve o rascunho", async ({ c, page }) => {
        await c.abrir(9);
        await c.enviar("Que lindo");
        await expect.poll(async () => (await mundo.whatsapp("send-text")).length).toBe(1);
        await expect(page.getByText("Enviando")).toHaveCount(0);
        await c.caixa.fill("meu rascunho");
        await c.menu("Que lindo", "Editar");
        await expect(c.caixa).toHaveValue("Que lindo");
        await c.caixa.fill("Que lindo, adorei");
        await c.caixa.press("Enter");
        await expect(c.balao("Que lindo, adorei")).toHaveCount(1);
        await expect(c.caixa).toHaveValue("meu rascunho");
        await expect.poll(async () => (await mundo.whatsapp("send-text")).at(-1)?.corpo).toMatchObject({ phone: NOVE, message: "Que lindo, adorei", editMessageId: "WPP1" });
    });
});

test.describe("leitura atrasada", () => {
    test("editar e receber durante a releitura da conversa: nada volta atrás nem some", async ({ c, page }) => {
        await c.abrir(9);
        await c.enviar("Que lindo");
        await expect.poll(async () => (await mundo.whatsapp("send-text")).length).toBe(1);
        await expect(page.getByText("Enviando")).toHaveCount(0);
        await mundo.regras({ atrasar: { em: "GET messages", ms: 4000, depois: true } });
        await mundo.consultas();
        // A tela relê a conversa 2,5 s depois de cada envio.
        await expect.poll(async () => (await mundo.consultas()).includes("GET messages"), { intervals: [50] }).toBe(true);
        await c.menu("Que lindo", "Editar");
        await c.caixa.fill("Que lindo, adorei");
        await c.caixa.press("Enter");
        await mundo.inserir("messages", { telefone: NOVE, canal: "alegrando", sender_type: "cliente", sender_name: "Bia Souza", content: "cheguei no meio", metadata: { messageId: "MEIO" } });
        await expect(c.balao("cheguei no meio")).toHaveCount(1);
        await page.waitForTimeout(5000);
        await expect(c.balao("Que lindo, adorei")).toHaveCount(1);
        await expect(c.balao("cheguei no meio")).toHaveCount(1);
    });
});

test.describe("receber", () => {
    test("a mensagem do cliente aparece na hora, sem repetir na reentrega", async ({ c }) => {
        await c.abrir(9);
        const id = { messageId: "REENTREGA" };
        await clienteManda(NOVE, "Cheguei agora", id);
        await expect(c.balao("Cheguei agora")).toHaveCount(1);
        await clienteManda(NOVE, "Cheguei agora", id);
        await c.page.waitForTimeout(800);
        await expect(c.balao("Cheguei agora")).toHaveCount(1);
        await expect.poll(() => c.distanciaDoFim()).toBeLessThan(4);
    });

    test("webhook sem o token certo é recusado", async () => {
        const r = await fetch(`${process.env.URL_CRM}/api/webhooks/zapi`, { method: "POST", headers: { "content-type": "application/json", "client-token": "errado" }, body: "{}" });
        expect(r.status).toBe(401);
    });

    test("quem está lendo acima não é puxado para o fim", async ({ c, page }) => {
        await c.abrir(8);
        await expect(page.locator("[data-msg]")).toHaveCount(100);
        await c.rolagem.evaluate((e) => e.scrollTo(0, 0));
        const primeira = page.locator("[data-msg]").first();
        const id = await primeira.getAttribute("data-msg");
        const y = (await primeira.boundingBox())!.y;
        await page.getByText("Mensagens anteriores").click();
        await expect.poll(() => page.locator("[data-msg]").count()).toBeGreaterThan(130);
        expect(Math.abs((await page.locator(`[data-msg="${id}"]`).boundingBox())!.y - y)).toBeLessThan(60);
        await clienteManda(TEL(8), "Nova lá embaixo");
        await expect(page.getByText("1 nova")).toBeVisible();
        expect(await c.distanciaDoFim()).toBeGreaterThan(500);
        await page.getByText("1 nova").click();
        await expect.poll(() => c.distanciaDoFim()).toBeLessThan(5);
    });

    test("falha ao abrir avisa e tenta de novo; número sem conversa explica", async ({ c, page, erros }) => {
        erros.permitir(/500|falha pedida/);
        await c.abrir();
        await mundo.regras({ quebrar: ["GET messages"] });
        await c.card("Colégio Exemplo 2").click();
        await expect(page.getByText("Não deu para abrir a conversa")).toBeVisible();
        await mundo.regras({ quebrar: [] });
        await page.getByRole("button", { name: "Tentar de novo" }).first().click();
        await expect(page.locator("[data-msg]").first()).toBeVisible();
        await page.goto("/conversas?canal=alegrando&telefone=5511999990000");
        await expect(page.getByText("Não deu para abrir esta conversa")).toBeVisible();
    });
});

test.describe("caixa de texto", () => {
    test("emoji e resposta rápida entram no cursor", async ({ c, page }) => {
        await c.abrir(9);
        await c.caixa.fill("Oi tudo bem");
        await c.caixa.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(2, 2));
        await page.getByRole("button", { name: "Emoji", exact: true }).click();
        const painel = page.locator("[data-slot=popover-content]");
        await painel.getByRole("button", { name: "😀" }).click();
        await painel.getByRole("button", { name: "😂" }).click();
        await expect(c.caixa).toHaveValue("Oi😀😂 tudo bem");
        await page.keyboard.press("Escape");
        await c.caixa.fill("");
        await c.caixa.pressSequentially("/pix");
        await expect(page.getByText("Pagamento").first()).toBeVisible();
        await c.caixa.press("Enter");
        await expect(c.caixa).toHaveValue("Segue a chave Pix da Alegrando.");
        await c.caixa.fill("");
        await c.caixa.pressSequentially("/oi");
        await expect(page.getByText("Boas-vindas").first()).toBeVisible();
        await c.caixa.press("Enter");
        await expect(c.caixa).toHaveValue(/^Olá, .+! Aqui é Gabriel, da Alegrando\.$/);
        expect(await c.caixa.inputValue()).not.toContain("{");
    });

    test("{nome} sem preencher não sai para o cliente", async ({ c, page }) => {
        await c.abrir(9);
        await c.enviar("Olá, {nome}! Tudo bem?");
        await expect(page.getByText("Troque {nome} pelo nome certo antes de enviar.")).toBeVisible();
        await expect(page.getByRole("button", { name: "Enviar", exact: true })).toBeDisabled();
        expect(await mundo.whatsapp()).toEqual([]);
    });

    test("texto maior que o limite não sai", async ({ c, page }) => {
        await c.abrir(9);
        await c.caixa.fill("a".repeat(5001));
        await expect(page.getByText("5001 de 5000")).toBeVisible();
        await c.caixa.press("Enter");
        expect(await mundo.whatsapp()).toEqual([]);
    });

    test("buscar na conversa acha sem acento e inclui antigas", async ({ c, page }) => {
        await c.abrir(8);
        await page.getByRole("button", { name: "Buscar na conversa" }).click();
        const campo = page.getByRole("textbox", { name: "Buscar na conversa" });
        await campo.fill("excursao");
        await expect(page.locator("mark").first()).toHaveText("excursão");
        const antes = await page.getByRole("search").innerText();
        await page.getByText("Incluir mais antigas").click();
        await expect.poll(() => page.getByRole("search").innerText()).not.toBe(antes);
        await campo.press("Escape");
        await expect(page.locator("mark")).toHaveCount(0);
    });

    test("Jade respondendo: assumir libera a caixa", async ({ c, page }) => {
        await page.goto(`/conversas?canal=alegrando&telefone=${TEL(3)}`);
        await expect(page.getByText("A Jade está respondendo esta conversa.")).toBeVisible();
        await expect(c.caixa).toHaveCount(0);
        await page.getByRole("button", { name: "Assumir conversa" }).click();
        await expect(c.caixa).toBeVisible();
        await expect.poll(async () => (await mundo.lead(TEL(3)))?.ia_ativa).toBe(false);
    });

    test("no celular o Enter quebra a linha e o botão envia", async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, baseURL: process.env.URL_CRM });
        const page = await ctx.newPage();
        await page.goto("/conversas");
        await page.locator('button[title^="Colégio Exemplo 9 ·"]').tap();
        const caixa = page.getByRole("textbox", { name: "Mensagem", exact: true });
        await caixa.fill("a");
        await caixa.press("Enter");
        await caixa.pressSequentially("b");
        await expect(caixa).toHaveValue("a\nb");
        await page.getByRole("button", { name: "Enviar", exact: true }).tap();
        await expect.poll(async () => (await mundo.whatsapp("send-text")).map((s) => s.corpo.message)).toEqual(["a\nb"]);
        await page.getByRole("button", { name: "Voltar para a lista" }).tap();
        await expect(page.locator(".menu-celular")).toBeVisible();
        await ctx.close();
    });
});

test("gravar áudio, ouvir, trocar de conversa e enviar", async ({ c, page }) => {
    await c.abrir(9);
    await page.getByRole("button", { name: "Gravar áudio" }).click();
    await expect(page.getByText("Gravando")).toBeVisible();
    await page.waitForTimeout(1500);
    await page.getByText("Parar e ouvir").click();
    const descartar = page.getByRole("button", { name: "Descartar áudio" });
    await expect(descartar).toBeVisible();
    await c.card("Colégio Exemplo 4").click();
    await expect(descartar).toHaveCount(0);
    await c.card("Colégio Exemplo 9").click();
    await expect(descartar).toBeVisible();
    await descartar.locator("xpath=following-sibling::button").click();
    await expect.poll(async () => (await mundo.whatsapp("send-audio")).map((s) => s.corpo)).toEqual([{ phone: NOVE, audio: expect.stringMatching(/\/midia\/.+\.(ogg|opus)$/), waveform: true }]);
    await expect.poll(async () => (await ultima()).media_type).toBe("audio");
    await expect(page.getByText("Enviando")).toHaveCount(0);
});

test("PDF abre por cima e a foto amplia", async ({ c, page }) => {
    await c.abrir(9);
    await c.balao("Proposta Parque").locator("a").first().click();
    await expect(page.getByRole("dialog").locator("iframe")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await page.locator('[aria-label^="Ampliar"]').first().click();
    await expect(page.getByRole("dialog").locator("img")).toHaveCount(1);
});
