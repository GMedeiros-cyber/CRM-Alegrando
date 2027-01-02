import PizZip from "pizzip";
import { expect, mundo, semRolagemLateral, TEL, test, type Page } from "../base";

/** Modelos: as mensagens que saem sozinhas, as respostas da barra, os e-mails prontos e o contrato. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`, LEAD = (n: number) => id("c", n + 1);
const dia = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const set = async (chave: string) => (await mundo.tabela("crm_settings")).find((l) => l.chave === chave)?.valor as string | undefined;
const regra = async () => JSON.parse((await set("automaticas")) ?? "null") as Record<string, { ligada: boolean; dias: number; hora: string }> | null;
const FOTOS_RUIM = "Olá {nome}! 😊\nFoi um prazer receber o seu grupo.\n\nDeixe uma avaliação, o link está aqui: {https://forms.gle/EXEMPLO}";
const LONGA = `Olá {nome}!\n\n${["Esperamos que todos tenham retornado bem.", "Em nome da Alegrando, agradecemos a confiança.", "Sua opinião é muito importante para nós.", "Ficamos à disposição.", "Atenciosamente,\nEquipe Alegrando"].join("\n\n")}`;
const texto = (chave: string, valor: string) => mundo.inserir("crm_settings", { chave, valor });
const passeou = (n: number, d: string, ligado = true) => mundo.mudar("Clientes _WhatsApp", LEAD(n), { ultimo_passeio: d, followup_ativo: ligado });
const naMao = (lista: object[]) => texto("respostas_repetidas", JSON.stringify({ em: new Date().toISOString(), dispensadas: [], lista }));
const LANCHE = { atalho: "lanche", titulo: "Pode levar lanche?", texto: "Pode levar, sim. O parque tem área para piquenique.", vezes: 4 }, BANHEIRO = { atalho: "banheiro", titulo: "Tem banheiro no ônibus?", texto: "Tem, sim.", vezes: 3 };

const run = (t: string, b = false) => `<w:r>${b ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${t}</w:t></w:r>`, campo = (c: string) => run(`{#${c}}{${c}}{/${c}}{^${c}}[PREENCHER]{/${c}}`);
function word(titulo: string, extra = ""): Buffer {
    const z = new PizZip(), p = (...x: string[]) => `<w:p>${x.join("")}</w:p>`;
    z.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    z.file("word/document.xml", `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${run(titulo, true)}</w:p>${p(run("Do outro lado, "), campo("escola"), run(", CNPJ "), campo("cnpj"), run("."))}${p(run("Visita a "), campo("destino"), run(" para "), campo("qtd_alunos"), run(" alunos, no total de "), campo("valor_total"), run("."))}${extra && p(run(extra))}</w:body></w:document>`);
    return z.generate({ type: "nodebuffer" }) as Buffer;
}
const TIPO_WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document", comContrato = (titulo = "Contrato de exemplo") => mundo.arquivo("modelos/contrato/atual.docx", TIPO_WORD, word(titulo));

/** O quadro do e-mail não roda script nenhum, de propósito. O recado é do próprio teste tentando entrar nele. */
const QUADRO_FECHADO = /Blocked script execution in 'about:srcdoc'/;

class Tela {
    constructor(readonly page: Page) {}
    async abrir(aba = "automaticas") { await this.page.goto(`/modelos?aba=${aba}`); await expect(this.page.getByRole("group", { name: "Ver", exact: true })).toBeVisible({ timeout: 30_000 }); }
    async vista(n: string) { await this.page.getByRole("group", { name: "Ver", exact: true }).getByRole("button", { name: n }).click(); }
    parada(n: string) { return this.page.getByRole("region", { name: "Depois do passeio" }).getByRole("button", { name: new RegExp(`^${n}`) }); }
    get caixa() { return this.page.getByRole("textbox", { name: "Texto da mensagem" }); }
    get telefone() { return this.page.getByRole("group", { name: "Como a escola recebe" }); }
    get guardar() { return this.page.getByRole("button", { name: "Guardar", exact: true }); }
    get fila() { return this.page.getByRole("region", { name: "Próximas escolas" }); }
    get folha() { return this.page.getByRole("article", { name: "Contrato" }); }
    aviso(t: string | RegExp) { return this.page.locator("[role=status]").filter({ hasText: t }); }
    desfazer() { return this.page.getByRole("button", { name: "Desfazer" }).click(); }
}

