import { Conversas, expect, mundo, semRolagemLateral, TEL, test, type Page } from "../base";

/** A Agenda com um Google de mentira: o que ela mostra, o que muda nele e o que acontece quando ele recusa. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), ETAPA = (n: number) => id("b", n);
const HOJE = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const mais = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Dia `d` do mês que vem: os testes não dependem do dia em que rodam. */
const M = (d: number) => mais(`${new Date(Date.UTC(Number(HOJE.slice(0, 4)), Number(HOJE.slice(5, 7)), 1)).toISOString().slice(0, 7)}-01`, d - 1);
const extenso = (d: string) => { const t = (o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString("pt-BR", { ...o, timeZone: "UTC" }), s = t({ weekday: "long" }).split("-")[0]; return `${s[0].toUpperCase()}${s.slice(1)}, ${Number(d.slice(8))} de ${t({ month: "long" })}`; };

type Extra = { alunos?: number; de?: string; ate?: string; tipo?: string; mais?: object };
const evento = (i: string, titulo: string, dia: string, quem: number | null, { alunos = 0, de = "07:30", ate = "16:00", tipo, mais: outros }: Extra = {}) => mundo.inserir("google_agenda", {
    id: i, status: "confirmed", summary: quem === null ? titulo : `${titulo}, Colégio Exemplo ${quem}`, start: { dateTime: `${dia}T${de}:00-03:00` }, end: { dateTime: `${dia}T${ate}:00-03:00` },
    extendedProperties: { private: { ...(quem !== null && { destino: titulo, leadId: TEL(quem), nomeEscola: `Colégio Exemplo ${quem}` }), quantidadeAlunos: String(alunos), ...(tipo && { tipo }) } }, ...outros,
});
type NoGoogle = { id: string; status: string; summary: string; description?: string; start: { date?: string; dateTime?: string }; end: { date?: string; dateTime?: string }; attendees?: { email: string }[]; extendedProperties: { private: Record<string, string> } };
const noGoogle = async () => (await mundo.tabela("google_agenda")).map((e) => e as unknown as NoGoogle).filter((e) => e.status !== "cancelled");
const umDoGoogle = async (i: string) => (await noGoogle()).find((e) => e.id === i)!;

class Tela {
    constructor(readonly page: Page) {}
    async abrir(url = "/agenda") { await this.page.goto(url); await expect(this.page.getByRole("group", { name: "Ver por" })).toBeVisible(); await expect(this.agendar).toBeEnabled({ timeout: 20_000 }); }
    /** O do topo: sem nada marcado, o cartão preto tem outro igual. */
    get agendar() { return this.page.getByRole("button", { name: "Agendar", exact: true }).first(); }
    async mesQueVem() { await this.abrir(); await this.page.getByRole("button", { name: "Próximo mês" }).click(); await expect(this.dia(M(10))).toBeVisible(); }
    /** O número do dia, dentro do calendário. */
    dia(d: string) { return this.page.getByRole("button", { name: new RegExp(`^${extenso(d)}(,|$)`) }); }
    casa(d: string) { return this.page.locator(`[data-solta="dia:${d}"]`).last(); }
    evento(titulo: string) { return this.casaTodas.getByRole("button", { name: new RegExp(`^${titulo}, `) }); }
    get casaTodas() { return this.page.locator("[data-solta]"); }
    get lado() { return this.page.getByRole("complementary", { name: "Aberto agora" }).or(this.page.getByRole("dialog", { name: /Agendar|Evento|, \d+ de / })); }
    get vem() { return this.page.getByRole("complementary", { name: "O que vem por aí" }); }
    botao(nome: string | RegExp) { return this.lado.getByRole("button", { name: nome }); }
    campo(nome: string) { return this.lado.getByLabel(nome, { exact: true }); }
    aviso(t: string | RegExp) { return this.page.locator("[role=status]").filter({ hasText: t }); }
    async vista(v: "Mês" | "Semana" | "Lista") { await this.page.getByRole("group", { name: "Ver por" }).getByRole("button", { name: v }).click(); }
    async arrastar(titulo: string, para: string) {
        const o = (await this.evento(titulo).first().boundingBox())!, d = (await this.casa(para).boundingBox())!;
        await this.page.mouse.move(o.x + 20, o.y + 10);
        await this.page.mouse.down();
        await this.page.mouse.move(o.x + 45, o.y + 30, { steps: 4 });
        await this.page.mouse.move(d.x + d.width / 2, d.y + d.height - 12, { steps: 6 });
        await this.page.waitForTimeout(80);
        await this.page.mouse.up();
    }
}

test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    for (const [n, name, fase] of [[1, "AGENDAR LOCAL", "organizar"], [2, "ENVIAR CONTRATO", "fechar"], [3, "PÓS VENDAS", "acompanhar"]] as const) await mundo.mudar("kanban_columns", ETAPA(n), { name, fase });
    await mundo.mudar("Clientes _WhatsApp", LEAD(2), { kanban_column_id: ETAPA(2) });
    await mundo.mudar("Clientes _WhatsApp", LEAD(3), { kanban_column_id: ETAPA(3) });
    await mundo.mudar("contratos", id("9", 1), { data_passeio: null });
});

