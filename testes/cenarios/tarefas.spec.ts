import { expect, mundo, semRolagemLateral, TEL, test, type Page } from "../base";

/** Tarefas: a lista, o quadro e a grade das escolas, com um Google e um banco de mentira. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), EU = id("8", 1), ANA = id("8", 2), LISTA = (n: number) => id("7", n), PASSO = (n: number) => id("5", n);
const HOJE = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const em = (n: number) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const br = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const PASSOS: [string, number][] = [["Contrato", 40], ["Forms", 30], ["Termo de agendamento", 21], ["E-mail para o parque", 14], ["Correios", 10], ["Vídeo de entrada", 2]];

/** Um passeio na agenda com o roteiro já nascido. `prazos`: dias a partir de hoje; sem ele, o do roteiro. */
async function passeio(n: number, dias: number, { titulo = "Zoo Safari", feitos = 0, prazos = {}, quem = {} }: { titulo?: string; feitos?: number; prazos?: Record<number, number>; quem?: Record<number, string> } = {}) {
    const ev = `ev${n}`;
    await mundo.inserir("google_agenda", { id: ev, status: "confirmed", summary: titulo, start: { dateTime: `${em(dias)}T07:30:00-03:00` }, end: { dateTime: `${em(dias)}T16:00:00-03:00` }, extendedProperties: { private: { destino: titulo, leadId: TEL(n), nomeEscola: `Colégio Exemplo ${n}`, quantidadeAlunos: "46" } } });
    for (const [k, [text, antes]] of PASSOS.entries()) await mundo.inserir("lead_tasks", { telefone: TEL(n), text, done: k < feitos, ...(k < feitos && { feita_em: `${em(-5)}T15:00:00Z` }), prazo: em(prazos[k] ?? dias - antes), quem: quem[k] ? [quem[k]] : [], created_by: "roteiro", passo_id: PASSO(k + 1), evento_id: ev, evento_dia: em(dias) });
    return ev;
}
const cartao = (title: string, extra: object = {}) => mundo.inserir("task_cards", { list_id: LISTA(1), title, position: 5, ...extra });
const naTabela = async (tabela: "lead_tasks" | "task_cards", texto: string) => (await mundo.tabela(tabela)).find((t) => (t.text ?? t.title) === texto) as Record<string, unknown> | undefined;

class Tela {
    constructor(readonly page: Page) {}
    async abrir(url = "/tarefas") { await this.page.goto(url); await expect(this.escrever).toBeVisible({ timeout: 20_000 }); }
    get escrever() { return this.page.getByRole("textbox", { name: /^Nova tarefa/ }); }
    get barra() { return this.page.getByRole("form", { name: "Nova tarefa" }); }
    async vista(v: "Fazer" | "Quadro" | "Escolas") { await this.page.getByRole("group", { name: "Ver por" }).getByRole("button", { name: v }).click(); }
    grupo(nome: string) { return this.page.getByRole("region", { name: nome, exact: true }); }
    tarefa(texto: string) { return this.page.locator("li[data-tarefa]", { hasText: texto }); }
    marcar(texto: string) { return this.page.locator("li[data-tarefa]").getByRole("button", { name: `Marcar como feita: ${texto}` }); }
    get lado() { return this.page.getByRole("complementary", { name: "Aberto agora" }).or(this.page.getByRole("dialog", { name: /^(Tarefa|Roteiro|Roteiro do passeio)$/ })); }
    botao(nome: string | RegExp) { return this.lado.getByRole("button", { name: nome, exact: typeof nome === "string" }); }
    aviso(t: string | RegExp) { return this.page.locator("[role=status]").filter({ hasText: t }); }
    async desfazer() { await this.page.getByRole("button", { name: "Desfazer" }).click(); }
    coluna(nome: string) { return this.page.getByRole("region", { name: nome, exact: true }); }
    casa(passo: string, escola: string) { return this.page.getByRole("button", { name: new RegExp(`^${passo}, ${escola}: `) }); }
    async arrastar(texto: string, coluna: string) {
        const o = (await this.page.locator("[data-abre-tarefa]", { hasText: texto }).first().boundingBox())!, d = (await this.coluna(coluna).boundingBox())!;
        await this.page.mouse.move(o.x + 30, o.y + 20);
        await this.page.mouse.down();
        await this.page.mouse.move(o.x + 55, o.y + 40, { steps: 4 });
        await this.page.mouse.move(d.x + d.width / 2, d.y + 160, { steps: 8 });
        await this.page.waitForTimeout(80);
        await this.page.mouse.up();
    }
}
test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await mundo.inserir("users", { id: ANA, clerk_id: "u2", name: "Ana Souza", email: "ana@x.com", avatar_url: null });
});

