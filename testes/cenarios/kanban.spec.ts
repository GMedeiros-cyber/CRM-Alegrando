import { clienteManda, expect, mundo, semRolagemLateral, TEL, test, type Page } from "../base";

/** O quadro: cada mudança tem de chegar ao banco, e voltar na tela se ele recusar. */
const HORA = 3_600_000, DIA = 24 * HORA;
const ha = (ms: number) => new Date(Date.now() - ms).toISOString();
const hojeMais = (d: number) => new Date(Date.now() + d * DIA).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

class Kanban {
    constructor(readonly page: Page) {}
    async abrir() {
        await this.page.goto("/kanban");
        await expect(this.page.locator("[data-cartao]").first()).toBeVisible();
    }
    cartao(n: number | string) { return this.page.getByRole("article", { name: typeof n === "number" ? `Colégio Exemplo ${n}` : n, exact: true }); }
    etapa(nome: string) { return this.page.getByRole("region", { name: new RegExp(`^${nome}, `) }); }
    async conta(nome: string) { return Number(/, (\d+)/.exec((await this.etapa(nome).getAttribute("aria-label"))!)![1]); }
    alerta(nome: string) { return this.page.getByRole("button", { name: new RegExp(`^${nome}, \\d+$`) }); }
    aviso(t: string | RegExp) { return this.page.locator("[role=status]").filter({ hasText: t }); }
    get ficha() { return this.page.getByRole("complementary", { name: "Ficha do lead" }).or(this.page.getByRole("dialog", { name: "Ficha do lead" })); }
    /** No canto do nome: no meio do cartão moram os botões. */
    async abrirFicha(n: number) { await this.cartao(n).getByRole("button", { name: `Abrir Colégio Exemplo ${n}` }).click({ position: { x: 90, y: 16 } }); }
    async pegar(n: number | string) {
        const c = this.cartao(n);
        await c.scrollIntoViewIfNeeded();
        const b = (await c.boundingBox())!;
        await this.page.mouse.move(b.x + 120, b.y + 14);
        await this.page.mouse.down();
        await this.page.mouse.move(b.x + 140, b.y + 30, { steps: 4 });
    }
    async levar(alvo: string) {
        const b = (await this.page.locator(alvo).boundingBox())!;
        await this.page.mouse.move(b.x + Math.min(b.width / 2, 100), b.y + Math.min(b.height / 2, 200), { steps: 8 });
        await this.page.waitForTimeout(60);
    }
    /** A área de encerrar só existe com o cartão na mão, por isso `pegar` vem antes de medir. */
    async arrastar(n: number | string, alvo: string) { await this.pegar(n); await this.levar(alvo); await this.page.mouse.up(); }
}
const etapaId = async (nome: string) => (await mundo.tabela("kanban_columns")).find((e) => e.name === nome)!.id;
const solta = async (nome: string) => `[data-solta="etapa:${await etapaId(nome)}"]`;
const colunaDe = async (n: number) => (await mundo.lead(TEL(n)))!.kanban_column_id;