test("mês, semana e lista: os dias certos, o que já passou, a cor da fase e o filtro", async ({ page }) => {
    const t = new Tela(page), ontem = mais(HOJE, -1);
    await evento("a", "Zoo Safari", M(10), 0, { alunos: 46 });
    await evento("b", "Fazendinha", M(12), 2, { alunos: 62, de: "09:00", ate: "14:00" });
    await evento("c", "Museu", M(12), 3, { alunos: 30, de: "08:00", ate: "12:00" });
    await evento("d", "Reunião com o motorista", M(13), null, { tipo: "compromisso", de: "14:00", ate: "15:00" });
    await evento("e", "Excursão antiga", M(14), null);
    // Dia inteiro aparecia um dia antes na lista, e o que passou sumia do mês.
    await mundo.inserir("google_agenda", { id: "f", status: "confirmed", summary: "Acampamento", start: { date: M(17) }, end: { date: M(20) }, extendedProperties: { private: {} } });
    await evento("g", "Passeio de ontem", ontem, 3);
    await t.abrir();
    if (ontem.slice(0, 7) === HOJE.slice(0, 7)) await expect(t.casa(ontem).getByRole("button", { name: /^Passeio de ontem/ })).toBeVisible();
    await page.getByRole("button", { name: "Próximo mês" }).click();
    await expect(t.casa(M(10)).getByRole("button", { name: `Zoo Safari, Colégio Exemplo 0, ${extenso(M(10))}, 7h30 às 16h, 46 alunos, Falta agendar local` })).toBeVisible();
    await expect(t.casa(M(12)).getByRole("button", { name: /^(Fazendinha|Museu)/ })).toHaveCount(2);
    for (const [d, n] of [[16, 0], [17, 1], [18, 1], [19, 1], [20, 0]]) await expect(t.casa(M(d)).getByRole("button", { name: /^Acampamento/ })).toHaveCount(n);
    await expect(page.getByText("5 passeios, 138 alunos")).toBeVisible();
    const cor = (nome: string) => t.evento(nome).first().evaluate((e) => getComputedStyle(e).backgroundColor);
    expect([await cor("Zoo Safari"), await cor("Fazendinha"), await cor("Museu")]).toEqual(["rgb(143, 168, 238)", "rgb(233, 196, 106)", "rgb(154, 212, 180)"]);
    // O filtro apaga os outros sem tirar do lugar.
    await page.getByRole("button", { name: "Fechar 1" }).click();
    await expect(t.evento("Zoo Safari")).toHaveClass(/opacity-20/);
    await expect(t.evento("Fazendinha")).not.toHaveClass(/opacity-20/);
    await page.getByRole("button", { name: "Fechar 1" }).click();
    // Semana: os que se cruzam ficam lado a lado, e o de vários dias vai para a faixa de cima.
    await t.dia(M(12)).click();
    await t.botao("Voltar").click();
    for (let i = 0; i < 8 && !(await t.casa(M(12)).isVisible().catch(() => false)); i++) await page.getByRole("button", { name: "Próximo mês" }).click();
    await t.vista("Semana");
    for (let i = 0; i < 6 && !(await t.dia(M(12)).isVisible()); i++) await page.getByRole("button", { name: "Próxima semana" }).click();
    const [f, m] = [(await t.evento("Fazendinha").boundingBox())!, (await t.evento("Museu").boundingBox())!];
    expect(Math.abs(f.x - m.x)).toBeGreaterThan(f.width * 0.9);
    expect(f.height).toBeGreaterThan(m.height);
    expect(m.y).toBeLessThan(f.y);
    // Lista: de hoje em diante, com o mês e o que falta.
    await t.vista("Lista");
    const lista = page.getByRole("region", { name: "Próximos eventos" });
    await expect(lista.getByRole("listitem")).toHaveCount(6);
    await expect(lista.getByRole("listitem").first()).toContainText("Falta agendar local");
    await expect(lista.getByRole("button", { name: /^Acampamento, 17 a 19 de / })).toBeVisible();
    await expect(lista.getByRole("button", { name: /^Excursão antiga/ })).toContainText("Sem escola ligada");
});

