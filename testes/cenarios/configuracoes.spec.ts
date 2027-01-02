import { expect, foto as desenhar, mundo, semRolagemLateral, test, type Page } from "../base";

/** Configurações: o catálogo que a IA usa para falar com as escolas, e a saúde das conexões. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ficha = (nome: string, categoria: string, preco: string, meio = "") => ({ tipo_passeio: nome, categoria, content: `# ${nome}\n\n## Descrição\nLugar com área verde. Indicado para Educação Infantil.\n\n${meio}## Pacote Incluso\n- Ingresso\n- Transporte executivo (mín. 35 pagantes, máx. 42 por ônibus — 46 lugares)\n\n## Valores\n${preco}\n- Ônibus executivo: R$ 1.700,00 (46 lugares)` });
const por = (d: object) => mundo.inserir("documents", d);
async function catalogo() {
    for (const d of await mundo.tabela("documents")) await mundo.mudar("documents", d.id, { ...ficha(String(d.tipo_passeio), String(d.categoria), "- R$ 120,00 por aluno") });
    await por(ficha("Zoo do Bosque", "fauna_e_flora", "- Visita livre: R$ 166,90 por aluno\n- Visita guiada (2h): R$ 186,90 por aluno", "## Cardápio\n- **Almoço:** arroz e feijão\n\n"));
    await por(ficha("Neo — Escolas Particulares", "tematicos", "- R$ 235,00 por aluno")); await por(ficha("Neo — Escolas Públicas", "tematicos", "- R$ 225,00 por aluno")); await por(ficha("Neo — Agências", "tematicos", "- R$ 175,00 por aluno\n- Comissão para agência: R$ 10,00 por criança"));
    await por({ tipo_passeio: "Aquário Azul", categoria: "fauna_e_flora", content: "# Aquário Azul\n\n## Descrição\nPeixes e tubarões.\n\n## Pacote Incluso\n- Ingresso" });
}
const doc = async (nome: string) => (await mundo.tabela("documents")).find((d) => d.tipo_passeio === nome);
const LEU = { nome: "Sítio do Lago", tipo: "day_camps_e_fazendinhas", desenho: "fazenda", descricao: "Trilha, horta e passeio de trator.", partes: [{ titulo: "Regras", texto: "- Levar boné" }], incluso: ["Ingresso", "Almoço"], valores: [] as string[], so_da_equipe: ["Mínimo de 30 pagantes"] };

class Tela {
    constructor(readonly page: Page) {}
    async abrir(aba = "passeios") { await this.page.goto(`/configuracoes?aba=${aba}`); await expect(this.page.getByRole("group", { name: "Ver", exact: true })).toBeVisible({ timeout: 30_000 }); }
    async vista(n: string) { await this.page.getByRole("group", { name: "Ver", exact: true }).getByRole("button", { name: n }).click(); }
    get grade() { return this.page.getByRole("list", { name: "Passeios" }); }
    cartao(n: string) { return this.grade.getByRole("button", { name: new RegExp(n) }); }
    filtro(n: string) { return this.page.getByRole("group", { name: "Tipo de passeio" }).getByRole("button", { name: new RegExp(`^${n}`) }); }
    get lado() { return this.page.getByRole("complementary", { name: "Passeio aberto" }).or(this.page.getByRole("dialog")); }
    aviso(t: string | RegExp) { return this.page.locator("[role=status]").filter({ hasText: t }); }
    desfazer() { return this.page.getByRole("button", { name: "Desfazer" }).click(); }
}

test("o catálogo: fichas do mesmo lugar juntas, filtros, busca e o que falta", async ({ page }) => {
    await catalogo();
    const t = new Tela(page);
    await t.abrir();
    await expect(t.grade.getByRole("button")).toHaveCount(6);
    await expect(t.cartao("^3 fichas em 1")).toContainText(/Neo.*A partir de R\$\s175,00/s);
    await expect(t.cartao("Aquário Azul")).toContainText("Falta o valor");
    await t.filtro("Falta algo").click();
    await expect(t.grade.getByRole("button")).toHaveCount(2);
    await t.filtro("Falta algo").click();
    await t.filtro("Animais e natureza").click();
    await expect(t.grade.getByRole("button")).toHaveCount(3);
    await t.filtro("Animais e natureza").click();
    await page.getByRole("searchbox").fill("agencias");
    await expect(t.grade.getByRole("button")).toHaveCount(2);
    await page.getByRole("searchbox").fill("marte");
    await expect(page.getByText("Nenhum passeio com isso.")).toBeVisible();
});

test("a ficha: públicos, valores, o que é só da equipe e o teste da IA", async ({ page }) => {
    await catalogo();
    const t = new Tela(page);
    await t.abrir();
    await t.cartao("fichas em 1").click();
    await expect(t.lado.getByRole("heading", { name: "Neo", exact: true })).toBeVisible();
    await expect(t.lado).toContainText("R$ 235,00");
    await t.lado.getByRole("button", { name: "Agências" }).click();
    await expect(t.lado).toContainText("R$ 175,00");
    await expect(t.lado).not.toContainText("235,00");
    const equipe = t.lado.locator("div", { has: page.getByText("Só a equipe vê", { exact: true }) }).last();
    await expect(equipe).toContainText(/35 pagantes.*Comissão para agência.*R\$\s1\.700,00/s);
    await expect(t.lado.locator("dl"), "a comissão não fica junto do preço").not.toContainText("Comissão");
    await page.keyboard.press("Escape");
    await expect(t.lado).toHaveCount(0);
    await expect(t.cartao("fichas em 1")).toBeFocused();
    await t.cartao("Zoo do Bosque").click();
    await t.lado.getByText("Cardápio").click();
    await expect(t.lado.getByText("Almoço: arroz e feijão")).toBeVisible();
    await mundo.roteiro({ texto: JSON.stringify({ resposta: "Fica R$ 6.676,00 para 40 alunos.", sabe: true }), espera: 300 }, { texto: JSON.stringify({ resposta: "Vou confirmar e já te falo.", sabe: false }) });
    await t.lado.getByRole("button", { name: "Quanto custa para 40 alunos?" }).click();
    await expect(t.lado.getByText("Fica R$ 6.676,00 para 40 alunos.")).toBeVisible();
    await t.lado.getByRole("textbox", { name: "Outra pergunta" }).fill("Tem piscina?");
    await page.keyboard.press("Enter");
    await expect(t.lado.getByText("Vou confirmar e já te falo.")).toBeVisible();
    await expect(t.lado.getByText("Isto não está na ficha.")).toBeVisible();
    expect(JSON.stringify((await mundo.pedidosDaIa())[1].input)).toContain("Tem piscina?");
});

test("completar a ficha: escreve, guarda, desfaz, e não perde por descuido", async ({ page }) => {
    await catalogo();
    const t = new Tela(page), antes = (await doc("Aquário Azul"))!.content;
    await t.abrir();
    await t.cartao("Aquário Azul").click();
    await t.lado.getByRole("button", { name: "Completar" }).click();
    await expect(t.lado.getByRole("textbox", { name: /^O que está incluso/ }), "sem o traço do catálogo").toHaveValue("Ingresso");
    await t.lado.getByRole("textbox", { name: /^Valores/ }).fill("Visita livre: R$ 180,00 por aluno\nVisita guiada: R$ 200,00 por aluno");
    await t.cartao("Zoo do Bosque").click();
    await expect(t.aviso("Guarde ou cancele a mudança")).toBeVisible();
    await t.lado.getByRole("button", { name: "Outra parte" }).click();
    await t.lado.getByRole("textbox", { name: "Título da parte" }).fill("Regras");
    await t.lado.getByRole("textbox", { name: "Regras" }).fill("Não pode flash.");
    await t.lado.getByRole("button", { name: "Museu" }).click();
    await t.lado.getByRole("button", { name: "Guardar" }).click();
    await expect(t.aviso("Aquário Azul: guardado")).toBeVisible();
    await expect(t.cartao("Aquário Azul")).toContainText("A partir de R$ 180,00");
    const d = (await doc("Aquário Azul"))!;
    expect(d.content).toBe(`${antes}\n\n## Valores\n- Visita livre: R$ 180,00 por aluno\n- Visita guiada: R$ 200,00 por aluno\n\n## Regras\nNão pode flash.`);
    expect([d.metadata, d.embedding]).toEqual([{ nome: "Aquário Azul", categoria: "fauna_e_flora", desenho: "museu" }, [1, 0, 0]]);
    await t.desfazer();
    await expect(t.cartao("Aquário Azul")).toContainText("Falta o valor");
    await expect.poll(async () => (await doc("Aquário Azul"))!.content).toBe(antes);
    // Outra pessoa muda a mesma ficha enquanto esta está aberta.
    await t.lado.getByRole("button", { name: "Mudar Aquário Azul" }).click();
    await mundo.mudar("documents", d.id, { content: `${antes}\n\n## Valores\n- R$ 99,00 por aluno` });
    await t.lado.getByRole("textbox", { name: /^O que tem/ }).fill("Mudei aqui.");
    await t.lado.getByRole("button", { name: "Guardar" }).click();
    await expect(t.aviso("Outra pessoa mudou esta ficha")).toBeVisible();
    await expect(t.lado.getByRole("textbox", { name: /^O que tem/ }), "o que foi escrito continua na tela").toHaveValue("Mudei aqui.");
    expect((await doc("Aquário Azul"))!.content).toContain("R$ 99,00");
});

test("passeio novo: a IA lê o folheto, mostra o que falta, a pessoa completa e guarda", async ({ page }) => {
    await catalogo();
    const t = new Tela(page);
    await t.abrir();
    await page.getByRole("button", { name: "Novo passeio" }).first().click();
    await t.lado.locator('input[type="file"]').setInputFiles({ name: "contrato.zip", mimeType: "application/zip", buffer: Buffer.from("x") });
    await expect(t.aviso("Use um PDF ou uma foto")).toBeVisible();
    await mundo.roteiro({ texto: JSON.stringify(LEU), espera: 700 });
    await t.lado.locator('input[type="file"]').setInputFiles({ name: "Folheto do sítio.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await expect(t.lado.getByText("Lendo Folheto do sítio.pdf")).toBeVisible();
    await expect(t.lado.getByRole("heading", { name: "Sítio do Lago" })).toBeVisible();
    await expect(t.lado.getByText("O material não diz o valor.")).toBeVisible();
    expect(await doc("Sítio do Lago"), "nada entra antes de guardar").toBeUndefined();
    await t.lado.getByRole("button", { name: "Mudar", exact: true }).click();
    await t.lado.getByRole("textbox", { name: /^Valores/ }).fill("Integral: R$ 198,00 por aluno");
    await t.lado.getByRole("button", { name: "Guardar" }).click();
    await expect(t.aviso("entrou no catálogo")).toBeVisible();
    await expect(t.cartao("Sítio do Lago")).toContainText("A partir de R$ 198,00");
    expect((await doc("Sítio do Lago"))!.content).toBe("# Sítio do Lago\n\n## Descrição\nTrilha, horta e passeio de trator.\n\n## Regras\n- Levar boné\n\n## Pacote Incluso\n- Ingresso\n- Almoço\n\n## Valores\n- Integral: R$ 198,00 por aluno\n\n## Só da equipe\n- Mínimo de 30 pagantes");
    await t.desfazer();
    await expect(t.cartao("Sítio do Lago")).toHaveCount(0);
    await expect.poll(() => doc("Sítio do Lago")).toBeUndefined();
});

test("passeio novo por foto, por texto colado e do zero; sem a IA dá para escrever", async ({ page }) => {
    await catalogo();
    const t = new Tela(page);
    await t.abrir();
    const grande = await desenhar(page, 3000, 2200, "folheto.jpg");
    await page.getByRole("button", { name: "Novo passeio" }).first().click();
    await mundo.roteiro({ texto: JSON.stringify({ ...LEU, valores: ["Integral: R$ 150,00 por aluno"] }) }, { recusa: [429, "insufficient_quota"] });
    await t.lado.locator('input[type="file"]').setInputFiles(grande);
    await expect(t.lado.getByRole("button", { name: "Guardar o passeio" })).toBeVisible({ timeout: 20_000 });
    const foto = ((await mundo.pedidosDaIa())[0].input[0] as { content: { type: string; image_url?: string }[] }).content[0];
    expect([foto.type, foto.image_url!.slice(0, 23), foto.image_url!.length < 3_500_000]).toEqual(["input_image", "data:image/jpeg;base64,", true]);
    await t.lado.getByRole("button", { name: "Voltar" }).click();
    await t.lado.getByRole("textbox", { name: "Texto do parque" }).fill("Sítio do Lago, dia inteiro com almoço, para crianças de 4 a 10 anos.");
    await t.lado.getByRole("button", { name: "Montar a ficha" }).click();
    await expect(t.aviso("O saldo da OpenAI acabou")).toBeVisible();
    await expect(t.lado.getByRole("textbox", { name: "Texto do parque" })).toHaveValue(/Sítio do Lago/);
    await t.lado.getByRole("button", { name: "Escrever do zero" }).click();
    await t.lado.getByRole("textbox", { name: "Nome" }).fill("Zoo do Bosque");
    await t.lado.getByRole("textbox", { name: /^O que tem/ }).fill("Animais.");
    await t.lado.getByRole("button", { name: "Guardar" }).click();
    await expect(t.aviso("Já existe um passeio com este nome")).toBeVisible();
    await t.lado.getByRole("textbox", { name: "Nome" }).fill("Zoo do Bosque — Noturno");
    await t.lado.getByRole("button", { name: "Guardar" }).click();
    await expect(t.cartao("2 fichas em 1")).toContainText("Falta o valor em Noturno");
});

test("excluir tem volta, com a mesma ficha e o mesmo número", async ({ page, erros }) => {
    await catalogo();
    const t = new Tela(page), antes = await doc("Zoo do Bosque");
    await t.abrir();
    await t.cartao("Zoo do Bosque").click();
    await t.lado.getByRole("button", { name: "Excluir Zoo do Bosque" }).click();
    await expect(t.cartao("Zoo do Bosque")).toHaveCount(0);
    await expect.poll(() => doc("Zoo do Bosque")).toBeUndefined();
    await t.desfazer();
    await expect(t.cartao("Zoo do Bosque")).toBeVisible();
    await expect.poll(async () => { const d = await doc("Zoo do Bosque"); return [d?.id, d?.content]; }).toEqual([antes!.id, antes!.content]);
    erros.permitir(/500/);
    await mundo.regras({ quebrar: ["DELETE documents"] });
    await t.cartao("Zoo do Bosque").click();
    await t.lado.getByRole("button", { name: "Excluir Zoo do Bosque" }).click();
    await expect(t.aviso("O passeio não foi apagado")).toBeVisible();
    await expect(t.cartao("Zoo do Bosque")).toBeVisible();
});

test("tipos: criar, mudar o nome e tirar só o vazio", async ({ page }) => {
    await catalogo();
    const t = new Tela(page), janela = page.getByRole("dialog", { name: "Tipos de passeio" });
    await t.abrir();
    await page.getByRole("button", { name: "Mudar os tipos" }).click();
    await expect(janela.getByRole("button", { name: "Tirar Animais e natureza" })).toHaveCount(0);
    await janela.getByRole("textbox", { name: "Novo tipo" }).fill("Aquáticos");
    await janela.getByRole("button", { name: "Criar" }).click();
    await expect(janela.getByRole("button", { name: "Tirar Aquáticos" })).toBeVisible();
    await janela.getByRole("button", { name: "Mudar Animais e natureza" }).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Bichos");
    await page.keyboard.press("Enter");
    await expect(janela.getByText("Bichos")).toBeVisible();
    await janela.getByRole("button", { name: "Tirar Aquáticos" }).click();
    await expect(janela.getByText("Aquáticos")).toHaveCount(0);
    await janela.getByRole("button", { name: "Fechar" }).click();
    await t.filtro("Bichos").click();
    await expect(t.cartao("Zoo do Bosque")).toBeVisible();
});

test("conexões: o que caiu, como resolver e conferir de novo", async ({ page, erros }) => {
    erros.permitir(/500|401/);
    await mundo.regras({ recusar: ["status"] });
    const t = new Tela(page), lista = page.getByRole("list", { name: "Conexões" }), uma = (n: string) => lista.getByRole("listitem").filter({ has: page.getByRole("heading", { name: n }) });
    await t.abrir("conexoes");
    await expect(uma("WhatsApp")).toContainText(/Precisa de você.*O celular saiu do WhatsApp do CRM/s);
    await expect(uma("Google Agenda")).toContainText("Funcionando");
    await expect(page.getByText("2 conexões precisam de você.")).toBeVisible();
    await page.getByRole("button", { name: "Ver como resolver: WhatsApp" }).click();
    const janela = page.getByRole("dialog", { name: "WhatsApp" });
    await expect(janela.getByRole("listitem").first()).toContainText("celular da Alegrando está ligado");
    await mundo.regras({ recusar: [] });
    await janela.getByRole("button", { name: "Já resolvi, conferir de novo" }).click();
    await expect(uma("WhatsApp")).toContainText(/Funcionando.*Última mensagem recebida/s);
    await expect(page.getByText("1 conexão precisa de você.")).toBeVisible();
    expect(await mundo.whatsapp()).toEqual([]);
});

test("o assistente muda a ficha e a tela acompanha; catálogo fora do ar avisa", async ({ page, erros }) => {
    await catalogo();
    const t = new Tela(page), n = Number((await doc("Aquário Azul"))!.id);
    await t.abrir();
    await page.getByRole("button", { name: /^Perguntar ao assistente/ }).first().click();
    const ia = page.getByRole("complementary", { name: "Assistente" });
    await mundo.roteiro({ funcoes: [["ver_ficha_do_passeio", { passeio: "Aquário Azul" }]] }, { funcoes: [["mudar_passeio_do_catalogo", { passeio_id: n, partes: [{ titulo: "Valores", texto: "- R$ 180,00 por aluno" }] }]] }, { texto: "Deixei para você conferir." });
    await ia.getByRole("textbox").fill("o aquário azul custa 180");
    await ia.getByRole("textbox").press("Enter");
    await ia.getByRole("button", { name: "Aplicar mudança" }).click();
    await expect(t.cartao("Aquário Azul")).toContainText("A partir de R$ 180,00");
    erros.permitir(/500/);
    await mundo.regras({ quebrar: ["documents"] });
    await t.abrir();
    await expect(page.getByText("Não deu para carregar os passeios.")).toBeVisible();
    await mundo.regras({ quebrar: [] });
    await page.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(t.cartao("Zoo do Bosque")).toBeVisible();
});

for (const [w, h] of [[320, 640], [375, 812], [768, 1024], [1024, 768], [1440, 900]] as const) for (const tema of ["claro", "escuro"] as const) {
    test(`${w}px ${tema}: catálogo, ficha, edição, passeio novo e conexões cabem`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await page.emulateMedia({ reducedMotion: "reduce" });
        if (tema === "escuro") await mundo.mudar("users", id("8", 1), { theme: "dark" });
        await catalogo();
        for (const v of ["Transportadores de Guarulhos", "Transportadores do Morumbi", "Curso de Férias"]) await por(ficha(`Neo — ${v}`, "tematicos", "- R$ 89,00 por aluno"));
        await por(ficha("Centro Cultural Professora Maria Aparecida de Souza Albuquerque", "museus", "- Meio período com almoço (08:30-12:30 ou 13:00-17:00): R$ 216,00 por aluno\n- Período integral + café 250g (3 refeições + monitoria): R$ 1.344,00 por aluno", "## Regras para a visita\nVeja https://exemplo.com.br/um-endereco-muito-comprido-que-nao-tem-onde-quebrar/pagina\n\n"));
        await mundo.regras({ recusar: ["status"] });
        const t = new Tela(page), foto = async (n: string, tudo = true) => { await page.waitForTimeout(500); await page.screenshot({ path: `testes/resultado/telas/config-${n}-${w}-${tema}.png`, fullPage: tudo }); };
        const apertados = (raiz: string) => page.locator(raiz).first().evaluate((e) => [...e.querySelectorAll<HTMLElement>("button, a, input:not([type=file]), textarea, select, summary")].filter((x) => { const q = x.getBoundingClientRect(); return q.width > 1 && !x.closest("[aria-label='Tipo de passeio']") && (q.left < -0.5 || q.right > innerWidth + 0.5 || q.height < 39.5); }).map((x) => `${(x.ariaLabel || x.textContent || "").slice(0, 40)}: ${Math.round(x.getBoundingClientRect().width)}x${Math.round(x.getBoundingClientRect().height)}`));
        const larga = w >= 1180, painel = larga ? "aside[aria-label='Passeio aberto']" : "[role=dialog]";
        const cabe = async (n: string) => { await semRolagemLateral(page); await foto(n, larga); expect(await apertados(painel), n).toEqual([]); const q = (await page.locator(painel).first().boundingBox())!; expect(q.x >= -0.5 && q.x + q.width <= w + 0.5, `${n} dentro da tela`).toBe(true); expect(await page.locator(painel).first().evaluate((e) => [...e.querySelectorAll("*")].every((x) => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).overflowX !== "auto")), `${n} sem rolar de lado`).toBe(true); };
        await t.abrir();
        await expect(t.cartao("Zoo do Bosque")).toBeVisible();
        await semRolagemLateral(page); await foto("grade"); expect(await apertados("[data-tela-cheia]"), "grade").toEqual([]);
        await t.cartao("Centro Cultural").click();
        await expect(t.lado.getByText("Regras para a visita")).toBeVisible();
        await t.lado.getByText("Regras para a visita").click();
        await cabe("ficha");
        await t.lado.getByRole("button", { name: /^Mudar Centro/ }).click();
        await cabe("mudar");
        await t.lado.getByRole("button", { name: "Cancelar" }).click();
        await t.lado.getByRole("button", { name: "Voltar" }).click();
        await expect(t.lado).toHaveCount(0);
        await t.cartao("6 fichas em 1").click();
        await expect(t.lado.getByRole("combobox", { name: "Para quem" })).toBeVisible();
        await cabe("varias");
        await t.lado.getByRole("button", { name: "Voltar" }).click();
        await page.getByRole("button", { name: "Novo passeio" }).first().click();
        await cabe("novo");
        await t.lado.getByRole("button", { name: "Voltar" }).click();
        await t.vista("Conexões");
        await expect(page.getByRole("list", { name: "Conexões" })).toBeVisible();
        await semRolagemLateral(page); await foto("conexoes"); expect(await apertados("[data-tela-cheia]"), "conexões").toEqual([]);
    });
}