test.describe("quadro", () => {
    let k: Kanban;
    test.beforeEach(({ page }) => { k = new Kanban(page); });

    test("arrastar muda a etapa no banco, continua depois de recarregar, e Desfazer volta", async ({ page }) => {
        await k.abrir();
        const antes = await k.conta("Novo contato");
        await k.arrastar(12, await solta("NEGOCIAÇÃO"));
        await expect(k.aviso("Colégio Exemplo 12 foi para Negociação")).toBeVisible();
        await expect(k.etapa("Negociação").getByRole("article", { name: "Colégio Exemplo 12", exact: true })).toBeVisible();
        await expect.poll(() => colunaDe(12)).toBe(await etapaId("NEGOCIAÇÃO"));
        expect(await k.conta("Novo contato")).toBe(antes - 1);
        // Arrastar não pode abrir a ficha.
        await expect(k.ficha).toHaveCount(0);
        await page.getByRole("button", { name: "Desfazer" }).click();
        await expect.poll(() => colunaDe(12)).toBe(await etapaId("NOVO CONTATO"));
        expect((await mundo.lead(TEL(12)))!.etapa_desde, "a data volta a ser a de antes").toBeNull();
        await k.arrastar(12, await solta("EXCURSÃO CONFIRMADA"));
        await expect.poll(() => colunaDe(12)).toBe(await etapaId("EXCURSÃO CONFIRMADA"));
        await page.reload();
        await expect(k.etapa("Excursão confirmada").getByRole("article", { name: "Colégio Exemplo 12", exact: true })).toBeAttached();
    });

    test("se o banco recusar, o cartão volta e a pessoa é avisada", async () => {
        await k.abrir();
        await mundo.regras({ quebrar: ["PATCH Clientes"] });
        await k.arrastar(12, await solta("NEGOCIAÇÃO"));
        await expect(k.aviso("A mudança de etapa não foi salva")).toBeVisible();
        await expect(k.etapa("Novo contato").getByRole("article", { name: "Colégio Exemplo 12", exact: true })).toBeAttached();
        expect(await colunaDe(12)).toBe(await etapaId("NOVO CONTATO"));
    });

    test("soltar fora ou apertar Esc não muda nada", async ({ page }) => {
        await k.abrir();
        await k.pegar(12);
        await k.levar(await solta("NEGOCIAÇÃO"));
        await page.keyboard.press("Escape");
        await page.mouse.up();
        await k.pegar(12);
        await page.mouse.move(700, 20, { steps: 5 });
        await page.mouse.up();
        await page.waitForTimeout(400);
        expect(await colunaDe(12)).toBe(await etapaId("NOVO CONTATO"));
        expect((await mundo.consultas()).filter((q) => q.startsWith("PATCH Clientes"))).toEqual([]);
        await expect(k.etapa("Novo contato").getByRole("article", { name: "Colégio Exemplo 12", exact: true })).toBeAttached();
    });

    test("releitura que saiu antes da mudança não traz o cartão de volta", async ({ page }) => {
        await k.abrir();
        await mundo.regras({ atrasar: { em: "quadro_kanban", ms: 2500, depois: true } });
        await clienteManda(TEL(0), "chegou mensagem");
        await page.waitForTimeout(1100);
        await k.arrastar(12, await solta("NEGOCIAÇÃO"));
        await expect(k.etapa("Negociação").getByRole("article", { name: "Colégio Exemplo 12", exact: true })).toBeAttached();
        for (let i = 0; i < 12; i++) {
            await page.waitForTimeout(300);
            await expect(k.etapa("Negociação").getByRole("article", { name: "Colégio Exemplo 12", exact: true })).toBeAttached({ timeout: 50 });
        }
        await mundo.regras({ atrasar: null });
        await expect.poll(() => colunaDe(12)).toBe(await etapaId("NEGOCIAÇÃO"));
    });

    test("mensagem nova e mudança de outra pessoa aparecem sozinhas", async ({ page }) => {
        await k.abrir();
        await expect(k.cartao(6)).toContainText("Você: Combinado");
        await clienteManda(TEL(6), "Podemos fechar hoje?");
        await expect(k.cartao(6)).toContainText("Podemos fechar hoje?");
        await expect(k.cartao(6)).toContainText("esperando resposta");
        await mundo.mudar("Clientes _WhatsApp", (await mundo.lead(TEL(6)))!.id, { kanban_column_id: await etapaId("NEGOCIAÇÃO") });
        await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        await expect(k.etapa("Negociação").getByRole("article", { name: "Colégio Exemplo 6", exact: true })).toBeAttached();
    });

    test("grupos, transportadores e parados não enchem a primeira etapa", async ({ page }) => {
        const tag = await mundo.inserir("labels", { name: "TRANSPORTADOR  ESCOLAR", color: "#a7c7ff" });
        await mundo.inserir("lead_labels", { lead_id: (await mundo.lead(TEL(12)))!.id, label_id: tag.id });
        const novo = async (nome: string, tel: string, extra = {}) => mundo.inserir("Clientes _WhatsApp", { nome, telefone: tel, canal: "alegrando", ia_ativa: false, kanban_column_id: null, created_at: ha(200 * DIA), ...extra });
        await novo("Escola Sumida", "5511988880001");
        await novo("Escola Com Tarefa", "5511988880002");
        await mundo.inserir("lead_tasks", { telefone: 5511988880002, text: "Retomar contato", done: false });
        await novo("Escola Sem Etapa", "5511988880003", { created_at: ha(DIA) });
        await k.abrir();
        await expect(k.cartao("Escola Sem Etapa")).toBeAttached();
        await expect(k.cartao("Escola Com Tarefa")).toBeAttached();
        await expect(k.cartao("Escola Sumida")).toHaveCount(0);
        await expect(k.cartao(12)).toHaveCount(0);
        await expect(page.getByRole("article", { name: /Grupo Passeio/ })).toHaveCount(0);
        await expect(page.getByText("1 transportador ou parceiro fica só em Conversas.")).toBeAttached();
        await page.getByRole("button", { name: "Ver 1 parado há mais de 90 dias" }).click();
        await expect(k.cartao("Escola Sumida")).toBeAttached();
        await page.getByRole("button", { name: "Esconder 1 parado" }).click();
        await expect(k.cartao("Escola Sumida")).toHaveCount(0);
    });

    test("ordem: quem espera resposta há mais tempo, depois tarefa atrasada", async () => {
        await mundo.inserir("lead_tasks", { telefone: Number(TEL(117)), text: "Ligar", done: false, prazo: hojeMais(-1) });
        await k.abrir();
        const nomes = await k.etapa("Novo contato").getByRole("article").evaluateAll((e) => e.map((x) => x.ariaLabel));
        const esperando = await k.etapa("Novo contato").getByRole("article").filter({ hasText: "esperando resposta" }).count();
        expect(esperando).toBeGreaterThan(0);
        expect(nomes.indexOf("Colégio Exemplo 117")).toBe(esperando);
        await expect(k.cartao(117)).toContainText("venceu ontem");
    });

    test("alertas filtram, somam certo e desligam; busca por nome e telefone", async ({ page }) => {
        await mundo.inserir("lead_tasks", { telefone: Number(TEL(10)), text: "Cobrar resposta", done: false, prazo: hojeMais(-3) });
        await k.abrir();
        await k.alerta("Tarefa atrasada").click();
        await expect(page.getByRole("article")).toHaveCount(1);
        await expect(k.cartao(10)).toContainText("venceu há 3 dias");
        await expect(k.etapa("Novo contato")).toHaveAttribute("aria-label", /, 0 de \d+ leads/);
        await k.alerta("Tarefa atrasada").click();
        const espera = Number(/, (\d+)/.exec((await k.alerta("Esperando resposta").getAttribute("aria-label"))!)![1]);
        await k.alerta("Esperando resposta").click();
        await expect(page.getByRole("article")).toHaveCount(espera);
        await k.alerta("Esperando resposta").click();
        const busca = page.getByLabel("Buscar no quadro");
        await busca.fill("colegio exemplo 11");
        await expect(page.getByRole("article")).toHaveCount(11); // 11 e 110 a 119
        await busca.fill("(11) 90000-0014");
        await expect(page.getByRole("article")).toHaveCount(1);
        await busca.press("Escape");
        await expect(page.getByRole("article")).toHaveCount(118);
    });

    test("cartão mostra o passeio, e o topo soma os valores", async ({ page }) => {
        await mundo.inserir("contratos", { lead_id: (await mundo.lead(TEL(10)))!.id, destino: "Zoológico", data_passeio: "2020-01-01", qtd_alunos: 10, valor_total: 324 });
        await k.abrir();
        await expect(k.cartao(9)).toContainText("Parque Vale Verde");
        await expect(k.cartao(9)).toContainText("R$ 9.676");
        await expect(k.cartao(9)).toContainText("82 alunos");
        await expect(page.getByRole("region", { name: "Resumo do funil" })).toContainText("R$ 10.000");
    });
});