// ------------------------------------------------------------- automáticas
test("abre na mensagem com erro, conserta com um clique, guarda e mostra como a escola recebe", async ({ page }) => {
    await texto("pos_passeio_mensagem", FOTOS_RUIM);
    const t = new Tela(page);
    await t.abrir();
    await expect(t.parada("Fotos do passeio")).toHaveAttribute("aria-pressed", "true");
    await expect(t.parada("Fotos do passeio")).toContainText("Com erro");
    await expect(page.getByText(/O link está entre chaves/)).toBeVisible();
    await expect(t.telefone.locator("mark").filter({ hasText: "{https://forms.gle/EXEMPLO}" })).toBeVisible();
    await t.caixa.fill(`${FOTOS_RUIM}!`);
    await expect(t.guardar, "com erro não guarda").toBeDisabled();
    await page.getByRole("button", { name: "Corrigir o texto" }).click();
    await expect(t.caixa).toHaveValue(/está aqui: https:\/\/forms\.gle\/EXEMPLO!\n\nAs fotos do passeio estão aqui: \{link\}$/);
    await expect(t.parada("Fotos do passeio")).not.toContainText("Com erro");
    await expect(t.telefone).toContainText("Olá Colégio Exemplo!");
    expect(await set("pos_passeio_mensagem"), "só muda depois de Guardar").toBe(FOTOS_RUIM);
    await t.guardar.click();
    await expect(t.aviso("Fotos do passeio: guardada")).toBeVisible();
    expect(await set("pos_passeio_mensagem")).toMatch(/\{link\}$/);
    await expect(page.getByRole("button", { name: "Desfazer" }), "o texto de antes tinha erro: não volta").toHaveCount(0);
    await expect(t.guardar).toBeDisabled();
});

test("escrever, trocar de mensagem sem perder, pôr campo, guardar e desfazer", async ({ page }) => {
    const t = new Tela(page), antes = "Olá {nome}! Como foi?\n{link_google}";
    await texto("avaliacao_mensagem", antes);
    await t.abrir();
    await expect(t.caixa).toHaveValue(antes);
    await t.caixa.fill("Oi, ");
    await page.getByRole("button", { name: "Nome", exact: true }).click();
    await expect(t.caixa).toHaveValue("Oi, {nome}");
    await expect(t.caixa).toBeFocused();
    await page.keyboard.type("! Avalie: ");
    await expect(page.getByText(/link do Google não está no texto/)).toBeVisible();
    await page.getByRole("button", { name: "Link de avaliação no Google" }).click();
    await expect(page.getByText(/link do Google não está no texto/)).toHaveCount(0);
    await expect(t.telefone).toContainText(/Oi, Colégio Exemplo! Avalie: https:\/\/g\.page/);
    await t.parada("Voltar a falar").click();
    await expect(t.caixa).not.toHaveValue(/Avalie/);
    await t.parada("Avaliação no Google").click();
    await expect(t.caixa).toHaveValue("Oi, {nome}! Avalie: {link_google}");
    await expect(page.getByText("Ainda não guardado")).toBeVisible();
    await t.guardar.click();
    await expect.poll(() => set("avaliacao_mensagem")).toBe("Oi, {nome}! Avalie: {link_google}");
    await t.desfazer();
    await expect(t.caixa).toHaveValue(antes);
    await expect.poll(() => set("avaliacao_mensagem")).toBe(antes);
    await t.caixa.fill("Oi {nmoe} {link_google}");
    await expect(page.getByText("Não reconheço {nmoe}")).toBeVisible();
    await expect(t.guardar).toBeDisabled();
    await page.getByRole("button", { name: "Voltar ao de antes" }).click();
    await expect(t.caixa).toHaveValue(antes);
});