// ------------------------------------------------------------ fazer
test("a lista separa por urgência, diz a escola e o passeio, e marcar tira da lista com volta", async ({ page }) => {
    await passeio(0, 9, { feitos: 4, prazos: { 4: -3, 5: 0 }, quem: { 4: ANA } });
    await cartao("Cotar seguro"); await cartao("Comprar copos", { prazo: em(40), assigned_user_ids: [EU] });
    const t = new Tela(page);
    await t.abrir();
    await expect(t.grupo("Atrasadas").locator("li")).toHaveCount(1);
    await expect(t.grupo("Atrasadas")).toContainText("Correios");
    await expect(t.grupo("Atrasadas")).toContainText("Colégio Exemplo 0, Zoo Safari em 9 dias");
    await expect(t.grupo("Atrasadas")).toContainText("há 3 dias");
    await expect(t.grupo("Hoje").locator("li")).toContainText(["Vídeo de entrada"]);
    await expect(t.grupo("Depois")).toContainText("Comprar copos");
    await expect(t.grupo("Sem dia").locator("li")).toHaveCount(2);
    const resumo = page.getByRole("complementary", { name: "Resumo" });
    await expect(resumo).toContainText("2para fazer0 feitas, 1 atrasada");
    await expect(resumo).toContainText("Falta correios");
    await t.marcar("Correios").click();
    await expect(t.aviso("Correios: feita")).toBeVisible();
    await expect(t.grupo("Atrasadas")).toHaveCount(0);
    expect(await naTabela("lead_tasks", "Correios")).toMatchObject({ done: true });
    await expect(resumo).toContainText("1para fazer1 feita");
    await page.getByRole("button", { name: "1 feita hoje" }).click();
    await expect(page.getByRole("list", { name: "Feitas hoje" })).toContainText("Correios");
    await t.desfazer();
    await expect(t.grupo("Atrasadas")).toContainText("Correios");
    await expect.poll(async () => (await naTabela("lead_tasks", "Correios"))!.done).toBe(false);
    // Tudo em dia vira comemoração.
    await t.marcar("Correios").click();
    await expect(t.grupo("Atrasadas")).toHaveCount(0);
    await t.marcar("Vídeo de entrada").click();
    await expect(page.getByText("Dia em dia")).toBeVisible();
    await expect(t.aviso("Colégio Exemplo 0 está pronta para o passeio")).toBeVisible();
});
test("marcar que o banco recusou volta para a lista e avisa", async ({ page }) => {
    await cartao("Boleto", { prazo: HOJE });
    const t = new Tela(page);
    await t.abrir();
    await mundo.regras({ quebrar: ["PATCH task_cards"] });
    await t.marcar("Boleto").click();
    await expect(t.aviso(/Nada mudou/)).toBeVisible();
    await expect(t.grupo("Hoje")).toContainText("Boleto");
    await expect(t.marcar("Boleto")).toHaveAttribute("aria-pressed", "false");
});
test("filtro por pessoa, e o que está sem ninguém", async ({ page }) => {
    await cartao("Da Ana", { prazo: HOJE, assigned_user_ids: [ANA] }); await cartao("Dos dois", { prazo: HOJE, assigned_user_ids: [ANA, EU] }); await cartao("Solta", { prazo: HOJE });
    const t = new Tela(page), linhas = page.locator("li[data-tarefa]");
    await t.abrir();
    await page.getByRole("group", { name: "De quem" }).getByRole("button", { name: "Só Gabriel" }).click();
    await expect(linhas).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Hoje" }).first()).toContainText("Dos dois");
    await page.getByRole("button", { name: /^Sem ninguém, 1 tarefa/ }).click();
    await expect(linhas).toHaveCount(2);
    await page.getByRole("button", { name: "Tirar o filtro: Ninguém" }).click();
    await expect(linhas).toHaveCount(4);
});

