import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import PizZip from "pizzip";
import { POST as cron } from "@/app/api/cron/followup/route";
import { dispensarRepetida, getAutomaticas, getRepetidas, guardarTexto, mudarAutomatica, pedirMensagem, pularEnvio } from "@/lib/actions/automaticas";
import { getConexoes } from "@/lib/actions/conexoes";
import { getFollowupsLigados } from "@/lib/actions/dashboard";
import { getClienteByTelefone, previaFollowup, sendPosPasseio } from "@/lib/actions/leads";
import { enviarModeloContrato, getModeloDoContrato, voltarModeloAnterior } from "@/lib/actions/modelos";
import { apagarPasseio, getPasseios, guardarPasseio, guardarTipo, lerMaterialDoPasseio, testarResposta, tirarTipo, voltarPasseio } from "@/lib/actions/passeios";
import { deleteRespostaRapida, listRespostasRapidas, voltarRespostaRapida } from "@/lib/actions/respostas-rapidas";
import { chaveDoEnvio } from "@/lib/automaticas";
import { partesDoTexto } from "@/lib/passeio";
import { mundo, TEL } from "../base";
import { agenda, sessao } from "./falsos";

/** Modelos e Configurações contra o banco, o WhatsApp e a IA de mentira: quem recebe, o que volta atrás e o que a IA não pode inventar. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`, LEAD = (n: number) => id("c", n + 1);
const certo = async <T extends { ok: boolean }>(r: Promise<T>) => { const x = await r; assert.ok(x.ok, JSON.stringify(x)); return x as Extract<T, { ok: true }>; };
const falha = async (r: Promise<{ ok: boolean }>, texto: RegExp) => { const x = (await r) as { ok: boolean; error?: string }; assert.ok(!x.ok, "deveria recusar"); assert.match(x.error!, texto); };
const set = async (chave: string) => (await mundo.tabela("crm_settings")).find((l) => l.chave === chave)?.valor as string | undefined;
const passeou = (n: number, dia: string, x: object = {}) => mundo.mudar("Clientes _WhatsApp", LEAD(n), { ultimo_passeio: dia, followup_ativo: true, ...x });
const mandou = async () => (await mundo.whatsapp("send-text")).map((s) => [s.corpo.phone, s.corpo.message]);
/** O cron, num dia e numa hora de São Paulo. */
async function rodar(dia: string, hora: string) {
    mock.timers.enable({ apis: ["Date"], now: new Date(`${dia}T${hora}:00-03:00`) });
    try { const r = await cron(new Request("http://x/api/cron/followup", { method: "POST", headers: { authorization: "Bearer segredo" } })); return { ...((await r.json()) as { avaliacaoEnviadas?: number; followupsEnviados?: number; erros?: number }), status: r.status }; } finally { mock.timers.reset(); }
}
const em = async <T>(dia: string, hora: string, f: () => Promise<T>): Promise<T> => { mock.timers.enable({ apis: ["Date"], now: new Date(`${dia}T${hora}:00-03:00`) }); try { return await f(); } finally { mock.timers.reset(); } };
beforeEach(async () => { process.env.CRON_SECRET = "segredo"; await mundo.zerar(); sessao.userId = "u1"; agenda.fora = false; agenda.eventos = []; });

test("sem nada configurado, o cron faz o de sempre: avaliação no dia seguinte às 9h e follow-up em 45 dias", async () => {
    await passeou(0, "2027-03-09"); await passeou(1, "2027-01-24"); await passeou(2, "2027-03-09", { followup_ativo: false }); await passeou(3, "2027-03-09", { nome: null });
    assert.deepEqual(await rodar("2027-03-10", "08:00").then((r) => [r.avaliacaoEnviadas, r.followupsEnviados]), [0, 0], "8h ainda não");
    assert.deepEqual(await rodar("2027-03-10", "09:00").then((r) => [r.avaliacaoEnviadas, r.followupsEnviados, r.erros]), [2, 1, 0]);
    const s = await mandou();
    assert.deepEqual(s.map((x) => x[0]).sort(), [TEL(0), TEL(1), TEL(3)]);
    assert.match(s.find((x) => x[0] === TEL(3))![1] as string, /^Olá! 😊/, "contato sem nome não recebe 'Olá Olá!'");
});

