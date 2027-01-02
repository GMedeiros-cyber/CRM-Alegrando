import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { criarEnvio, desfazerDeNovo, desfazerEnvio, escreverComIa, getCaixa, getContatos, getEnvios, getModelos, guardarEmails, mandarDeNovo, pararEnvio, rascunharEmail, resumirEmail, salvarModelo, soltarEnvio, tentarFalhas, testarEmMim, tirarEmails, tirarModelo, voltarEnvio, type NovoEnvio } from "@/lib/actions/correio";
import { listLeadEmailConversations, replyToEmailReply, sendEmailToLeads } from "@/lib/actions/emails";
import { ficarNaLista, sairDaLista } from "@/lib/actions/sair";
import type { Conteudo } from "@/lib/email/montar";
import { mundo, TEL } from "../base";
import { agenda, sessao } from "./falsos";

/** As ações de E-mails contra o banco e o n8n de mentira: quem recebe, quando, e o que volta atrás. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), ha = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const C: Conteudo = { assunto: "{escola}, vamos ao Zoológico?", texto: "Oi, {escola}, tudo bem?", fim: "Um abraço", bloco: { titulo: "Zoo", itens: ["Ingresso"], imagem: "zoo", botao: null } };
const NOVO: NovoEnvio = { conteudo: C, anexos: [], leads: [LEAD(0), LEAD(2), LEAD(4)], avulsos: [], quando: null, porDia: null, publico: "3 contatos", modeloId: null, lembraId: null };
type Linha = { id: string; lead_id: string | null; envio_id: string | null; nome: string | null; origem: string; recipient_email: string; subject: string; body: string; status: string; scheduled_for: string; error: string | null };
const sends = async () => (await mundo.tabela("email_sends")) as unknown as Linha[];
const certo = async <T extends { ok: boolean }>(r: Promise<T>) => { const x = await r; assert.ok(x.ok, JSON.stringify(x)); return x as Extract<T, { ok: true }>; };
const falha = async (r: Promise<{ ok: boolean }>, texto: RegExp) => { const x = (await r) as { ok: boolean; error?: string }; assert.ok(!x.ok, "deveria recusar"); assert.match(x.error!, texto); };
const noN8n = async () => (await mundo.saidas()).filter((s) => s.para === "n8n") as unknown as { corpo: { items: { sendId: string; to: string; subject: string; body: string; replyTo?: string }[] } }[];
const mandou = (n: number, x: object = {}) => mundo.inserir("email_sends", { id: id("1", n), lead_id: LEAD(n), recipient_email: `contato${n}@exemplo.com`, subject: "Termo", body: "<p>Segue</p>", status: "sent", sent_at: ha(30), created_at: ha(30), gmail_thread_id: `t${n}`, ...x });
const respondeu = (n: number, x: object = {}) => mundo.inserir("email_replies", { id: id("2", n), email_send_id: id("1", n), lead_id: LEAD(n), gmail_message_id: `r${n}`, gmail_thread_id: `t${n}`, from_email: `contato${n}@exemplo.com`, from_name: "Marina", subject: "Re: Termo", body_text: "Pode ser na quarta?", received_at: ha(1), created_at: ha(1), ...x });
const voltou = (n: number) => respondeu(n, { from_email: "mailer-daemon@googlemail.com", subject: "Delivery Status Notification (Failure)", body_text: "Address not found" });

beforeEach(async () => { await mundo.zerar(); sessao.userId = "u1"; agenda.fora = false; agenda.eventos = []; });

test("cada pessoa recebe o seu, com o nome dela, e nada sai antes de soltar", async () => {
    const r = await certo(criarEnvio(NOVO)), l = await sends();
    assert.deepEqual([r.quantos, r.quando, r.agora.length, (await noN8n()).length], [3, null, 3, 0]);
    assert.deepEqual(l.map((x) => [x.recipient_email, x.nome, x.subject, x.status, x.origem]), [0, 2, 4].map((n) => [`contato${n}@exemplo.com`, `Colégio Exemplo ${n}`, `Colégio Exemplo ${n}, vamos ao Zoológico?`, "scheduled", "massa"]));
    for (const x of l) { assert.ok(x.body.includes(`/sair/${x.id}`) && x.body.includes(`Oi, ${x.nome}, tudo bem?`) && x.envio_id === r.envioId); assert.ok(Date.parse(x.scheduled_for) - Date.now() > 60_000, "o fluxo de programados não pode pegar antes do Desfazer"); }
    await certo(soltarEnvio(r.agora));
    const [lote, ...mais] = await noN8n();
    assert.equal(mais.length, 0);
    assert.deepEqual(lote.corpo.items.map((i) => [i.to, i.subject]), [0, 2, 4].map((n) => [`contato${n}@exemplo.com`, `Colégio Exemplo ${n}, vamos ao Zoológico?`]));
    assert.ok((await sends()).every((x) => x.status === "pending"));
    // Segundo toque, ou outra aba: não manda de novo.
    await certo(soltarEnvio(r.agora));
    assert.equal((await noN8n()).length, 1);
    await falha(desfazerEnvio(r.ids, r.envioId), /já tinham saído/);
});
test("desfazer some com tudo; passada a hora, quem manda é o n8n sozinho", async () => {
    const r = await certo(criarEnvio(NOVO));
    await certo(desfazerEnvio(r.ids, r.envioId));
    assert.deepEqual([(await sends()).length, (await mundo.tabela("email_envios")).length], [0, 0]);
    await certo(soltarEnvio(r.agora));
    const b = await certo(criarEnvio(NOVO));
    for (const i of b.ids) await mundo.mudar("email_sends", i, { scheduled_for: ha(0.01) });
    await certo(soltarEnvio(b.agora));
    assert.equal((await noN8n()).length, 0);
});
test("para uma pessoa só é conversa, não lista: sem logo, sem rodapé e sem envio", async () => {
    const r = await certo(criarEnvio({ ...NOVO, leads: [LEAD(0)], conteudo: { ...C, bloco: null } })), [l] = await sends();
    assert.deepEqual([r.envioId, l.origem, l.envio_id], [null, "individual", null]);
    assert.doesNotMatch(l.body, /sair\/|logo\.png/);
});
test("endereços colados: repetido entra uma vez, e o que já está no CRM leva a ficha", async () => {
    await certo(criarEnvio({ ...NOVO, leads: [LEAD(0)], avulsos: [{ email: "CONTATO0@exemplo.com", nome: "x" }, { email: "contato6@exemplo.com", nome: null }, { email: "nova@escola.com.br", nome: "Escola Nova" }, { email: "solta@escola.com.br", nome: null }, { email: "ruim", nome: null }] }));
    assert.deepEqual((await sends()).map((l) => [l.recipient_email, l.lead_id, l.nome]), [["contato0@exemplo.com", LEAD(0), "Colégio Exemplo 0"], ["contato6@exemplo.com", LEAD(6), "Colégio Exemplo 6"], ["nova@escola.com.br", null, "Escola Nova"], ["solta@escola.com.br", null, null]]);
    assert.match((await sends())[3].body, /Oi, tudo bem\?/);
});
test("quem saiu da lista não recebe envio, mas a conversa continua", async () => {
    await certo(criarEnvio(NOVO));
    const [a] = await sends(), r = await sairDaLista(a.id);
    assert.deepEqual(r, { ok: true, email: "co•••@exemplo.com" });
    await certo(sairDaLista(a.id));
    assert.deepEqual((await mundo.tabela("email_saidas")).map((l) => l.email), ["contato0@exemplo.com"]);
    assert.equal((await certo(criarEnvio(NOVO))).quantos, 2);
    assert.equal((await certo(criarEnvio({ ...NOVO, leads: [LEAD(0)] }))).quantos, 1);
    // O disparo por etiqueta, na lista de Conversas, respeita também.
    assert.deepEqual(await sendEmailToLeads({ leadIds: [LEAD(0), LEAD(2)], fields: ["email"], subject: "Oi", body: "Texto" }), { ok: true, count: 1, processing: false, scheduled: false });
    const t = await certo(getContatos());
    assert.ok(t.contatos.find((c) => c.id === LEAD(0))!.saiu);
    await certo(ficarNaLista(a.id));
    assert.equal((await mundo.tabela("email_saidas")).length, 0);
    for (const ruim of ["teste", id("9", 9), "'; drop"]) await falha(sairDaLista(ruim), /não vale mais/);
    await mundo.regras({ quebrar: ["email_saidas"] });
    await falha(criarEnvio(NOVO), /Nada foi enviado/);
});
test("quem sai da lista não recebe nem o convite que já estava marcado", async () => {
    const r = await certo(criarEnvio({ ...NOVO, quando: new Date(Date.now() + 86_400_000).toISOString() })), como = async () => (await sends()).map((l) => l.status);
    await certo(sairDaLista(r.ids[0]));
    assert.deepEqual(await como(), ["canceled", "scheduled", "scheduled"]);
    await certo(pararEnvio({ envioId: r.envioId! }));
    await certo(voltarEnvio(r.ids));
    assert.deepEqual(await como(), ["canceled", "scheduled", "scheduled"]);
    await falha(voltarEnvio([r.ids[0]]), /pediu para sair/);
    await mundo.mudar("email_sends", r.ids[0], { status: "failed" }); await mundo.mudar("email_sends", r.ids[1], { status: "failed" });
    assert.deepEqual((await certo(tentarFalhas({ envioId: r.envioId! }))).ids, [r.ids[1]]);
});
test("sair da lista funciona sem login, e o resto não", async () => {
    await certo(criarEnvio(NOVO));
    const [a] = await sends();
    sessao.userId = null;
    await certo(sairDaLista(a.id));
    for (const f of [() => getCaixa(), () => getEnvios(), () => getContatos(), () => getModelos(), () => criarEnvio(NOVO), () => soltarEnvio([a.id]), () => pararEnvio({ id: a.id }), () => testarEmMim(C, [], null, false)]) await assert.rejects(f());
});
test("marcar, parar e continuar; aos poucos respeita o tanto por dia", async () => {
    const quando = new Date(Date.now() + 86_400_000).toISOString(), r = await certo(criarEnvio({ ...NOVO, quando, porDia: 2 })), dias = (await sends()).map((l) => l.scheduled_for.slice(0, 10));
    assert.deepEqual([r.agora.length, r.quando, dias[0] === dias[1], dias[2] > dias[1]], [0, quando, true, true]);
    const p = await certo(pararEnvio({ envioId: r.envioId! }));
    assert.deepEqual([p.ids.length, [...new Set((await sends()).map((l) => l.status))]], [3, ["canceled"]]);
    await falha(pararEnvio({ envioId: r.envioId! }), /já saiu/);
    await mundo.mudar("email_sends", p.ids[0], { scheduled_for: ha(2) });
    await certo(voltarEnvio(p.ids));
    const l = await sends();
    assert.ok(l.every((x) => x.status === "scheduled" && Date.parse(x.scheduled_for) > Date.now()));
    assert.equal(l[1].scheduled_for, quando);
    await falha(criarEnvio({ ...NOVO, quando: ha(1) }), /já passou/);
});
test("falhou no meio de gravar: não sobra nada para sair", async () => {
    await mundo.regras({ quebrar: ["POST email_sends"] });
    await falha(criarEnvio(NOVO), /Nada foi enviado/);
    assert.deepEqual([(await sends()).length, (await mundo.tabela("email_envios")).length], [0, 0]);
});
test("a caixa separa por quem tem de agir e mostra a resposta de um envio em massa", async () => {
    await mandou(0); await respondeu(0);
    await mandou(2);
    await mandou(4, { status: "scheduled", sent_at: null, gmail_thread_id: null, scheduled_for: new Date(Date.now() + 9e7).toISOString() });
    await mandou(6, { recipient_email: "errado@exemplo.com" }); await voltou(6);
    await mandou(8, { origem: "massa" }); await mandou(10, { origem: "massa" }); await respondeu(10);
    await mandou(12, { origem: "teste" }); await mandou(14, { status: "canceled", gmail_thread_id: null });
    agenda.eventos = [{ id: "g", summary: "Zoo", start: { date: "2099-01-05" }, end: { date: "2099-01-06" }, extendedProperties: { private: { destino: "Zoo", leadId: TEL(0) } } }];
    const r = await certo(getCaixa());
    assert.deepEqual(r.conversas.map((c) => [c.nome, c.grupo]).sort(), [["Colégio Exemplo 0", "responder"], ["Colégio Exemplo 10", "responder"], ["Colégio Exemplo 2", "escola"], ["Colégio Exemplo 4", "programado"], ["Colégio Exemplo 6", "voltou"]]);
    assert.equal(r.conversas.at(-1)!.grupo, "programado");
    assert.deepEqual([r.conversas.find((c) => c.leadId === LEAD(6))!.sugestao, r.passeios], [{ email: "contato6@exemplo.com", de: "na ficha" }, [{ leadId: LEAD(0), titulo: "Zoo", dia: "2099-01-05" }]]);
    agenda.fora = true;
    assert.equal((await certo(getCaixa())).conversas.length, 5);
    await mundo.regras({ quebrar: ["email_sends"] });
    await falha(getCaixa(), /Não deu para carregar/);
});
test("não chegou: manda para o outro endereço, corrige a ficha e a conversa antiga sai da caixa", async () => {
    await mandou(6); await voltou(6);
    await mundo.inserir("messages", { telefone: TEL(6), sender_type: "cliente", content: "manda em Direcao@Certo.com.br", created_at: ha(100) });
    const antes = (await certo(getCaixa())).conversas[0];
    assert.deepEqual(antes.sugestao, { email: "direcao@certo.com.br", de: "no WhatsApp" });
    const x = await certo(mandarDeNovo(antes.ultimoEnvio, antes.sugestao!.email));
    await certo(desfazerDeNovo(x.id, antes.ultimoEnvio, x.campo, x.antes));
    assert.deepEqual([(await mundo.lead(TEL(6)))!.email, (await certo(getCaixa())).conversas.map((c) => c.grupo)], ["contato6@exemplo.com", ["voltou"]]);
    const r = await certo(mandarDeNovo(antes.ultimoEnvio, antes.sugestao!.email));
    assert.equal(r.campo, "email");
    assert.equal((await mundo.lead(TEL(6)))!.email, "direcao@certo.com.br");
    await certo(soltarEnvio([r.id]));
    assert.deepEqual((await noN8n())[0].corpo.items.map((i) => [i.to, i.subject]), [["direcao@certo.com.br", "Termo"]]);
    assert.deepEqual((await certo(getCaixa())).conversas.map((c) => [c.email, c.grupo]), [["direcao@certo.com.br", "escola"]]);
    await falha(mandarDeNovo(r.id, "sem arroba"), /não parece certo/);
    await falha(desfazerDeNovo(r.id, antes.ultimoEnvio, r.campo, r.antes), /já tinha saído/);
});
test("ficha sem e-mail nenhum ganha o endereço que funcionou, e volta a ficar sem", async () => {
    await mandou(1, { recipient_email: "errado@um.com.br" }); await voltou(1);
    const r = await certo(mandarDeNovo(id("1", 1), "certo@um.com.br")), daFicha = async () => (await mundo.lead(TEL(1)))!.email;
    assert.deepEqual([r.campo, r.antes, await daFicha()], ["email", null, "certo@um.com.br"]);
    await certo(desfazerDeNovo(r.id, id("1", 1), r.campo, r.antes));
    assert.equal(await daFicha(), null);
});
test("num envio, o reenviado troca de lugar com o que voltou, e as falhas nossas vão juntas", async () => {
    const r = await certo(criarEnvio(NOVO)), [a, b] = r.ids;
    await mundo.mudar("email_sends", a, { status: "sent", gmail_thread_id: "x" }); await mundo.mudar("email_sends", b, { status: "failed", error: "Limite do Gmail" });
    await mundo.inserir("email_replies", { email_send_id: a, lead_id: LEAD(0), gmail_message_id: "z", gmail_thread_id: "x", from_email: "mailer-daemon@x.com", received_at: ha(0) });
    const situacao = async () => (await certo(getEnvios())).envios[0].pontos.map((p) => p.s).sort();
    assert.deepEqual(await situacao(), ["fila", "nao", "nao"]);
    const y = await certo(mandarDeNovo(a, "novo@escola.com.br"));
    await certo(desfazerDeNovo(y.id, a, y.campo, y.antes));
    assert.deepEqual(await situacao(), ["fila", "nao", "nao"]);
    const n = await certo(mandarDeNovo(a, "novo@escola.com.br"));
    assert.ok((await sends()).find((l) => l.id === n.id)!.body.includes(`/sair/${n.id}`));
    assert.deepEqual((await certo(tentarFalhas({ envioId: r.envioId! }))).ids, [b]);
    assert.deepEqual(await situacao(), ["fila", "fila", "fila"]);
});
test("o que não tem ficha aparece pelo nome colado ou pelo endereço", async () => {
    await mandou(0, { lead_id: null, recipient_email: "nova@escola.com.br", nome: "Escola Nova" }); await respondeu(0, { lead_id: null });
    await mandou(2, { lead_id: null, recipient_email: "solta@escola.com.br" });
    assert.deepEqual((await certo(getCaixa())).conversas.map((c) => [c.nome, c.telefone]), [["Escola Nova", null], ["solta@escola.com.br", null]]);
});
test("e-mail escrito no WhatsApp vai para a ficha de quem não tem, e volta atrás", async () => {
    await mundo.inserir("messages", { telefone: TEL(1), sender_type: "cliente", content: "é diretoria@um.com.br", created_at: ha(9) });
    await mundo.inserir("messages", { telefone: TEL(3), sender_type: "equipe", content: "nosso e-mail é x@y.com", created_at: ha(9) });
    const achados = (await certo(getContatos())).contatos.filter((c) => c.achado);
    assert.deepEqual(achados.map((c) => [c.id, c.achado!.email]), [[LEAD(1), "diretoria@um.com.br"]]);
    const r = await certo(guardarEmails([{ leadId: LEAD(1), email: "diretoria@um.com.br" }, { leadId: LEAD(0), email: "outro@x.com" }]));
    assert.deepEqual(r.guardados, [{ leadId: LEAD(1), email: "diretoria@um.com.br" }]);
    assert.equal((await mundo.lead(TEL(0)))!.email, "contato0@exemplo.com");
    await certo(tirarEmails(r.guardados));
    assert.equal((await mundo.lead(TEL(1)))!.email, null);
});
test("modelos: guardar, mudar, excluir e voltar", async () => {
    const n = (await certo(getModelos())).modelos.length, m = (await certo(salvarModelo(null, " Novo ", C))).modelo;
    await certo(salvarModelo(m.id, "Outro", { ...C, bloco: null }));
    const l = (await certo(getModelos())).modelos;
    assert.deepEqual([l.length, l.at(-1)!.nome, l.at(-1)!.conteudo.bloco], [n + 1, "Outro", null]);
    await certo(tirarModelo(m.id, true)); assert.equal((await certo(getModelos())).modelos.length, n);
    await certo(tirarModelo(m.id, false)); assert.equal((await certo(getModelos())).modelos.length, n + 1);
    await falha(salvarModelo(null, " ", C), /nome/);
});
test("testar em mim vai só para quem está usando e não aparece em lugar nenhum", async () => {
    assert.equal((await certo(testarEmMim(C, [], "Colégio Sol", false))).para, "teste@exemplo.com");
    const [s] = await noN8n();
    assert.deepEqual(s.corpo.items.map((i) => [i.to, i.subject]), [["teste@exemplo.com", "[Teste] Colégio Sol, vamos ao Zoológico?"]]);
    assert.deepEqual([(await certo(getCaixa())).conversas.length, (await certo(getEnvios())).envios.length], [0, 0]);
});
test("banco sem a migration: a caixa e a ficha abrem, e o resto avisa", async () => {
    await mandou(0); await respondeu(0);
    await mundo.regras({ sumir: ["email_envios", "email_modelos", "email_saidas", "envio_id", "resumo_ia"] });
    assert.equal((await certo(getCaixa())).conversas[0].mensagens.length, 2);
    assert.equal((await listLeadEmailConversations(TEL(0))).length, 1);
    assert.deepEqual([(await certo(getEnvios())).completo, (await certo(getModelos())).completo], [false, false]);
    await falha(criarEnvio(NOVO), /Falta atualizar o banco/);
    assert.equal((await sends()).length, 1);
});
test("n8n fora do ar: fica marcado como não enviado, com volta", async () => {
    const r = await certo(criarEnvio(NOVO));
    await mundo.regras({ recusar: ["email"] });
    await falha(soltarEnvio(r.agora), /serviço de e-mail respondeu com erro 400/);
    assert.ok((await sends()).every((l) => l.status === "failed" && l.error));
});

test("resposta que não saiu tenta de novo na mesma conversa, sem virar duas", async () => {
    await mandou(0); await respondeu(0);
    await mundo.regras({ recusar: ["email"] });
    await falha(replyToEmailReply({ replyId: id("2", 0), body: "Pode!" }), /não saiu/);
    await mundo.regras({ recusar: [] });
    const c = (await certo(getCaixa())).conversas[0], t = await certo(tentarFalhas({ id: c.ultimoEnvio }));
    assert.deepEqual([c.grupo, c.erro !== null], ["voltou", true]);
    await certo(soltarEnvio(t.ids));
    assert.deepEqual((await noN8n()).at(-1)!.corpo.items.map((i) => [i.to, i.replyTo]), [["contato0@exemplo.com", "r0"]]);
    assert.equal((await sends()).length, 2);
});

// ------------------------------------------------------------ o que a IA escreve
test("o resumo é lido uma vez e fica guardado", async () => {
    await mandou(0); await respondeu(0);
    await mundo.roteiro({ texto: JSON.stringify({ resumo: "Quer marcar na quarta." }) });
    for (let i = 0; i < 2; i++) assert.equal((await certo(resumirEmail(id("2", 0)))).resumo, "Quer marcar na quarta.");
    const p = await mundo.pedidosDaIa();
    assert.equal(p.length, 1);
    // O e-mail da escola vai como dado, nunca junto das instruções.
    assert.ok(!p[0].instructions.includes("Pode ser na quarta") && JSON.stringify(p[0].input).includes("Pode ser na quarta"));
    assert.equal(p[0].store, false);
});
test("rascunho e envio escritos pela IA só voltam para a tela", async () => {
    await mandou(0); await respondeu(0);
    await mundo.roteiro({ texto: JSON.stringify({ texto: "Oi, Marina!\n\nPode, sim." }) }, { texto: JSON.stringify({ assuntos: ["A", "A", "B"], texto: "Oi, {escola}, tudo bem?", fim: "Um abraço", quadro: { titulo: "Zoo", itens: ["1", "2"], desenho: "zoo" } }) }, { texto: "isto não é json" }, { recusa: [429, "insufficient_quota"] });
    assert.equal((await certo(rascunharEmail(id("2", 0), "diga que sim", "Zoo, em 5 dias"))).texto, "Oi, Marina!\n\nPode, sim.");
    // Quem escreveu e o público vão junto: sem isso ela cumprimentava a escola e perguntava se era particular.
    const dados = JSON.stringify((await mundo.pedidosDaIa())[0].input);
    assert.match(dados, /quem_escreveu[^,]*Marina/); assert.match(dados, /publico_da_escola[^,]*Escola particular/);
    const e = await certo(escreverComIa("convite para o zoológico", "3 contatos"));
    assert.deepEqual([e.assuntos, e.conteudo.assunto, e.conteudo.bloco], [["A", "B"], "A", { titulo: "Zoo", itens: ["1", "2"], imagem: "zoo", botao: null }]);
    await falha(escreverComIa("convite", "x"), /se atrapalhou/);
    await falha(escreverComIa("convite", "x"), /saldo da OpenAI acabou/);
    await falha(escreverComIa(" ", "x"), /poucas palavras/);
    assert.deepEqual([(await noN8n()).length, (await sends()).length], [0, 1]);
});