test.describe("tarefas, quem atende e encerrados", () => {
    let k: Kanban;
    test.beforeEach(({ page }) => { k = new Kanban(page); });

    test("definir o próximo passo, marcar como feito e desfazer", async ({ page }) => {
        await k.abrir();
        await k.cartao(0).getByRole("button", { name: /Definir próximo passo/ }).click();
        const j = page.getByRole("dialog", { name: "Próximo passo" });
        await j.getByRole("button", { name: "Mandar proposta" }).click();
        await j.getByRole("button", { name: "Amanhã" }).click();
        await j.getByRole("button", { name: "Criar tarefa para amanhã" }).click();
        await expect(j).toHaveCount(0);
        await expect(k.cartao(0)).toContainText("Mandar proposta");
        await expect(k.cartao(0)).toContainText("amanhã");
        await expect.poll(async () => (await mundo.tabela("lead_tasks")).map((t) => [String(t.telefone), t.text, t.prazo])).toEqual([[TEL(0), "Mandar proposta", hojeMais(1)]]);
        await k.cartao(0).getByRole("button", { name: "Marcar como feita: Mandar proposta" }).click();
        await expect(k.cartao(0).getByRole("button", { name: /Definir próximo passo/ })).toBeVisible();
        await expect.poll(async () => (await mundo.tabela("lead_tasks"))[0].done).toBe(true);
        await page.getByRole("button", { name: "Desfazer" }).click();
        await expect.poll(async () => (await mundo.tabela("lead_tasks"))[0].done).toBe(false);
        await expect(k.cartao(0)).toContainText("Mandar proposta");
    });

    test("tarefa recusada pelo banco some do cartão e avisa", async ({ page }) => {
        await k.abrir();
        await mundo.regras({ quebrar: ["POST lead_tasks"] });
        await k.cartao(0).getByRole("button", { name: /Definir próximo passo/ }).click();
        await page.getByLabel("O que fazer").fill("Ligar");
        await page.keyboard.press("Enter");
        await expect(k.aviso("A tarefa não foi criada")).toBeVisible();
        await expect(k.cartao(0).getByRole("button", { name: /Definir próximo passo/ })).toBeVisible();
    });

    test("não fechou: pede o motivo, vai para Encerrados e dá para trazer de volta", async ({ page }) => {
        await k.abrir();
        await k.pegar(12);
        await k.levar('[data-solta="zona:perdeu"]');
        await page.mouse.up();
        const j = page.getByRole("dialog", { name: "Por que não fechou?" });
        await expect(j).toBeVisible();
        // Fechar a pergunta deixa o lead onde estava.
        await page.keyboard.press("Escape");
        await expect(k.cartao(12)).toBeAttached();
        await k.pegar(12);
        await k.levar('[data-solta="zona:perdeu"]');
        await page.mouse.up();
        await j.getByRole("button", { name: "Preço" }).click();
        await expect(k.aviso("saiu do quadro: preço")).toBeVisible();
        await expect(k.cartao(12)).toHaveCount(0);
        await expect.poll(async () => (await mundo.lead(TEL(12)))!.fora_do_funil_motivo).toBe("preco");
        await page.getByRole("button", { name: "Encerrados" }).click();
        await expect(page.getByRole("row", { name: /Colégio Exemplo 12/ })).toContainText("Preço");
        await page.getByRole("row", { name: /Colégio Exemplo 12/ }).getByRole("button").click();
        await k.ficha.getByRole("button", { name: "Trazer de volta" }).click();
        await expect(k.aviso("voltou para Novo contato")).toBeVisible();
        await expect.poll(async () => (await mundo.lead(TEL(12)))!.fora_do_funil_em).toBeNull();
        await page.getByRole("button", { name: "Quadro", exact: true }).click();
        await expect(k.cartao(12)).toBeAttached();
    });

    test("passeio concluído sai do quadro, e Desfazer devolve à etapa certa", async ({ page }) => {
        await k.abrir();
        await k.pegar(4);
        await k.levar('[data-solta="zona:concluido"]');
        await page.mouse.up();
        await expect.poll(async () => (await mundo.lead(TEL(4)))!.fora_do_funil_motivo).toBe("concluido");
        await page.getByRole("button", { name: "Desfazer" }).click();
        await expect.poll(() => colunaDe(4)).toBe(await etapaId("NEGOCIAÇÃO"));
        await expect(k.etapa("Negociação").getByRole("article", { name: "Colégio Exemplo 4", exact: true })).toBeAttached();
    });

    test("quem atende: escolhe na ficha, aparece no cartão e filtra", async ({ page }) => {
        const jessica = await mundo.inserir("users", { name: "Jessica Lima", clerk_id: "u2", email: "j@x.com", avatar_url: null, theme: "light" });
        await k.abrir();
        await k.abrirFicha(0);
        await k.ficha.getByRole("combobox", { name: "Quem atende" }).click();
        await page.getByRole("option", { name: "Jessica Lima" }).click();
        await expect.poll(async () => (await mundo.lead(TEL(0)))!.atendente_id).toBe(jessica.id);
        await k.ficha.getByRole("button", { name: "Recolher a ficha" }).click();
        await expect(k.cartao(0)).toContainText("Quem atende: Jessica Lima");
        await page.getByRole("combobox", { name: "Filtrar por quem atende" }).click();
        await page.getByRole("option", { name: "Jessica Lima" }).click();
        await expect(page.getByRole("article")).toHaveCount(1);
    });
});

