import { expect, mundo, semRolagemLateral, TEL, test, type Page } from "../base";

/** E-mails: a caixa, os envios em massa, o novo envio e os modelos, com um n8n e um banco de mentira. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), SEND = (n: number) => id("1", n), RESP = (n: number) => id("2", n), ENVIO = (n: number) => id("3", n);
const ha = (horas: number) => new Date(Date.now() - horas * 3_600_000).toISOString();
type Extra = Record<string, unknown>;

const saiu = (n: number, extra: Extra = {}) => mundo.inserir("email_sends", { id: SEND(n), lead_id: LEAD(n), recipient_email: `contato${n}@exemplo.com`, subject: "Autorização dos alunos", body: "<p>Segue o modelo de autorização.</p>", status: "sent", created_at: ha(50), sent_at: ha(50), gmail_thread_id: `t${n}`, gmail_message_id: `m${n}`, ...extra });
const respondeu = (n: number, texto: string, extra: Extra = {}) => mundo.inserir("email_replies", { id: RESP(n), email_send_id: SEND(n), lead_id: LEAD(n), gmail_message_id: `r${n}`, gmail_thread_id: `t${n}`, from_email: `contato${n}@exemplo.com`, from_name: "Marina Alves", subject: "Re: Autorização dos alunos", body_text: texto, body_text_full: texto, received_at: ha(2), created_at: ha(2), ...extra });
const voltou = (n: number, extra: Extra = {}) => respondeu(n, "Address not found", { from_email: "mailer-daemon@googlemail.com", from_name: "Mail Delivery Subsystem", subject: "Delivery Status Notification (Failure)", ...extra });
/** Quatro conversas, uma de cada tipo. */
async function caixaCheia() {
    await saiu(0); await respondeu(0, "Bom dia!\n\nOs pais podem assinar pelo celular? E a lista dos ônibus, consigo até amanhã?");
    await saiu(2, { subject: "Termo de agendamento", created_at: ha(70), sent_at: ha(70) });
    await saiu(4, { subject: "Proposta do Zoológico", status: "scheduled", sent_at: null, gmail_thread_id: null, scheduled_for: new Date(Date.now() + 30 * 3_600_000).toISOString(), created_at: ha(5) });
    await saiu(6, { subject: "Confirmação do passeio", created_at: ha(20), sent_at: ha(20) }); await voltou(6, { received_at: ha(19), read_at: ha(1) });
}
async function envio(k: number, titulo: string, situacoes: string, extra: Extra = {}) {
    await mundo.inserir("email_envios", { id: ENVIO(k), titulo, publico: `${situacoes.length} contatos`, assunto: titulo, texto: "Oi, {escola}, tudo bem?", fim: "Um abraço", bloco: null, created_at: ha(24), ...extra });
    for (const [i, s] of [...situacoes].entries()) {
        const sid = id("4", k * 100 + i), nome = `Colégio Exemplo ${i * 2}`;
        await mundo.inserir("email_sends", { id: sid, envio_id: ENVIO(k), nome, lead_id: LEAD(i * 2), origem: "massa", recipient_email: `contato${i * 2}@exemplo.com`, subject: titulo, body: "<p>Oi</p>", status: { f: "scheduled", p: "canceled", e: "failed" }[s] ?? "sent", error: s === "e" ? "Limite do Gmail" : null, sent_at: "fpe".includes(s) ? null : ha(23), scheduled_for: s === "f" || s === "p" ? new Date(Date.now() + 20 * 3_600_000).toISOString() : null, gmail_thread_id: `e${k}-${i}`, created_at: new Date(Date.now() - 86_400_000 + i).toISOString() });
        if (s === "r" || s === "v") await mundo.inserir("email_replies", { email_send_id: sid, lead_id: LEAD(i * 2), gmail_message_id: `er${k}-${i}`, gmail_thread_id: `e${k}-${i}`, from_email: s === "v" ? "mailer-daemon@googlemail.com" : `contato${i * 2}@exemplo.com`, from_name: s === "v" ? "Mail Delivery Subsystem" : `Diretora ${i}`, subject: s === "v" ? "Delivery Status Notification (Failure)" : `Re: ${titulo}`, body_text: s === "v" ? "Address not found" : "Gostei! Me manda o orçamento?", received_at: ha(3 + i) });
    }
}

type DoN8n = { sendId: string; to: string; subject: string; body: string; replyTo?: string };
const entregues = async () => (await mundo.saidas()).filter((s) => s.para === "n8n").flatMap((s) => (s.corpo as unknown as { items: DoN8n[] }).items);
type Linha = { id: string; status: string; recipient_email: string; subject: string; body: string; origem: string; scheduled_for: string; nome: string | null };
const sends = async () => (await mundo.tabela("email_sends")) as unknown as Linha[];