test("a IA encurta, e sem ela o texto fica como estava", async ({ page }) => {
    await texto("followup_mensagem", LONGA);
    const t = new Tela(page);
    await t.abrir();
    await t.parada("Voltar a falar").click();
    await expect(page.getByText(/6 parágrafos.*já foi pedida/)).toBeVisible();
    await mundo.roteiro({ texto: JSON.stringify({ texto: "Oi, {nome}! Já pensaram no próximo passeio?" }), espera: 400 }, { recusa: [429, "insufficient_quota"] });
    await page.getByRole("button", { name: "Ver uma versão curta" }).click();
    await expect(t.caixa).toHaveValue("Oi, {nome}! Já pensaram no próximo passeio?");
    await expect(page.getByText(/6 parágrafos/)).toHaveCount(0);
    await page.getByRole("textbox", { name: "Pedir uma mudança para a IA" }).fill("com emoji");
    await page.getByRole("button", { name: "Mudar", exact: true }).click();
    await expect(t.aviso("O saldo da OpenAI acabou")).toBeVisible();
    await expect(t.caixa).toHaveValue("Oi, {nome}! Já pensaram no próximo passeio?");
    const [pedido] = await mundo.pedidosDaIa();
    expect(JSON.stringify(pedido.input)).toContain("Esperamos que todos");
    expect(await set("followup_mensagem")).toBe(LONGA);
});

test("deixar assim: o aviso de texto longo não volta a cada visita", async ({ page }) => {
    await texto("followup_mensagem", LONGA);
    const t = new Tela(page);
    await t.abrir(); await t.parada("Voltar a falar").click();
    await page.getByRole("button", { name: "Deixar assim" }).click();
    await expect(page.getByText(/6 parágrafos/)).toHaveCount(0);
    await t.abrir(); await t.parada("Voltar a falar").click();
    await expect(t.caixa).toHaveValue(LONGA);
    await expect(page.getByText(/6 parágrafos/)).toHaveCount(0);
});

test("dia, hora, desligar: guarda na hora, tem volta, e a falha desfaz na tela", async ({ page, erros }) => {
    const t = new Tela(page), quando = page.getByRole("combobox", { name: "Quando sai" }), liga = page.getByRole("switch", { name: /ligada para todas/ });
    await t.abrir();
    await quando.selectOption({ label: "2 dias depois do passeio" });
    await expect(t.parada("Avaliação no Google")).toContainText("2 dias depois");
    await expect.poll(regra).toMatchObject({ avaliacao: { ligada: true, dias: 2, hora: "09:00" } });
    await page.getByRole("combobox", { name: "Horário" }).selectOption({ label: "14h" });
    await expect.poll(regra).toMatchObject({ avaliacao: { dias: 2, hora: "14:00" } });
    await liga.click();
    await expect(t.aviso("desligada. Ninguém recebe")).toBeVisible();
    await expect(t.parada("Avaliação no Google")).toContainText("Desligada");
    await expect(page.getByText("Desligada, nenhuma escola recebe.")).toBeVisible();
    expect((await regra())!.avaliacao.ligada).toBe(false);
    await t.desfazer();
    await expect(liga).toBeChecked();
    await expect.poll(regra).toMatchObject({ avaliacao: { ligada: true, dias: 2, hora: "14:00" } });
    erros.permitir(/500/);
    await mundo.regras({ quebrar: ["PATCH crm_settings"] });
    await liga.click();
    await expect(t.aviso("Não deu para salvar")).toBeVisible();
    await expect(liga).toBeChecked();
});