test("o que se muda em Modelos é o que o cron faz: dias, hora, desligar e pular", async () => {
    await passeou(0, "2027-03-08"); await passeou(1, "2027-02-08"); await passeou(2, "2027-02-18", { followup_dias: 20, followup_hora: "09:00:00" }); await passeou(4, "2027-03-08");
    await certo(mudarAutomatica("avaliacao", { dias: 2, hora: "14:00" })); await certo(mudarAutomatica("followup", { dias: 30, hora: "14:00" }));
    await certo(pularEnvio(chaveDoEnvio("avaliacao", LEAD(4), "2027-03-08"), true));
    assert.equal((await rodar("2027-03-10", "09:00")).followupsEnviados, 1, "quem escolheu 9h e 20 dias na ficha continua com os dele");
    const r = await rodar("2027-03-10", "14:00");
    assert.deepEqual([r.avaliacaoEnviadas, r.followupsEnviados], [1, 1]);
    assert.deepEqual((await mandou()).map((x) => x[0]), [TEL(2), TEL(0), TEL(1)]);
    await certo(mudarAutomatica("avaliacao", { ligada: false }));
    await passeou(5, "2027-03-09");
    assert.equal((await rodar("2027-03-11", "14:00")).avaliacaoEnviadas, 0);
});

test("sem conseguir ler o que a equipe desligou, não manda nada", async () => {
    await passeou(0, "2027-03-09");
    await mundo.inserir("crm_settings", { chave: "automaticas", valor: "{quebrado" });
    assert.equal((await rodar("2027-03-10", "09:00")).status, 500);
    assert.deepEqual(await mandou(), []);
    assert.equal((await getAutomaticas()).ok, false, "a tela diz que não leu, em vez de mostrar como ligada");
});

test("a fila mostra quem vai receber, quando, e quem ficou de fora", async () => {
    await passeou(0, "2027-03-10"); await passeou(1, "2027-02-10"); await passeou(2, "2027-03-09", { followup_ativo: false }); await passeou(3, "2026-10-01"); await passeou(4, "2027-02-12", { followup_enviado: true });
    await mundo.inserir("passeios_historico", { telefone: TEL(0), destino: "Zoo do Bosque", data_passeio: "2027-03-10" });
    const r = await em("2027-03-10", "15:00", () => certo(getAutomaticas()));
    assert.deepEqual(r.filas!.avaliacao.itens.map((i) => [i.nome, i.destino, i.dia, i.hora, i.pulada]), [["Colégio Exemplo 0", "Zoo do Bosque", "2027-03-11", "09:00", false]]);
    assert.deepEqual(r.filas!.followup.itens.map((i) => [i.leadId, i.dia]), [[LEAD(1), "2027-03-27"], [LEAD(0), "2027-04-24"]]);
    assert.deepEqual([r.filas!.avaliacao.desligadas, r.filas!.followup.desligadas], [0, 1], "a avaliação da que está desligada já teria passado");
    const chave = r.filas!.avaliacao.itens[0].chave;
    await Promise.all([certo(pularEnvio(chave, true)), certo(pularEnvio(r.filas!.followup.itens[0].chave, true))]);
    const depois = await em("2027-03-10", "15:00", () => certo(getAutomaticas()));
    assert.deepEqual([depois.filas!.avaliacao.itens[0].pulada, depois.filas!.followup.itens[0].pulada], [true, true], "duas pessoas pulando ao mesmo tempo não apagam a escolha uma da outra");
    await certo(pularEnvio(chave, false));
    assert.equal(JSON.parse((await set("automaticas_puladas"))!).length, 1);
    await falha(pularEnvio("qualquer coisa", true), /Nada mudou/);
    await falha(mudarAutomatica("avaliacao", { dias: 40 }), /Nada mudou/);
});