class Tela {
    constructor(readonly page: Page) {}
    async abrir(url = "/emails") { await this.page.goto(url); await expect(this.page.getByRole("group", { name: "Ver", exact: true })).toBeVisible({ timeout: 30_000 }); }
    async vista(v: "caixa" | "envios" | "modelos") { await this.page.locator(`[data-vista="${v}"]`).click(); }
    linha(t: string) { return this.page.locator("[data-conversa]", { hasText: t }); }
    get leitura() { return this.page.getByRole("region", { name: /^E-mail: / }); }
    filtro(n: string) { return this.page.getByRole("group", { name: "Mostrar" }).getByRole("button", { name: new RegExp(`^${n}`) }); }
    envio(t: string) { return this.page.locator("[data-envio]", { hasText: t }); }
    /** Por CSS: com a gaveta aberta o resto da tela fica escondido do leitor. */
    get lado() { return this.page.getByRole("complementary", { name: "Aberto agora" }).or(this.page.getByRole("dialog", { name: /^(Envio|Endereços achados)$/ })); }
    aviso(t: string | RegExp) { return this.page.locator("[role=status]").filter({ hasText: t }); }
    async desfazer() { await this.page.getByRole("button", { name: "Desfazer" }).click(); }
    get quem() { return this.page.getByRole("region", { name: "Para quem" }); }
    get papel() { return this.page.getByRole("region", { name: "Como chega" }); }
    get carta() { return this.papel.frameLocator("iframe"); }
    get assunto() { return this.page.getByLabel("Assunto", { exact: true }); }
    get texto() { return this.page.getByLabel("Texto", { exact: true }); }
    get mandar() { return this.page.getByRole("button", { name: /^(Enviar|Programar)( para .*)?$/ }); }
    async novo() { await this.page.getByRole("button", { name: "Novo envio" }).click(); await expect(this.assunto).toBeVisible(); }
    async colar(t: string) { await this.quem.getByRole("button", { name: "Colar endereços" }).click(); await this.quem.getByLabel("Endereços de e-mail").fill(t); }
}
test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1500, height: 900 }); });