test("a fila: quem recebe, pular uma, mandar de novo e o que acontece na ficha", async ({ page }) => {
    for (const [n, d] of [[0, 0], [2, 1], [3, 2], [4, 3], [5, 4], [6, 5]] as const) await passeou(n, dia(d));
    await passeou(7, dia(0), false);
    await mundo.inserir("passeios_historico", { telefone: TEL(0), destino: "Zoo do Bosque", data_passeio: dia(0) });
    const t = new Tela(page);
    await t.abrir();
    await expect(t.fila).toContainText("6 escolas estão na fila");
    await expect(t.fila).toContainText("Outra escola com passeio está com o envio desligado na ficha");
    await expect(t.fila.getByRole("listitem")).toHaveCount(5);
    await expect(t.fila.getByRole("listitem").first()).toContainText(/Colégio Exemplo 0.*Zoo do Bosque.*Amanhã, 9h/);
    await expect(t.telefone).toContainText("Colégio Exemplo 0");
    await t.fila.getByRole("button", { name: "Pular Colégio Exemplo 0" }).click();
    await expect(t.fila).toContainText("5 escolas estão na fila");
    await expect(t.fila.getByRole("listitem").first()).toContainText("Não vai");
    await expect.poll(async () => JSON.parse((await set("automaticas_puladas")) ?? "[]")).toEqual([`avaliacao|${LEAD(0)}|${dia(0)}`]);
    await t.fila.getByRole("button", { name: "Ver as 6" }).click();
    await expect(t.fila.getByRole("listitem")).toHaveCount(6);
    await t.fila.getByRole("button", { name: "Mandar para Colégio Exemplo 0" }).click();
    await expect.poll(async () => JSON.parse((await set("automaticas_puladas")) ?? "[]")).toEqual([]);
    // Desligada para todas: a ficha não promete um envio que não vem.
    await t.parada("Voltar a falar").click();
    await page.getByRole("switch", { name: /ligada para todas/ }).click();
    await expect(t.aviso("desligada")).toBeVisible();
    await page.goto(`/conversas?canal=alegrando&telefone=${TEL(0)}`);
    await page.getByRole("tab", { name: /^Passeio/ }).click();
    await expect(page.getByRole("region", { name: "Follow-up automático" })).toContainText("Não sai: a mensagem está desligada para todas as escolas");
    expect(await mundo.whatsapp()).toEqual([]);
});

test("aniversário: dá para escrever, e a tela diz que ainda não sai", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir(); await t.parada("Aniversário").click();
    await expect(page.getByText("O envio no dia do aniversário ainda não existe.")).toBeVisible();
    await expect(page.getByRole("switch")).toHaveCount(0);
    await expect(t.telefone).toContainText("Maria Fernanda");
});

