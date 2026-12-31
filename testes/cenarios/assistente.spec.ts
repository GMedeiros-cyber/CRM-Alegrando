import { expect, mundo, semRolagemLateral, TEL, test, type Page } from "../base";

/** O Assistente na tela, com uma OpenAI de mentira: o que ele lê, o que ele propõe e o que só o clique faz. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), ETAPA = (n: number) => id("b", n);
const mover = (n: number, porque = "escreveu que a direção aprovou"): [string, object] => ["mover_lead", { lead_id: LEAD(n), etapa_id: ETAPA(2), porque }];
const etapaDe = async (n: number) => (await mundo.lead(TEL(n)))!.kanban_column_id;

/** No celular o botão da seção não cabe: quem chama é o do meio do menu. */
const telaLarga = (p: Page) => (p.viewportSize()?.width ?? 1440) >= 768;

class Assistente {
    constructor(readonly page: Page) {}
    async quadro() { await this.page.goto("/kanban"); await expect(this.page.locator("[data-cartao]").first()).toBeVisible(); }
    get painel() { return this.page.getByRole("complementary", { name: "Assistente" }).or(this.page.getByRole("dialog", { name: "Assistente" })); }
    get conversa() { return this.painel.getByRole("log"); }
    get caixa() { return this.painel.getByRole("textbox", { name: "Pergunta para o assistente" }); }
    /** O botão da seção, com o texto que gira. O do menu se chama só "Assistente". */
    get chamar() { return this.page.getByRole("button", { name: /^Perguntar ao assistente: / }); }
    get menu() { return this.page.getByRole("button", { name: "Assistente", exact: true }); }
    cartao(n: number) { return this.page.getByRole("article", { name: `Colégio Exemplo ${n}`, exact: true }); }
    async ficha(n: number) { await this.cartao(n).getByRole("button", { name: `Abrir Colégio Exemplo ${n}` }).click({ position: { x: 90, y: 16 } }); }
    async abrir() { await this.quadro(); await (telaLarga(this.page) ? this.chamar : this.menu).click(); await expect(this.caixa).toBeVisible(); }
    async perguntar(t: string) { await this.caixa.fill(t); await this.caixa.press("Enter"); }
    botao(nome: string | RegExp) { return this.painel.getByRole("button", { name: nome }); }
    aviso(t: string | RegExp) { return this.page.locator("[role=status]").filter({ hasText: t }); }
}

test("organizar o quadro: confere, desmarca um, aplica e desfaz tudo", async ({ page }) => {
    const a = new Assistente(page);
    await a.quadro();
    await mundo.roteiro({ funcoes: [["ver_resumo", {}], ["ver_quadro", {}]] }, { funcoes: [["ver_conversa", { lead_id: LEAD(0) }]] }, { funcoes: [mover(0), mover(9, "o contrato já foi assinado"), mover(12)] }, { texto: "Encontrei **3 leads** que já podem avançar." });
    await a.menu.click();
    await a.botao("Organizar meu quadro").click();
    await expect(a.conversa.getByText("Encontrei 3 leads que já podem avançar.")).toBeVisible();
    await expect(a.conversa.getByText("Novo contato → Negociação")).toHaveCount(3);
    await expect(a.conversa.getByText("o contrato já foi assinado")).toBeVisible();
    // Só propôs: nada mudou, e os cartões ficam marcados.
    expect(await etapaDe(0)).toBe(ETAPA(1));
    await expect(a.cartao(0)).toHaveClass(/outline-dashed/);
    await a.painel.getByRole("checkbox").nth(1).uncheck();
    await a.botao("Aplicar 2 mudanças").click();
    await expect(a.aviso("2 mudanças feitas")).toBeVisible();
    expect([await etapaDe(0), await etapaDe(9), await etapaDe(12)]).toEqual([ETAPA(2), ETAPA(1), ETAPA(2)]);
    await expect(page.getByRole("region", { name: /^Negociação, / }).getByRole("article", { name: "Colégio Exemplo 12", exact: true })).toBeVisible();
    await expect(a.conversa.getByText("Não mudei")).toHaveCount(1);
    await a.aviso("2 mudanças feitas").getByRole("button", { name: "Desfazer" }).click();
    await expect(a.conversa.getByText("Desfeito")).toHaveCount(2);
    expect([await etapaDe(0), await etapaDe(12)]).toEqual([ETAPA(1), ETAPA(1)]);
    // Conversa não fica guardada na OpenAI, e o modelo não recebeu nenhuma função de confirmar.
    const p = await mundo.pedidosDaIa();
    expect(p.every((x) => x.store === false && x.model === "gpt-6-luna")).toBe(true);
    expect(p[0].tools.some((f) => /confirm|desfaz/.test(f.name))).toBe(false);
    // Os itens cifrados do raciocínio voltam junto com o resultado das funções.
    expect(p[1].input.map((i) => i.type).filter(Boolean)).toEqual(["reasoning", "function_call", "function_call", "function_call_output", "function_call_output"]);
});