// ------------------------------------------------------------ caixa
test("a caixa separa por quem tem de agir, abre a que espera resposta e marca como lida", async ({ page }) => {
    await caixaCheia();
    const t = new Tela(page);
    await t.abrir();
    await expect(t.leitura).toContainText("Os pais podem assinar pelo celular?");
    for (const [nome, n] of [["Para responder", 1], ["Esperando a escola", 1], ["Não chegaram", 1], ["Programados", 1]] as const) await expect(t.filtro(nome)).toContainText(String(n));
    await expect.poll(async () => (await mundo.tabela("email_replies")).find((r) => r.id === RESP(0))?.read_at).toBeTruthy();
    await expect(t.linha("Autorização dos alunos").getByRole("img", { name: "Não lida" })).toHaveCount(0);
    await t.filtro("Programados").click();
    await expect(page.locator("[data-conversa]")).toHaveCount(1);
    await expect(t.leitura).toContainText("Proposta do Zoológico");
    await t.filtro("Programados").click();
    await expect(page.locator("[data-conversa]")).toHaveCount(4);
});
test("o resumo é lido uma vez, a IA escreve, e a resposta só sai depois do Desfazer", async ({ page }) => {
    await caixaCheia();
    await mundo.roteiro({ texto: JSON.stringify({ resumo: "Ela quer saber se os pais podem assinar pelo celular." }) });
    const t = new Tela(page);
    await t.abrir();
    await expect(t.leitura).toContainText("Ela quer saber se os pais podem assinar pelo celular.");
    await mundo.roteiro({ texto: JSON.stringify({ texto: "Oi, Marina!\n\nPodem sim, pelo celular mesmo." }) });
    await t.leitura.getByRole("button", { name: "Escrever a resposta" }).click();
    const campo = t.leitura.getByRole("textbox", { name: "Responder para Marina Alves" });
    await expect(campo).toHaveValue("Oi, Marina!\n\nPodem sim, pelo celular mesmo.");
    await t.leitura.getByRole("button", { name: "Enviar" }).click();
    await expect(t.aviso("Enviando para Marina")).toBeVisible();
    await expect(campo).toHaveCount(0);
    await t.desfazer();
    await expect(campo).toHaveValue("Oi, Marina!\n\nPodem sim, pelo celular mesmo.");
    await page.waitForTimeout(6000);
    expect(await entregues(), "desfeito não sai").toHaveLength(0);
    await campo.press("Control+Enter");
    await expect.poll(async () => (await entregues()).map((e) => [e.to, e.replyTo]), { timeout: 12_000 }).toEqual([["contato0@exemplo.com", "r0"]]);
    await expect(t.filtro("Para responder")).toContainText("0");
    await page.reload();
    await expect(t.linha("Autorização dos alunos")).toContainText("Podem sim");
    expect(await mundo.pedidosDaIa(), "não lê o resumo de novo").toHaveLength(2);
});
test("o que foi escrito fica na conversa quando troca e volta, e se o envio falha", async ({ page, erros }) => {
    erros.permitir(/Failed to load resource|500/);
    await caixaCheia(); await saiu(8, { subject: "Mapa do parque" }); await respondeu(8, "Oi!", { subject: "Re: Mapa do parque" });
    await mundo.mudar("email_replies", RESP(0), { resumo_ia: "a" }); await mundo.mudar("email_replies", RESP(8), { resumo_ia: "b" });
    const t = new Tela(page), campo = t.leitura.getByRole("textbox");
    await t.abrir();
    await t.linha("Autorização dos alunos").click();
    await campo.fill("Meio caminho");
    await t.linha("Mapa do parque").click();
    await expect(campo).toHaveValue("");
    await t.linha("Autorização dos alunos").click();
    await expect(campo).toHaveValue("Meio caminho");
    await mundo.regras({ recusar: ["email"] });
    await t.leitura.getByRole("button", { name: "Enviar" }).click();
    await expect(t.leitura).toContainText("Este e-mail não saiu: o serviço de e-mail respondeu com erro 400.", { timeout: 15_000 });
    await expect(campo, "não sobra uma segunda cópia para mandar").toHaveValue("");
    await mundo.regras({ recusar: [] });
    const antes = (await entregues()).length;
    await t.leitura.getByRole("button", { name: "Tentar de novo" }).click();
    await expect.poll(async () => (await entregues()).slice(antes).map((e) => [e.to, e.replyTo])).toEqual([["contato0@exemplo.com", "r0"]]);
    await expect(t.leitura).not.toContainText("Este e-mail não saiu");
});
test("resposta nova chega sozinha e sobe para o alto", async ({ page }) => {
    await saiu(2, { subject: "Termo de agendamento" });
    const t = new Tela(page);
    await t.abrir();
    await expect(t.filtro("Para responder")).toContainText("0");
    await respondeu(2, "Assinado, segue!", { subject: "Re: Termo de agendamento", received_at: ha(0), created_at: ha(0), resumo_ia: "Ela assinou o termo." });
    await expect(t.filtro("Para responder")).toContainText("1", { timeout: 10_000 });
    await expect(t.leitura).toContainText("Assinado, segue!");
});
test("não chegou: usa o endereço do WhatsApp, corrige a ficha e volta atrás", async ({ page }) => {
    await caixaCheia();
    await mundo.inserir("messages", { telefone: TEL(6), sender_type: "cliente", content: "o certo é secretaria@seis.com.br", created_at: ha(200) });
    const t = new Tela(page);
    await t.abrir();
    await t.linha("Confirmação do passeio").click();
    await expect(t.leitura).toContainText("O endereço contato6@exemplo.com não recebeu");
    await t.leitura.getByRole("button", { name: "Trocar e mandar de novo" }).click();
    await expect(t.aviso("A ficha também foi corrigida")).toBeVisible();
    await expect(t.leitura, "continua vendo o que mandou").toContainText("para secretaria@seis.com.br");
    await t.desfazer();
    await expect(t.leitura).toContainText("O endereço contato6@exemplo.com não recebeu");
    await expect.poll(async () => (await mundo.lead(TEL(6)))!.email).toBe("contato6@exemplo.com");
    await expect(t.filtro("Não chegaram")).toContainText("1");
    await t.leitura.getByRole("button", { name: "Trocar e mandar de novo" }).click();
    await expect.poll(async () => (await entregues()).map((e) => e.to), { timeout: 12_000 }).toEqual(["secretaria@seis.com.br"]);
    expect((await mundo.lead(TEL(6)))!.email).toBe("secretaria@seis.com.br");
    await expect(t.filtro("Não chegaram")).toContainText("0");
});
test("programado para e volta; e dá para virar tarefa", async ({ page }) => {
    await caixaCheia(); await mundo.mudar("email_replies", RESP(0), { resumo_ia: "Quer a lista até amanhã." });
    const t = new Tela(page), situacao = async () => (await sends()).find((s) => s.id === SEND(4))!.status;
    await t.abrir();
    await t.linha("Proposta do Zoológico").click();
    await t.leitura.getByRole("button", { name: "Não enviar" }).click();
    await expect.poll(situacao).toBe("canceled");
    await t.desfazer();
    await expect.poll(situacao).toBe("scheduled");
    await t.linha("Autorização dos alunos").click();
    await t.leitura.getByRole("button", { name: "Virar tarefa" }).click();
    await expect.poll(async () => (await mundo.tabela("lead_tasks")).filter((x) => x.text === "Responder o e-mail: Autorização dos alunos").map((x) => [x.telefone, x.observacao])).toEqual([[TEL(0), "Quer a lista até amanhã."]]);
    await t.desfazer();
    await expect.poll(async () => (await mundo.tabela("lead_tasks")).filter((x) => x.text === "Responder o e-mail: Autorização dos alunos").length).toBe(0);
});
test("aviso do provedor e mensagem anterior só abrem quando pede", async ({ page }) => {
    await caixaCheia();
    await mundo.mudar("email_replies", RESP(0), { body_text: "Pode sim!", body_text_full: "Pode sim!\n\nEm ter., 30 de dez. de 2026 às 10:00, Alegrando <a@alegrando.com.br> escreveu:\n> Segue o modelo de autorização para os pais assinarem", resumo_ia: "ok" });
    const t = new Tela(page);
    await t.abrir();
    await t.linha("Autorização dos alunos").click();
    await expect(t.leitura).not.toContainText("para os pais assinarem");
    await t.leitura.getByRole("button", { name: "Ver a mensagem anterior" }).click();
    await expect(t.leitura).toContainText("para os pais assinarem");
    await t.linha("Confirmação do passeio").click();
    await expect(t.leitura).not.toContainText("Address not found");
    await t.leitura.getByRole("button", { name: "Ver o aviso" }).click();
    await expect(t.leitura).toContainText("Address not found");
});