test.describe("ficha ao lado do quadro", () => {
    let k: Kanban;
    test.beforeEach(({ page }) => { k = new Kanban(page); });

    test("mudar etapa e tarefa na ficha muda o cartão; a conversa abre no lead certo", async ({ page }) => {
        await k.abrir();
        await k.abrirFicha(0);
        await k.ficha.getByRole("combobox", { name: "Etapa do funil" }).click();
        await page.getByRole("option", { name: "NEGOCIAÇÃO" }).click();
        await expect(k.etapa("Negociação").getByRole("article", { name: "Colégio Exemplo 0", exact: true })).toBeAttached();
        await k.ficha.getByRole("tab", { name: /^Tarefas/ }).click();
        await k.ficha.getByLabel("Nova tarefa", { exact: true }).fill("Reservar ônibus");
        await k.ficha.getByLabel("Dia para fazer").fill(hojeMais(0));
        await k.ficha.getByRole("button", { name: "Criar a tarefa" }).click();
        await expect(k.cartao(0)).toContainText("Reservar ônibus");
        await expect(k.cartao(0)).toContainText("hoje");
        await k.ficha.getByLabel("Dia da tarefa Reservar ônibus").fill(hojeMais(1));
        await expect.poll(async () => (await mundo.tabela("lead_tasks"))[0].prazo).toBe(hojeMais(1));
        await expect(k.cartao(0)).toContainText("amanhã");
        await k.ficha.getByRole("link", { name: "Abrir conversa" }).click();
        await expect(page).toHaveURL(new RegExp(`/conversas\\?canal=alegrando&telefone=${TEL(0)}`));
        await expect(page.getByRole("log")).toBeVisible();
    });

    test("trocar de lead com campo pela metade grava no lead certo", async ({ page }) => {
        await k.abrir();
        await k.abrirFicha(0);
        await k.ficha.getByRole("tab", { name: "Dados" }).click();
        await k.ficha.locator("#lead-field-email").fill("novo@escola.com");
        await k.abrirFicha(3);
        await expect(k.ficha).toContainText("Colégio Exemplo 3");
        await expect.poll(async () => (await mundo.lead(TEL(0)))!.email).toBe("novo@escola.com");
        expect((await mundo.lead(TEL(3)))!.email).toBeNull();
        await page.keyboard.press("Escape");
    });
});

