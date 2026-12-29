import { Conversas, expect, mundo, test } from "../base";

test("o menu leva a todas as telas e marca onde a pessoa está", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/conversas");
    // O Next perde o clique dado enquanto a página ainda acorda; o seguinte funciona.
    await expect(new Conversas(page).card("Colégio Exemplo 0")).toBeVisible();
    const menu = page.getByRole("navigation", { name: "Menu principal" });
    for (const [nome, rota] of [["Dashboard", "dashboard"], ["Kanban", "kanban"], ["Agenda", "agenda"], ["Tarefas", "tarefas"], ["E-mails", "emails"], ["Modelos", "modelos"], ["Configurações", "configuracoes"], ["Conversas", "conversas"]]) {
        const item = menu.getByRole("link", { name: nome }).or(page.getByRole("link", { name: nome, exact: true })).first();
        await item.click();
        await expect(page).toHaveURL(new RegExp(`/${rota}`), { timeout: 30_000 });
        await expect(item).toHaveAttribute("aria-current", "page");
    }
});

test("trocar o tema vale na hora, fica salvo e volta depois de recarregar", async ({ page }) => {
    await page.goto("/conversas");
    const tema = () => page.evaluate(() => document.documentElement.dataset.theme ?? "light");
    expect(await tema()).toBe("light");
    await page.getByRole("button", { name: /^Mudar para/ }).click();
    await expect.poll(tema).toBe("dark");
    await expect.poll(async () => (await mundo.tabela("users"))[0].theme).toBe("dark");
    await page.reload();
    await expect.poll(tema).toBe("dark");
});