// --------------------------------------------------------------- respostas
test("respostas: procurar, mudar, criar, excluir e voltar", async ({ page }) => {
    await naMao([]);
    const t = new Tela(page), cartao = (a: string) => page.getByRole("button", { name: new RegExp(`atalho ${a}$`) }), atalhos = async () => (await mundo.tabela("respostas_rapidas")).map((r) => r.atalho).sort();
    await t.abrir("respostas");
    await expect(cartao("/oi")).toContainText("Olá, Colégio Exemplo! Aqui é Ana, da Alegrando.");
    await expect(cartao("/recesso")).toContainText("Escondida");
    await page.getByRole("searchbox").fill("PIX");
    await expect(cartao("/oi")).toHaveCount(0);
    await page.getByRole("searchbox").fill("nada disso");
    await expect(page.getByText("Nenhuma resposta com isso.")).toBeVisible();
    await page.getByRole("searchbox").fill("");
    await cartao("/oi").click();
    const form = page.getByRole("form", { name: "Mudar Boas-vindas" });
    await expect(form.getByRole("textbox", { name: "Texto" })).toBeFocused();
    await form.getByRole("textbox", { name: "Texto" }).fill("Oi, ");
    await form.getByRole("button", { name: "Nome", exact: true }).click();
    await form.getByRole("button", { name: "Guardar" }).click();
    await expect(cartao("/oi")).toContainText("Oi, Colégio Exemplo");
    await t.desfazer();
    await expect(cartao("/oi")).toContainText("Aqui é Ana");
    await expect.poll(async () => (await mundo.tabela("respostas_rapidas")).find((r) => r.atalho === "/oi")?.conteudo).toBe("Olá, {nome}! Aqui é {atendente}, da Alegrando.");

    await page.getByRole("button", { name: "Nova resposta" }).click();
    const nova = page.getByRole("form", { name: "Nova resposta" });
    await expect(nova.getByRole("textbox", { name: "Atalho" })).toBeFocused();
    await nova.getByRole("textbox", { name: "Atalho" }).fill("Ônibus cheio");
    await nova.getByRole("textbox", { name: "Texto" }).fill("Cabem 46 lugares.");
    await nova.getByRole("button", { name: "Guardar" }).click();
    await expect(cartao("/onibuscheio")).toBeVisible();
    await page.getByRole("button", { name: "Nova resposta" }).click();
    await nova.getByRole("textbox", { name: "Atalho" }).fill("/oi");
    await nova.getByRole("textbox", { name: "Texto" }).fill("Outra");
    await nova.getByRole("button", { name: "Guardar" }).click();
    await expect(t.aviso("Já existe uma resposta com esse atalho.")).toBeVisible();
    await expect(nova.getByRole("textbox", { name: "Texto" }), "o que foi escrito fica").toHaveValue("Outra");
    await page.keyboard.press("Escape");
    await expect(nova).toHaveCount(0);

    await cartao("/pix").click();
    await page.getByRole("button", { name: "Excluir /pix" }).click();
    await expect(cartao("/pix")).toHaveCount(0);
    await expect.poll(atalhos).toEqual(["/oi", "/onibuscheio", "/recesso"]);
    await t.desfazer();
    await expect(cartao("/pix")).toBeVisible();
    await expect.poll(atalhos).toEqual(["/oi", "/onibuscheio", "/pix", "/recesso"]);
});

test("respostas que se repetem: guardar uma, dispensar outra, e sem a IA a tela continua", async ({ page, erros }) => {
    await naMao([LANCHE, BANHEIRO]);
    const t = new Tela(page), caixa = page.getByRole("region", { name: "Vocês repetem bastante" });
    await t.abrir("respostas");
    await caixa.getByRole("button", { name: "Guardar como /lanche" }).click();
    await expect(page.getByRole("button", { name: /atalho \/lanche$/ })).toBeVisible();
    await caixa.getByRole("button", { name: "Não quero: Tem banheiro no ônibus?" }).click();
    await expect(caixa).toHaveCount(0);
    await expect.poll(async () => JSON.parse((await set("respostas_repetidas"))!).dispensadas).toEqual(["banheiro"]);
    await t.desfazer();
    await expect(caixa).toContainText("Tem banheiro");
    expect(await mundo.pedidosDaIa(), "a leitura da semana já estava feita").toEqual([]);
    await mundo.zerar();
    const passado = (h: number) => new Date(Date.now() - 86_400_000 + h * 60_000).toISOString();
    for (const n of [0, 1, 2, 3]) { await mundo.inserir("messages", { telefone: TEL(n), sender_type: "cliente", content: "Pode levar lanche?", created_at: passado(n) }); await mundo.inserir("messages", { telefone: TEL(n), sender_type: "equipe", content: "Pode sim", created_at: passado(n + 9) }); }
    await mundo.roteiro({ recusa: [500, "fora do ar"] });
    erros.permitir(/500/);
    await t.abrir("respostas");
    await expect(page.getByRole("button", { name: /atalho \/oi$/ })).toBeVisible();
    await expect(caixa).toHaveCount(0);
});