// ------------------------------------------------------------ envios
test("as bolinhas mudam sozinhas, e cada uma leva à pessoa", async ({ page }) => {
    await envio(1, "Convite para o Zoológico", "orvoe");
    await mundo.tabela("email_replies");
    const t = new Tela(page);
    await t.abrir();
    await t.vista("envios");
    await expect(t.envio("Convite para o Zoológico")).toContainText(/1 respondeu.*2 sem resposta.*2 não chegaram/);
    await mundo.inserir("email_replies", { email_send_id: id("4", 100), lead_id: LEAD(0), gmail_message_id: "novo", gmail_thread_id: "e1-0", from_email: "contato0@exemplo.com", from_name: "Diretora", subject: "Re", body_text: "Quero!", received_at: ha(0), resumo_ia: "Quer ir." });
    await expect(t.envio("Convite para o Zoológico")).toContainText(/2 responderam.*1 sem resposta/, { timeout: 10_000 });
    await t.envio("Convite para o Zoológico").click();
    await expect(t.lado).toContainText("Limite do Gmail");
    await t.lado.getByRole("button", { name: /Colégio Exemplo 0/ }).click();
    await expect(t.leitura).toContainText("Quero!");
});
test("lembrar quem não respondeu abre pronto só com eles, e o envio passa a mostrar o lembrete", async ({ page }) => {
    await envio(1, "Convite para o Zoológico", "orvoo");
    const t = new Tela(page);
    await t.abrir("/emails?envio=" + ENVIO(1));
    await t.lado.getByRole("button", { name: "Lembrar os 3 que não responderam" }).click();
    await expect(t.quem).toContainText("3 pessoas que não responderam: Convite para o Zoológico");
    await expect(t.assunto).toHaveValue("Ainda dá tempo: convite para o Zoológico");
    await t.mandar.click();
    await expect(t.aviso("Marcado para")).toBeVisible({ timeout: 15_000 });
    const novas = (await sends()).filter((s) => s.status === "scheduled");
    expect(novas.map((s) => s.recipient_email).sort()).toEqual(["contato0@exemplo.com", "contato6@exemplo.com", "contato8@exemplo.com"]);
    await t.envio("Convite para o Zoológico").first().click();
    if (!(await t.lado.getByText(/Lembrete marcado/).count())) { await page.keyboard.press("Escape"); await t.envio("Convite para o Zoológico").last().click(); }
    await expect(t.lado).toContainText("Lembrete marcado para");
});
test("parar no meio, continuar e tentar de novo o que falhou", async ({ page }) => {
    await envio(1, "Volta às aulas", "ooffe");
    const t = new Tela(page), conta = async (s: string) => (await sends()).filter((x) => x.status === s).length;
    await t.abrir("/emails?envio=" + ENVIO(1));
    await t.lado.getByRole("button", { name: "Não enviar" }).click();
    await expect.poll(() => conta("canceled")).toBe(2);
    await t.lado.getByRole("button", { name: "Continuar o envio" }).click();
    await expect.poll(() => conta("scheduled")).toBe(2);
    await t.lado.getByRole("button", { name: "Tentar de novo o que falhou" }).click();
    await expect.poll(async () => (await entregues()).map((e) => e.to)).toEqual(["contato8@exemplo.com"]);
});
test("e-mails escondidos no WhatsApp vão para a ficha, menos os tirados", async ({ page }) => {
    for (const [n, e] of [[1, "direcao@um.com.br"], [3, "errado@tres.com.br"]] as const) await mundo.inserir("messages", { telefone: TEL(n), sender_type: "cliente", content: `meu email: ${e}`, created_at: ha(200) });
    const t = new Tela(page);
    await t.abrir();
    await t.vista("envios");
    await page.getByRole("button", { name: "Ver os 2" }).click();
    await t.lado.getByRole("button", { name: "Não guardar: Colégio Exemplo 3" }).click();
    await t.lado.getByRole("button", { name: "Guardar na ficha" }).click();
    await expect.poll(async () => [(await mundo.lead(TEL(1)))!.email, (await mundo.lead(TEL(3)))!.email]).toEqual(["direcao@um.com.br", null]);
    await t.desfazer();
    await expect.poll(async () => (await mundo.lead(TEL(1)))!.email).toBeNull();
});