test("passeio: o que falta, voltar um passo de cada vez, contrato com outro dia e exclusão com volta", async ({ page }) => {
    const t = new Tela(page);
    await evento("a", "Zoo Safari", M(10), 2, { alunos: 46, mais: { description: "Encontro no portão 2", colorId: "5" } });
    await evento("b", "Museu", M(10), 0);
    await mundo.mudar("contratos", id("9", 1), { lead_id: LEAD(2), data_passeio: M(11) });
    await t.mesQueVem();
    await t.dia(M(10)).click();
    await expect(t.lado).toContainText("2 passeios no mesmo dia, 46 alunos. Confira ônibus e monitores.");
    await t.botao(/^Zoo Safari/).click();
    const passos = t.lado.getByRole("list", { name: "Falta enviar contrato" }).getByRole("listitem");
    await expect(passos).toHaveText(["Agendar local, feito", "Enviar contrato, faltaé o próximo"]);
    await expect(t.lado).toContainText("Encontro no portão 2");
    await expect(t.lado).toContainText("Outro passeio no mesmo dia.");
    await expect(t.lado).toContainText(`O contrato está com o dia 11 de`);
    await expect(t.botao("Abrir conversa")).toHaveCount(0);
    await expect(t.lado.getByRole("link", { name: "Abrir conversa" })).toHaveAttribute("href", `/conversas?canal=alegrando&telefone=${TEL(2)}`);
    await t.botao("Voltar").click();
    await expect(t.lado.getByRole("heading", { name: extenso(M(10)) })).toBeVisible();
    await t.botao(/^Zoo Safari/).click();
    await t.botao("Usar o dia do contrato").click();
    await expect(t.casa(M(11)).getByRole("button", { name: /^Zoo Safari/ })).toBeVisible();
    await expect(t.lado).not.toContainText("O contrato está com o dia");
    await expect.poll(async () => (await umDoGoogle("a")).start.dateTime).toBe(`${M(11)}T07:30:00-03:00`);
    // Excluir pede confirmação, e desfazer traz o mesmo evento, com o que estava nele.
    await t.botao("Excluir da agenda").click();
    await t.botao("Cancelar").click();
    await t.botao("Excluir da agenda").click();
    await t.botao("Excluir").click();
    await expect(t.aviso("Zoo Safari saiu da agenda")).toBeVisible();
    await expect(t.evento("Zoo Safari")).toHaveCount(0);
    expect((await noGoogle()).map((e) => e.id)).toEqual(["b"]);
    await t.aviso("saiu da agenda").getByRole("button", { name: "Desfazer" }).click();
    await expect(t.casa(M(11)).getByRole("button", { name: /^Zoo Safari/ })).toBeVisible();
    expect(await umDoGoogle("a")).toMatchObject({ description: "Encontro no portão 2", colorId: "5" });
    await expect(page.getByRole("complementary", { name: /Aberto agora|O que vem por aí/ })).toBeVisible();
});