test("Agora não: recusa registrada e o quadro igual", async ({ page }) => {
    const a = new Assistente(page);
    await a.abrir();
    await mundo.roteiro({ funcoes: [mover(0)] }, { texto: "Deixei para você conferir." }, { texto: "Certo, não mudei." });
    await a.perguntar("Mova o Colégio Exemplo 0 para negociação");
    await a.botao("Agora não").click();
    await expect(a.conversa.getByText("Não mudei", { exact: true })).toBeVisible();
    expect(await etapaDe(0)).toBe(ETAPA(1));
    expect((await mundo.tabela("ia_acoes"))[0].situacao).toBe("recusada");
    // A pergunta seguinte leva a decisão, para ele não insistir.
    await a.perguntar("Você mudou?");
    await expect(a.conversa.getByText("Certo, não mudei.")).toBeVisible();
    expect(JSON.stringify((await mundo.pedidosDaIa()).at(-1)!.input)).toContain("a pessoa não quis");
});

test("faísca do cartão: pergunta sobre o lead e leva o rascunho para a conversa", async ({ page }) => {
    const a = new Assistente(page);
    await a.quadro();
    await a.cartao(9).getByRole("button", { name: "Perguntar ao assistente sobre Colégio Exemplo 9" }).click();
    await expect(a.painel.getByText("O que você quer saber sobre Colégio Exemplo 9?")).toBeVisible();
    await mundo.roteiro({ funcoes: [["ver_conversa", { lead_id: LEAD(9) }]] }, { funcoes: [["rascunhar_resposta", { lead_id: LEAD(9), passeio: null, texto: "Oi, Bia! Fechado para 82 alunos.\nMando o contrato hoje." }]] }, { texto: "Deixei um rascunho." });
    await a.botao("Escrever uma resposta").click();
    await expect(a.painel.getByRole("region", { name: "Rascunho para Colégio Exemplo 9" })).toContainText("Fechado para 82 alunos");
    expect(JSON.stringify((await mundo.pedidosDaIa())[0].input)).toContain(LEAD(9));
    await a.botao("Copiar").click();
    await expect(a.botao("Copiado")).toBeVisible();
    await a.botao("Levar para a conversa").click();
    await expect(page).toHaveURL(new RegExp(`/conversas.*${TEL(9)}`));
    await expect(page.getByRole("textbox", { name: "Mensagem", exact: true })).toHaveValue("Oi, Bia! Fechado para 82 alunos.\nMando o contrato hoje.");
    // Nada saiu: quem envia é a pessoa.
    expect(await mundo.whatsapp()).toEqual([]);
    await page.reload();
    await expect(page.getByRole("log")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Mensagem", exact: true })).toHaveValue("");
});

test("rascunho com dado de outro passeio não aparece; com o nome dele, avisa", async ({ page }) => {
    const a = new Assistente(page), geo = "Neo Geo — Escolas Públicas";
    await a.quadro();
    await a.cartao(9).getByRole("button", { name: "Perguntar ao assistente sobre Colégio Exemplo 9" }).click();
    await mundo.roteiro(
        { funcoes: [["rascunhar_resposta", { lead_id: LEAD(9), passeio: geo, texto: "Os monitores do parque recebem a turma." }]] },
        { funcoes: [["rascunhar_resposta", { lead_id: LEAD(9), passeio: geo, texto: "No Neo Geo, os monitores recebem a turma. É esse o passeio?" }]] },
        { texto: "Deixei um rascunho." },
    );
    await a.perguntar("Ofereça um passeio para ela");
    const cartao = a.painel.getByRole("region", { name: "Rascunho para Colégio Exemplo 9" });
    await expect(cartao).toHaveCount(1);
    await expect(cartao).toContainText("É esse o passeio?");
    await expect(cartao).toContainText("Usa dados de Neo Geo, que não está na ficha nem na conversa.");
    // O modelo soube por que o primeiro não valeu.
    expect(JSON.stringify((await mundo.pedidosDaIa()).at(-1)!.input)).toContain("Escreva o nome no texto, como sugestão");
    // Reaberto pelo histórico, o aviso continua.
    await expect(a.botao("Parar a resposta")).toHaveCount(0);
    await a.botao("Nova conversa").click();
    await a.botao("Histórico").click();
    await a.painel.getByRole("region", { name: "Hoje" }).getByRole("button", { name: /^Ofereça um passeio/ }).click();
    await expect(cartao).toContainText("que não está na ficha nem na conversa");
});

test("envio ao cliente: um por vez, com o texto inteiro, e só no clique", async ({ page }) => {
    await mundo.mudar("Clientes _WhatsApp", LEAD(0), { ultimo_passeio: "2026-10-01" });
    const a = new Assistente(page);
    await a.abrir();
    await mundo.roteiro({ funcoes: [["enviar_followup", { lead_id: LEAD(0) }], mover(3)] }, { texto: "Deixei para você conferir." });
    await a.perguntar("Mande o follow-up do Colégio Exemplo 0 e mova o 3");
    const cuidado = a.painel.getByRole("region", { name: "Conferir com cuidado: Colégio Exemplo 0" });
    await expect(cuidado).toContainText("Olá Colégio Exemplo 0!");
    await expect(cuidado).toContainText("Chega no WhatsApp do cliente");
    await a.botao("Aplicar mudança").click();
    await expect.poll(() => etapaDe(3)).toBe(ETAPA(2));
    expect(await mundo.whatsapp()).toEqual([]);
    await cuidado.getByRole("button", { name: "Enviar ao cliente" }).click();
    await expect(cuidado.getByText("Feito")).toBeVisible();
    await expect(cuidado.getByRole("button", { name: "Desfazer" })).toHaveCount(0);
    expect((await mundo.whatsapp("send-text")).map((s) => s.corpo.phone)).toEqual([TEL(0)]);
});

test("lead citado abre a ficha, e a conversa continua lá", async ({ page }) => {
    const a = new Assistente(page);
    await a.abrir();
    await mundo.roteiro({ texto: `Comece por estes:\n- [Colégio Exemplo 0](lead:${LEAD(0)}): espera resposta\n- [Colégio Exemplo 3](lead:${LEAD(3)}): espera resposta\n- <img src=x onerror=alert(1)>` });
    await a.perguntar("O que fazer hoje?");
    // Texto que veio de fora nunca vira HTML.
    await expect(a.conversa.getByText("<img src=x onerror=alert(1)>")).toBeVisible();
    await a.botao("Colégio Exemplo 3").click();
    await expect(page.getByRole("complementary", { name: "Ficha do lead" })).toContainText("Colégio Exemplo 3");
    await expect(a.painel).toHaveCount(0);
    await page.keyboard.press("Control+k");
    await expect(a.conversa.getByText("O que fazer hoje?")).toBeVisible();
    await a.botao("Nova conversa").click();
    await expect(a.painel.getByText("Como posso ajudar no quadro?")).toBeVisible();
});

for (const w of [1440, 1024, 375] as const) test(`voltar em ${w}px: cada passo tem volta, e a ficha fica como estava`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 860 });
    const a = new Assistente(page), ficha = page.getByRole("complementary", { name: "Ficha do lead" }).or(page.getByRole("dialog", { name: "Ficha do lead" }));
    const aba = ficha.getByRole("tab", { name: /^Tarefas/ }), voltar = a.painel.getByRole("button", { name: /^Voltar para/ });
    await a.quadro();
    await expect(a.painel).toHaveCount(0);
    await a.ficha(9);
    await aba.click();
    const tarefa = ficha.getByRole("textbox", { name: "Nova tarefa" });
    await tarefa.fill("Ligar para a Bia, pela metade");
    await ficha.getByRole("button", { name: "Perguntar ao assistente sobre este lead" }).click();
    await expect(a.painel.getByText("O que você quer saber sobre Colégio Exemplo 9?")).toBeVisible();
    await expect(ficha).toBeHidden();
    await mundo.roteiro({ funcoes: [["criar_contrato", { lead_id: LEAD(9), campos: { destino: "Museu Novo", dataPasseio: "2027-02-10" } }]] }, { texto: "Deixei para conferir." });
    await a.perguntar("Criar contrato do museu");
    await a.botao("Aplicar mudança").click();
    await expect(a.conversa.getByText("Feito", { exact: true })).toBeVisible();
    // O que eu sei → conversa. Histórico → conversa antiga → histórico → conversa → ficha.
    await a.botao("O que eu sei").click();
    await expect(voltar).toHaveAccessibleName("Voltar para a conversa");
    await voltar.click();
    await a.botao("Histórico").click();
    await a.painel.getByRole("listitem").first().getByRole("button").first().click();
    await expect(voltar).toHaveAccessibleName("Voltar para o histórico");
    await voltar.click();
    await expect(a.painel.getByRole("textbox", { name: "Procurar nas conversas" })).toBeVisible();
    await voltar.click();
    await expect(a.conversa.getByText("Criar contrato do museu")).toBeVisible();
    await expect(voltar).toHaveAccessibleName("Voltar para a ficha");
    await page.screenshot({ path: `testes/resultado/telas/voltar-ia-${w}.png` });
    await voltar.click();
    await expect(a.painel).toHaveCount(0);
    await expect(aba).toHaveAttribute("aria-selected", "true");
    await expect(tarefa).toHaveValue("Ligar para a Bia, pela metade");
    // Contrato sem valor não pode virar "R$ NaN" no cartão.
    await expect(page.getByText(/NaN/)).toHaveCount(0);
    // E ela já mostra o que a IA fez.
    await ficha.getByRole("tab", { name: /^Passeio/ }).click();
    await expect(ficha.getByText("Museu Novo").first()).toBeVisible();
    // Fechar no X também devolve a ficha.
    await ficha.getByRole("button", { name: "Perguntar ao assistente sobre este lead" }).click();
    await a.botao("Fechar o assistente").click();
    await expect(ficha.getByText("Museu Novo").first()).toBeVisible();
});