test("a ficha e o Dashboard dizem o mesmo que o cron", async () => {
    await passeou(0, "2027-03-10"); await passeou(1, "2027-03-10", { followup_dias: 20 });
    await certo(mudarAutomatica("followup", { dias: 60, hora: "10:00" })); await certo(pularEnvio(chaveDoEnvio("followup", LEAD(0), "2027-03-10"), true));
    const c = (await getClienteByTelefone(TEL(0)))!, l = await certo(getFollowupsLigados());
    assert.deepEqual([c.followupDias, c.followupHora, c.followupGeral, c.followupGeralDias, c.followupPulado, c.avaliacaoDias], [60, "10:00", true, 60, "2027-03-10", 1]);
    assert.deepEqual(l.lista.map((f) => [f.telefone, f.followupDias, f.followupPulado]).sort(), [[TEL(0), 60, "2027-03-10"], [TEL(1), 20, ""]]);
    await certo(mudarAutomatica("avaliacao", { dias: 3 }));
    const p = await em("2027-03-13", "11:00", () => previaFollowup(TEL(0)));
    assert.equal(p.ok && p.tipo, "avaliacao", "no terceiro dia o envio manual ainda é o pedido de avaliação");
});

test("as fotos sempre levam o link, mesmo com o modelo sem ele", async () => {
    await mundo.inserir("crm_settings", { chave: "pos_passeio_mensagem", valor: "Olá {nome}!\nAvalie aqui: {https://forms.gle/EXEMPLO}" });
    assert.equal((await sendPosPasseio(TEL(0), "https://drive.google.com/abc")).success, true);
    assert.deepEqual(await mandou(), [[TEL(0), "Olá Colégio Exemplo 0!\nAvalie aqui: https://forms.gle/EXEMPLO\n\nAs fotos do passeio estão aqui: https://drive.google.com/abc"]]);
});

test("guarda o texto, recusa campo que não existe, e a IA não escapa da mesma regra", async () => {
    await certo(guardarTexto("avaliacao_mensagem", "Oi, {nome}! {link_google}"));
    assert.equal(await set("avaliacao_mensagem"), "Oi, {nome}! {link_google}");
    await falha(guardarTexto("avaliacao_mensagem", "Oi {nmoe}"), /Não reconheço \{nmoe\}/);
    await falha(guardarTexto("contrato_modelo" as never, "x"), /desconhecida/);
    await mundo.roteiro({ texto: JSON.stringify({ texto: "Oi, {nome}! Conta como foi?" }) }, { texto: JSON.stringify({ texto: "Oi, {escola}!" }) });
    assert.equal((await certo(pedirMensagem("avaliacao_mensagem", "x", "mais curta"))).texto, "Oi, {nome}! Conta como foi?\n\n{link_google}", "a IA esqueceu o link, e ele volta");
    await falha(pedirMensagem("avaliacao_mensagem", "x", "mais curta"), /se atrapalhou/);
    assert.equal(await set("avaliacao_mensagem"), "Oi, {nome}! {link_google}", "pedir não guarda nada");
});

