import { expect, mundo, semRolagemLateral, TEL, test, type Page } from "../base";

/** O Assistente na tela, com uma OpenAI de mentira: o que ele lê, o que ele propõe e o que só o clique faz. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), ETAPA = (n: number) => id("b", n);
const mover = (n: number, porque = "escreveu que a direção aprovou"): [string, object] => ["mover_lead", { lead_id: LEAD(n), etapa_id: ETAPA(2), porque }];
const etapaDe = async (n: number) => (await mundo.lead(TEL(n)))!.kanban_column_id;

class Assistente {
    constructor(readonly page: Page) {}
    async quadro() { await this.page.goto("/kanban"); await expect(this.page.locator("[data-cartao]").first()).toBeVisible(); }
    get painel() { return this.page.getByRole("complementary", { name: "Assistente" }).or(this.page.getByRole("dialog", { name: "Assistente" })); }
    get conversa() { return this.painel.getByRole("log"); }
    get caixa() { return this.painel.getByRole("textbox", { name: "Pergunta para o assistente" }); }
    cartao(n: number) { return this.page.getByRole("article", { name: `Colégio Exemplo ${n}`, exact: true }); }
    async abrir() { await this.quadro(); await this.page.getByRole("button", { name: "Perguntar ao assistente", exact: true }).click(); await expect(this.caixa).toBeVisible(); }
    async perguntar(t: string) { await this.caixa.fill(t); await this.caixa.press("Enter"); }
    botao(nome: string | RegExp) { return this.painel.getByRole("button", { name: nome }); }
    aviso(t: string | RegExp) { return this.page.locator("[role=status]").filter({ hasText: t }); }
}

test("organizar o quadro: confere, desmarca um, aplica e desfaz tudo", async ({ page }) => {
    const a = new Assistente(page);
    await a.quadro();
    await mundo.roteiro({ funcoes: [["ver_resumo", {}], ["ver_quadro", {}]] }, { funcoes: [["ver_conversa", { lead_id: LEAD(0) }]] }, { funcoes: [mover(0), mover(9, "o contrato já foi assinado"), mover(12)] }, { texto: "Encontrei **3 leads** que já podem avançar." });
    await page.getByRole("button", { name: "Organizar quadro" }).click();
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
    await mundo.roteiro({ funcoes: [["ver_conversa", { lead_id: LEAD(9) }]] }, { funcoes: [["rascunhar_resposta", { lead_id: LEAD(9), texto: "Oi, Bia! Fechado para 82 alunos.\nMando o contrato hoje." }]] }, { texto: "Deixei um rascunho." });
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

test("convite aparece uma vez por dia e não gasta nada até o clique", async ({ page }) => {
    const a = new Assistente(page);
    await page.goto("/kanban");
    await page.evaluate(() => { sessionStorage.setItem("com-convite", "1"); localStorage.removeItem("crm_ia_balao"); });
    await page.reload();
    const convite = a.aviso("leads pedem atenção");
    await expect(convite).toBeVisible({ timeout: 15_000 });
    expect(await mundo.pedidosDaIa()).toEqual([]);
    await mundo.roteiro({ texto: "O quadro está em dia." });
    await convite.getByRole("button", { name: "Ver sugestões" }).click();
    await expect(a.conversa.getByText("O quadro está em dia.")).toBeVisible();
    await page.reload();
    await expect(page.locator("[data-cartao]").first()).toBeVisible();
    await page.waitForTimeout(4500);
    await expect(convite).toHaveCount(0);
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
        await mundo.roteiro({ funcoes: [mover(0), ["ligar_jade", { lead_id: LEAD(0), ligada: true, porque: "a pessoa pediu" }], ["mover_lead", { lead_id: LEAD(1), etapa_id: ETAPA(3), porque: "contrato assinado e lista completa" }], ["rascunhar_resposta", { lead_id: LEAD(9), texto: "Oi, Bia! Tudo certo para 82 alunos no dia 13/03. Posso mandar o contrato hoje?" }]] }, { texto: `Encontrei **2 leads** que podem avançar. O mais urgente é [Centro Educacional Professora Maria Aparecida de Souza Albuquerque](lead:${LEAD(1)}).\n- Um item curto\n- https://alegrando.com.br/um-endereco-bem-comprido-para-testar-a-quebra-de-linha-no-celular` });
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
        await a.painel.getByRole("button", { name: "Fechar o assistente" }).click();
        await expect(a.painel).toHaveCount(0);
        await page.waitForTimeout(400);
        await foto("quadro");
    });
}