test("lead citado: da ficha dá para voltar ao assistente, e dele à ficha", async ({ page }) => {
    const a = new Assistente(page), ficha = page.getByRole("complementary", { name: "Ficha do lead" });
    await a.abrir();
    // Sem nada embaixo, não há para onde voltar.
    await expect(a.painel.getByRole("button", { name: /^Voltar/ })).toHaveCount(0);
    await mundo.roteiro({ texto: `Veja o [Colégio Exemplo 3](lead:${LEAD(3)}).` });
    await a.perguntar("Quem espera?");
    await a.botao("Colégio Exemplo 3").click();
    await page.screenshot({ path: "testes/resultado/telas/voltar-ficha-1440.png" });
    await ficha.getByRole("button", { name: "Voltar para o assistente" }).click();
    await expect(a.conversa.getByText("Quem espera?")).toBeVisible();
    await a.botao("Voltar para a ficha").click();
    await expect(ficha).toContainText("Colégio Exemplo 3");
    // Aberta pelo cartão, a ficha não veio de lugar nenhum.
    await a.ficha(0);
    await expect(ficha).toContainText("Colégio Exemplo 0");
    await expect(ficha.getByRole("button", { name: "Voltar para o assistente" })).toHaveCount(0);
});

test("Ctrl K com uma janela aberta não abre o assistente atrás dela", async ({ page }) => {
    const a = new Assistente(page);
    await a.quadro();
    await page.getByRole("button", { name: "Nova etapa" }).click();
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(300);
    await expect(a.painel).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+k");
    await expect(a.painel).toBeVisible();
});