test("perguntas que voltam sempre: só com prova, uma vez por semana, e dispensar vale", async () => {
    const fala = (n: number, quem: string, texto: string, h: number) => mundo.inserir("messages", { telefone: TEL(n), sender_type: quem, content: texto, created_at: new Date(Date.now() - 86_400_000 * 2 + h * 60_000).toISOString() });
    for (const n of [0, 1, 2]) { await fala(n, "cliente", "Oi, pode levar lanche? Meu e-mail é ana@escola.com", n); await fala(n, "equipe", "Pode sim!", n + 1); }
    const achou = { assuntos: [{ titulo: "Pode levar lanche?", atalho: "/Lanche", texto: "Pode levar, sim.", conversas: [1, 2, 3, 3, 77] }, { titulo: "Inventada", atalho: "inventada", texto: "X", conversas: [1, 88, 99] }, { titulo: "Pix", atalho: "pix", texto: "Y", conversas: [1, 2, 3] }] };
    await mundo.roteiro({ texto: JSON.stringify(achou) });
    assert.deepEqual((await certo(getRepetidas())).lista, [{ titulo: "Pode levar lanche?", atalho: "lanche", texto: "Pode levar, sim.", vezes: 3 }]);
    const [pedido] = await mundo.pedidosDaIa();
    assert.ok(!JSON.stringify(pedido.input).includes("ana@escola.com"), "contato de cliente não vai para a IA");
    await certo(getRepetidas());
    assert.equal((await mundo.pedidosDaIa()).length, 1, "abrir de novo não gasta outra leitura");
    await certo(dispensarRepetida("lanche", true));
    assert.deepEqual((await certo(getRepetidas())).lista, []);
    await certo(dispensarRepetida("lanche", false));
    assert.equal((await certo(getRepetidas())).lista.length, 1);
});

test("resposta excluída volta com o mesmo lugar", async () => {
    const antes = await listRespostasRapidas(true);
    await certo(deleteRespostaRapida(antes[1].id));
    await certo(voltarRespostaRapida(antes[1]));
    assert.deepEqual(await listRespostasRapidas(true), antes);
});

// ------------------------------------------------------------------ catálogo
const FICHA = { nome: "Neo — Escolas Públicas", categoria: "tematicos", desenho: "parque", partes: [{ titulo: "Descrição", texto: "Parque no shopping." }, { titulo: "Pacote Incluso", texto: "- Ingresso" }, { titulo: "Valores", texto: "- R$ 90,00 por aluno" }] };
const doc = async (n: number) => (await mundo.tabela("documents")).find((d) => Number(d.id) === n);

test("passeio: cria, muda sem pisar em outra pessoa, apaga e volta igual", async () => {
    const r = await certo(guardarPasseio(null, FICHA)), d = (await doc(r.passeio.id))!;
    assert.equal(d.content, "# Neo — Escolas Públicas\n\n## Descrição\nParque no shopping.\n\n## Pacote Incluso\n- Ingresso\n\n## Valores\n- R$ 90,00 por aluno");
    assert.deepEqual([d.tipo_passeio, d.categoria, d.metadata, d.embedding, r.naBusca], [FICHA.nome, "tematicos", { nome: FICHA.nome, categoria: "tematicos", desenho: "parque" }, [1, 0, 0], true]);
    await falha(guardarPasseio(null, { ...FICHA, nome: "neo — escolas públicas" }), /Já existe/);
    await falha(guardarPasseio(r.passeio.id, FICHA, "o texto que eu vi"), /Outra pessoa mudou/);
    await falha(guardarPasseio(null, { ...FICHA, nome: "Vazio", partes: [] }), /descrição/);
    const { partes } = partesDoTexto(r.passeio.conteudo), m = await certo(guardarPasseio(r.passeio.id, { ...FICHA, partes: partes.map((p) => (p.titulo === "Valores" ? { ...p, texto: "- R$ 95,00 por aluno" } : p)) }, r.passeio.conteudo));
    assert.equal(m.passeio.conteudo, r.passeio.conteudo.replace("90,00", "95,00"));
    await mundo.regras({ quebrar: ["embeddings"] });
    assert.equal((await certo(guardarPasseio(r.passeio.id, FICHA))).naBusca, false, "a tela avisa que a busca da Jade ficou para trás");
    await mundo.regras({ quebrar: [] });
    const antes = await doc(r.passeio.id), { apagado } = await certo(apagarPasseio(r.passeio.id));
    assert.equal(await doc(r.passeio.id), undefined);
    await certo(voltarPasseio(apagado));
    const volta = (await doc(r.passeio.id))!;
    assert.deepEqual(["id", "content", "tipo_passeio", "categoria", "metadata", "embedding"].map((k) => volta[k]), ["id", "content", "tipo_passeio", "categoria", "metadata", "embedding"].map((k) => antes![k]));
    await falha(apagarPasseio(999), /não existe mais/);
});

