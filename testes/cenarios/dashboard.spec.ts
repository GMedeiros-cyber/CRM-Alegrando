import { clienteManda, expect, mundo, semRolagemLateral, TEL, test, type Page } from "../base";

/** O Dashboard: o que pede atenção, os números, e o que dá para resolver sem sair dele. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), ETAPA = (n: number) => id("b", n);
const dia = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const tarefa = (n: number, text: string, prazo: number | null) => mundo.inserir("lead_tasks", { telefone: TEL(n), text, done: false, prazo: prazo === null ? null : dia(prazo) });
const evento = (n: number, summary: string, em: number, p: Record<string, string> = {}) => mundo.inserir("google_agenda", { id: `ev${n}`, summary, start: { date: dia(em) }, end: { date: dia(em) }, extendedProperties: { private: p } });
const cartao = (page: Page, nome: string) => page.getByRole("region", { name: nome, exact: true });
const abrir = async (page: Page) => { await page.goto("/dashboard"); await expect(cartao(page, "Esperando resposta").getByRole("listitem").first()).toBeVisible({ timeout: 20_000 }); };
const aviso = (page: Page, t: string | RegExp) => page.locator("[role=status]").filter({ hasText: t });

test("quem espera: mais antigo primeiro, a mesma conta do Kanban, e os caminhos para Conversas", async ({ page }) => {
    await abrir(page);
    const c = cartao(page, "Esperando resposta");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^(Bom dia|Boa tarde|Boa noite), Gabriel$/);
    await expect(c.getByText("9", { exact: true }).last()).toBeAttached();
    await expect(c.getByRole("listitem")).toHaveCount(4);
    await expect(c.getByRole("listitem").first()).toContainText("Colégio Exemplo 17");
    // Transportador não é escola, mas também não some da vista.
    await mundo.mudar("labels", id("a", 1), { name: "TRANSPORTADOR ESCOLAR" });
    await page.reload();
    await expect(cartao(page, "Esperando resposta")).toContainText(/transportador(es)? (ou|e) parceiros? também esperam?/);
    await mundo.mudar("labels", id("a", 1), { name: "ESCOLA PARTICULAR" });
    await abrir(page);
    await c.getByRole("link", { name: "Ver quem espera, em Conversas" }).click();
    await expect(page.getByRole("tab", { name: "Aguardando, 9" })).toHaveAttribute("aria-selected", "true");
    await abrir(page);
    await c.getByRole("link", { name: /Colégio Exemplo 17/ }).click();
    await expect(page).toHaveURL(new RegExp(`telefone=${TEL(17)}`));
});

test("mensagem nova do cliente entra na conta sem recarregar", async ({ page }) => {
    await abrir(page);
    const c = cartao(page, "Esperando resposta");
    await clienteManda(TEL(3), "Oi! Ainda tem vaga?");
    await expect(c.locator(".sr-only", { hasText: /^10$/ })).toBeAttached({ timeout: 10_000 });
});

test("para hoje: conclui, desfaz, avisa quando o banco recusa e mostra o vazio", async ({ page, erros }) => {
    await tarefa(3, "Ligar para a coordenadora", 0);
    const velha = await tarefa(9, "Confirmar o ônibus", -1);
    await tarefa(0, "Só semana que vem", 6);
    await tarefa(2, "Sem data", null);
    await abrir(page);
    const c = cartao(page, "Para hoje"), itens = c.getByRole("listitem");
    await expect(itens).toHaveCount(2);
    await expect(itens.first()).toContainText("Confirmar o ônibusColégio Exemplo 9, venceu ontem");
    await expect(c).toContainText("1 tarefa está sem data.");
    await c.getByRole("button", { name: /^Concluir: Confirmar o ônibus/ }).click();
    await expect(itens).toHaveCount(1);
    expect((await mundo.tabela("lead_tasks")).find((t) => t.id === velha.id)!.done).toBe(true);
    await aviso(page, "Feito: Confirmar o ônibus").getByRole("button", { name: "Desfazer" }).click();
    await expect(itens).toHaveCount(2);
    await expect.poll(async () => (await mundo.tabela("lead_tasks")).find((t) => t.id === velha.id)!.done).toBe(false);
    // A seta leva para as atrasadas, já recortadas.
    await c.getByRole("link", { name: "Ver as tarefas no Kanban" }).click();
    await expect(page.getByRole("button", { name: /^Tarefa atrasada, 1$/ })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-cartao]")).toHaveCount(1);
    await abrir(page);
    // Banco fora: a tarefa volta e a pessoa fica sabendo.
    erros.permitir(/500/);
    await mundo.regras({ quebrar: ["PATCH lead_tasks"] });
    await c.getByRole("button", { name: /^Concluir: Ligar/ }).click();
    await expect(aviso(page, /não foi marcada/)).toBeVisible();
    await expect(c.getByRole("button", { name: /^Concluir: Ligar/ })).toBeEnabled();
    await mundo.regras({ quebrar: [] });
    for (const t of await mundo.tabela("lead_tasks")) if (t.prazo) await mundo.mudar("lead_tasks", t.id, { done: true });
    await page.reload();
    await expect(c).toContainText("Nada para hoje1 tarefa está sem data.");
});

test("próximo passeio diz a etapa do lead, e a agenda fora do ar não derruba o resto", async ({ page }) => {
    await evento(2, "Reunião", 40);
    await evento(1, "Passeio", 1, { nomeEscola: "Colégio Exemplo 9", destino: "Museu Catavento", quantidadeAlunos: "82", leadId: LEAD(9) });
    for (const [n, fase] of [[1, "organizar"], [2, "fechar"], [3, "acompanhar"]] as const) await mundo.mudar("kanban_columns", ETAPA(n), { fase });
    await abrir(page);
    const c = cartao(page, "Próximo passeio"), lista = cartao(page, "Próximos passeios");
    await expect(c).toContainText("Amanhã");
    await expect(c).toContainText("Museu Catavento");
    await expect(c).toContainText("Colégio Exemplo 9, 82 alunos");
    await expect(c).toContainText("Organizar: novo contato");
    await expect(lista.getByRole("listitem")).toHaveCount(2);
    await expect(lista.getByRole("listitem").last()).toContainText("ReuniãoSem escola ligadaem 40 dias");
    await mundo.regras({ quebrar: ["google_agenda"] });
    await abrir(page);
    await expect(c.getByRole("alert")).toContainText("Não deu para ler a agenda");
    await expect(cartao(page, "Contatos novos")).toContainText("120");
    // Em desenvolvimento o React lê tudo duas vezes. A segunda leitura, atrasada, traria a agenda antes do clique.
    await page.waitForLoadState("networkidle");
    await expect(c.getByRole("alert")).toBeVisible();
    await mundo.regras({ quebrar: [] });
    await c.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(c).toContainText("Museu Catavento");
    await expect(lista.getByRole("listitem")).toHaveCount(2);
});

test("fases somam o quadro e levam para a fase no Kanban", async ({ page }) => {
    for (const [n, fase] of [[1, "vender"], [2, "fechar"], [3, "acompanhar"]] as const) await mundo.mudar("kanban_columns", ETAPA(n), { fase });
    await abrir(page);
    const c = cartao(page, "Onde estão os leads");
    await expect(c.getByRole("listitem")).toHaveCount(3);
    const nomes = await c.getByRole("link", { name: /Ver no Kanban/ }).evaluateAll((l) => l.map((e) => e.getAttribute("aria-label")!));
    expect(nomes.map((n) => Number(/: (\d+)/.exec(n)![1])).reduce((a, b) => a + b, 0)).toBe(118);
    await expect(c).toContainText("R$ 9.676 em passeios");
    await page.setViewportSize({ width: 800, height: 900 });
    await c.getByRole("link", { name: /^Acompanhar/ }).click();
    await expect(page).toHaveURL(/\/kanban\?fase=acompanhar/);
    await expect(page.getByRole("region", { name: /^Excursão confirmada, / })).toBeInViewport({ ratio: 0.6 });
});

test("números: troca o período sem buscar de novo, e explica quando o banco ainda não tem a função", async ({ page }) => {
    await mundo.mudar("Clientes _WhatsApp", LEAD(50), { created_at: new Date(Date.now() - 150 * 86_400_000).toISOString() });
    await abrir(page);
    const contatos = cartao(page, "Contatos novos"), meses = contatos.getByRole("list", { name: "Contatos por mês" }).getByRole("listitem");
    await expect(contatos).toContainText("119");
    // Em desenvolvimento o React busca duas vezes ao abrir: espera a segunda antes de zerar a conta.
    await page.waitForLoadState("networkidle");
    await mundo.consultas();
    await page.getByRole("group", { name: "Período" }).getByRole("button", { name: "6 meses" }).click();
    await expect(contatos.locator(".sr-only", { hasText: /^120$/ })).toBeAttached();
    expect(await meses.count()).toBeGreaterThanOrEqual(5);
    await expect(meses.last()).toHaveAttribute("aria-label", /: \d+$/);
    expect((await mundo.consultas()).filter((q) => q.includes("dashboard_numeros"))).toEqual([]);
    await meses.last().hover();
    await expect(page.getByText(/^\d+contatos? em \w+/)).toBeVisible();
    await expect(cartao(page, "Primeira resposta")).toContainText(/\d+%.*em até 1 hora/);
    await expect(cartao(page, "Quando as escolas escrevem").getByRole("img", { name: /O pico é \p{L}+, às \d+h/u })).toBeVisible();
    // Banco sem a atualização: contatos continuam, o resto diz por quê.
    await mundo.regras({ sumir: ["dashboard_numeros"] });
    await abrir(page);
    await expect(cartao(page, "Primeira resposta")).toContainText("Aparece depois da atualização do banco.");
    await page.getByRole("button", { name: "12 meses" }).click();
    await expect(contatos.locator(".sr-only", { hasText: /^120$/ })).toBeAttached();
    // Falha de verdade: avisa e tenta de novo.
    await mundo.regras({ sumir: [], quebrar: ["dashboard_numeros"] });
    await abrir(page);
    await expect(contatos.getByRole("alert")).toBeVisible();
    await mundo.regras({ quebrar: [] });
    await contatos.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(contatos).toContainText("119");
});

test("follow-ups: na ordem do envio; desligar tem volta e não faz o cliente receber de novo", async ({ page, erros }) => {
    const ligar = (n: number, passeio: number | null, enviado = false) => mundo.mudar("Clientes _WhatsApp", LEAD(n), { followup_ativo: true, ultimo_passeio: passeio === null ? null : dia(passeio), followup_enviado: enviado });
    await ligar(5, -20, true); await ligar(9, -30); await ligar(3, -41); await ligar(2, null); await ligar(4, -80);
    await abrir(page);
    const c = cartao(page, "Follow-ups ligados"), itens = c.getByRole("listitem");
    await expect(itens).toHaveCount(4);
    await c.getByRole("button", { name: "Ver os 5" }).click();
    await expect(itens).toHaveCount(5);
    await expect(itens.nth(0)).toContainText("Colégio Exemplo 3");
    await expect(itens.nth(0)).toContainText(/envia em .+, às 9h/);
    await expect(itens.nth(2)).toContainText("Sem data de passeio: não envia");
    await expect(itens.nth(3)).toContainText("passou do prazo");
    await expect(itens.nth(4)).toContainText("já enviado");
    const enviado = async () => { const l = (await mundo.lead(TEL(5)))!; return [l.followup_ativo, l.followup_enviado]; };
    await itens.nth(4).getByRole("button", { name: /^Desligar/ }).click();
    await expect(itens).toHaveCount(4);
    await expect.poll(enviado).toEqual([false, false]);
    await aviso(page, /desligado/).getByRole("button", { name: "Desfazer" }).click();
    await expect(itens).toHaveCount(5);
    await expect.poll(enviado).toEqual([true, true]);
    erros.permitir(/500/);
    await mundo.regras({ quebrar: ["PATCH Clientes"] });
    await itens.nth(0).getByRole("button", { name: /^Desligar/ }).click();
    await expect(aviso(page, /continua ligado/)).toBeVisible();
    await expect(itens).toHaveCount(5);
    expect(await mundo.whatsapp()).toEqual([]);
});

test("a IA muda algo e o Dashboard acompanha", async ({ page }) => {
    await abrir(page);
    await page.getByRole("button", { name: "Assistente", exact: true }).click();
    const ia = page.getByRole("complementary", { name: "Assistente" });
    await mundo.roteiro({ funcoes: [["criar_tarefa", { lead_id: LEAD(9), texto: "Mandar o roteiro", prazo: dia(0) }]] }, { texto: "Confira." });
    await ia.getByRole("textbox").fill("Lembrar de mandar o roteiro hoje");
    await ia.getByRole("textbox").press("Enter");
    await ia.getByRole("button", { name: "Aplicar mudança" }).click();
    await expect(cartao(page, "Para hoje").getByRole("listitem")).toContainText("Mandar o roteiro");
});

test("sem ninguém esperando e com tudo vazio, cada cartão diz o que é", async ({ page }) => {
    for (const m of await mundo.tabela("messages")) if (m.sender_type === "cliente") await mundo.mudar("messages", m.id, { sender_type: "equipe" });
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Nenhuma escola esperando" })).toBeVisible({ timeout: 20_000 });
    for (const [nome, texto] of [["Para hoje", "Nada para hoje"], ["Próximo passeio", "Nenhum passeio marcado"], ["Próximos passeios", "Agenda livre"], ["Follow-ups ligados", "Nenhum follow-up ligado"], ["Primeira resposta", "Nenhuma conversa neste período"], ["Quando as escolas escrevem", "Nenhuma mensagem"]]) await expect(cartao(page, nome)).toContainText(texto);
});

for (const [w, h] of [[320, 640], [375, 812], [768, 1024], [1024, 768], [1280, 800], [1440, 900]] as const) for (const tema of ["claro", "escuro"] as const) {
    test(`${w}px ${tema}: cheio de dados, cabe e dá para tocar`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await page.emulateMedia({ reducedMotion: "reduce" });
        if (tema === "escuro") await mundo.mudar("users", id("8", 1), { theme: "dark" });
        await evento(1, "Passeio", 20, { nomeEscola: "Centro Educacional Professora Maria Aparecida de Souza Albuquerque", destino: "Parque Ecológico Municipal com nome comprido", quantidadeAlunos: "1200", leadId: LEAD(1) });
        await tarefa(1, "Confirmar o horário de saída do ônibus com o motorista e avisar a coordenadora da escola", -3);
        await mundo.mudar("Clientes _WhatsApp", LEAD(1), { followup_ativo: true, ultimo_passeio: dia(-10) });
        for (const [n, fase] of [[1, "vender"], [2, "fechar"], [3, "acompanhar"]] as const) await mundo.mudar("kanban_columns", ETAPA(n), { fase });
        await abrir(page);
        await expect(cartao(page, "Primeira resposta")).toContainText("em até 1 hora");
        await expect(cartao(page, "Próximo passeio")).toContainText("Parque Ecológico");
        await semRolagemLateral(page);
        const ruins = await page.evaluate(() => {
            const main = document.querySelector("main")!, r: string[] = [];
            main.querySelectorAll<HTMLElement>("section a, section button, [role=group] button").forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.height < 40 || b.right > innerWidth + 0.5 || b.left < 0)) r.push(`${(e.ariaLabel || e.textContent || "").slice(0, 40)}: ${Math.round(b.width)}x${Math.round(b.height)}`); });
            // Texto que escapa do cartão.
            main.querySelectorAll<HTMLElement>("section").forEach((s) => { if (s.scrollWidth > s.clientWidth + 1) r.push(`${s.ariaLabel}: conteúdo mais largo que o cartão`); });
            return r;
        });
        expect(ruins).toEqual([]);
        await page.screenshot({ path: `testes/resultado/telas/dashboard-cheio-${w}-${tema}.png`, fullPage: true });
        if (w >= 1280) {
            await page.getByRole("button", { name: "Assistente", exact: true }).click();
            await expect(page.getByRole("complementary", { name: "Assistente" })).toBeVisible();
            await semRolagemLateral(page);
            await page.screenshot({ path: `testes/resultado/telas/dashboard-ia-${w}-${tema}.png` });
        }
    });
}
