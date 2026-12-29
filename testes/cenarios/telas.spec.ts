import { Conversas, expect, foto, mundo, semRolagemLateral, TEL, test, type Page } from "../base";

/**
 * Toda tela e toda janela, nas larguras e nos temas que a equipe usa: abre sem
 * erro, sem rolagem para o lado e sem botão fora do alcance.
 * As fotos ficam em testes/resultado/telas para olhar com calma.
 */
const TAMANHOS = [
    { nome: "320", w: 320, h: 640, toque: true },
    { nome: "375", w: 375, h: 740, toque: true },
    { nome: "768", w: 768, h: 1024, toque: true },
    { nome: "1024", w: 1024, h: 768, toque: false },
    { nome: "1440", w: 1440, h: 900, toque: false },
// O dia a dia confere os extremos e o tablet; `testar:completo` confere todas.
].filter((t) => process.env.TODAS_AS_LARGURAS || !["375", "1024"].includes(t.nome));
const TEMAS = ["light", "dark"] as const;
const ROTAS = ["dashboard", "conversas", "kanban", "agenda", "tarefas", "emails", "modelos", "configuracoes", "leads", "transportadores"];

/** O tema fica no cadastro da pessoa; o do navegador só evita o clarão ao abrir. */
async function usarTema(page: Page, tema: string) {
    const [eu] = await mundo.tabela("users");
    await mundo.mudar("users", eu.id, { theme: tema });
    await page.addInitScript((v) => localStorage.setItem("crm-theme", v), tema);
}

const guardar = (page: Page, nome: string) => page.screenshot({ path: `testes/resultado/telas/${nome}.png` });

/** Controles da janela que ficaram fora da tela ou pequenos demais para o dedo. */
const problemas = (page: Page, seletor: string) => page.evaluate((s) => {
    const ruins: string[] = [];
    const raiz = [...document.querySelectorAll<HTMLElement>(s)].at(-1);
    if (!raiz) return ["janela não encontrada"];
    const R = raiz.getBoundingClientRect();
    if (R.left < -0.5 || R.right > innerWidth + 0.5 || R.top < -0.5 || R.bottom > innerHeight + 0.5) ruins.push(`janela fora da tela ${Math.round(R.left)},${Math.round(R.top)} ${Math.round(R.width)}x${Math.round(R.height)}`);
    raiz.querySelectorAll<HTMLElement>("button:not([role=switch]), input:not([type=file]), textarea").forEach((e) => {
        const q = e.getBoundingClientRect();
        if (!q.width || !q.height || e.ariaHidden === "true" || getComputedStyle(e).position === "absolute" && q.width <= 1) return;
        const nome = (e.ariaLabel || e.textContent || e.id).trim().slice(0, 30);
        if (q.left < R.left - 0.5 || q.right > R.right + 0.5) ruins.push(`fora da janela: ${nome}`);
        if (q.height < 28) ruins.push(`baixo demais (${Math.round(q.height)}px): ${nome}`);
    });
    return ruins;
}, seletor);

for (const t of TAMANHOS) {
    test.describe(`${t.nome}px`, () => {
        test.use({ viewport: { width: t.w, height: t.h }, hasTouch: t.toque, isMobile: t.toque });
        for (const tema of TEMAS) {
            const sufixo = `${t.nome}-${tema === "light" ? "claro" : "escuro"}`;
            test.beforeEach(async ({ page }) => { page.setDefaultTimeout(15_000); });

            test(`todas as telas, ${tema === "light" ? "claro" : "escuro"}`, async ({ page }) => {
                test.setTimeout(240_000);
                await usarTema(page, tema);
                for (const rota of ROTAS) {
                    await page.goto(`/${rota}`);
                    await page.waitForLoadState("networkidle").catch(() => {});
                    await expect(page.getByText(/Algo deu errado|Something went wrong|Application error/i)).toHaveCount(0);
                    expect(await page.evaluate(() => document.documentElement.dataset.theme ?? "light")).toBe(tema);
                    await guardar(page, `${rota}-${sufixo}`);
                    await semRolagemLateral(page);
                }
            });

            test(`conversa e janelas, ${tema === "light" ? "claro" : "escuro"}`, async ({ page }) => {
                test.setTimeout(180_000);
                await usarTema(page, tema);
                const c = new Conversas(page);
                await page.goto(`/conversas?canal=alegrando&telefone=${TEL(9)}`);
                await expect(c.historico).toBeVisible();
                await page.waitForTimeout(700);
                await guardar(page, `chat-${sufixo}`);
                await semRolagemLateral(page);

                await c.anexar(await foto(page, 1600, 900, "patio.jpg"), await foto(page, 700, 1200, "Foto com um nome bem comprido da fachada.jpg"), { name: "Proposta.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
                await expect(page.getByRole("button", { name: "Tirar Proposta.pdf" })).toBeAttached();
                await page.waitForTimeout(300);
                await guardar(page, `bandeja-${sufixo}`);
                await semRolagemLateral(page);
                await page.getByRole("button", { name: "Editar patio.jpg" }).click();
                await expect(page.getByLabel("Área de desenho")).toBeVisible();
                await page.waitForTimeout(500);
                expect(await problemas(page, "[role=dialog]")).toEqual([]);
                const area = (await page.getByLabel("Área de desenho").boundingBox())!;
                expect(area.width, "a foto ocupa a tela do editor").toBeGreaterThan(Math.min(t.w, 900) * 0.6);
                await guardar(page, `editor-${sufixo}`);
                await page.keyboard.press("Escape");
                await expect(page.getByLabel("Área de desenho")).toHaveCount(0);

                await page.goto("/conversas");
                await expect(c.card("Colégio Exemplo 0")).toBeVisible();
                for (const [nome, abrir] of [
                    ["novo-lead", () => page.getByRole("button", { name: "Novo lead" }).click()],
                    ["criar-tag", () => c.mais("Criar tag")],
                    ["respostas", () => c.mais("Respostas rápidas")],
                ] as const) {
                    await abrir();
                    await expect(page.getByRole("dialog")).toBeVisible();
                    await page.waitForTimeout(500);
                    expect(await problemas(page, "[role=dialog]"), nome).toEqual([]);
                    await guardar(page, `${nome}-${sufixo}`);
                    if (nome === "respostas") {
                        await page.getByRole("dialog").getByText("Boas-vindas").click();
                        await page.waitForTimeout(300);
                        expect(await problemas(page, "[role=dialog]"), "editar resposta").toEqual([]);
                        await guardar(page, `respostas-editar-${sufixo}`);
                    }
                    await page.keyboard.press("Escape");
                    await expect(page.getByRole("dialog")).toHaveCount(0);
                }
            });
        }
    });
}