test.describe("etapas", () => {
    let k: Kanban;
    test.beforeEach(({ page }) => { k = new Kanban(page); });

    test("criar, renomear, mudar de fase, de prazo e de lugar", async ({ page }) => {
        await k.abrir();
        await page.getByRole("button", { name: "Nova etapa" }).click();
        const j = page.getByRole("dialog");
        await j.getByLabel("Nome", { exact: true }).fill("Agendar alimentação");
        await j.getByRole("radio", { name: "Organizar" }).click();
        await j.getByRole("combobox", { name: "Lugar no quadro" }).click();
        await page.getByRole("option", { name: "Depois de Novo contato" }).click();
        await j.getByRole("button", { name: "Criar etapa" }).click();
        await expect(j).toHaveCount(0);
        const ordem = async () => (await mundo.tabela("kanban_columns")).sort((a, b) => Number(a.position) - Number(b.position)).map((e) => e.name);
        await expect.poll(ordem).toEqual(["NOVO CONTATO", "Agendar alimentação", "NEGOCIAÇÃO", "EXCURSÃO CONFIRMADA"]);
        await k.etapa("Agendar alimentação").getByRole("button", { name: "Opções de Agendar alimentação" }).click();
        await j.getByLabel("Nome", { exact: true }).fill("Alimentação");
        await j.getByLabel(/Avisar que esfriou/).fill("5");
        await j.getByRole("button", { name: "Salvar" }).click();
        await expect.poll(async () => (await mundo.tabela("kanban_columns")).find((e) => e.name === "Alimentação")).toMatchObject({ fase: "organizar", dias_limite: 5 });
        // Arrastando pelo nome.
        const de = (await k.etapa("Alimentação").boundingBox())!;
        await page.mouse.move(de.x + 26, de.y + 90);
        await page.mouse.down();
        await page.mouse.move(de.x + 60, de.y + 100, { steps: 4 });
        await k.levar(await solta("NEGOCIAÇÃO"));
        await page.mouse.up();
        await expect.poll(ordem).toEqual(["NOVO CONTATO", "NEGOCIAÇÃO", "Alimentação", "EXCURSÃO CONFIRMADA"]);
    });

    test("apagar a primeira etapa leva todos os leads para a escolhida; ninguém some", async ({ page }) => {
        await mundo.inserir("Clientes _WhatsApp", { nome: "Escola Sem Etapa", telefone: "5511988880003", canal: "alegrando", kanban_column_id: null });
        await k.abrir();
        const total = await page.getByRole("article").count();
        await page.getByRole("button", { name: "Opções de Novo contato" }).click();
        const j = page.getByRole("dialog");
        await j.getByRole("button", { name: "Apagar etapa" }).click();
        await expect(j.getByRole("alertdialog")).toContainText("Os leads vão para Negociação");
        await j.getByRole("button", { name: "Apagar etapa" }).click();
        await expect(k.aviso("Novo contato foi apagada")).toBeVisible();
        await expect(k.etapa("Novo contato")).toHaveCount(0);
        await expect(page.getByRole("article")).toHaveCount(total);
        await page.reload();
        await expect(page.getByRole("article")).toHaveCount(total);
        await expect(k.etapa("Negociação").getByRole("article", { name: "Escola Sem Etapa" })).toBeAttached();
    });

    test("se os leads não mudarem de etapa, ela não é apagada", async ({ page }) => {
        await k.abrir();
        await mundo.regras({ quebrar: ["PATCH Clientes"] });
        await page.getByRole("button", { name: "Opções de Negociação" }).click();
        const j = page.getByRole("dialog");
        await j.getByRole("button", { name: "Apagar etapa" }).click();
        await j.getByRole("button", { name: "Apagar etapa" }).click();
        await expect(j.getByRole("alert")).toHaveText("A etapa não foi apagada. Tente de novo.");
        expect((await mundo.tabela("kanban_columns")).length).toBe(3);
        expect(await colunaDe(4)).toBe(await etapaId("NEGOCIAÇÃO"));
    });
});