test("saldo, chave, corte e banco: cada falha diz o que houve", async ({ page, erros }) => {
    erros.permitir(/400 \(Bad Request\)/);
    const a = new Assistente(page);
    await a.abrir();
    await mundo.roteiro({ recusa: [429, "insufficient_quota"] }, { recusa: [401, "invalid_api_key"] }, { texto: "Metade da resp", corta: true }, { texto: "Voltei." });
    for (const [pergunta, falha] of [["um", /saldo da OpenAI acabou/], ["dois", /chave da OpenAI não foi aceita/], ["três", /cortada no meio/]] as const) {
        await a.perguntar(pergunta);
        await expect(a.conversa.getByRole("alert").filter({ hasText: falha })).toBeVisible();
    }
    await a.perguntar("quatro");
    await expect(a.conversa.getByText("Voltei.")).toBeVisible();
    // Banco recusou a mudança: o cartão diz, e o quadro não finge.
    await mundo.roteiro({ funcoes: [mover(0)] }, { texto: "Confira." });
    await a.perguntar("cinco");
    await expect(a.botao("Aplicar mudança")).toBeEnabled();
    await mundo.regras({ quebrar: ["PATCH Clientes"] });
    await a.botao("Aplicar mudança").click();
    await expect(a.conversa.getByText("Não deu certo")).toBeVisible();
    await expect(a.conversa.getByText("A mudança de etapa não foi salva.")).toBeVisible();
});

test("parar a resposta no meio libera a próxima pergunta", async ({ page }) => {
    const a = new Assistente(page);
    await a.abrir();
    await mundo.roteiro({ texto: "Tarde demais", espera: 4000 }, { texto: "Agora sim." });
    await a.perguntar("demora");
    await a.botao("Parar a resposta").click();
    await expect(a.conversa.getByText("Você parou a resposta.")).toBeVisible();
    await a.perguntar("de novo");
    await expect(a.conversa.getByText("Agora sim.")).toBeVisible();
    await expect(a.conversa.getByText("Tarde demais")).toHaveCount(0);
});