// ------------------------------------------------------------ escrever
test("escrever como se fala: dia, escola e pessoa viram etiquetas e a tarefa nasce no lugar certo", async ({ page }) => {
    await passeio(2, 60);
    const t = new Tela(page);
    await t.abrir();
    await t.escrever.fill("Ligar para o Colégio Exemplo 2 amanhã, Ana");
    await expect(t.barra).toContainText("Amanhã");
    await expect(t.barra).toContainText("Colégio Exemplo 2");
    await expect(t.barra.getByRole("button", { name: "Tirar a pessoa" })).toBeVisible();
    await t.escrever.press("Enter");
    await expect(t.aviso("Amanhã: Ligar para o Colégio Exemplo 2")).toBeVisible();
    await expect(t.escrever).toHaveValue("");
    expect(await naTabela("lead_tasks", "Ligar para o Colégio Exemplo 2")).toMatchObject({ telefone: TEL(2), prazo: em(1), quem: [ANA], created_by: "u1" });
    await expect(t.tarefa("Ligar para o Colégio Exemplo 2")).toBeInViewport();
    await t.desfazer();
    await expect.poll(() => naTabela("lead_tasks", "Ligar para o Colégio Exemplo 2")).toBeUndefined();
    // O X tira o que ele entendeu errado, e o texto volta inteiro.
    await t.escrever.fill("Rever o contrato de sexta");
    await t.escrever.fill("Rever o contrato sexta");
    await t.barra.getByRole("button", { name: "Tirar o dia" }).click();
    await t.escrever.press("Enter");
    await expect.poll(() => naTabela("task_cards", "Rever o contrato sexta")).toMatchObject({ prazo: null, list_id: LISTA(1) });
});
test("dia, pessoa e escola também se escolhem nos botões", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir();
    await t.escrever.fill("Mandar o portfólio");
    await t.barra.getByLabel("Escolher o dia").fill(em(5));
    await t.barra.getByRole("button", { name: "Quem" }).click();
    await page.getByRole("button", { name: "Ana Souza", exact: true }).click();
    await t.barra.getByRole("button", { name: "Escola", exact: true }).click();
    await page.getByRole("combobox", { name: "Escola" }).fill("Exemplo 14");
    await page.getByRole("option", { name: /^Colégio Exemplo 14/ }).click();
    await expect(t.barra).toContainText("Colégio Exemplo 14");
    await t.barra.getByRole("button", { name: "Incluir" }).click();
    await expect.poll(() => naTabela("lead_tasks", "Mandar o portfólio")).toMatchObject({ telefone: TEL(14), prazo: em(5), quem: [ANA] });
});
test("se não salvou, o que a pessoa escreveu continua lá", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir();
    await mundo.regras({ quebrar: ["POST task_cards"] });
    await t.escrever.fill("Comprar copos amanhã");
    await t.escrever.press("Enter");
    await expect(t.aviso("A tarefa não foi criada")).toBeVisible();
    await expect(t.escrever).toHaveValue("Comprar copos amanhã");
    await mundo.regras({ quebrar: [] });
    await t.escrever.press("Enter");
    await expect.poll(() => naTabela("task_cards", "Comprar copos")).toMatchObject({ prazo: em(1) });
});