test("tipos: mudar o nome não solta os passeios, e tipo com passeio não sai", async () => {
    const t = (await certo(guardarTipo("Fazendinhas e sítios", "day_camps_e_fazendinhas"))).tipos;
    assert.deepEqual(t.find((x) => x.slug === "day_camps_e_fazendinhas")?.nome, "Fazendinhas e sítios");
    await falha(tirarTipo("day_camps_e_fazendinhas"), /Ainda há passeios/);
    await falha(guardarTipo("museus", null), /Já existe/);
    await certo(guardarTipo("Aquáticos", null));
    assert.ok((await certo(getPasseios())).tipos.some((x) => x.slug === "aquaticos"));
    assert.ok(!(await certo(tirarTipo("aquaticos"))).tipos.some((x) => x.slug === "aquaticos"));
});

test("a IA lê o folheto e diz o que não estava nele", async () => {
    const leu = { nome: "Sítio do Lago", tipo: "day_camps_e_fazendinhas", desenho: "fazenda", descricao: "Trilha e horta.", partes: [{ titulo: "Cardápio", texto: "- Almoço" }], incluso: ["Ingresso", "- Almoço"], valores: ["Integral: consultar"], so_da_equipe: ["Mínimo de 30 pagantes"] };
    await mundo.roteiro({ texto: JSON.stringify(leu) }, { texto: JSON.stringify({ ...leu, tipo: "inventado", valores: ["Integral: R$ 198,00 por aluno"] }) });
    const pdf = { nome: "folheto.pdf", tipo: "application/pdf", dados: "data:application/pdf;base64,AAAA" }, r = await certo(lerMaterialDoPasseio({ folheto: pdf }));
    assert.deepEqual([r.nome, r.categoria, r.desenho, r.faltam], ["Sítio do Lago", "day_camps_e_fazendinhas", "fazenda", ["o valor"]]);
    assert.deepEqual(r.partes.map((p) => [p.titulo, p.texto]), [["Descrição", "Trilha e horta."], ["Cardápio", "- Almoço"], ["Pacote Incluso", "- Ingresso\n- Almoço"], ["Valores", "- Integral: consultar"], ["Só da equipe", "- Mínimo de 30 pagantes"]]);
    const [p] = await mundo.pedidosDaIa();
    assert.deepEqual((p.input[0].content as { type: string; filename?: string }[]).map((c) => [c.type, c.filename]), [["input_file", "folheto.pdf"], ["input_text", undefined]]);
    const t = await certo(lerMaterialDoPasseio({ texto: "Sítio do Lago, integral R$ 198,00 por aluno, com almoço." }));
    assert.deepEqual([t.categoria, t.faltam], [null, []], "tipo que não existe não entra");
    await falha(lerMaterialDoPasseio({ texto: "curto" }), /uma frase/);
    await falha(lerMaterialDoPasseio({ folheto: { ...pdf, tipo: "application/zip" } }), /PDF ou uma foto/);
    await falha(lerMaterialDoPasseio({ folheto: { ...pdf, dados: `data:application/pdf;base64,${"A".repeat(4_300_000)}` } }), /grande demais/);
    await mundo.roteiro({ recusa: [429, "insufficient_quota"] });
    await falha(lerMaterialDoPasseio({ folheto: pdf }), /saldo da OpenAI acabou/);
});

test("testar a resposta usa só a ficha daquele passeio", async () => {
    await mundo.roteiro({ texto: JSON.stringify({ resposta: "Vou confirmar e já te falo!", sabe: false }) });
    const r = await certo(testarResposta(1, "Tem piscina?"));
    assert.deepEqual([r.resposta, r.sabe], ["Vou confirmar e já te falo!", false]);
    const dados = JSON.parse((await mundo.pedidosDaIa())[0].input[0].content as string) as { passeio: string; ficha: string; pergunta: string };
    assert.deepEqual([dados.passeio, dados.pergunta, dados.ficha.includes("Paranapiacaba")], ["Fazendinha", "Tem piscina?", false]);
    await falha(testarResposta(999, "Tem piscina?"), /não existe mais/);
});