test("o texto do botão gira, para no mouse e não gasta nada até a pergunta", async ({ page }) => {
    const a = new Assistente(page);
    await a.quadro();
    // Começa pelo que o quadro sabe agora.
    await expect(a.chamar).toHaveAccessibleName(/leads? esperam? resposta/);
    const nome = () => a.chamar.getAttribute("aria-label");
    const primeiro = await nome();
    await expect.poll(nome, { timeout: 10_000 }).not.toBe(primeiro);
    await a.chamar.hover();
    const parado = await nome();
    await page.waitForTimeout(5000);
    expect(await nome()).toBe(parado);
    expect(await mundo.pedidosDaIa()).toEqual([]);
    // A pergunta que estava no botão vem em primeiro, para confirmar com um clique.
    await a.chamar.click();
    await expect(a.chamar).toHaveCount(0);
    await expect(a.conversa.getByRole("button").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(a.painel).toHaveCount(0);
    await expect(a.chamar).toBeVisible();
});

test("quem pede menos movimento vê o texto parado", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const a = new Assistente(page);
    await a.quadro();
    const antes = await a.chamar.getAttribute("aria-label");
    await page.waitForTimeout(5000);
    expect(await a.chamar.getAttribute("aria-label")).toBe(antes);
});

test("aparece em todas as seções e a conversa continua de uma para outra", async ({ page }) => {
    test.setTimeout(150_000);
    const a = new Assistente(page);
    await a.abrir();
    await mundo.roteiro({ texto: "Comece pelo Colégio Sol." });
    await a.perguntar("O que fazer hoje?");
    await expect(a.conversa.getByText("Comece pelo Colégio Sol.")).toBeVisible();
    const menu = page.getByRole("navigation", { name: "Menu principal" });
    for (const [tela, rota] of [["Dashboard", "dashboard"], ["Agenda", "agenda"], ["Tarefas", "tarefas"], ["E-mails", "emails"], ["Modelos", "modelos"], ["Configurações", "configuracoes"]]) {
        await menu.getByRole("link", { name: tela }).click();
        await expect(page).toHaveURL(new RegExp(`/${rota}`), { timeout: 30_000 });
        await expect(a.conversa.getByText("Comece pelo Colégio Sol.")).toBeVisible();
        await a.botao("Fechar o assistente").click();
        await expect(a.chamar).toBeVisible();
        await semRolagemLateral(page);
        await a.menu.click();
    }
    // A tela vai junto com a pergunta.
    await mundo.roteiro({ texto: "Certo." });
    await a.perguntar("E aqui?");
    await expect(a.conversa.getByText("Certo.")).toBeVisible();
    expect(JSON.stringify((await mundo.pedidosDaIa()).at(-1)!.input)).toContain("está na tela Configurações");
});

test("em Conversas: fala do lead aberto, a ficha dá lugar e o texto entra na caixa sem apagar o que havia", async ({ page }) => {
    const a = new Assistente(page), caixa = page.getByRole("textbox", { name: "Mensagem", exact: true }), ficha = page.getByRole("complementary", { name: "Ficha do lead" });
    await page.goto(`/conversas?canal=alegrando&telefone=${TEL(9)}`);
    await expect(ficha.getByRole("tab").first()).toBeVisible();
    await caixa.fill("Oi, Bia!");
    await a.chamar.click();
    await expect(a.painel.getByText("O que você quer saber sobre Colégio Exemplo 9?")).toBeVisible();
    await expect(ficha).toHaveAttribute("inert", "");
    await mundo.roteiro({ funcoes: [["rascunhar_resposta", { lead_id: LEAD(9), passeio: null, texto: "Mando o roteiro hoje." }]] }, { texto: "Pronto." });
    await a.botao("Escrever uma resposta").click();
    await a.botao("Usar na conversa").click();
    await expect(caixa).toHaveValue("Oi, Bia!\n\nMando o roteiro hoje.");
    expect(JSON.stringify((await mundo.pedidosDaIa())[0].input)).toContain(LEAD(9));
    expect(await mundo.whatsapp()).toEqual([]);
    await page.getByRole("button", { name: "Abrir a ficha" }).click();
    await expect(a.painel).toHaveCount(0);
    await expect(ficha).not.toHaveAttribute("inert", "");
    await a.chamar.click();
    await a.botao("Voltar para a ficha").click();
    await expect(a.painel).toHaveCount(0);
    await expect(ficha).not.toHaveAttribute("inert", "");
    // No celular ele cobre a conversa.
    await page.setViewportSize({ width: 375, height: 800 });
    await a.chamar.click();
    await a.botao("Voltar para a conversa").click();
    await expect(caixa).toHaveValue("Oi, Bia!\n\nMando o roteiro hoje.");
});