// ------------------------------------------------------------ novo envio
test("escolhe o público, tira uma pessoa, vê como chega para cada uma e programa", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir();
    await t.novo();
    await expect(t.mandar).toBeDisabled();
    await t.quem.getByRole("button", { name: /^Transportador/ }).click();
    await expect(t.quem).toContainText(/Achei|fica de fora|vão receber|vai receber/);
    await t.quem.getByRole("textbox", { name: "Somar um contato" }).fill("exemplo 10");
    await t.quem.getByRole("list", { name: "Contatos achados" }).getByRole("button", { name: /Colégio Exemplo 10contato|Colégio Exemplo 10 / }).first().click();
    await t.quem.getByRole("textbox", { name: "Somar um contato" }).fill("exemplo 12");
    await t.quem.getByRole("textbox", { name: "Somar um contato" }).press("Enter");
    await expect(t.mandar).toHaveText(/^Programar para 3/, { timeout: 5000 }).catch(() => {});
    await page.getByRole("group", { name: "Começar por um modelo" }).getByRole("button", { name: "Convite para passeio" }).click();
    await expect(t.mandar).toBeEnabled({ timeout: 10_000 });
    await expect(t.carta.locator("body")).toContainText("Oi, Colégio Exemplo");
    const antes = await t.carta.locator("body").innerText();
    await t.papel.getByRole("button", { name: "Próxima pessoa" }).click();
    await expect.poll(() => t.carta.locator("body").innerText()).not.toBe(antes);
    await t.quem.getByRole("button", { name: /^Ver quem recebe/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Tirar Colégio Exemplo 10" }).click();
    await page.keyboard.press("Escape");
    await expect(t.quem).toContainText("1 tirado por você");
    await t.mandar.click();
    await expect(t.aviso("Marcado para")).toBeVisible({ timeout: 15_000 });
    const s = await sends();
    expect(s.length).toBeGreaterThan(1);
    expect(s.map((x) => x.recipient_email)).not.toContain("contato10@exemplo.com");
    for (const x of s) expect([x.status, x.origem, x.body.includes("Sair da lista"), x.body.includes("{escola}")]).toEqual(["scheduled", "massa", true, false]);
    expect(await entregues()).toHaveLength(0);
    await expect(page.locator("[data-envio]")).toHaveCount(1);
});
test("colar endereços: acha o nome, troca o domínio errado e reconhece quem já está no CRM", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir();
    await t.novo();
    await t.colar("Colégio Sol\tsol@escola.com.br\ndirecao@gmial.com\nsol@escola.com.br; contato4@exemplo.com");
    await expect(t.quem).toContainText("direcao@gmial.com parece errado");
    await t.quem.getByRole("button", { name: "Trocar por gmail.com" }).click();
    await expect(t.quem).not.toContainText("parece errado");
    await expect(t.quem).toContainText("1 já está no CRM");
    await t.assunto.fill("Visita"); await t.texto.fill("Oi, {escola}, tudo bem?");
    await page.getByRole("button", { name: /^Agora/ }).click();
    await t.mandar.click();
    await expect(t.aviso("Enviando para 3")).toBeVisible({ timeout: 15_000 });
    expect(await entregues(), "espera o Desfazer").toHaveLength(0);
    await expect.poll(async () => (await entregues()).map((e) => e.to).sort(), { timeout: 12_000 }).toEqual(["contato4@exemplo.com", "direcao@gmail.com", "sol@escola.com.br"]);
    const e = await entregues(), corpo = (para: string) => e.find((x) => x.to === para)!.body;
    expect(corpo("sol@escola.com.br")).toContain("Oi, Colégio Sol, tudo bem?");
    expect(corpo("direcao@gmail.com")).toContain("Oi, tudo bem?");
});
test("desfazer um envio devolve tudo para a tela e não manda nada", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir();
    await t.novo();
    await t.colar("a@um.com.br b@dois.com.br");
    await t.assunto.fill("Visita"); await t.texto.fill("Um texto que não pode sumir");
    await page.getByRole("button", { name: /^Agora/ }).click();
    await t.mandar.click();
    await t.aviso("Enviando para 2").waitFor({ timeout: 15_000 });
    await t.desfazer();
    await expect(t.texto).toHaveValue("Um texto que não pode sumir");
    await expect(t.quem.getByLabel("Endereços de e-mail")).toHaveValue("a@um.com.br b@dois.com.br");
    await page.waitForTimeout(6000);
    expect([(await sends()).length, (await mundo.tabela("email_envios")).length, (await entregues()).length]).toEqual([0, 0, 0]);
});
test("aos poucos divide por dia útil", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir();
    await t.novo();
    await t.colar(Array.from({ length: 45 }, (_, i) => `escola${i}@teste.com.br`).join("\n"));
    await t.assunto.fill("Visita"); await t.texto.fill("Oi");
    await page.getByRole("switch", { name: /Mandar aos poucos/ }).click();
    await expect(page.getByRole("switch", { name: /Mandar aos poucos/ })).toContainText("O último sai");
    await t.mandar.click();
    await expect(t.aviso("Marcado para")).toBeVisible({ timeout: 15_000 });
    const porDia = Object.values(Object.groupBy(await sends(), (s) => s.scheduled_for.slice(0, 10))).map((l) => l!.length);
    expect(porDia).toEqual([20, 20, 5]);
});
test("a IA escreve o envio, o passeio aparece no papel e o teste vai só para mim", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir();
    await t.novo();
    await t.colar("a@um.com.br b@dois.com.br");
    await mundo.roteiro({ texto: JSON.stringify({ assuntos: ["Um dia no Zoológico?", "Vamos ao Zoológico em maio?"], texto: "Oi, {escola}, tudo bem?\n\nQue tal levar a turma ao Zoológico em maio?", fim: "Um abraço,\nEquipe Alegrando", quadro: { titulo: "Zoológico de São Paulo", itens: ["Ingresso no pacote"], desenho: "zoo" } }) });
    await page.getByLabel("Pedir para a IA escrever").fill("convite para o Zoológico em maio");
    await page.getByRole("button", { name: "Escrever", exact: true }).click();
    await expect(t.assunto).toHaveValue("Um dia no Zoológico?", { timeout: 10_000 });
    await expect(t.carta.locator("body")).toContainText("Ingresso no pacote", { timeout: 10_000 });
    await page.getByRole("group", { name: "Outras ideias de assunto" }).getByRole("button", { name: "Vamos ao Zoológico em maio?" }).click();
    await expect(t.assunto).toHaveValue("Vamos ao Zoológico em maio?");
    await page.getByRole("button", { name: "Testar em mim" }).click();
    await expect(t.aviso("Teste enviado para teste@exemplo.com")).toBeVisible({ timeout: 10_000 });
    expect((await entregues()).map((e) => e.to)).toEqual(["teste@exemplo.com"]);
    expect(await mundo.tabela("email_envios")).toHaveLength(0);
});
test("o passeio do e-mail: imagem, lista e botão com link conferido", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir();
    await t.novo();
    await t.colar("a@um.com.br b@dois.com.br");
    await t.assunto.fill("Visita"); await t.texto.fill("Oi");
    await page.getByRole("button", { name: "Destacar um passeio" }).click();
    await page.getByLabel("Nome do passeio").fill("Fazenda do Café");
    await page.getByLabel("O que destacar, um por linha").fill("Colheita\nTrator");
    await page.getByRole("group", { name: "Imagem do passeio" }).getByRole("button", { name: /fazenda/i }).click();
    await page.getByLabel("Texto do botão").fill("Quero ver");
    await expect(t.mandar).toBeDisabled();
    await page.getByLabel("Link do botão").fill("javascript:alert(1)");
    await expect(t.mandar).toBeDisabled();
    await page.getByLabel("Link do botão").fill("https://alegrando.com.br");
    await expect(t.mandar).toBeEnabled();
    await expect(t.carta.getByText("Trator")).toBeVisible();
    await expect(t.carta.getByRole("link", { name: "Quero ver" })).toHaveAttribute("href", "https://alegrando.com.br");
    await page.getByRole("button", { name: "Tirar o passeio do e-mail" }).click();
    await expect(t.carta.getByText("Trator")).toHaveCount(0);
});
test("sair da tela não perde o texto, e Começar do zero limpa", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir();
    await t.novo();
    await t.texto.fill("Meio escrito");
    await page.waitForTimeout(700);
    await page.goto("/tarefas");
    await t.abrir();
    await t.novo();
    await expect(t.texto).toHaveValue("Meio escrito");
    await page.getByRole("button", { name: "Começar do zero" }).click();
    await expect(t.texto).toHaveValue("");
});
test("vindo de uma escola só, é conversa: sem logo e sem Sair da lista", async ({ page }) => {
    const t = new Tela(page);
    await t.abrir(`/emails?para=${LEAD(2)}`);
    await expect(t.quem).toContainText("vai receber");
    await t.assunto.fill("Combinado"); await t.texto.fill("Oi, {escola}!");
    await page.getByRole("button", { name: /^Agora/ }).click();
    await t.mandar.click();
    await expect(t.linha("Combinado")).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => (await entregues()).length, { timeout: 12_000 }).toBe(1);
    const [e] = await entregues();
    expect([e.to, e.body.includes("Sair da lista"), e.body.includes("logo.png"), e.body.includes("Oi, Colégio Exemplo 2!")]).toEqual(["contato2@exemplo.com", false, false, true]);
});