// ------------------------------------------------------------------ contrato
const word = (texto: string) => { const z = new PizZip(); z.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'); z.file("word/document.xml", `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${texto}</w:t></w:r></w:p></w:body></w:document>`); return z.generate({ type: "nodebuffer" }); };
const envio = (texto: string, nome = "Contrato.docx") => { const f = new FormData(); f.set("arquivo", new File([new Uint8Array(word(texto))], nome)); return f; };

test("contrato: a folha sai do modelo em uso, com os dados da escola, e voltar troca a folha", async () => {
    assert.deepEqual(await certo(getModeloDoContrato()).then((r) => [r.folha, r.contratos, r.info.atual]), [null, [], null]);
    await certo(enviarModeloContrato(envio("Escola {escola}, CNPJ {cnpj}, total {valor_total}")));
    const r = await certo(getModeloDoContrato());
    assert.deepEqual(r.folha![0].partes, [{ t: "Escola " }, { campo: "escola" }, { t: ", CNPJ " }, { campo: "cnpj" }, { t: ", total " }, { campo: "valor_total" }]);
    assert.deepEqual([r.contratos[0].escola, r.contratos[0].dados.valor_total.replace(/\s/g, " "), r.contratos[0].dados.cnpj], ["Colégio Exemplo 9", "R$ 9.676,00", ""]);
    await falha(enviarModeloContrato(envio("Oi {escolaa}")), /desconhecido.*\{escolaa\}/);
    await certo(enviarModeloContrato(envio("Modelo novo de {escola}")));
    assert.deepEqual((await certo(getModeloDoContrato())).folha![0].partes[0], { t: "Modelo novo de " });
    await certo(voltarModeloAnterior());
    assert.deepEqual((await certo(getModeloDoContrato())).folha![0].partes[0], { t: "Escola " });
});

test("conexões: cada uma responde por si, e quem falha diz o que fazer", async () => {
    process.env.N8N_ZAPI_WEBHOOK_URL = "http://x";
    const por = async () => Object.fromEntries((await getConexoes()).map((c) => [c.id, c]));
    const a = await por();
    assert.deepEqual(Object.entries(a).map(([k, c]) => [k, c.estado]), [["whatsapp", "bem"], ["emails", "bem"], ["agenda", "bem"], ["drive", "ruim"], ["assistente", "bem"], ["jade", "bem"]]);
    assert.ok(a.whatsapp.ultima && a.drive.resolver!.length);
    agenda.fora = true;
    await mundo.regras({ recusar: ["status", "openai"], quebrar: ["email_replies"] });
    const b = await por();
    assert.deepEqual(Object.values(b).filter((c) => c.estado === "ruim").map((c) => c.id), ["whatsapp", "emails", "agenda", "drive", "assistente"]);
    for (const c of Object.values(b)) if (c.estado === "ruim") assert.ok(c.resolver!.length, c.id);
    assert.deepEqual(await mandou(), [], "conferir não manda nada");
});

test("nada disso responde a quem não entrou", async () => {
    sessao.userId = null;
    for (const f of [getAutomaticas, getRepetidas, getPasseios, getModeloDoContrato, getConexoes, () => guardarTexto("avaliacao_mensagem", "x"), () => mudarAutomatica("avaliacao", { ligada: false }), () => pularEnvio("x", true), () => pedirMensagem("avaliacao_mensagem", "x", "curta"), () => guardarPasseio(null, FICHA), () => apagarPasseio(1), () => guardarTipo("x", null), () => lerMaterialDoPasseio({ texto: "x" }), () => testarResposta(1, "oi?")]) await assert.rejects(f as () => Promise<unknown>);
});
