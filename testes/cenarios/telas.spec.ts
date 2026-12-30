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
        // Caixinha dentro do rótulo: o dedo acerta o rótulo inteiro.
        const q = (e.closest("label") ?? e).getBoundingClientRect();
        if (!q.width || !q.height || e.ariaHidden === "true" || getComputedStyle(e).position === "absolute" && q.width <= 1) return;
        const nome = (e.ariaLabel || e.textContent || e.id).trim().slice(0, 30);
        if (!e.closest("[data-corre]") && (q.left < R.left - 0.5 || q.right > R.right + 0.5)) ruins.push(`fora da janela: ${nome}`);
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

            test(`ficha e suas janelas, ${tema === "light" ? "claro" : "escuro"}`, async ({ page }) => {
                test.setTimeout(180_000);
                await usarTema(page, tema);
                const c = new Conversas(page);
                const l = (await mundo.lead(TEL(9)))!;
                const atras = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
                await mundo.mudar("Clientes _WhatsApp", l.id, {
                    email: "contato.comercial@colegioexemplo.com.br", instituicao_email: "secretaria@exemplo.com", coordenadora_nome: "Marina Lopes", coordenadora_email: "marina@exemplo.com", diretora_nome: "Rosana Dias", diretora_email: "rosana@exemplo.com", diretora_aniversario: "1974-08-03",
                    endereco: "Rua das Palmeiras, 100, Jardim Primavera, Guarulhos", followup_ativo: true, ultimo_passeio: atras(24 * 12).slice(0, 10), instagram: "https://instagram.com/colegio",
                });
                await mundo.inserir("contratos", { lead_id: l.id, data_passeio: "2027-06-20", destino: "Aquário Municipal com nome bem comprido", qtd_alunos: 1200, qtd_professores: 40, valor_por_aluno: 90, valor_total: 108000, status: "enviado" });
                for (const [destino, d] of [["Museu das Cores", "2026-08-22"], ["Fazenda Boa Terra com um nome que não cabe na linha", "2026-05-10"]]) await mundo.inserir("passeios_historico", { telefone: TEL(9), destino, data_passeio: d });
                for (const [text, done] of [["Confirmar número de alunos", true], ["Reservar 2 ônibus e avisar o motorista do horário de saída", false], ["Pedir restrições alimentares", false]] as const) await mundo.inserir("lead_tasks", { telefone: TEL(9), text, done });
                const envio = (subject: string, h: number, extra = {}) => mundo.inserir("email_sends", { lead_id: l.id, recipient_email: "rosana@exemplo.com", subject, body: "<p>Olá, Rosana! Segue o contrato do passeio para assinatura. Qualquer dúvida, é só chamar.</p>", status: "sent", error: null, origem: null, created_at: atras(h), sent_at: atras(h), gmail_thread_id: subject, scheduled_for: null, attachments: [], ...extra });
                const s1 = await envio("Contrato para assinatura", 5);
                await envio("Proposta Parque Vale Verde", 30);
                await envio("Lembrete de pagamento", 2, { status: "scheduled", scheduled_for: new Date(Date.now() + 86_400_000).toISOString(), sent_at: null, gmail_thread_id: null });
                await envio("Convite que não chegou", 50, { status: "failed", error: "Endereço não encontrado" });
                await mundo.inserir("email_replies", { email_send_id: s1.id, lead_id: l.id, from_email: "rosana@exemplo.com", from_name: "Rosana Dias", subject: "Re: Contrato", body_text: "Recebemos, vamos assinar ainda hoje. A coordenadora confirma o número de alunos até sexta.", body_text_full: null, body_html: null, snippet: "", received_at: atras(1), read_at: null, attachments: [], attachments_missing: 0, attachments_pending: 0 });

                await page.goto(`/conversas?canal=alegrando&telefone=${TEL(9)}`);
                await expect(c.historico).toBeVisible();
                if (t.w < 1280) await page.getByRole("button", { name: "Abrir a ficha" }).click();
                await expect(c.ficha.getByRole("region", { name: "Passeio em destaque" })).toBeVisible();
                const molde = t.w < 1280 ? "[data-slot=sheet-content]" : "aside[aria-label='Ficha do lead']";
                for (const aba of ["Passeio", "Dados", "E-mails", "Tarefas"]) {
                    await c.parte(aba);
                    if (aba === "E-mails") await c.ficha.getByRole("button", { name: /Contrato para assinatura.*1 resposta/ }).click();
                    await page.waitForTimeout(500);
                    expect(await problemas(page, molde), aba).toEqual([]);
                    await guardar(page, `ficha-${aba.toLowerCase()}-${sufixo}`);
                    await semRolagemLateral(page);
                    const rolar = (ate: number) => c.ficha.getByRole("tabpanel").evaluate((e, y) => { e.parentElement!.scrollTop = y; }, ate);
                    await rolar(99_999);
                    await guardar(page, `ficha-${aba.toLowerCase()}-fim-${sufixo}`);
                    await rolar(0);
                }
                for (const [nome, abrir] of [
                    ["contrato", async () => { await c.parte("Passeio"); await c.ficha.getByRole("button", { name: "Editar o contrato" }).click(); }],
                    ["tags", () => c.ficha.getByRole("button", { name: "Mudar as tags", exact: true }).click()],
                    ["email", async () => { await c.parte("E-mails"); await c.ficha.getByRole("button", { name: "Escrever e-mail" }).click(); await page.getByRole("dialog", { name: "Escrever e-mail" }).getByRole("button", { name: "Programar", exact: true }).click(); }],
                ] as const) {
                    await abrir();
                    await page.waitForTimeout(500);
                    expect(await problemas(page, "[data-slot=dialog-content]"), nome).toEqual([]);
                    await guardar(page, `janela-${nome}-${sufixo}`);
                    await page.keyboard.press("Escape");
                    await expect(page.locator("[data-slot=dialog-content]")).toHaveCount(0);
                }
            });

            test(`kanban, ficha e janelas, ${tema === "light" ? "claro" : "escuro"}`, async ({ page }) => {
                test.setTimeout(180_000);
                await usarTema(page, tema);
                await mundo.inserir("users", { name: "Jessica Lima de Albuquerque", clerk_id: "u2", email: "j@x.com", avatar_url: null, theme: "light" });
                await mundo.inserir("kanban_columns", { name: "CONFIRMAÇÃO DE ADESÃO DOS RESPONSÁVEIS", position: 0.5, canal: "alegrando", fase: "vender" });
                await mundo.inserir("contratos", { lead_id: (await mundo.lead(TEL(0)))!.id, data_passeio: "2027-06-20", destino: "Aquário Municipal com nome bem comprido", qtd_alunos: 1200, valor_total: 1108000 });
                await mundo.inserir("lead_tasks", { telefone: Number(TEL(0)), text: "Confirmar o número de alunos com a coordenadora", done: false, prazo: "2026-01-10" });
                await page.goto("/kanban");
                const cartao = page.getByRole("article", { name: "Colégio Exemplo 0", exact: true });
                await expect(cartao).toBeVisible();
                await page.waitForTimeout(500);
                await guardar(page, `quadro-${sufixo}`);
                await semRolagemLateral(page);
                // O que está dentro do cartão não vaza dele.
                expect(await cartao.evaluate((c) => [...c.querySelectorAll<HTMLElement>("*")].filter((e) => { const r = e.getBoundingClientRect(), C = c.getBoundingClientRect(); return r.width > 1 && r.height > 1 && (r.right > C.right + 1 || r.left < C.left - 1); }).map((e) => e.outerHTML.slice(0, 80)))).toEqual([]);
                if (t.w >= 768) await expect(page.getByRole("button", { name: /^Opções de Confirmação de adesão/ })).toBeVisible();
                const janela = async (nome: string) => {
                    await expect(page.locator("[data-slot=dialog-content]")).toBeVisible();
                    await page.waitForTimeout(400);
                    expect(await problemas(page, "[data-slot=dialog-content]"), nome).toEqual([]);
                    await guardar(page, `quadro-${nome}-${sufixo}`);
                    await page.keyboard.press("Escape");
                    await expect(page.locator("[data-slot=dialog-content]")).toHaveCount(0);
                };
                await page.getByRole("button", { name: "Nova etapa" }).click();
                await janela("etapa");
                await page.getByRole("button", { name: /Definir próximo passo/ }).first().click();
                await janela("passo");
                if (t.w < 768) {
                    await cartao.getByRole("button", { name: /^Mover/ }).click();
                    await janela("mover");
                }
                await cartao.getByRole("button", { name: /^Abrir/ }).click({ position: { x: 90, y: 16 } });
                await expect(page.getByRole("region", { name: "Passeio em destaque" })).toBeVisible();
                await page.waitForTimeout(500);
                expect(await problemas(page, t.w < 1280 ? "[data-slot=sheet-content]" : "aside[aria-label='Ficha do lead']"), "ficha").toEqual([]);
                await guardar(page, `quadro-ficha-${sufixo}`);
                await semRolagemLateral(page);
                if (t.w < 1280) await page.getByRole("button", { name: "Fechar a ficha" }).click();
                await page.getByRole("button", { name: "Lista", exact: true }).click();
                await page.waitForTimeout(400);
                await guardar(page, `quadro-lista-${sufixo}`);
                await semRolagemLateral(page);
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