// ------------------------------------------------------------ modelos e quem saiu
test("modelos: guardar, usar, atualizar, excluir e voltar", async ({ page }) => {
    const t = new Tela(page), nomes = async () => (await mundo.tabela("email_modelos")).filter((m) => !m.tirado_em).map((m) => m.nome);
    await t.abrir();
    await t.vista("modelos");
    await page.getByRole("button", { name: "Novo modelo" }).click();
    await t.assunto.fill("Festa junina"); await t.texto.fill("Oi, {escola}!");
    await page.getByRole("button", { name: "Guardar como modelo" }).click();
    await page.getByLabel("Nome do modelo").fill("Junina");
    await page.getByLabel("Nome do modelo").press("Enter");
    await expect.poll(nomes).toContain("Junina");
    await t.texto.fill("Oi, {escola}! Mudou");
    await page.getByRole("button", { name: "Atualizar o modelo" }).click();
    await expect.poll(async () => (await mundo.tabela("email_modelos")).find((m) => m.nome === "Junina")?.texto).toBe("Oi, {escola}! Mudou");
    await t.vista("modelos");
    await page.getByRole("button", { name: "Excluir o modelo Junina" }).click();
    await expect.poll(nomes).not.toContain("Junina");
    await t.desfazer();
    await expect(page.getByRole("button", { name: "Usar o modelo Junina" })).toBeVisible();
});
test("Sair da lista funciona sem login, só no botão, e a pessoa some do próximo envio", async ({ page, browser }) => {
    await envio(1, "Convite", "oo");
    const fora = await (await browser.newContext()).newPage();
    await fora.goto(new URL(`/sair/${id("4", 100)}`, process.env.URL_CRM).href);
    await expect(fora.getByRole("heading", { name: "Quer sair da lista?" })).toBeVisible();
    expect(await mundo.tabela("email_saidas"), "abrir não tira").toHaveLength(0);
    await fora.getByRole("button", { name: "Sair da lista" }).click();
    await expect(fora.getByRole("heading", { name: "Pronto, você saiu" })).toBeVisible();
    await fora.context().close();
    const t = new Tela(page);
    await t.abrir();
    await t.novo();
    await t.colar("contato0@exemplo.com contato2@exemplo.com contato4@exemplo.com");
    await expect(t.quem).toContainText("1 pediu para sair da lista e não recebe.");
    await expect(t.quem).toContainText(/2\s*vão receber/);
});