test("histórico: reabre, continua a mesma conversa, procura e exclui uma ou todas", async ({ page }) => {
    const a = new Assistente(page);
    await a.abrir();
    for (const [p, r] of [["Quem está esfriando?", "Só o Colégio Sol."], ["Ideia para as férias", "Um post sobre colônia de férias."]]) {
        await mundo.roteiro({ texto: r });
        await a.perguntar(p);
        await expect(a.conversa.getByText(r)).toBeVisible();
        await expect(a.botao("Parar a resposta")).toHaveCount(0);
        await a.botao("Nova conversa").click();
    }
    await a.botao("Histórico").click();
    const lista = a.painel.getByRole("region", { name: "Hoje" });
    await expect(lista.getByRole("listitem")).toHaveCount(2);
    await a.painel.getByRole("textbox", { name: "Procurar nas conversas" }).fill("COLONIA");
    await expect(lista.getByRole("listitem")).toHaveCount(1);
    await a.painel.getByRole("textbox", { name: "Procurar nas conversas" }).fill("");
    await lista.getByRole("button", { name: /^Quem está esfriando/ }).click();
    await expect(a.conversa.getByText("Só o Colégio Sol.")).toBeVisible();
    await mundo.roteiro({ texto: "Mande uma mensagem hoje." });
    await a.perguntar("E o que faço?");
    await expect(a.conversa.getByText("Mande uma mensagem hoje.")).toBeVisible();
    expect(await mundo.tabela("ia_conversas")).toHaveLength(2);
    // Excluir pede confirmação, e Cancelar não apaga.
    await a.botao(/^Histórico$/).click();
    await a.botao("Excluir a conversa Ideia para as férias").click();
    await a.botao("Cancelar").click();
    await expect(lista.getByRole("listitem")).toHaveCount(2);
    await a.botao("Excluir a conversa Ideia para as férias").click();
    await a.painel.getByRole("group", { name: "Excluir esta conversa?" }).getByRole("button", { name: "Excluir" }).click();
    await expect(lista.getByRole("listitem")).toHaveCount(1);
    await expect.poll(async () => (await mundo.tabela("ia_conversas")).length).toBe(1);
    // Banco fora: avisa e a conversa continua na lista.
    await mundo.regras({ quebrar: ["DELETE ia_conversas"] });
    await a.botao("Excluir todas").click();
    await a.painel.getByRole("group", { name: /^Excluir todas/ }).getByRole("button", { name: "Excluir todas" }).click();
    await expect(a.painel.getByRole("alert")).toContainText("Não deu para apagar o histórico.");
    await mundo.regras({ quebrar: [] });
    await a.botao("Excluir todas").click();
    await a.painel.getByRole("group", { name: /^Excluir todas/ }).getByRole("button", { name: "Excluir todas" }).click();
    await expect(a.painel.getByText("Suas conversas com o assistente ficam aqui.")).toBeVisible();
    expect(await mundo.tabela("ia_mensagens")).toEqual([]);
    // A que estava aberta também saiu da tela.
    await a.botao("Voltar para a conversa").click();
    await expect(a.painel.getByText("Como posso ajudar no quadro?")).toBeVisible();
});

test("aprende uma regra na conversa e a pessoa corrige e esquece na lista", async ({ page }) => {
    const a = new Assistente(page), regra = "O ônibus só é reservado depois de 30 alunos confirmados.";
    await a.abrir();
    await mundo.roteiro({ funcoes: [["guardar_aprendizado", { assunto: "Reserva de ônibus", regra }]] }, { texto: "Entendi." });
    await a.perguntar("A gente só reserva o ônibus com 30 confirmados");
    await expect(a.conversa.getByText(`Guardar para toda a equipe: ${regra}`)).toBeVisible();
    expect((await mundo.tabela("ia_conhecimento")).filter((l) => l.tipo === "aprendido")).toEqual([]);
    await a.botao("Aplicar mudança").click();
    await expect(a.conversa.getByText("Feito", { exact: true })).toBeVisible();
    await a.botao("O que eu sei").click();
    await expect(a.painel.getByText(regra)).toBeVisible();
    await expect(a.painel.getByText("2 passeios, de Configurações")).toBeVisible();
    await a.botao(`Corrigir: ${regra}`).click();
    await a.painel.getByRole("textbox", { name: "Regra" }).fill("O ônibus só é reservado depois de 25 alunos confirmados.");
    await a.botao("Guardar").click();
    await expect(a.painel.getByText("Regra corrigida.")).toBeVisible();
    await a.botao(/^Esquecer: .*25 alunos/).click();
    await a.painel.getByRole("group", { name: "Esquecer esta regra?" }).getByRole("button", { name: "Esquecer" }).click();
    await expect(a.painel.getByText("Regra esquecida.")).toBeVisible();
    expect((await mundo.tabela("ia_conhecimento")).filter((l) => l.tipo === "aprendido")).toEqual([]);
});