// ------------------------------------------------------- e-mails e contrato
test("modelo de e-mail abre pronto em Novo envio; excluir tem volta", async ({ page, erros }) => {
    erros.permitir(QUADRO_FECHADO);
    const t = new Tela(page), vivos = async () => (await mundo.tabela("email_modelos")).filter((m) => !m.tirado_em).length;
    await t.abrir("emails");
    await page.getByRole("button", { name: "Excluir o modelo Volta às aulas" }).click();
    await expect.poll(vivos).toBe(1);
    await t.desfazer();
    await expect.poll(vivos).toBe(2);
    await page.getByRole("button", { name: "Usar o modelo Convite para passeio" }).click();
    await expect(page.getByRole("heading", { name: "Novo envio", level: 1 })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel("Assunto")).toHaveValue("Que tal levar a turma ao Zoológico?");
    await expect(page).toHaveURL(/\/emails$/);
});

test("contrato: a folha com os dados da escola, o que falta, trocar, desfazer e voltar", async ({ page }) => {
    await comContrato();
    const t = new Tela(page), quem = page.getByRole("combobox", { name: "Escola" }), arquivo = page.locator('input[type="file"]');
    await t.abrir("contrato");
    await expect(t.folha).toContainText(/Do outro lado, Colégio Exemplo 9, CNPJ Falta: CNPJ\..*Visita a Parque Vale Verde para 82 alunos/s);
    await expect(page.getByText("Falta CNPJ de Colégio Exemplo 9.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Completar a ficha" })).toHaveAttribute("href", new RegExp(TEL(9)));
    await quem.selectOption({ label: "Nenhuma, só os campos" });
    await expect(t.folha).toContainText("Do outro lado, Escola, CNPJ CNPJ.");
    await page.getByRole("button", { name: "Valor total", exact: true }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("{valor_total}");
    await arquivo.setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from("x") });
    await expect(t.aviso("precisa ser um arquivo do Word")).toBeVisible();
    await arquivo.setInputFiles({ name: "Ruim.docx", mimeType: TIPO_WORD, buffer: word("Ruim", "Valor: {valro}") });
    await expect(t.aviso("Campo desconhecido no modelo: {valro}.")).toBeVisible();
    await expect(t.folha).toContainText("Contrato de exemplo");
    await arquivo.setInputFiles({ name: "Novo.docx", mimeType: TIPO_WORD, buffer: word("Contrato 2027") });
    await expect(page.getByText("Lendo Novo.docx…")).toBeVisible();
    await expect(t.aviso("Modelo novo em uso")).toBeVisible();
    await expect(t.folha).toContainText("Contrato 2027");
    await t.desfazer();
    await expect(t.folha).toContainText("Contrato de exemplo");
    await page.getByRole("button", { name: "Voltar para este" }).click();
    await expect(t.folha).toContainText("Contrato 2027");
    const [baixa] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Baixar o modelo em uso" }).click()]);
    expect(baixa.suggestedFilename()).toBe("Modelo de contrato (atual).docx");
});

test("sem modelo de contrato, a tela diz por onde começar", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir("contrato");
    await expect(page.getByText("Nenhum modelo de contrato ainda.")).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({ name: "Primeiro.docx", mimeType: TIPO_WORD, buffer: word("Primeiro contrato") });
    await expect(t.folha).toContainText("Primeiro contrato");
});

// ------------------------------------------------------ assistente e falhas
test("o assistente conserta uma mensagem, e a tela acompanha", async ({ page }) => {
    await texto("pos_passeio_mensagem", FOTOS_RUIM);
    const t = new Tela(page);
    await t.abrir();
    await page.getByRole("button", { name: /^Perguntar ao assistente/ }).first().click();
    const ia = page.getByRole("complementary", { name: "Assistente" });
    await mundo.roteiro({ funcoes: [["ver_mensagens_automaticas", {}]] }, { funcoes: [["mudar_mensagem_automatica", { qual: "fotos", texto: "Oi, {nome}! As fotos: {link}" }]] }, { texto: "Deixei para você conferir." });
    await ia.getByRole("textbox").fill("conserta a das fotos");
    await ia.getByRole("textbox").press("Enter");
    await ia.getByRole("button", { name: "Aplicar mudança" }).click();
    await expect(t.caixa).toHaveValue("Oi, {nome}! As fotos: {link}");
    await expect(t.parada("Fotos do passeio")).not.toContainText("Com erro");
});