test("quadro que não carrega diz isso e tenta de novo; banco sem a atualização ainda funciona", async ({ page }) => {
    const k = new Kanban(page);
    await mundo.regras({ quebrar: ["kanban_columns"] });
    await page.goto("/kanban");
    await expect(page.getByRole("alert").filter({ hasText: "Não deu para carregar o quadro" })).toBeVisible();
    expect((await mundo.consultas()).filter((q) => q.startsWith("POST kanban_columns")), "não cria etapas por engano").toEqual([]);
    await mundo.regras({ quebrar: [] });
    await page.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(k.cartao(0)).toBeVisible();
    // Só leitura caiu com o quadro na tela: ele fica.
    await mundo.regras({ quebrar: ["quadro_kanban"] });
    await clienteManda(TEL(6), "oi");
    await page.waitForTimeout(1500);
    await expect(k.cartao(0)).toBeVisible();
});

test("lista: mostra os mesmos leads e abre a ficha", async ({ page }) => {
    const k = new Kanban(page);
    await k.abrir();
    await page.getByRole("button", { name: "Lista", exact: true }).click();
    await expect(page.getByRole("row")).toHaveCount(119);
    await expect(page.getByRole("row", { name: /Colégio Exemplo 9 / })).toContainText("R$ 9.676");
    await page.getByRole("button", { name: "Colégio Exemplo 9", exact: true }).click();
    await expect(k.ficha.getByRole("region", { name: "Passeio em destaque" })).toBeVisible();
});

test.describe("celular", () => {
    test.use({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true });
    test("uma etapa por vez, mover pelo botão, e rolar não arrasta", async ({ page }) => {
        const k = new Kanban(page);
        await k.abrir();
        await expect(page.getByRole("tab", { name: /Novo contato/ })).toHaveAttribute("aria-selected", "true");
        await k.cartao(0).getByRole("button", { name: "Mover Colégio Exemplo 0" }).tap();
        const j = page.getByRole("dialog");
        await expect(j.getByRole("button", { name: /Novo contato/ })).toBeDisabled();
        await j.getByRole("button", { name: /Negociação/ }).tap();
        await expect.poll(() => colunaDe(0)).toBe(await etapaId("NEGOCIAÇÃO"));
        await expect(k.cartao(0)).toHaveCount(0);
        await page.getByRole("tab", { name: /Negociação/ }).tap();
        await expect(k.cartao(0)).toBeVisible();
        await k.cartao(0).getByRole("button", { name: "Mover Colégio Exemplo 0" }).tap();
        await j.getByRole("button", { name: "Tirar do quadro" }).tap();
        await page.getByRole("dialog", { name: "Tirar do quadro" }).getByRole("button", { name: "Passeio concluído" }).tap();
        await expect.poll(async () => (await mundo.lead(TEL(0)))!.fora_do_funil_motivo).toBe("concluido");
        await semRolagemLateral(page);
    });
});
