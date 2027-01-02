import { clienteManda, expect, mundo, semRolagemLateral, TEL, test } from "../base";

/** A ficha do lead: cada campo, cada envio e cada exclusão, inclusive quando o banco recusa. */
const TOKEN = /500|falha pedida|O banco não gravou|An error occurred in the Server Components|Server Action|\[/;
const dia = (d: number) => new Date(Date.now() + d * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const lead = async (n: number) => (await mundo.lead(TEL(n)))!;
const contratos = async () => mundo.tabela("contratos");

test.describe("dados", () => {
    test("salva só o campo que mudou e não desfaz o que outra pessoa mudou", async ({ c, page }) => {
        await c.abrir(9);
        await c.parte("Dados");
        // Outra pessoa muda a etapa e o endereço com esta ficha aberta.
        const l = await lead(9), colunas = await mundo.tabela("kanban_columns");
        await mundo.mudar("Clientes _WhatsApp", l.id, { kanban_column_id: colunas[2].id, endereco: "Rua Nova, 10" });
        await c.ficha.getByLabel("Nome do local").fill("Colégio Renomeado");
        await c.ficha.getByLabel("Nome do local").press("Enter");
        await expect(c.ficha.getByRole("status", { name: "Situação da ficha" })).toHaveText("Salvo");
        const depois = await lead(9);
        expect(depois.nome).toBe("Colégio Renomeado");
        expect(depois.kanban_column_id, "a etapa da outra pessoa ficou").toBe(colunas[2].id);
        expect(depois.endereco).toBe("Rua Nova, 10");
        await expect(c.card("Colégio Renomeado")).toBeVisible();
        await expect(page.getByRole("heading", { name: "Colégio Renomeado" })).toBeVisible();
    });

    test("todos os campos chegam ao banco na coluna certa", async ({ c, page }) => {
        await c.abrir(9);
        await c.parte("Dados");
        const f = c.ficha;
        const preencher = async (alvo: ReturnType<typeof f.getByLabel>, v: string) => { await alvo.fill(v); await alvo.blur(); };
        for (const [rotulo, v] of [["Nome do local", "Escola A"], ["Responsável", "Joana"], ["CNPJ", "11.222.333/0001-44"], ["Endereço", "Rua B, 2"], ["E-mail principal", "a@a.com"], ["E-mail da instituição", "i@a.com"], ["Instagram", "instagram.com/escola"], ["Facebook", "https://facebook.com/escola"], ["LinkedIn", "linkedin.com/escola"]]) await preencher(f.getByLabel(rotulo, { exact: true }), v);
        for (const [p, s] of [["Coordenadora", "c"], ["Diretora", "d"]]) {
            const b = f.getByRole("region", { name: p, exact: true });
            await preencher(b.getByLabel("Nome", { exact: true }), `Nome ${s}`);
            await preencher(b.getByLabel("Telefone", { exact: true }), `11 9000${s}`);
            await preencher(b.getByLabel("E-mail", { exact: true }), `${s}@a.com`);
            await preencher(b.getByLabel("CPF", { exact: true }), `1${s}`);
            await b.getByRole("textbox", { name: `Aniversário da ${p.toLowerCase()}` }).fill("12051980");
        }
        await expect.poll(async () => (await lead(9)).diretora_aniversario).toBe("1980-05-12");
        await expect.poll(async () => (await lead(9)).diretora_cpf).toBe("1d");
        await expect.poll(() => lead(9)).toMatchObject({
            nome: "Escola A", responsavel: "Joana", cnpj: "11.222.333/0001-44", endereco: "Rua B, 2", email: "a@a.com", instituicao_email: "i@a.com",
            instagram: "https://instagram.com/escola", facebook: "https://facebook.com/escola", linkedin: "https://linkedin.com/escola",
            coordenadora_nome: "Nome c", coordenadora_numero: "11 9000c", coordenadora_email: "c@a.com", coordenadora_cpf: "1c", coordenadora_aniversario: "1980-05-12",
            diretora_nome: "Nome d", diretora_numero: "11 9000d", diretora_email: "d@a.com",
        });
        await expect(f.getByRole("link", { name: "Abrir Instagram" })).toHaveAttribute("href", "https://instagram.com/escola");
        // Apagar também grava, e some do banco em vez de virar texto vazio.
        await preencher(f.getByLabel("Endereço"), "");
        await expect.poll(async () => (await lead(9)).endereco).toBeNull();
        await page.reload();
        await c.parte("Dados");
        await expect(c.ficha.getByLabel("Responsável")).toHaveValue("Joana");
        await expect(c.ficha.getByRole("textbox", { name: "Aniversário da diretora" })).toHaveValue("12/05/1980");
    });

    test("texto digitado sobrevive à atualização da ficha e à gravação lenta", async ({ c }) => {
        await c.abrir(9);
        await c.card("Colégio Exemplo 10").click();
        await expect(c.ficha).toBeVisible();
        // Voltar mostra a ficha guardada e confere com o banco por trás, devagar.
        await mundo.regras({ atrasar: { em: "GET Clientes", ms: 1500 } });
        await c.card("Colégio Exemplo 9").click();
        await c.parte("Dados");
        await c.ficha.getByLabel("Endereço").fill("Rua que estou digitando");
        await c.ficha.page().waitForTimeout(2500);
        await expect(c.ficha.getByLabel("Endereço")).toHaveValue("Rua que estou digitando");
        await mundo.regras({ atrasar: { em: "PATCH Clientes", ms: 1200 } });
        await c.ficha.getByLabel("Endereço").press("Enter");
        await c.ficha.getByLabel("Responsável").fill("Carla");
        await expect.poll(async () => (await lead(9)).endereco).toBe("Rua que estou digitando");
        await expect(c.ficha.getByLabel("Responsável")).toHaveValue("Carla");
        await c.ficha.getByLabel("Responsável").blur();
        await expect.poll(async () => (await lead(9)).responsavel).toBe("Carla");
    });

    test("trocar de conversa grava no lead certo o que ficou digitado", async ({ c }) => {
        await c.abrir(9);
        await c.parte("Dados");
        await c.ficha.getByLabel("Responsável").fill("Só do nove");
        await c.card("Colégio Exemplo 10").click();
        await expect(c.page.getByRole("heading", { name: "Colégio Exemplo 10" })).toBeVisible();
        await expect.poll(async () => (await lead(9)).responsavel).toBe("Só do nove");
        expect((await lead(10)).responsavel).toBeNull();
    });

    test("banco recusa: avisa, guarda o texto e a etapa volta", async ({ c, erros }) => {
        erros.permitir(TOKEN);
        await c.abrir(9);
        const etapa = c.ficha.getByRole("combobox", { name: "Etapa do funil" });
        const antes = await etapa.textContent();
        await mundo.regras({ quebrar: ["PATCH Clientes"] });
        await etapa.click();
        await c.page.getByRole("option", { name: "EXCURSÃO CONFIRMADA" }).click();
        await expect(c.aviso("Não deu para salvar")).toBeVisible();
        await expect(etapa).toHaveText(antes!);
        await c.parte("Dados");
        await c.ficha.getByLabel("Endereço").fill("Rua C, 3");
        await c.ficha.getByLabel("Endereço").blur();
        await expect(c.ficha.getByRole("status", { name: "Situação da ficha" })).toHaveText("Não salvou");
        await expect(c.ficha.getByLabel("Endereço")).toHaveValue("Rua C, 3");
        // A próxima gravação leva junto o que ficou para trás.
        await mundo.regras({ quebrar: [] });
        await c.ficha.getByLabel("Responsável").fill("Léo");
        await c.ficha.getByLabel("Responsável").blur();
        await expect.poll(async () => (await lead(9)).endereco).toBe("Rua C, 3");
        expect((await lead(9)).responsavel).toBe("Léo");
    });

    test("etapa muda no banco e no cartão da lista", async ({ c }) => {
        await c.abrir(9);
        await c.ficha.getByRole("combobox", { name: "Etapa do funil" }).click();
        await c.page.getByRole("option", { name: "EXCURSÃO CONFIRMADA" }).click();
        await expect(c.card("Colégio Exemplo 9")).toContainText(/excursão confirmada/i);
        const col = (await mundo.tabela("kanban_columns")).find((k) => k.name === "EXCURSÃO CONFIRMADA")!;
        await expect.poll(async () => (await lead(9)).kanban_column_id).toBe(col.id);
    });

    test("e-mail incompleto avisa e continua salvando; transportador e grupo mostram só o que é deles", async ({ c }) => {
        await c.abrir(9);
        await c.parte("Dados");
        await c.ficha.getByLabel("E-mail principal").fill("fulano@");
        await expect(c.ficha.getByText("Este e-mail parece incompleto.")).toBeVisible();
        const tags = await mundo.tabela("labels");
        await mundo.mudar("labels", tags[1].id, { name: "TRANSPORTADOR ESCOLAR" });
        await c.abrir(4);
        await expect(c.ficha.getByText("Contrato")).toHaveCount(0);
        await c.parte("Dados");
        await expect(c.ficha.getByLabel("CPF", { exact: true })).toBeVisible();
        await expect(c.ficha.getByRole("region", { name: "Diretora" })).toHaveCount(0);
        await c.card("Grupo Passeio 7").click();
        await expect(c.ficha.getByRole("tab", { name: "Grupo" })).toHaveAttribute("aria-selected", "true");
        await expect(c.ficha.getByText("Bia Souza")).toBeVisible();
        await expect(c.ficha.getByText("2 mensagens")).toBeVisible();
    });
});

test.describe("passeio", () => {
    test("contrato: criar com valores brasileiros, editar, mudar a situação e apagar", async ({ c, page }) => {
        await c.abrir(9);
        await c.ficha.getByRole("button", { name: "Novo contrato" }).click();
        const j = page.getByRole("dialog", { name: "Novo contrato" });
        await j.getByLabel("Destino").fill("Museu das Cores");
        await j.getByLabel("Data do passeio").fill("2027-01-20");
        await j.getByLabel("Alunos", { exact: true }).fill("1.200");
        await j.getByLabel("Valor por aluno (R$)").fill("90,50");
        await j.getByRole("button", { name: /^Usar R\$/ }).click();
        await expect(j.getByLabel("Valor total (R$)")).toHaveValue("108.600,00");
        await j.getByLabel("Professores", { exact: true }).fill("quatro");
        await j.getByRole("button", { name: "Salvar", exact: true }).click();
        await expect(j.getByRole("alert")).toContainText("não é um número");
        await j.getByLabel("Professores", { exact: true }).fill("4");
        await j.getByRole("button", { name: "Salvar", exact: true }).click();
        await expect(j).toHaveCount(0);
        const novo = (await contratos()).find((x) => x.destino === "Museu das Cores")!;
        expect(novo).toMatchObject({ qtd_alunos: 1200, qtd_professores: 4, valor_por_aluno: 90.5, valor_total: 108600, data_passeio: "2027-01-20", status: "rascunho" });
        // É o próximo a acontecer: vira o destaque, e o outro desce para a lista.
        const destaque = c.ficha.getByRole("region", { name: "Passeio em destaque" });
        await expect(destaque.getByText("Museu das Cores")).toBeVisible();
        await expect(c.ficha.getByRole("button", { name: "Abrir contrato de Parque Vale Verde" })).toBeVisible();

        await destaque.getByRole("combobox", { name: "Situação do contrato" }).click();
        await page.getByRole("option", { name: "Assinado" }).click();
        await expect.poll(async () => (await contratos()).find((x) => x.id === novo.id)!.status).toBe("assinado");

        await destaque.getByRole("button", { name: "Editar o contrato" }).click();
        const e = page.getByRole("dialog", { name: "Contrato do passeio" });
        await e.getByLabel("Destino").fill("Museu Azul");
        await page.keyboard.press("Escape");
        await expect(e.getByText("Descartar o que você mudou")).toBeVisible();
        await e.getByRole("button", { name: "Cancelar" }).click();
        await e.getByRole("button", { name: "Salvar", exact: true }).click();
        await expect(destaque.getByText("Museu Azul")).toBeVisible();
        await destaque.getByRole("button", { name: "Editar o contrato" }).click();
        await e.getByRole("button", { name: "Apagar", exact: true }).click();
        await e.getByRole("button", { name: "Apagar o contrato" }).click();
        await expect(e).toHaveCount(0);
        expect((await contratos()).map((x) => x.destino)).toEqual(["Parque Vale Verde"]);
    });

    test("contratos: banco recusa salvar, mudar situação e carregar", async ({ c, page, erros }) => {
        erros.permitir(TOKEN);
        await c.abrir(9);
        const destaque = c.ficha.getByRole("region", { name: "Passeio em destaque" });
        await expect(destaque).toBeVisible();
        await mundo.regras({ quebrar: ["PATCH contratos"] });
        await destaque.getByRole("combobox").click();
        await page.getByRole("option", { name: "Enviado" }).click();
        await expect(c.aviso("O banco não gravou o contrato")).toBeVisible();
        await expect(destaque.getByRole("combobox")).toHaveText("Rascunho");
        await mundo.regras({ quebrar: ["GET contratos"] });
        await page.reload();
        await expect(c.ficha.getByText("Não deu para carregar. Nada foi perdido.")).toBeVisible();
        await mundo.regras({ quebrar: [] });
        await c.ficha.getByRole("button", { name: "Tentar de novo" }).click();
        await expect(destaque.getByText("Parque Vale Verde")).toBeVisible();
    });

    test("passeios e follow-up: registrar, ligar, mudar prazo, enviar e zerar", async ({ c, page }) => {
        await c.abrir(9);
        const follow = c.ficha.getByRole("region", { name: "Follow-up automático" });
        await follow.getByRole("switch").click();
        await expect(follow.getByText("Falta a data")).toBeVisible();
        await expect.poll(async () => (await lead(9)).followup_ativo).toBe(true);

        await c.ficha.getByRole("button", { name: "Registrar passeio" }).click();
        await c.ficha.getByLabel("Destino").fill("Fazenda Boa Terra");
        await c.ficha.getByLabel("Data do passeio").fill(dia(-10));
        await c.ficha.getByRole("button", { name: "Registrar", exact: true }).click();
        await expect(c.ficha.getByText("Fazenda Boa Terra")).toBeVisible();
        await expect.poll(async () => (await lead(9)).ultimo_passeio).toBe(dia(-10));
        await expect(follow.getByText("45 dias após o passeio")).toBeVisible();

        await follow.getByRole("button", { name: "Mudar prazo" }).click();
        await follow.getByLabel("Dias após o passeio").fill("0");
        await expect(follow.getByRole("alert")).toBeVisible();
        await follow.getByLabel("Dias após o passeio").fill("30");
        await follow.getByLabel("Horário").selectOption("14:00");
        await follow.getByRole("button", { name: "Salvar prazo" }).click();
        await expect(follow.getByText(/às 14:00.*30 dias após/)).toBeVisible();
        await expect.poll(() => lead(9)).toMatchObject({ followup_dias: 30, followup_hora: "14:00" });

        await follow.getByRole("button", { name: "Enviar agora" }).click();
        expect(await mundo.whatsapp("send-text"), "um toque só não envia").toEqual([]);
        await follow.getByRole("button", { name: "Enviar agora" }).click();
        await expect(c.aviso("Follow-up enviado")).toBeVisible();
        expect((await mundo.whatsapp("send-text")).map((s) => s.corpo.phone)).toEqual([TEL(9)]);
        await expect(follow.getByText(/Enviado em/)).toBeVisible();
        expect((await lead(9)).followup_enviado).toBe(true);

        await follow.getByRole("button", { name: "Zerar e desligar" }).click();
        await expect.poll(async () => (await lead(9)).followup_enviado).toBe(false);
        expect((await lead(9)).followup_ativo).toBe(false);

        await c.ficha.getByRole("button", { name: "Apagar o passeio Fazenda Boa Terra" }).click();
        expect(await mundo.tabela("passeios_historico")).toHaveLength(1);
        await c.ficha.getByRole("button", { name: "Apagar o passeio", exact: true }).click();
        await expect.poll(async () => (await mundo.tabela("passeios_historico")).length).toBe(0);
        await expect.poll(async () => (await lead(9)).ultimo_passeio).toBeNull();
        await semRolagemLateral(page);
    });

    test("um dia depois do passeio vai o pedido de avaliação, e o follow-up continua marcado", async ({ c }) => {
        const l = await lead(9);
        await mundo.mudar("Clientes _WhatsApp", l.id, { followup_ativo: true, ultimo_passeio: dia(-1) });
        await c.abrir(9);
        const follow = c.ficha.getByRole("region", { name: "Follow-up automático" });
        await follow.getByRole("button", { name: "Enviar agora" }).click();
        await expect(follow.getByText("o pedido de avaliação")).toBeVisible();
        await follow.getByRole("button", { name: "Enviar agora" }).click();
        await expect(c.aviso("Pedido de avaliação enviado")).toBeVisible();
        expect((await lead(9)).followup_enviado, "o follow-up de 45 dias ainda vai sair").toBe(false);
    });

    test("fotos: confere o link, pede confirmação, envia e permite outras", async ({ c, erros }) => {
        erros.permitir(TOKEN);
        await c.abrir(9);
        const fotos = c.ficha.getByRole("region", { name: "Fotos do pós-passeio" });
        const link = fotos.getByLabel("Link do álbum"), enviar = fotos.getByRole("button", { name: "Enviar o link das fotos" });
        await link.fill("fotos do passeio");
        await enviar.click();
        await expect(fotos.getByRole("alert")).toBeVisible();
        await link.fill("photos.app.goo.gl/abc");
        await mundo.regras({ recusar: ["send-text"] });
        await enviar.click();
        await fotos.getByRole("button", { name: "Enviar as fotos" }).click();
        await expect(link).toHaveValue("photos.app.goo.gl/abc");
        expect((await lead(9)).pos_passeio_enviado ?? false).toBe(false);
        await mundo.regras({ recusar: [] });
        await enviar.click();
        await fotos.getByRole("button", { name: "Enviar as fotos" }).click();
        await expect(fotos.getByText(/Enviadas em/)).toBeVisible();
        const saiu = (await mundo.whatsapp("send-text")).at(-1)!;
        expect(JSON.stringify(saiu.corpo)).toContain("https://photos.app.goo.gl/abc");
        await fotos.getByRole("button", { name: "Enviar outras" }).click();
        await expect(link).toBeVisible();
        await expect.poll(async () => (await lead(9)).pos_passeio_enviado).toBe(false);
    });

    test("passeio que o banco recusa não some nem aparece", async ({ c, erros }) => {
        erros.permitir(TOKEN);
        await mundo.inserir("passeios_historico", { telefone: TEL(9), destino: "Zoológico", data_passeio: "2026-05-10" });
        await c.abrir(9);
        await expect(c.ficha.getByText("Zoológico")).toBeVisible();
        await mundo.regras({ quebrar: ["DELETE passeios", "POST passeios"] });
        await c.ficha.getByRole("button", { name: "Apagar o passeio Zoológico" }).click();
        await c.ficha.getByRole("button", { name: "Apagar o passeio", exact: true }).click();
        await expect(c.aviso("O passeio não foi apagado")).toBeVisible();
        await c.ficha.getByRole("button", { name: "Cancelar" }).click();
        await expect(c.ficha.getByText("Zoológico")).toBeVisible();
        await c.ficha.getByRole("button", { name: "Registrar passeio" }).click();
        await c.ficha.getByLabel("Destino").fill("Aquário");
        await c.ficha.getByLabel("Data do passeio").fill("2026-06-10");
        await c.ficha.getByRole("button", { name: "Registrar", exact: true }).click();
        await expect(c.aviso("O passeio não foi salvo")).toBeVisible();
        await expect(c.ficha.getByLabel("Destino")).toHaveValue("Aquário");
    });
});

test.describe("tarefas e tags", () => {
    test("tarefas: criar, marcar, apagar, e nada se perde se o banco recusar", async ({ c, erros }) => {
        erros.permitir(TOKEN);
        await c.abrir(9);
        await c.parte("Tarefas");
        const campo = c.ficha.getByLabel("Nova tarefa");
        for (const t of ["Reservar ônibus", "Pedir lista de alunos"]) { await campo.fill(t); await campo.press("Enter"); await expect(c.ficha.getByRole("checkbox", { name: t })).toBeEnabled(); }
        expect((await mundo.tabela("lead_tasks")).map((t) => [String(t.telefone), t.text])).toEqual([[TEL(9), "Reservar ônibus"], [TEL(9), "Pedir lista de alunos"]]);
        await expect(c.ficha.getByRole("tab", { name: "Tarefas, 2 pendentes" })).toBeVisible();
        await c.ficha.getByRole("checkbox", { name: "Reservar ônibus" }).click();
        await expect.poll(async () => (await mundo.tabela("lead_tasks"))[0].done).toBe(true);
        await expect(c.ficha.getByText("1 de 2")).toBeVisible();

        await mundo.regras({ quebrar: ["lead_tasks"] });
        await campo.fill("Tarefa teimosa");
        await campo.press("Enter");
        await expect(c.aviso("A tarefa não foi criada")).toBeVisible();
        await expect(campo).toHaveValue("Tarefa teimosa");
        await c.ficha.getByRole("button", { name: "Apagar a tarefa Reservar ônibus" }).click();
        await expect(c.aviso("A tarefa não foi apagada")).toBeVisible();
        await expect(c.ficha.getByRole("checkbox", { name: "Reservar ônibus" })).toBeChecked();
        await mundo.regras({ quebrar: [] });
        await c.ficha.getByRole("button", { name: "Apagar a tarefa Reservar ônibus" }).click();
        await expect.poll(async () => (await mundo.tabela("lead_tasks")).length).toBe(1);
    });

    test("tags: marcar, desmarcar, criar, editar e apagar", async ({ c, page, erros }) => {
        erros.permitir(TOKEN);
        await c.abrir(9);
        await c.ficha.getByRole("button", { name: "Mudar as tags", exact: true }).click();
        const j = page.getByRole("dialog", { name: "Tags" });
        const id = (await lead(9)).id;
        const doLead = async () => (await mundo.tabela("lead_labels")).filter((x) => x.lead_id === id).length;
        const antes = await doLead();
        await j.getByRole("checkbox", { name: "ZOO" }).click();
        await expect.poll(doLead).toBe(antes + 1);
        await expect(c.page.getByRole("button", { name: /Tag ZOO/, includeHidden: true })).toBeVisible();
        await j.getByRole("checkbox", { name: "ZOO" }).click();
        await expect.poll(doLead).toBe(antes);

        await j.getByLabel("Nome").fill("Recorrente");
        await j.getByRole("button", { name: "Criar tag" }).click();
        await expect(j.getByRole("checkbox", { name: "Recorrente" })).toBeVisible();
        await j.getByRole("button", { name: "Editar tag Recorrente" }).click();
        await j.getByLabel("Nome").fill("Cliente antigo");
        await j.getByRole("button", { name: "Salvar", exact: true }).click();
        await expect(j.getByRole("checkbox", { name: "Cliente antigo" })).toBeVisible();

        await j.getByRole("button", { name: "Apagar tag ZOO" }).click();
        await mundo.regras({ quebrar: ["DELETE labels"] });
        await j.getByRole("button", { name: "Apagar a tag" }).click();
        // O aviso prova que a recusa chegou; a tag ainda na tela, sozinha, não prova.
        await expect(c.aviso("A tag não foi apagada")).toBeVisible();
        await expect(j.getByRole("checkbox", { name: "ZOO" })).toBeVisible();
        await mundo.regras({ quebrar: [] });
        await j.getByRole("button", { name: "Apagar a tag" }).click();
        await expect(j.getByRole("checkbox", { name: "ZOO" })).toHaveCount(0);
        expect((await mundo.tabela("labels")).map((l) => l.name)).toContain("Cliente antigo");
        expect((await mundo.tabela("labels")).map((l) => l.name)).not.toContain("ZOO");
        // A lista continua carregando depois que uma tag em uso deixa de existir.
        await j.getByRole("button", { name: "Apagar tag ESCOLA PARTICULAR" }).click();
        await j.getByRole("button", { name: "Apagar a tag" }).click();
        await expect(j.getByRole("checkbox", { name: "ESCOLA PARTICULAR" })).toHaveCount(0);
        await page.reload();
        await expect(c.card("Colégio Exemplo 9")).toBeVisible();
        await expect(c.ficha.getByRole("button", { name: /^Tag ESCOLA PARTICULAR/ })).toHaveCount(0);
    });
});

test.describe("e-mails", () => {
    const enviado = async (extra = {}) => mundo.inserir("email_sends", { lead_id: (await lead(9)).id, recipient_email: "diretoria@exemplo.com", subject: "Contrato para assinatura", body: "<p>Segue o contrato.</p>", status: "sent", error: null, origem: null, sent_at: new Date(Date.now() - 7_200_000).toISOString(), gmail_thread_id: "T1", scheduled_for: null, attachments: [], ...extra });
    const resposta = async (send: string) => mundo.inserir("email_replies", { email_send_id: send, lead_id: (await lead(9)).id, from_email: "rosana@exemplo.com", from_name: "Rosana Dias", subject: "Re: Contrato", body_text: "Recebemos, vamos assinar ainda hoje.", body_text_full: null, body_html: null, snippet: "Recebemos", received_at: new Date().toISOString(), read_at: null, attachments: [], attachments_missing: 0, attachments_pending: 0, gmail_thread_id: "T1", gmail_message_id: "G1", rfc822_message_id: "<g1@x>" });

    test("escrever: escolhe para quem, envia e não perde o texto por um clique fora", async ({ c, page }) => {
        const l = await lead(9);
        await mundo.mudar("Clientes _WhatsApp", l.id, { email: "contato@exemplo.com", diretora_email: "diretoria@exemplo.com" });
        await c.abrir(9);
        await c.parte("E-mails");
        await expect(c.ficha.getByText("Nenhum e-mail trocado ainda.")).toBeVisible();
        await c.ficha.getByRole("button", { name: "Escrever e-mail" }).click();
        const j = page.getByRole("dialog", { name: "Escrever e-mail" });
        await j.getByRole("checkbox", { name: /Diretora/ }).check();
        await j.getByLabel("Assunto").fill("Proposta");
        await j.locator("[contenteditable=true]").fill("Olá! Segue a proposta.");
        await j.getByRole("button", { name: "Emoji" }).click();
        await page.locator("[data-toolbar-popover]").getByRole("button", { name: "👍" }).click();
        await expect(j.locator("[contenteditable=true]")).toHaveText(/proposta\.👍|👍Olá/);
        await j.getByRole("button", { name: "Negrito (Ctrl+B)" }).click();
        await page.mouse.click(5, 5);
        await expect(j.getByText("Descartar o que você escreveu?")).toBeVisible();
        await j.getByRole("button", { name: "Continuar escrevendo" }).click();
        await expect(j.locator("[contenteditable=true]")).toContainText("Olá! Segue a proposta.");
        await j.getByRole("button", { name: "Enviar", exact: true }).click();
        await expect(j).toHaveCount(0);
        const lote = (await mundo.saidas()).filter((s) => s.para === "n8n").at(-1)!;
        const corpo = JSON.stringify(lote.corpo);
        expect(corpo).toContain("contato@exemplo.com");
        expect(corpo).toContain("diretoria@exemplo.com");
    });

    test("programar: horário passado não vai, futuro fica guardado", async ({ c, page }) => {
        const l = await lead(9);
        await mundo.mudar("Clientes _WhatsApp", l.id, { email: "contato@exemplo.com" });
        await c.abrir(9);
        await c.parte("E-mails");
        await c.ficha.getByRole("button", { name: "Escrever e-mail" }).click();
        const j = page.getByRole("dialog", { name: "Escrever e-mail" });
        await j.getByLabel("Assunto").fill("Lembrete");
        await j.locator("[contenteditable=true]").fill("Passando para lembrar.");
        await j.getByRole("button", { name: "Programar", exact: true }).click();
        await j.getByLabel("Dia do envio").fill(dia(-1));
        await expect(j.getByRole("alert")).toContainText("já passou");
        await expect(j.getByRole("button", { name: "Programar envio" })).toBeDisabled();
        await j.getByLabel("Dia do envio").fill(dia(3));
        await j.getByRole("button", { name: "Programar envio" }).click();
        await expect(j).toHaveCount(0);
        const [s] = await mundo.tabela("email_sends");
        expect(s.status).toBe("scheduled");
        await expect(c.ficha.getByText("Programado")).toBeVisible();
    });

    test("resposta nova: selo, leitura, responder ali mesmo e apagar com confirmação", async ({ c }) => {
        const env = await enviado();
        await c.abrir(9);
        await resposta(env.id);
        await expect(c.ficha.getByRole("tab", { name: "E-mails, 1 novo" })).toBeVisible();
        await c.parte("E-mails");
        await c.ficha.getByRole("button", { name: /Contrato para assinatura.*1 resposta/ }).click();
        await expect(c.ficha.getByText("Recebemos, vamos assinar ainda hoje.")).toBeVisible();
        await expect.poll(async () => (await mundo.tabela("email_replies"))[0].read_at).not.toBeNull();
        await expect(c.ficha.getByRole("tab", { name: "E-mails", exact: true })).toBeVisible();
        await c.ficha.getByRole("button", { name: "Responder" }).click();
        await c.ficha.locator("[contenteditable=true]").fill("Obrigada, Rosana!");
        // Trocar de aba não apaga a resposta pela metade.
        await c.parte("Dados");
        await c.parte("E-mails");
        await expect(c.ficha.locator("[contenteditable=true]")).toHaveText("Obrigada, Rosana!");
        await c.ficha.getByRole("button", { name: "Enviar resposta" }).click();
        await expect(c.aviso("Resposta enviada")).toBeVisible();
        expect((await mundo.saidas()).filter((s) => s.para === "n8n").length).toBe(1);
        await c.ficha.getByRole("button", { name: /^Apagar do histórico: Contrato/ }).first().click();
        await c.ficha.getByRole("button", { name: "Apagar do CRM" }).click();
        await expect.poll(async () => (await mundo.tabela("email_sends")).some((s) => s.id === env.id)).toBe(false);
    });

    test("sem e-mail leva ao campo; falha ao carregar não vira 'nenhum e-mail'", async ({ c, erros }) => {
        erros.permitir(TOKEN);
        await c.abrir(9);
        await c.parte("E-mails");
        await expect(c.ficha.getByRole("button", { name: "Escrever e-mail" })).toBeDisabled();
        await c.ficha.getByRole("button", { name: "Adicionar" }).click();
        await expect(c.ficha.getByLabel("E-mail principal")).toBeFocused();
        await c.ficha.getByLabel("E-mail principal").fill("novo@exemplo.com");
        await mundo.regras({ quebrar: ["GET email_sends"] });
        await c.parte("E-mails");
        await c.ficha.getByRole("button", { name: "Atualizar e-mails" }).click();
        await expect(c.ficha.getByRole("region", { name: "Não deu para carregar" })).toBeVisible();
        await mundo.regras({ quebrar: [] });
        await c.ficha.getByRole("button", { name: "Tentar de novo" }).click();
        await expect(c.ficha.getByText("Nenhum e-mail trocado ainda.")).toBeVisible();
    });

    test("link com ?focus abre a ficha no campo pedido, no computador e no celular", async ({ c, page }) => {
        await page.goto(`/conversas?canal=alegrando&telefone=${TEL(9)}&focus=diretora_email`);
        const campo = c.ficha.getByRole("region", { name: "Diretora", exact: true }).getByLabel("E-mail");
        await expect(campo).toBeFocused();
        await expect(campo).toBeInViewport();
        await page.setViewportSize({ width: 390, height: 800 });
        await page.goto(`/conversas?canal=alegrando&telefone=${TEL(9)}&focus=diretora_email`);
        await expect(campo).toBeFocused();
        await expect(campo).toBeInViewport();
    });
});

test.describe("cuidado", () => {
    test("a confirmação de exclusão não passa para o próximo lead", async ({ c }) => {
        await c.abrir(9);
        await c.parte("Dados");
        await c.ficha.getByRole("button", { name: "Excluir lead" }).click();
        await expect(c.ficha.getByRole("button", { name: "Excluir para sempre" })).toBeVisible();
        await c.card("Colégio Exemplo 10").click();
        await expect(c.page.getByRole("heading", { name: "Colégio Exemplo 10" })).toBeVisible();
        await expect(c.ficha.getByRole("tab", { name: "Passeio" })).toHaveAttribute("aria-selected", "true");
        await c.parte("Dados");
        await expect(c.ficha.getByRole("button", { name: "Excluir para sempre" })).toHaveCount(0);
        expect(await lead(9)).toBeTruthy();
    });

    test("limpar conversa e excluir: só depois de confirmar, e a falha aparece", async ({ c, page, erros }) => {
        erros.permitir(TOKEN);
        await c.abrir(9);
        await c.parte("Dados");
        await c.ficha.getByRole("button", { name: "Limpar conversa" }).click();
        await mundo.regras({ quebrar: ["DELETE messages"] });
        await c.ficha.getByRole("button", { name: "Apagar as mensagens" }).click();
        await expect(c.aviso("As mensagens continuam aqui")).toBeVisible();
        expect((await mundo.conversa(TEL(9))).length).toBeGreaterThan(3);
        await mundo.regras({ quebrar: [] });
        await c.ficha.getByRole("button", { name: "Apagar as mensagens" }).click();
        await expect.poll(async () => (await mundo.conversa(TEL(9))).length).toBe(0);
        await expect(c.balao("O valor por aluno")).toHaveCount(0);

        await c.ficha.getByRole("button", { name: "Excluir lead" }).click();
        await mundo.regras({ quebrar: ["DELETE Clientes"] });
        await c.ficha.getByRole("button", { name: "Excluir para sempre" }).click();
        await expect(c.aviso("Não deu para excluir por completo")).toBeVisible();
        expect(await lead(9)).toBeTruthy();
        await mundo.regras({ quebrar: [] });
        await c.ficha.getByRole("button", { name: "Excluir para sempre" }).click();
        await expect(page.getByText("Escolha uma conversa")).toBeVisible();
        await expect(c.card("Colégio Exemplo 9")).toHaveCount(0);
        expect(await mundo.lead(TEL(9))).toBeUndefined();
        expect(await mundo.lead(TEL(10)), "o vizinho ficou").toBeTruthy();
    });
});

test.describe("coluna e folha", () => {
    test("recolher libera espaço, guarda o que foi digitado e lembra na próxima vez", async ({ c, page }) => {
        await c.abrir(9);
        const largura = async () => (await c.historico.boundingBox())!.width;
        const antes = await largura();
        await c.parte("Tarefas");
        await c.ficha.getByLabel("Nova tarefa").fill("pela metade");
        await c.ficha.getByRole("button", { name: "Recolher a ficha" }).click();
        await expect.poll(largura).toBeGreaterThan(antes + 250);
        await page.getByRole("button", { name: "Abrir a ficha" }).click();
        await expect(c.ficha.getByLabel("Nova tarefa")).toHaveValue("pela metade");
        await expect.poll(largura).toBeLessThan(antes + 5);
        await c.ficha.getByRole("button", { name: "Recolher a ficha" }).click();
        await page.reload();
        await expect(page.getByRole("button", { name: "Abrir a ficha" })).toBeVisible();
    });

    test("no celular a ficha sobe por cima, tem a Jade e fechar grava o campo aberto", async ({ c, page }) => {
        await page.setViewportSize({ width: 375, height: 740 });
        await c.abrir(9);
        await page.getByRole("button", { name: "Abrir a ficha" }).click();
        await expect(c.ficha).toBeVisible();
        const antes = (await lead(9)).ia_ativa;
        await c.ficha.getByRole("switch", { name: "Jade responde esta conversa" }).click();
        await expect.poll(async () => (await lead(9)).ia_ativa).toBe(!antes);
        await c.parte("Dados");
        await c.ficha.getByLabel("Responsável").fill("Pelo celular");
        await page.keyboard.press("Escape");
        await expect(c.ficha).toHaveCount(0);
        await expect.poll(async () => (await lead(9)).responsavel).toBe("Pelo celular");
        await clienteManda(TEL(9), "mensagem com a ficha fechada");
        await expect(c.balao("mensagem com a ficha fechada")).toBeVisible();
    });
});