// ------------------------------------------------------------ painel da tarefa
test("o painel muda texto, dia, pessoa, situação e observação, e nada se perde ao fechar com Esc", async ({ page }) => {
    await cartao("Boleto", { prazo: HOJE });
    const t = new Tela(page), banco = () => mundo.tabela("task_cards").then((l) => l.find((x) => /oleto/.test(String(x.title))));
    await t.abrir();
    await t.tarefa("Boleto").locator("[data-abre-tarefa]").press("Enter");
    await t.lado.getByLabel("O que precisa ser feito").fill("Boleto do DAS");
    await expect(t.tarefa("Boleto do DAS")).toBeVisible();
    await expect.poll(async () => (await banco())!.title).toBe("Boleto do DAS");
    await t.botao("Amanhã").click();
    await expect.poll(async () => (await banco())!.prazo).toBe(em(1));
    await t.lado.getByLabel("Outro dia").fill(em(30));
    await expect(t.aviso(`Boleto do DAS: ${br(em(30))}`)).toBeVisible();
    await t.desfazer();
    await expect.poll(async () => (await banco())!.prazo).toBe(em(1));
    await t.botao("Sem dia").click();
    await expect.poll(async () => (await banco())!.prazo).toBeNull();
    await t.botao("Ana").click();
    await t.botao("Gabriel").click();
    await expect.poll(async () => (await banco())!.assigned_user_ids).toEqual([ANA, EU]);
    await t.botao("Ana").click();
    await expect.poll(async () => (await banco())!.assigned_user_ids).toEqual([EU]);
    await t.botao("Fazendo").click();
    await expect.poll(async () => (await banco())!.list_id).toBe(LISTA(2));
    // Digitou e fechou na mesma hora: salva do mesmo jeito.
    await t.lado.getByLabel("Observação").fill("Vence dia 20");
    await page.keyboard.press("Escape");
    await expect(t.lado).toHaveCount(0);
    await expect.poll(async () => (await banco())!.description).toBe("Vence dia 20");
    await expect(page.locator("[data-abre-tarefa]", { hasText: "Boleto do DAS" })).toBeFocused();
});
test("texto que o banco recusou continua no campo e vai na próxima", async ({ page }) => {
    await cartao("Boleto", { prazo: HOJE });
    const t = new Tela(page);
    await t.abrir();
    await t.tarefa("Boleto").click();
    await mundo.regras({ quebrar: ["PATCH task_cards"] });
    await t.lado.getByLabel("Observação").fill("Vence dia 20");
    await expect(t.aviso(/Nada mudou/)).toBeVisible();
    await expect(t.lado.getByLabel("Observação")).toHaveValue("Vence dia 20");
    await mundo.regras({ quebrar: [] });
    await t.lado.getByLabel("Observação").press("End");
    await t.lado.getByLabel("Observação").pressSequentially(".");
    await expect.poll(async () => (await naTabela("task_cards", "Boleto"))!.description).toBe("Vence dia 20.");
});
test("excluir devolve igual ao desfazer, e a da escola abre a conversa e o roteiro", async ({ page }) => {
    await passeio(0, 60, { prazos: { 0: 0 }, quem: { 0: ANA } });
    const t = new Tela(page);
    await t.abrir();
    await cartaoOk(t);
    await t.tarefa("Contrato").click();
    await expect(t.lado).toContainText("Do roteiro, 40 dias antes do passeio");
    await expect(t.botao("Sem dia")).toHaveCount(0);
    await expect(t.lado.getByRole("link", { name: "Conversa" })).toHaveAttribute("href", `/conversas?canal=alegrando&telefone=${TEL(0)}`);
    await t.botao("Não precisa neste passeio").click();
    await expect(t.aviso("Contrato: não precisa neste passeio")).toBeVisible();
    expect(await mundo.tabela("roteiro_dispensas")).toHaveLength(1);
    await t.desfazer();
    await expect(t.tarefa("Contrato")).toBeVisible();
    expect(await naTabela("lead_tasks", "Contrato")).toMatchObject({ quem: [ANA], prazo: HOJE, evento_id: "ev0", passo_id: PASSO(1) });
    expect(await mundo.tabela("roteiro_dispensas")).toHaveLength(0);
    await t.tarefa("Contrato").click();
    await t.botao(/^Colégio Exemplo 0/).click();
    await expect(t.lado).toContainText("Zoo Safari");
    await expect(t.lado.getByRole("link", { name: "Ver na Agenda" })).toHaveAttribute("href", "/agenda?eventId=ev0");
    await t.botao("Voltar").click();
    await expect(t.lado.getByLabel("O que precisa ser feito")).toHaveValue("Contrato");
});
const cartaoOk = async (t: Tela) => expect(t.grupo("Hoje").locator("li")).toHaveCount(1);

