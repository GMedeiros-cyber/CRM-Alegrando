import { clienteManda, expect, mundo, TEL, test } from "../base";

const LONGO = "Centro Educacional Professora Maria Aparecida de Souza Albuquerque";

test("mostra as conversas, as prévias e as contagens", async ({ c, page }) => {
    await c.abrir();
    expect((await c.nomes()).length).toBe(50);
    await expect(c.card("Colégio Exemplo 0")).toContainText("Consegue me responder ainda hoje?");
    await expect(c.card(LONGO)).toContainText("Foto do pátio");
    await expect(c.card("Colégio Exemplo 2")).toContainText("Combinado, obrigado!");
    expect(await c.conta("Aguardando")).toBeGreaterThan(0);
    expect(await c.conta("Não lidas")).toBeGreaterThan(0);
    await expect(page.locator('span[title*="Tempo desde"]').first()).toBeVisible();
});

test("abrir a conversa marca como lida, também por link", async ({ c }) => {
    await c.abrir();
    const antes = await c.conta("Não lidas");
    await c.card("Colégio Exemplo 0").click();
    await expect.poll(() => c.conta("Não lidas")).toBe(antes - 1);
    await expect(c.card("Colégio Exemplo 0")).toHaveAttribute("aria-current", "true");
    await expect.poll(async () => Date.now() - Date.parse(String((await mundo.lead(TEL(0)))?.last_seen_at))).toBeLessThan(60_000);
    await c.abrir(5);
    await expect.poll(() => c.conta("Não lidas")).toBe(antes - 2);
});

test("mensagem que chega sobe a conversa e atualiza as contagens", async ({ c }) => {
    await c.abrir();
    const [espera, naoLidas] = [await c.conta("Aguardando"), await c.conta("Não lidas")];
    await clienteManda(TEL(2), "Oi! Nova dúvida");
    await expect.poll(async () => (await c.nomes())[0]).toBe("Colégio Exemplo 2");
    await expect(c.card("Colégio Exemplo 2")).toContainText("Oi! Nova dúvida");
    await expect.poll(() => c.conta("Aguardando")).toBe(espera + 1);
    await expect.poll(() => c.conta("Não lidas")).toBe(naoLidas + 1);
});

test("conversa aberta não volta a ser não lida", async ({ c }) => {
    await c.abrir(0);
    await expect(c.balao("Consegue me responder").first()).toBeVisible();
    const antes = await c.conta("Não lidas");
    await clienteManda(TEL(0), "Chegou com a conversa aberta");
    await expect(c.balao("Chegou com a conversa aberta")).toBeVisible();
    await expect(c.card("Colégio Exemplo 0")).toContainText("Chegou com a conversa aberta");
    await c.page.waitForTimeout(2500);
    expect(await c.conta("Não lidas")).toBe(antes);
});

test("quem nunca escreveu aparece sozinho, e quem está fora da página também", async ({ c }) => {
    await c.abrir();
    await clienteManda("5511988887777", "Vi o anúncio de vocês", { chatName: "Contato Novo", senderName: "Contato Novo" });
    await expect.poll(async () => (await c.nomes())[0]).toBe("Contato Novo");
    await clienteManda(TEL(119), "lead da terceira página");
    await expect.poll(async () => (await c.nomes())[0]).toBe("Colégio Exemplo 119");
});

test("Aguardando sai da lista ao responder, e grupo não conta", async ({ c }) => {
    await c.abrir();
    const espera = await c.conta("Aguardando");
    await c.aba("Aguardando").click();
    await expect.poll(async () => (await c.nomes()).length).toBe(espera);
    const nomes = await c.nomes();
    expect(nomes.some((n) => n.startsWith("Grupo"))).toBe(false);
    await c.card(nomes[0]).click();
    await expect(c.historico).toBeVisible();
    await c.enviar("Respondido");
    await expect.poll(() => c.conta("Aguardando")).toBe(espera - 1);
    await expect(c.card(nomes[0])).toBeVisible(); // aberta não some da mão de quem atende
    await c.card(nomes[1]).click();
    await expect.poll(() => c.nomes()).not.toContain(nomes[0]);
});