test("agendar: a escola traz o contrato, o dia sai do calendário, e desfazer tira do Google", async ({ page }) => {
    const t = new Tela(page);
    await mundo.mudar("contratos", id("9", 1), { data_passeio: M(20) });
    await t.mesQueVem();
    await t.agendar.click();
    await expect(t.botao("Pôr na agenda")).toBeDisabled();
    await t.campo("Escola").fill("exemplo 9");
    await t.lado.getByRole("option", { name: /^Colégio Exemplo 9 Contrato, Parque Vale Verde, 82 alunos/ }).click();
    await expect(t.campo("Passeio")).toHaveValue("Parque Vale Verde");
    await expect(t.campo("Alunos")).toHaveValue("82");
    // O calendário continua vivo: tocar num dia troca a data, e o rascunho aparece lá.
    await page.getByRole("button", { name: "Próximo mês" }).click();
    await t.casa(M(15)).click({ position: { x: 60, y: 60 } });
    await expect(t.lado).toContainText(extenso(M(15)));
    await expect(t.casa(M(15))).toContainText("Parque Vale Verde");
    await t.botao(/^O contrato é para 20\//).click();
    await expect(t.lado).toContainText(extenso(M(20)));
    await t.campo("Saída").fill("730");
    await t.campo("Volta").fill("7h");
    await expect(t.lado.getByRole("alert")).toHaveText("A volta precisa ser depois.");
    await expect(t.botao("Pôr na agenda")).toBeDisabled();
    await t.campo("Volta").fill("17:15");
    await t.campo("Observação").fill("Motorista: Seu João");
    await t.botao("Pôr na agenda").click();
    await expect(t.aviso("Parque Vale Verde está na agenda")).toBeVisible();
    await expect(t.casa(M(20)).getByRole("button", { name: /^Parque Vale Verde, Colégio Exemplo 9, .*7h30 às 17h15, 82 alunos/ })).toBeVisible();
    const [g] = await noGoogle();
    expect(g).toMatchObject({ summary: "Parque Vale Verde, Colégio Exemplo 9", description: "Motorista: Seu João", start: { dateTime: `${M(20)}T07:30:00-03:00` }, end: { dateTime: `${M(20)}T17:15:00-03:00` }, extendedProperties: { private: { leadId: TEL(9), destino: "Parque Vale Verde", quantidadeAlunos: "82", tipo: "passeio" } } });
    // Ninguém de fora foi convidado sem a pessoa pedir.
    expect(g.attendees).toBeUndefined();
    await t.aviso("está na agenda").getByRole("button", { name: "Desfazer" }).click();
    await expect(t.evento("Parque Vale Verde")).toHaveCount(0);
    expect(await noGoogle()).toEqual([]);
});

test("compromisso, dia inteiro, vários dias, convite e edição", async ({ page }) => {
    const t = new Tela(page);
    await mundo.mudar("Clientes _WhatsApp", LEAD(2), { email: "contato@exemplo2.com" });
    await t.mesQueVem();
    await t.dia(M(9)).click();
    await expect(t.lado).toContainText("Dia livre");
    await t.botao("Agendar neste dia").click();
    await t.botao("Compromisso").click();
    await t.campo("O que é").fill("Visita ao sítio");
    await expect(t.campo("Começa")).toHaveValue("14h");
    await t.botao("Pôr na agenda").click();
    await expect(t.casa(M(9)).getByRole("button", { name: /^Visita ao sítio, .*14h às 15h$/ })).toBeVisible();
    // Volta para o dia de onde saiu.
    await expect(t.lado.getByRole("heading", { name: extenso(M(9)) })).toBeVisible();
    await t.botao(/^Visita ao sítio/).click();
    await t.botao("Editar").click();
    await t.botao("Passeio").click();
    await t.botao("Dura mais de um dia").click();
    await expect(t.lado).toContainText(`até ${extenso(M(10)).toLowerCase()}`);
    await t.campo("Dia inteiro").click();
    await t.campo("Escola").fill("exemplo 2");
    // Enter antes de a busca responder não guarda o evento sem a escola.
    await t.campo("Escola").press("Enter");
    await expect(t.lado.getByRole("option", { name: /^Colégio Exemplo 2 / })).toBeVisible();
    await t.campo("Escola").press("Enter");
    await t.campo("Alunos").fill("40 alunos");
    await t.lado.getByRole("switch", { name: /^A escola vê na agenda dela/ }).click();
    await t.botao("Guardar").click();
    await expect(t.aviso("Guardado")).toBeVisible();
    const [g] = await noGoogle();
    expect(g).toMatchObject({ summary: "Visita ao sítio, Colégio Exemplo 2", start: { date: M(9) }, end: { date: M(11) }, attendees: [{ email: "contato@exemplo2.com" }], extendedProperties: { private: { tipo: "passeio", quantidadeAlunos: "40" } } });
    await expect(t.casa(M(10)).getByRole("button", { name: /^Visita ao sítio/ })).toBeVisible();
    await expect(t.lado).toContainText("A escola também vê este evento na agenda dela (contato@exemplo2.com).");
    // Desfazer a edição devolve tudo: um dia só, com hora, sem escola e sem convite.
    await t.aviso("Guardado").getByRole("button", { name: "Desfazer" }).click();
    await expect(t.casa(M(10)).getByRole("button", { name: /^Visita ao sítio/ })).toHaveCount(0);
    expect(await umDoGoogle(g.id)).toMatchObject({ summary: "Visita ao sítio", start: { dateTime: `${M(9)}T14:00:00-03:00` }, attendees: [] });
    // Dia que passou não aceita agendamento novo.
    if (HOJE.slice(8) !== "01") {
        await t.botao("Voltar").click();
        await t.botao("Voltar").click();
        await page.getByRole("button", { name: "Hoje" }).click();
        await t.agendar.click();
        await t.casa(mais(HOJE, -1)).click({ position: { x: 60, y: 60 } });
        await expect(t.aviso("Este dia já passou.")).toBeVisible();
    }
});

test("arrastar muda o dia e guarda o horário; o Google recusou, volta e avisa", async ({ page, erros }) => {
    const t = new Tela(page);
    await evento("a", "Zoo Safari", M(10), 2, { alunos: 46 });
    await mundo.inserir("google_agenda", { id: "b", status: "confirmed", summary: "Acampamento", start: { date: M(16) }, end: { date: M(18) }, extendedProperties: { private: {} } });
    await t.mesQueVem();
    await page.waitForTimeout(900);
    await t.arrastar("Zoo Safari", M(11));
    await expect(t.casa(M(11)).getByRole("button", { name: /^Zoo Safari/ })).toBeVisible();
    await expect(t.aviso("Zoo Safari foi para 11 de")).toBeVisible();
    expect(await umDoGoogle("a")).toMatchObject({ start: { dateTime: `${M(11)}T07:30:00-03:00` }, end: { dateTime: `${M(11)}T16:00:00-03:00` } });
    // Arrastar não é clicar: nada abriu do lado.
    await expect(t.vem).toBeVisible();
    await t.aviso("foi para").getByRole("button", { name: "Desfazer" }).click();
    await expect(t.casa(M(10)).getByRole("button", { name: /^Zoo Safari/ })).toBeVisible();
    await expect.poll(async () => (await umDoGoogle("a")).start.dateTime).toBe(`${M(10)}T07:30:00-03:00`);
    // Pegou pelo segundo dia: o evento de dois dias anda inteiro.
    const segundo = (await t.casa(M(17)).getByRole("button", { name: /^Acampamento/ }).boundingBox())!, alvo = (await t.casa(M(18)).boundingBox())!;
    await page.mouse.move(segundo.x + 20, segundo.y + 10);
    await page.mouse.down();
    await page.mouse.move(segundo.x + 50, segundo.y + 25, { steps: 4 });
    await page.mouse.move(alvo.x + alvo.width / 2, alvo.y + alvo.height - 14, { steps: 6 });
    await page.waitForTimeout(80);
    await page.mouse.up();
    await expect.poll(async () => (await umDoGoogle("b")).start.date).toBe(M(17));
    expect((await umDoGoogle("b")).end.date).toBe(M(19));
    erros.permitir(/500/);
    await mundo.regras({ quebrar: ["PATCH google_agenda"] });
    await t.arrastar("Zoo Safari", M(12));
    await expect(t.aviso("Não deu para salvar na agenda do Google. Nada mudou.")).toBeVisible();
    await expect(t.casa(M(10)).getByRole("button", { name: /^Zoo Safari/ })).toBeVisible();
    await expect(t.casa(M(12)).getByRole("button", { name: /^Zoo Safari/ })).toHaveCount(0);
});

test("contrato com data e sem lugar na agenda entra com um toque", async ({ page }) => {
    const t = new Tela(page);
    await mundo.mudar("contratos", id("9", 1), { data_passeio: M(20) });
    await t.abrir();
    const c = t.vem.getByRole("region", { name: "Contratos fora da agenda" });
    await expect(c).toContainText(`Parque Vale Verde, 20/${M(20).slice(5, 7)}Colégio Exemplo 9, 82 alunos`);
    await c.getByRole("button", { name: "Pôr na agenda: Parque Vale Verde, Colégio Exemplo 9" }).click();
    await expect(t.aviso("Parque Vale Verde está na agenda. Falta o horário")).toBeVisible();
    await expect(c).toHaveCount(0);
    await expect(t.casa(M(20)).getByRole("button", { name: /^Parque Vale Verde, Colégio Exemplo 9, .*Dia inteiro/ })).toBeVisible();
    expect((await noGoogle())[0]).toMatchObject({ start: { date: M(20) }, end: { date: M(21) }, extendedProperties: { private: { leadId: TEL(9) } } });
    await t.aviso("Falta o horário").getByRole("button", { name: "Desfazer" }).click();
    await expect(c).toBeVisible();
});

test("Google fora do ar não vira agenda vazia, e o que foi escrito não se perde", async ({ page, erros }) => {
    const t = new Tela(page);
    await evento("a", "Zoo Safari", M(10), 2);
    erros.permitir(/500/);
    await mundo.regras({ quebrar: ["google_agenda"] });
    await page.goto("/agenda");
    await expect(page.getByRole("alert").filter({ hasText: "Não deu para ler a agenda do Google." })).toBeVisible();
    await expect(page.getByText("Nenhum passeio marcado")).toHaveCount(0);
    await mundo.regras({ quebrar: [] });
    await page.getByRole("button", { name: "Tentar de novo" }).click();
    await page.getByRole("button", { name: "Próximo mês" }).click();
    await expect(t.evento("Zoo Safari")).toBeVisible();
    await t.agendar.click();
    await t.botao("Compromisso").click();
    await t.campo("O que é").fill("Ligar para o buffet");
    // Esc sem querer não joga fora o que foi escrito.
    await t.campo("O que é").press("Escape");
    await mundo.regras({ quebrar: ["google_agenda"] });
    await t.botao("Pôr na agenda").click();
    await expect(t.aviso("Não deu para salvar na agenda do Google.")).toBeVisible();
    await expect(t.campo("O que é")).toHaveValue("Ligar para o buffet");
    await mundo.regras({ quebrar: ["Clientes"] });
    await t.botao("Passeio").click();
    await t.campo("Escola").fill("exemplo");
    await expect(t.lado.getByRole("alert")).toHaveText("Não deu para buscar. Tente de novo.");
});

test("links: do Dashboard abre o passeio, da ficha já vem com a escola, e evento apagado avisa", async ({ page }) => {
    const t = new Tela(page);
    await evento("a", "Zoo Safari", M(10), 2);
    await t.abrir("/agenda?eventId=a");
    await expect(t.lado).toContainText("Zoo Safari");
    await expect(t.dia(M(10))).toBeVisible();
    await t.abrir("/agenda?eventId=nada");
    await expect(t.aviso("Este evento não está mais na agenda.")).toBeVisible();
    await mundo.mudar("contratos", id("9", 1), { data_passeio: M(20) });
    const c = new Conversas(page);
    await c.abrir(9);
    await c.ficha.getByRole("link", { name: "Marcar na Agenda" }).click();
    await expect(t.campo("Passeio")).toHaveValue("Parque Vale Verde", { timeout: 20_000 });
    await expect(t.lado).toContainText("Colégio Exemplo 9");
    await expect(t.lado).toContainText(extenso(M(20)));
});

// ------------------------------------------------------------ o assistente
const ia = (page: Page) => page.getByRole("complementary", { name: "Assistente" }).or(page.getByRole("dialog", { name: "Assistente" }));
const perguntar = async (page: Page, t: string) => { const c = ia(page).getByRole("textbox", { name: "Pergunta para o assistente" }); await c.fill(t); await c.press("Enter"); };

test("assistente: marca os dias livres, abre a escola citada com volta, e agenda só com o clique", async ({ page }) => {
    const t = new Tela(page);
    await evento("a", "Zoo Safari", M(10), 2, { alunos: 46 });
    await t.abrir();
    await page.getByRole("button", { name: /^Perguntar ao assistente: / }).click();
    await mundo.roteiro({ funcoes: [["ver_dias_livres", { de: M(1), ate: M(28) }]] }, { texto: "Tem vários dias livres." });
    await perguntar(page, "Que dias estão livres no mês que vem?");
    const marca = page.getByRole("button", { name: /^Tirar a marca dos \d+ dias livres$/ });
    await expect(marca).toBeVisible();
    const n = Number(/\d+/.exec((await marca.getAttribute("aria-label"))!)![0]);
    await expect(page.getByRole("button", { name: /, livre$/ })).toHaveCount(n);
    await expect(t.dia(M(10))).not.toHaveAccessibleName(/, livre$/);
    await marca.click();
    await expect(page.getByRole("button", { name: /, livre$/ })).toHaveCount(0);
    // Escola citada: abre o passeio dela, e a seta volta para a conversa.
    await mundo.roteiro({ texto: `Falta o contrato de [Colégio Exemplo 2](lead:${LEAD(2)}).` });
    await perguntar(page, "O que falta?");
    await ia(page).getByRole("button", { name: "Colégio Exemplo 2" }).click();
    await expect(t.lado).toContainText("Zoo Safari");
    await t.botao("Voltar para o assistente").click();
    await expect(ia(page).getByText("Falta o contrato de")).toBeVisible();
    // Pedido de agendar: nada no Google até a pessoa aplicar.
    await mundo.roteiro({ funcoes: [["agendar", { tipo: "compromisso", titulo: "Visita ao Planetário", dia: M(16), sai: "14:00" }]] }, { texto: "Deixei para você conferir." });
    // A pergunta diz qual mês está na tela: "este mês" é o que a pessoa vê, não o de hoje.
    await page.getByRole("button", { name: "Próximo mês" }).click();
    const [pedido] = await Promise.all([page.waitForRequest("**/api/ia/conversa"), perguntar(page, "Marca visita ao Planetário dia 16 às 14h")]);
    expect(pedido.postDataJSON()).toMatchObject({ secao: "agenda", mes: mais(M(28), 5).slice(0, 7) });
    await expect(ia(page).getByText(/Agendar Visita ao Planetário: .*14h às 15h/)).toBeVisible();
    expect((await noGoogle()).length).toBe(1);
    await ia(page).getByRole("button", { name: "Aplicar mudança" }).click();
    // O calendário vai até o que foi marcado.
    await expect(t.casa(M(16)).getByRole("button", { name: /^Visita ao Planetário/ })).toBeVisible();
    await t.aviso(/^Feito/).getByRole("button", { name: "Desfazer" }).click();
    await expect(t.evento("Visita ao Planetário")).toHaveCount(0);
    expect((await noGoogle()).length).toBe(1);
});
test("assistente por cima do passeio volta para ele", async ({ page }) => {
    const t = new Tela(page);
    await evento("a", "Zoo Safari", M(10), 2);
    await t.mesQueVem();
    await t.evento("Zoo Safari").click();
    await t.botao("Perguntar ao assistente sobre este evento").click();
    await expect(ia(page).getByText("O que você quer saber sobre Colégio Exemplo 2?")).toBeVisible();
    await ia(page).getByRole("button", { name: "Voltar para a agenda" }).click();
    await expect(t.lado).toContainText("Zoo Safari");
    // No celular ele cobre a folha do passeio, e volta para ela.
    await page.setViewportSize({ width: 375, height: 800 });
    await t.botao("Perguntar ao assistente sobre este evento").click();
    await ia(page).getByRole("button", { name: "Voltar para a agenda" }).click();
    await expect(t.lado).toContainText("Zoo Safari");
});

// ------------------------------------------------------------ larguras
for (const [w, h] of [[320, 640], [375, 780], [768, 1024], [1024, 768], [1440, 900]] as const) for (const tema of ["claro", "escuro"] as const) {
    test(`${w}px ${tema}: calendário, dia, passeio e formulário cabem`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.setViewportSize({ width: w, height: h });
        if (tema === "escuro") await mundo.mudar("users", id("8", 1), { theme: "dark" });
        const t = new Tela(page), celular = w < 768, foto = async (n: string) => { await page.waitForTimeout(700); await page.screenshot({ path: `testes/resultado/telas/agenda-${n}-${w}-${tema}.png` }); };
        await mundo.mudar("Clientes _WhatsApp", LEAD(2), { nome: "Centro Educacional Professora Maria Aparecida de Souza Albuquerque", email: "secretaria.pedagogica@centroeducacional.com.br" });
        await evento("a", "Parque Ecológico Municipal Vale Verde", M(12), 2, { alunos: 182 });
        await evento("b", "Fazendinha", M(12), 0, { alunos: 38, de: "08:00", ate: "15:00" });
        await evento("c", "Reunião com a coordenação", M(12), null, { tipo: "compromisso", de: "18:00", ate: "19:00" });
        await mundo.mudar("contratos", id("9", 1), { data_passeio: M(20) });
        await t.mesQueVem();
        await semRolagemLateral(page);
        // Setas, visão, assistente e Agendar na mesma linha: em 768px o Agendar caía sozinho para baixo.
        if (!celular) { const [a, b] = [(await page.getByRole("button", { name: "Próximo mês" }).boundingBox())!, (await t.agendar.boundingBox())!]; expect(Math.abs(a.y + a.height / 2 - b.y - b.height / 2)).toBeLessThan(6); }
        await foto("mes");
        await t.dia(M(12)).click();
        const onde = celular ? page.getByRole("region", { name: extenso(M(12)) }) : t.lado;
        await expect(onde.getByRole("button", { name: /^(Parque|Fazendinha|Reunião)/ })).toHaveCount(3);
        await semRolagemLateral(page);
        await foto("dia");
        await onde.getByRole("button", { name: /^Parque/ }).click();
        await expect(t.lado.getByRole("link", { name: "Abrir conversa" })).toBeVisible();
        await semRolagemLateral(page);
        await foto("passeio");
        await t.botao("Editar").click();
        await expect(t.botao("Guardar")).toBeInViewport({ ratio: 1 });
        await foto("editar");
        const caixa = (await t.lado.boundingBox())!;
        expect(caixa.x >= 0 && caixa.x + caixa.width <= w + 1, "formulário dentro da tela").toBe(true);
        expect(await t.lado.evaluate((e) => [...e.querySelectorAll<HTMLElement>("button, input:not([type=date], [aria-hidden]), textarea")].filter((x) => { const q = x.getBoundingClientRect(), R = e.getBoundingClientRect(); return q.width > 1 && (q.left < R.left || q.right > R.right + 0.5 || q.height < 23); }).map((x) => x.ariaLabel || x.textContent || x.outerHTML.slice(0, 80)))).toEqual([]);
        await t.botao("Voltar").click();
        await t.botao("Voltar").click();
        if (!celular) await t.botao("Voltar").click();
        for (const v of ["Semana", "Lista"] as const) { await t.vista(v); await semRolagemLateral(page); if (!celular && v === "Semana") expect((await t.agendar.boundingBox())!.y).toBeLessThan(40); await foto(v.toLowerCase()); }
    });
}