test("material: lê o arquivo, a pessoa confere, guarda e apaga; erro não perde o texto", async ({ page }) => {
    const a = new Assistente(page);
    await a.abrir();
    await a.botao("O que eu sei").click();
    await expect(a.botao("Enviar arquivo")).toBeVisible();
    const enviar = (name: string, mimeType: string, buffer: Buffer) => a.painel.locator("input[type=file]").setInputFiles({ name, mimeType, buffer });
    await enviar("grande.pdf", "application/pdf", Buffer.alloc(3.2 * 1024 * 1024));
    await expect(a.painel.getByRole("alert")).toContainText("3 MB");
    // Texto pela metade: voltar pergunta antes de jogar fora, e trocar de vista guarda.
    await a.botao("Ensinar").click();
    await a.painel.getByRole("textbox", { name: "Regra" }).fill("O pagamento vence");
    await a.botao("Histórico").click();
    await a.botao("O que eu sei").click();
    await expect(a.painel.getByRole("textbox", { name: "Regra" })).toHaveValue("O pagamento vence");
    await a.botao("Voltar para o que eu sei").click();
    await a.painel.getByRole("group", { name: "Sair sem guardar este texto?" }).getByRole("button", { name: "Cancelar" }).click();
    await expect(a.painel.getByRole("textbox", { name: "Regra" })).toHaveValue("O pagamento vence");
    await a.botao("Voltar para o que eu sei").click();
    await a.botao("Sair").click();
    await expect(a.botao("Enviar arquivo")).toBeVisible();
    await enviar("politica_de_cancelamento.txt", "text/plain", Buffer.from("## Cancelamento\nAté 30 dias antes, devolvemos 80% do valor."));
    await expect(a.painel.getByRole("textbox", { name: "Nome do material" })).toHaveValue("politica de cancelamento");
    await expect(a.painel.getByRole("textbox", { name: "Texto do material" })).toHaveValue(/devolvemos 80%/);
    await a.painel.getByRole("textbox", { name: "Nome do material" }).fill("Política de cancelamento");
    await mundo.regras({ quebrar: ["POST ia_materiais"] });
    await a.botao("Guardar").click();
    await expect(a.painel.getByRole("alert")).toContainText("não foi guardado");
    await expect(a.painel.getByRole("textbox", { name: "Texto do material" })).toHaveValue(/devolvemos 80%/);
    await mundo.regras({ quebrar: [] });
    await a.botao("Guardar").click();
    await expect(a.painel.getByText("Material guardado.")).toBeVisible();
    await a.botao("Apagar Política de cancelamento").click();
    await a.painel.getByRole("group", { name: /^Apagar Política/ }).getByRole("button", { name: "Apagar" }).click();
    await expect(a.painel.getByText("Material apagado.")).toBeVisible();
    expect(await mundo.tabela("ia_materiais")).toEqual([]);
});