test("busca por nome e número, espera digitar e limpa", async ({ c, page }) => {
    await c.abrir();
    const busca = page.locator("input[inputmode=search]");
    await page.waitForTimeout(1500);
    await mundo.consultas();
    await busca.pressSequentially("nao existe assim", { delay: 40 });
    await expect(page.getByText("Nada encontrado")).toBeVisible();
    expect((await mundo.consultas()).filter((q) => q.includes("list_clientes")).length, "uma busca por parada, não por tecla").toBeLessThanOrEqual(3);
    await page.getByText("Limpar busca e filtros").click();
    await expect.poll(async () => (await c.nomes()).length).toBe(50);
    await busca.fill("11900000100");
    await expect.poll(() => c.nomes()).toEqual(["Colégio Exemplo 100"]);
    await page.getByRole("button", { name: "Limpar busca" }).click();
    await expect.poll(async () => (await c.nomes()).length).toBe(50);
});

test("rolar carrega todas as conversas, sem repetir", async ({ c, page }) => {
    await c.abrir();
    const area = page.locator("div.overflow-y-auto:has(button[aria-label^=Favoritar])").last();
    await expect.poll(async () => { await area.evaluate((e) => e.scrollTo(0, e.scrollHeight)); return (await c.nomes()).length; }, { timeout: 20_000 }).toBe(120);
    expect(new Set(await c.nomes()).size).toBe(120);
});

test("ordena, filtra grupos, Jade e tag, e guarda a tag", async ({ c, page }) => {
    await c.abrir();
    const painel = () => page.locator('[aria-label^="Ordenar e filtrar"]').click();
    const dentro = page.locator("[data-slot=popover-content]");
    await painel();
    await dentro.getByText("A a Z").click();
    await expect.poll(async () => (await c.nomes())[0]).toBe(LONGO);
    await dentro.getByRole("button", { name: "Grupos" }).click();
    await expect.poll(async () => (await c.nomes()).every((n) => n.startsWith("Grupo"))).toBe(true);
    await dentro.getByRole("button", { name: "Grupos" }).click();
    await dentro.getByRole("button", { name: "Jade ativa" }).click();
    await expect.poll(() => c.nomes()).toEqual(["Colégio Exemplo 3"]);
    await dentro.getByRole("button", { name: "Limpar filtros" }).click();
    await dentro.getByRole("textbox", { name: "Buscar tag" }).fill("mairi");
    await dentro.getByRole("checkbox").first().click();
    await expect.poll(() => c.nomes()).toEqual([LONGO]);
    await page.keyboard.press("Escape");
    await page.reload();
    await expect.poll(() => c.nomes()).toEqual([LONGO]);
    await page.locator('[aria-label^="Tirar filtro"]').click();
    await expect.poll(async () => (await c.nomes()).length).toBe(50);
});

test("favoritar grava e aparece na aba", async ({ c, page }) => {
    await c.abrir();
    await page.getByRole("button", { name: "Favoritar Colégio Exemplo 4", exact: true }).click();
    await expect.poll(async () => (await mundo.lead(TEL(4)))?.favorito).toBe(true);
    await c.aba("Favoritos").click();
    await expect.poll(async () => (await c.nomes()).sort()).toEqual(["Colégio Exemplo 0", "Colégio Exemplo 2", "Colégio Exemplo 4"]);
});

test("banco fora do ar avisa e deixa tentar de novo", async ({ c, page, erros }) => {
    erros.permitir(/500|falha pedida/);
    await mundo.regras({ quebrar: ["list_clientes_by_last_msg"] });
    await page.goto("/conversas");
    await expect(page.getByText("Não deu para carregar").first()).toBeVisible({ timeout: 20_000 });
    await mundo.regras({ quebrar: [] });
    await page.getByRole("button", { name: "Tentar de novo" }).first().click();
    await expect(c.card("Colégio Exemplo 0")).toBeVisible();
});

test("sem a migration de prévias a lista abre do mesmo jeito", async ({ c, erros }) => {
    erros.permitir(/500|falha pedida/);
    await mundo.regras({ quebrar: ["contar_aguardando", "previas_das_conversas"] });
    await c.abrir();
    expect((await c.nomes()).length).toBe(50);
});