// ------------------------------------------------------------ quadro
test("arrastar muda a coluna e a situação, com volta, e a recusa devolve o cartão", async ({ page }) => {
    await cartao("Boleto", { prazo: HOJE });
    await mundo.inserir("lead_tasks", { telefone: TEL(0), text: "Mandar proposta" });
    const t = new Tela(page);
    await t.abrir();
    await t.vista("Quadro");
    await expect(t.coluna("A fazer").locator("[data-abre-tarefa]")).toHaveCount(3);
    await t.arrastar("Boleto", "Fazendo");
    await expect(t.coluna("Fazendo")).toContainText("Boleto");
    await expect(t.aviso("Boleto: fazendo")).toBeVisible();
    expect((await naTabela("task_cards", "Boleto"))!.list_id).toBe(LISTA(2));
    await t.arrastar("Mandar proposta", "Feito");
    await expect(t.coluna("Feito")).toContainText("Mandar proposta");
    await expect.poll(async () => (await naTabela("lead_tasks", "Mandar proposta"))!.done).toBe(true);
    await t.desfazer();
    await expect(t.coluna("A fazer")).toContainText("Mandar proposta");
    await expect.poll(async () => (await naTabela("lead_tasks", "Mandar proposta"))!.done).toBe(false);
    await mundo.regras({ quebrar: ["PATCH lead_tasks"] });
    await t.arrastar("Mandar proposta", "Fazendo");
    await expect(t.aviso(/Nada mudou/)).toBeVisible();
    await expect(t.coluna("A fazer")).toContainText("Mandar proposta");
    // Depois de arrastar, o clique continua abrindo.
    await t.coluna("Fazendo").getByRole("button", { name: /^Boleto/ }).click();
    await expect(t.lado.getByLabel("O que precisa ser feito")).toHaveValue("Boleto");
});
test("colunas: criar, renomear, mudar de lugar e excluir levando as tarefas", async ({ page }) => {
    await cartao("Uma ideia");
    const t = new Tela(page), nomes = () => page.locator("[data-solta] h2").evaluateAll((l) => l.map((e) => e.firstElementChild!.textContent));
    await t.abrir();
    await t.vista("Quadro");
    await page.getByRole("button", { name: "Nova coluna" }).click();
    const j = page.getByRole("dialog");
    await expect(j.getByRole("button", { name: "Guardar" })).toBeDisabled();
    await j.getByLabel("Nome").fill("Ideias");
    await j.getByRole("button", { name: "Guardar" }).click();
    await expect.poll(nomes).toEqual(["A fazer", "Fazendo", "Feito", "Ideias"]);
    await t.arrastar("Uma ideia", "Ideias");
    await expect(t.coluna("Ideias")).toContainText("Uma ideia");
    await page.getByRole("button", { name: "Mudar a coluna Ideias" }).click();
    await j.getByRole("button", { name: "Para a esquerda" }).click();
    await expect.poll(nomes).toEqual(["A fazer", "Fazendo", "Ideias", "Feito"]);
    await j.getByLabel("Nome").fill("Para pensar");
    await j.getByRole("button", { name: "Guardar" }).click();
    await expect(t.coluna("Para pensar")).toBeVisible();
    await page.getByRole("button", { name: "Mudar a coluna Para pensar" }).click();
    await j.getByRole("button", { name: /^Excluir a coluna e mudar 1 tarefa/ }).click();
    await j.getByLabel(/Para onde vai a tarefa/).selectOption({ label: "Fazendo" });
    await j.getByRole("button", { name: "Excluir", exact: true }).click();
    await expect.poll(nomes).toEqual(["A fazer", "Fazendo", "Feito"]);
    await expect(t.coluna("Fazendo")).toContainText("Uma ideia");
});
test("o roteiro distante não enche o quadro, e coluna que falta aparece mesmo assim", async ({ page }) => {
    await passeio(0, 60);
    for (const n of [2]) await mundo.mudar("task_lists", LISTA(n), { situacao: "feito", name: "Pronto" });
    const t = new Tela(page);
    await t.abrir();
    await t.vista("Quadro");
    await expect(t.coluna("Fazendo")).toBeVisible();
    await expect(page.getByRole("button", { name: "Mudar a coluna Fazendo" })).toHaveCount(0);
    await expect(t.coluna("A fazer")).toContainText("Mais 6 do roteiro, para depois");
    await t.arrastar("Ligar para a escola", "Fazendo");
    await expect(page.getByRole("button", { name: "Mudar a coluna Fazendo" })).toBeVisible();
    await page.getByRole("button", { name: /Mais 6 do roteiro/ }).click();
    await expect(t.casa("Contrato", "Colégio Exemplo 0")).toBeVisible();
});