test("a rota recusa pergunta torta sem chamar a OpenAI", async ({ page, erros }) => {
    erros.permitir(/400 \(Bad Request\)/);
    await new Assistente(page).quadro();
    const manda = (corpo: unknown) => page.evaluate(async (c) => { const r = await fetch("/api/ia/conversa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(c) }); return [r.status, ((await r.json()) as { error: string }).error]; }, corpo);
    expect((await manda({}))[0]).toBe(400);
    expect((await manda({ falas: [{ de: "assistente", texto: "oi" }] }))[0]).toBe(400);
    expect(await manda({ falas: [{ de: "pessoa", texto: "oi" }], leadId: id("c", 999) })).toEqual([400, "Este lead não existe mais."]);
    expect(await mundo.pedidosDaIa()).toEqual([]);
});

for (const [w, h] of [[320, 640], [375, 812], [768, 1024], [1024, 768], [1440, 900]] as const) for (const tema of ["claro", "escuro"] as const) {
    test(`${w}px ${tema}: painel, mudanças e rascunho cabem`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        if (tema === "escuro") await mundo.mudar("users", id("8", 1), { theme: "dark" });
        const a = new Assistente(page);
        await a.abrir();
        await semRolagemLateral(page);
        const foto = (n: string) => page.screenshot({ path: `testes/resultado/telas/assistente-${n}-${w}-${tema}.png` });
        await foto("vazio");
        await mundo.roteiro({ funcoes: [mover(0), ["ligar_jade", { lead_id: LEAD(0), ligada: true, porque: "a pessoa pediu" }], ["mover_lead", { lead_id: LEAD(1), etapa_id: ETAPA(3), porque: "contrato assinado e lista completa" }], ["rascunhar_resposta", { lead_id: LEAD(9), passeio: null, texto: "Oi, Bia! Tudo certo para 82 alunos no dia 13/03. Posso mandar o contrato hoje?" }]] }, { texto: `Encontrei **2 leads** que podem avançar. O mais urgente é [Centro Educacional Professora Maria Aparecida de Souza Albuquerque](lead:${LEAD(1)}).\n- Um item curto\n- https://alegrando.com.br/um-endereco-bem-comprido-para-testar-a-quebra-de-linha-no-celular` });
        await a.perguntar("Organizar");
        await expect(a.botao("Aplicar 2 mudanças")).toBeEnabled();
        await semRolagemLateral(page);
        const caixa = (await a.painel.boundingBox())!;
        expect(caixa.x >= 0 && caixa.x + caixa.width <= w + 1, "painel dentro da tela").toBe(true);
        // Nada escapa da conversa para o lado.
        expect(await a.conversa.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
        await foto("fim");
        // O tema claro pintava o nome de tinta escura, sumindo no painel preto.
        for (const n of await a.painel.getByRole("region", { name: "Mudanças para conferir" }).getByText(/^(Colégio Exemplo 0|Centro Educacional.*)$/).all()) expect(await n.evaluate((e) => getComputedStyle(e).color)).toBe("rgb(255, 255, 255)");
        await a.conversa.evaluate((e) => { e.scrollTop = 0; });
        await foto("inicio");
        await mundo.inserir("ia_conhecimento", { tipo: "aprendido", origem_id: "r1", titulo: "Ônibus", conteudo: "O ônibus só é reservado depois de 30 alunos confirmados, e a escola precisa mandar a lista até 10 dias antes.", criado_por_nome: "Gabriel" });
        await mundo.inserir("ia_materiais", { titulo: "Política de cancelamento e remarcação de passeios com chuva forte", conteudo: "x", criado_por_nome: "Gabriel" });
        for (const [nome, espera] of [["O que eu sei", "Aprendido com a equipe"], ["Histórico", "Excluir todas"]] as const) {
            await a.botao(nome).click();
            await expect(a.painel.getByText(espera)).toBeVisible();
            await semRolagemLateral(page);
            await foto(nome === "Histórico" ? "historico" : "saber");
        }
        await a.botao("Excluir todas").click();
        await page.waitForTimeout(400);
        await foto("excluir");
        await a.painel.getByRole("button", { name: "Fechar o assistente" }).click();
        await expect(a.painel).toHaveCount(0);
        await page.waitForTimeout(400);
        await foto("quadro");
    });
}

for (const [w, h] of [[375, 812], [768, 1024], [1024, 768], [1280, 800], [1440, 900]] as const) for (const tema of ["claro", "escuro"] as const) {
    test(`seções em ${w}px ${tema}: o botão e o painel cabem`, async ({ page }) => {
        test.setTimeout(150_000);
        await page.setViewportSize({ width: w, height: h });
        if (tema === "escuro") await mundo.mudar("users", id("8", 1), { theme: "dark" });
        const a = new Assistente(page);
        for (const rota of ["dashboard", `conversas?canal=alegrando&telefone=${TEL(9)}`, "agenda", "tarefas", "modelos", "configuracoes"]) {
            await page.goto(`/${rota}`);
            const chamar = telaLarga(page) || rota.startsWith("conversas") ? a.chamar : a.menu;
            await expect(chamar).toBeVisible({ timeout: 20_000 });
            await page.waitForTimeout(700);
            await semRolagemLateral(page);
            const b = (await chamar.boundingBox())!;
            expect(b.height >= 40 && b.width >= 40 && b.x >= 0 && b.x + b.width <= w, `${rota}: botão inteiro na tela`).toBe(true);
            const foto = (n: string) => page.screenshot({ path: `testes/resultado/telas/secao-${rota.split("?")[0]}-${n}-${w}-${tema}.png` });
            await foto("botao");
            await chamar.click();
            await expect(a.caixa).toBeVisible();
            await page.waitForTimeout(400);
            await semRolagemLateral(page);
            await foto("aberta");
        }
    });
}