test("banco fora do ar: cada aba avisa e tenta de novo", async ({ page, erros }) => {
    erros.permitir(/500/);
    await comContrato();
    await mundo.regras({ quebrar: ["crm_settings", "respostas_rapidas", "email_modelos"] });
    const t = new Tela(page);
    await t.abrir();
    await expect(page.getByText("Não deu para carregar as mensagens.")).toBeVisible();
    await t.vista("Respostas");
    await expect(page.getByText("Não deu para carregar as respostas.")).toBeVisible();
    await t.vista("E-mails");
    await expect(page.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
    await mundo.regras({ quebrar: [] });
    await t.vista("Automáticas");
    await page.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(t.caixa).toBeVisible();
});

for (const [w, h] of [[320, 640], [375, 812], [768, 1024], [1024, 768], [1440, 900]] as const) for (const tema of ["claro", "escuro"] as const) {
    test(`${w}px ${tema}: as quatro abas cabem e dá para tocar`, async ({ page, erros }) => {
        erros.permitir(QUADRO_FECHADO);
        await page.setViewportSize({ width: w, height: h });
        await page.emulateMedia({ reducedMotion: "reduce" });
        if (tema === "escuro") await mundo.mudar("users", id("8", 1), { theme: "dark" });
        await mundo.mudar("Clientes _WhatsApp", LEAD(2), { nome: "Centro Educacional Professora Maria Aparecida de Souza Albuquerque" });
        await texto("pos_passeio_mensagem", FOTOS_RUIM); await texto("followup_mensagem", LONGA); await naMao([LANCHE, BANHEIRO]); await comContrato();
        for (const n of [0, 2, 3]) await passeou(n, dia(n));
        await mundo.inserir("passeios_historico", { telefone: TEL(2), destino: "Parque Ecológico Municipal com nome comprido", data_passeio: dia(2) });
        await mundo.inserir("respostas_rapidas", { atalho: "/umatalhobemcompridodemais", titulo: "Como funciona o embarque e o desembarque das crianças", conteudo: "Veja em https://exemplo.com.br/um-endereco-muito-comprido-que-nao-tem-onde-quebrar/pagina", ordem: 20 });
        const t = new Tela(page), foto = async (n: string) => { await page.waitForTimeout(500); await page.screenshot({ path: `testes/resultado/telas/modelos-${n}-${w}-${tema}.png`, fullPage: true }); };
        const apertados = () => page.locator("[data-tela-cheia]").evaluate((e) => [...e.querySelectorAll<HTMLElement>("button, a, input:not([type=file]), textarea, select")].filter((x) => { const q = x.getBoundingClientRect(); return q.width > 1 && !x.closest("[aria-hidden]") && x.getAttribute("role") !== "switch" && (q.left < -0.5 || q.right > innerWidth + 0.5 || q.height < 39.5); }).map((x) => `${(x.ariaLabel || x.textContent || "").slice(0, 40)}: ${Math.round(x.getBoundingClientRect().width)}x${Math.round(x.getBoundingClientRect().height)}`));
        const confere = async (n: string) => { await semRolagemLateral(page); await foto(n); expect(await apertados(), n).toEqual([]); };
        await t.abrir();
        await expect(page.getByText(/O link está entre chaves/)).toBeVisible();
        await confere("erro");
        await t.parada("Voltar a falar").click();
        await expect(t.fila).toBeVisible();
        await confere("automaticas");
        await t.vista("Respostas");
        await page.getByRole("button", { name: /atalho \/oi$/ }).click();
        await expect(page.getByText("Pode levar lanche?")).toBeVisible();
        await confere("respostas");
        await t.vista("E-mails");
        await expect(page.getByRole("button", { name: "Usar o modelo Convite para passeio" })).toBeVisible();
        await confere("emails");
        await t.vista("Contrato");
        await expect(t.folha).toBeVisible();
        await confere("contrato");
    });
}