// ------------------------------------------------------------ escolas
test("a grade mostra o que falta, marca, comemora e deixa dispensar um passo", async ({ page }) => {
    await passeio(0, 30, { feitos: 4, prazos: { 4: -2, 5: 0 } });
    await passeio(2, 60, { titulo: "Planetário" });
    const t = new Tela(page), A = "Colégio Exemplo 0";
    await t.abrir();
    await t.vista("Escolas");
    await expect(page.getByText("2 passeios com o roteiro aberto, 1 passo atrasado")).toBeVisible();
    await expect(t.casa("Contrato", A)).toHaveAttribute("aria-pressed", "true");
    await expect(t.casa("Correios", A)).toHaveAccessibleName(`Correios, ${A}: atrasado, era para ${br(em(-2))}`);
    await expect(t.casa("Vídeo de entrada", A)).toContainText("Hoje");
    await t.casa("Correios", A).click();
    await t.casa("Vídeo de entrada", A).click();
    await expect(page.getByRole("listitem", { name: `${A}, Zoo Safari` })).toContainText("Pronta");
    await expect(t.aviso(`${A} está pronta para o passeio`)).toBeVisible();
    await t.desfazer();
    await expect(page.getByRole("listitem", { name: `${A}, Zoo Safari` })).toContainText("5 de 6");
    await page.getByRole("listitem", { name: `${A}, Zoo Safari` }).getByRole("button", { name: new RegExp(`^${A}`) }).click();
    await t.botao("Vídeo de entrada Hoje").click();
    await t.botao("Não precisa neste passeio").click();
    await expect(t.casa("Vídeo de entrada", A)).toHaveAccessibleName(/não precisa/);
    await expect(page.getByRole("listitem", { name: `${A}, Zoo Safari` })).toContainText("Pronta");
    await t.botao("Voltar a pedir Vídeo de entrada").click();
    await expect(t.casa("Vídeo de entrada", A)).toHaveAttribute("aria-pressed", "false");
});
test("passeio antigo: os passos vencidos se resolvem num toque, e dá para pedir outra tarefa", async ({ page }) => {
    await passeio(0, 12, { prazos: { 0: -28, 1: -18, 2: -9, 3: -2, 4: 2 } });
    const t = new Tela(page);
    await t.abrir("/tarefas?passeio=ev0");
    await t.botao("Os 4 até hoje já foram feitos").click();
    await expect(t.aviso("4 passos feitos")).toBeVisible();
    await expect.poll(async () => (await mundo.tabela("lead_tasks")).filter((x) => x.done).length).toBe(4);
    await t.desfazer();
    await expect.poll(async () => (await mundo.tabela("lead_tasks")).filter((x) => x.done).length).toBe(0);
    await t.botao("Outra tarefa").click();
    await expect(t.escrever).toBeFocused();
    await expect(t.barra).toContainText("Colégio Exemplo 0");
    await t.escrever.fill("Levar crachás hoje");
    await t.escrever.press("Enter");
    await expect.poll(() => naTabela("lead_tasks", "Levar crachás")).toMatchObject({ telefone: TEL(0), prazo: HOJE });
});
test("editar o roteiro muda todas as escolas, com volta", async ({ page }) => {
    await passeio(0, 60);
    const t = new Tela(page), passo = async (nome: string) => (await mundo.tabela("roteiro_passos")).find((p) => p.nome === nome && !p.tirado_em);
    await t.abrir();
    await t.vista("Escolas");
    await page.getByRole("button", { name: "Editar roteiro" }).click();
    // Toques seguidos, mais rápidos do que a tela redesenha: contam todos.
    await t.botao("Mais dias: Forms").evaluate((b: HTMLElement) => { b.click(); b.click(); b.click(); });
    await expect(t.aviso("Forms: 33 dias antes")).toBeVisible();
    expect((await passo("Forms"))!.dias_antes).toBe(33);
    await t.botao("Editar Correios").click();
    await t.lado.getByRole("group", { name: "Quem faz Correios" }).getByRole("button", { name: "Ana" }).click();
    await expect.poll(async () => (await naTabela("lead_tasks", "Correios"))!.quem).toEqual([ANA]);
    await t.lado.getByLabel("Nome do passo").fill("Enviar pelos Correios");
    await expect.poll(() => naTabela("lead_tasks", "Enviar pelos Correios")).toBeTruthy();
    await t.botao("Tirar do roteiro de todas").click();
    await expect(t.aviso("Enviar pelos Correios saiu do roteiro")).toBeVisible();
    await expect(t.casa("Enviar pelos Correios", "Colégio Exemplo 0")).toHaveCount(0);
    await t.desfazer();
    await expect(t.casa("Enviar pelos Correios", "Colégio Exemplo 0")).toBeVisible();
    await t.lado.getByLabel("Outro passo").fill("Lista de alunos");
    await t.botao("Incluir").click();
    await expect(t.casa("Lista de alunos", "Colégio Exemplo 0")).toBeVisible();
    expect((await passo("Lista de alunos"))!.dias_antes).toBe(7);
});
test("o passeio marcado na Agenda chega aqui com o roteiro, e a tarefa aparece na ficha", async ({ page }) => {
    await page.goto(`/agenda?agendar=${TEL(4)}`);
    await page.getByLabel("Passeio", { exact: true }).fill("Aquário");
    await page.getByLabel("Dia", { exact: true }).fill(em(50));
    await page.getByRole("button", { name: "Pôr na agenda", exact: true }).last().click();
    await expect.poll(async () => (await mundo.tabela("lead_tasks")).filter((x) => x.telefone === TEL(4)).length).toBe(6);
    const t = new Tela(page);
    await t.abrir();
    await t.vista("Escolas");
    await expect(page.getByRole("listitem", { name: "Colégio Exemplo 4, Aquário" })).toContainText("0 de 6");
});