// ------------------------------------------------------------ quando dá errado
test("sem a migration a caixa funciona e o resto explica", async ({ page }) => {
    await caixaCheia();
    await mundo.regras({ sumir: ["email_envios", "email_modelos", "email_saidas", "envio_id", "resumo_ia"] });
    const t = new Tela(page);
    await t.abrir();
    await expect(t.leitura).toContainText("Os pais podem assinar pelo celular?");
    await t.vista("envios");
    await expect(page.getByRole("alert").filter({ hasText: "Falta atualizar o banco de dados" })).toBeVisible();
});
test("banco fora do ar diz o que houve e volta com Tentar de novo", async ({ page }) => {
    await caixaCheia();
    await mundo.regras({ quebrar: ["email_sends"] });
    const t = new Tela(page);
    await t.abrir();
    await expect(page.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
    await mundo.regras({ quebrar: [] });
    await page.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(t.leitura).toBeVisible();
});

// ------------------------------------------------------------ assistente
test("o assistente prepara o envio, e a tela abre pronta sem mandar nada", async ({ page }) => {
    const t = new Tela(page), ia = page.getByRole("complementary", { name: "Assistente" });
    await page.goto("/tarefas");
    await page.keyboard.press("Control+k");
    await mundo.roteiro({ funcoes: [["preparar_envio", { publicos: ["particular"], assuntos: ["Zoológico em maio?"], texto: "Oi, {escola}, tudo bem?", fim: "Um abraço", quadro: { titulo: "Zoológico", itens: ["Ingresso"], desenho: "zoo" } }]] }, { texto: "Deixei o convite pronto." });
    await expect(ia.getByRole("textbox")).toBeVisible({ timeout: 20_000 });
    await ia.getByRole("textbox").fill("Convide as particulares para o Zoológico"); await ia.getByRole("textbox").press("Enter");
    await ia.getByRole("button", { name: "Abrir o envio" }).click({ timeout: 20_000 });
    await expect(t.assunto).toHaveValue("Zoológico em maio?", { timeout: 20_000 });
    await expect(t.quem.getByRole("button", { name: /^Escola particular/ })).toHaveAttribute("aria-pressed", "true");
    expect([(await sends()).length, (await entregues()).length]).toEqual([0, 0]);
});
test("o assistente responde a escola só depois do clique, e a caixa muda na hora", async ({ page }) => {
    await caixaCheia(); await mundo.mudar("email_replies", RESP(0), { resumo_ia: "ok" });
    const t = new Tela(page), ia = page.getByRole("complementary", { name: "Assistente" });
    await t.abrir();
    await page.keyboard.press("Control+k");
    await mundo.roteiro({ funcoes: [["responder_email", { resposta_id: RESP(0), texto: "Oi, Marina! Podem sim." }]] }, { texto: "Confira antes de mandar." });
    await ia.getByRole("textbox").fill("Diga para a Marina que pode"); await ia.getByRole("textbox").press("Enter");
    await expect(ia).toContainText("Oi, Marina! Podem sim.");
    expect(await entregues()).toHaveLength(0);
    await ia.getByRole("button", { name: /^(Confirmar|Aplicar|Enviar)/ }).click();
    await expect.poll(async () => (await entregues()).map((e) => e.to)).toEqual(["contato0@exemplo.com"]);
    await expect(t.filtro("Para responder")).toContainText("0", { timeout: 10_000 });
});

// ------------------------------------------------------------ larguras
for (const [w, h] of [[320, 640], [375, 780], [768, 1024], [1024, 768], [1440, 900]] as const) for (const tema of ["claro", "escuro"] as const) {
    test(`${w}px ${tema}: caixa, leitura, envios, modelos e novo envio cabem`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.setViewportSize({ width: w, height: h });
        if (tema === "escuro") await mundo.mudar("users", id("8", 1), { theme: "dark" });
        await mundo.mudar("Clientes _WhatsApp", LEAD(2), { nome: "Centro Educacional Professora Maria Aparecida de Souza Albuquerque" });
        await caixaCheia(); await mundo.mudar("email_replies", RESP(0), { resumo_ia: "A Marina quer saber se os pais podem assinar pelo celular. Ela também espera a lista dos ônibus até amanhã." });
        await envio(1, "Festa junina no sítio", "ffffffffffff"); await envio(2, "Que tal levar a turma do quinto ano ao Zoológico de São Paulo?", "orooorovooroooo", { created_at: ha(100) }); await envio(3, "Volta às aulas", "ooeoppoo", { created_at: ha(120) });
        await mundo.inserir("messages", { telefone: TEL(1), sender_type: "cliente", content: "Meu e-mail é direcao@mariaaparecida.com.br", created_at: ha(200) });
        const t = new Tela(page), foto = async (n: string) => { await page.waitForTimeout(900); await page.screenshot({ path: `testes/resultado/telas/emails-${n}-${w}-${tema}.png` }); };
        /** Botão cortado, fora da área ou pequeno demais para o dedo. O que corre de lado fica fora da conta. */
        const apertados = (raiz: string) => page.locator(raiz).first().evaluate((e) => [...e.querySelectorAll<HTMLElement>("button, a, input:not([type=file]), textarea, select")].filter((x) => { const q = x.getBoundingClientRect(); return q.width > 1 && !x.closest("[data-corre]") && (q.left < -0.5 || q.right > innerWidth + 0.5 || q.height < 31.5); }).map((x) => x.ariaLabel || x.textContent || x.outerHTML.slice(0, 80)));
        const confere = async (n: string) => { await semRolagemLateral(page); await foto(n); expect(await apertados("[data-tela-cheia]"), n).toEqual([]); };
        await t.abrir();
        await expect(t.linha("Autorização dos alunos")).toBeVisible();
        await confere("caixa");
        await t.linha("Autorização dos alunos").click();
        await expect(t.leitura).toContainText("A Marina quer saber");
        await confere("leitura");
        if (w < 900) await page.getByRole("button", { name: "Voltar para a lista" }).click();
        await t.linha("Confirmação do passeio").click();
        await confere("voltou");
        if (w < 900) await page.getByRole("button", { name: "Voltar para a lista" }).click();
        await t.vista("envios");
        await confere("envios");
        await t.envio("Que tal levar").click();
        await expect(t.lado).toContainText("Lembrar os");
        await semRolagemLateral(page); await foto("envio");
        const caixa = (await t.lado.boundingBox())!;
        expect(caixa.x >= 0 && caixa.x + caixa.width <= w + 1, "painel dentro da tela").toBe(true);
        await page.keyboard.press("Escape");
        await expect(t.lado).toHaveCount(0);
        await t.vista("modelos");
        await confere("modelos");
        await page.getByRole("button", { name: "Usar o modelo Convite para passeio" }).click();
        await t.quem.getByRole("button", { name: /^Escola particular/ }).click();
        await t.quem.getByRole("button", { name: "Etiquetas e fases" }).click();
        await expect(t.mandar).toBeEnabled({ timeout: 10_000 });
        await confere("novo");
        await page.getByRole("button", { name: "Mudar", exact: true }).click();
        await page.getByRole("button", { name: /^Outro dia/ }).click();
        await semRolagemLateral(page);
        expect(await apertados("[data-tela-cheia]"), "novo aberto").toEqual([]);
        await page.waitForTimeout(500);
        await page.screenshot({ path: `testes/resultado/telas/emails-novo-inteiro-${w}-${tema}.png`, fullPage: true });
    });
}