// ------------------------------------------------------------ quando algo falta
test("sem o Google a lista e o quadro continuam, e Escolas explica", async ({ page }) => {
    await cartao("Boleto", { prazo: HOJE });
    await mundo.regras({ quebrar: ["google_agenda"] });
    const t = new Tela(page);
    await t.abrir();
    await expect(t.grupo("Hoje")).toContainText("Boleto");
    await t.vista("Escolas");
    await expect(page.getByText("A agenda do Google não respondeu")).toBeVisible();
    await mundo.regras({ quebrar: [] });
    await passeio(0, 60);
    await page.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(t.casa("Contrato", "Colégio Exemplo 0")).toBeVisible();
});
test("banco fora do ar: diz que falhou, e tentar de novo resolve", async ({ page }) => {
    await mundo.regras({ quebrar: ["task_cards"] });
    await page.goto("/tarefas");
    await expect(page.getByText("Não deu para carregar as tarefas.")).toBeVisible({ timeout: 20_000 });
    await mundo.regras({ quebrar: [] });
    await page.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(new Tela(page).tarefa("Ligar para a escola")).toBeVisible();
});
test("antes da atualização do banco a tela abre e o básico funciona", async ({ page }) => {
    await mundo.regras({ sumir: ["roteiro_passos", "roteiro_dispensas", "evento_id", "passo_id", "evento_dia", "fazendo", "quem", "feita_em"] });
    const t = new Tela(page);
    await t.abrir();
    await t.escrever.fill("Comprar copos");
    await t.escrever.press("Enter");
    await expect(t.tarefa("Comprar copos")).toBeVisible();
    await t.vista("Escolas");
    await expect(page.getByText("O roteiro ainda não foi ligado")).toBeVisible();
});
test("link de tarefa que não existe mais avisa", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir(`/tarefas?tarefa=${id("6", 9)}`);
    await expect(t.aviso("Esta tarefa não existe mais.")).toBeVisible();
    await t.abrir(`/tarefas?tarefa=${id("6", 1)}`);
    await expect(t.lado.getByLabel("O que precisa ser feito")).toHaveValue("Ligar para a escola");
});

// ------------------------------------------------------------ assistente
test("o assistente marca a coluna, abre a escola citada e muda várias com um clique", async ({ page }) => {
    await passeio(0, 60, { prazos: { 2: 0 }, quem: { 2: ANA } });
    const doTermo = (await naTabela("lead_tasks", "Termo de agendamento"))!.id as string, solta = (await cartao("Boleto", { prazo: HOJE, assigned_user_ids: [ANA] })).id;
    const t = new Tela(page), ia = page.getByRole("complementary", { name: "Assistente" }), perguntar = async (q: string) => { await ia.getByRole("textbox").fill(q); await ia.getByRole("textbox").press("Enter"); };
    await t.abrir();
    await page.keyboard.press("Control+k");
    await mundo.roteiro({ funcoes: [["ver_roteiros", { passo: "termo" }]] }, { texto: `Falta o termo de [Colégio Exemplo 0](lead:${LEAD(0)}).` });
    await perguntar("Quem está sem o termo?");
    await expect(page.getByRole("button", { name: "Tirar a marca de Termo de agendamento" })).toBeVisible();
    await expect(t.casa("Termo de agendamento", "Colégio Exemplo 0")).toBeVisible();
    await expect(t.casa("Forms", "Colégio Exemplo 0")).toHaveCSS("opacity", "0.4");
    await expect(t.casa("Termo de agendamento", "Colégio Exemplo 0")).toHaveCSS("opacity", "1");
    await ia.getByRole("button", { name: /Colégio Exemplo 0/ }).click();
    await expect(t.lado).toContainText("Zoo Safari");
    await t.botao("Voltar para o assistente").click();
    await mundo.roteiro({ funcoes: [["mudar_varias_tarefas", { tarefa_ids: [doTermo, solta], tirar_de: ANA, passar_para: EU }]] }, { texto: "Deixei pronto para você conferir." });
    await perguntar("Passe para mim o que é da Ana hoje");
    await expect(ia).toContainText("Passar para Gabriel e tirar de Ana Souza");
    await ia.getByRole("button", { name: /^(Confirmar|Aplicar)/ }).click();
    await expect.poll(async () => [(await naTabela("lead_tasks", "Termo de agendamento"))!.quem, (await naTabela("task_cards", "Boleto"))!.assigned_user_ids]).toEqual([[EU], [EU]]);
    await t.vista("Fazer");
    await expect(t.tarefa("Boleto")).toContainText("Com Gabriel");
});

// ------------------------------------------------------------ larguras
for (const [w, h] of [[320, 640], [375, 780], [768, 1024], [1024, 768], [1440, 900]] as const) for (const tema of ["claro", "escuro"] as const) {
    test(`${w}px ${tema}: lista, quadro, escolas e painéis cabem`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.setViewportSize({ width: w, height: h });
        if (tema === "escuro") await mundo.mudar("users", EU, { theme: "dark" });
        await mundo.mudar("Clientes _WhatsApp", LEAD(2), { nome: "Centro Educacional Professora Maria Aparecida de Souza Albuquerque" });
        await passeio(0, 9, { feitos: 4, prazos: { 4: -3, 5: 0 }, quem: { 4: ANA } });
        await passeio(2, 60, { titulo: "Parque Ecológico Municipal Vale Verde", quem: { 0: ANA } });
        await passeio(3, 5, { titulo: "Fazendinha", feitos: 6 });
        await cartao("Confirmar os descritivos dos transportadores e os horários de saída de cada escola", { prazo: em(-1), assigned_user_ids: [ANA, EU], list_id: LISTA(2) });
        const t = new Tela(page), celular = w < 768, foto = async (n: string) => { await page.waitForTimeout(800); await page.screenshot({ path: `testes/resultado/telas/tarefas-${n}-${w}-${tema}.png` }); };
        /** Botão cortado, fora da área ou pequeno demais para o dedo. */
        const apertados = (raiz: string) => page.locator(raiz).first().evaluate((e) => [...e.querySelectorAll<HTMLElement>("button, a, input:not([type=date], [aria-hidden]), textarea")].filter((x) => { const q = x.getBoundingClientRect(); return q.width > 1 && (q.left < -0.5 || q.right > innerWidth + 0.5 || q.height < 35); }).map((x) => x.ariaLabel || x.textContent || x.outerHTML.slice(0, 80)));
        await t.abrir();
        await semRolagemLateral(page);
        await foto("fazer");
        await t.escrever.fill("Ligar para Centro Educacional Professora Maria Aparecida de Souza Albuquerque amanhã, Ana");
        await expect(t.barra.getByRole("button", { name: "Tirar a pessoa" })).toBeVisible();
        await semRolagemLateral(page);
        await foto("escrever");
        expect(await apertados("form[aria-label='Nova tarefa']")).toEqual([]);
        await t.escrever.fill("");
        await t.grupo("Atrasadas").locator("[data-abre-tarefa]", { hasText: "Correios" }).click();
        await expect(t.botao("Marcar como feita")).toBeVisible();
        await semRolagemLateral(page);
        await foto("tarefa");
        const caixa = (await t.lado.boundingBox())!;
        expect(caixa.x >= 0 && caixa.x + caixa.width <= w + 1, "painel dentro da tela").toBe(true);
        await t.botao("Voltar").click();
        await t.vista("Quadro");
        await semRolagemLateral(page);
        await foto("quadro");
        await t.vista("Escolas");
        await expect(page.getByRole("listitem", { name: "Colégio Exemplo 3, Fazendinha" })).toContainText("Pronta");
        await semRolagemLateral(page);
        await foto("escolas");
        await page.getByRole("listitem", { name: /Parque Ecológico/ }).getByRole("button").first().click();
        await expect(t.lado).toContainText("Outra tarefa");
        await semRolagemLateral(page);
        await foto("escola");
        await t.botao("Voltar").click();
        await page.getByRole("button", { name: "Editar roteiro" }).click();
        await t.botao("Editar Forms").click();
        await foto("roteiro");
        expect(celular ? (await t.lado.boundingBox())!.width : w).toBe(w);
        await t.botao("Voltar").click();
        if (celular) {
            await t.vista("Fazer");
            await page.getByRole("button", { name: /^Só Ana/ }).click();
            await expect(page.getByRole("button", { name: "Tirar o filtro: Ana" })).toBeVisible();
        }
    });
}
