import assert from "node:assert/strict";
import fs from "node:fs";
import { beforeEach, test } from "node:test";
import { LEITURAS_DE_EMAILS } from "@/lib/ia/emails-ler";
import { MUDANCAS_DE_EMAILS } from "@/lib/ia/emails-mudar";
import type { Rascunho } from "@/lib/ia/kanban-ler";
import { mundo, TEL } from "../base";
import { ciclo, decide, ler, pedir, recusa, usadas } from "./ajuda";
import { agenda, sessao } from "./falsos";

/** O assistente em E-mails: lê, deixa pronto e só manda com o clique. */
const id = (g: string, n: number) => `${g}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LEAD = (n: number) => id("c", n + 1), ENVIO = id("3", 1), ha = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const mandou = (n: number, x: object = {}) => mundo.inserir("email_sends", { id: id("1", n), lead_id: LEAD(n), recipient_email: `contato${n}@exemplo.com`, subject: "Termo", body: "<p>Segue</p>", status: "sent", sent_at: ha(30), created_at: ha(30), gmail_thread_id: `t${n}`, ...x });
const respondeu = (n: number, x: object = {}) => mundo.inserir("email_replies", { id: id("2", n), email_send_id: id("1", n), lead_id: LEAD(n), gmail_message_id: `r${n}`, gmail_thread_id: `t${n}`, from_email: `contato${n}@exemplo.com`, from_name: "Marina", subject: "Re: Termo", body_text: "Pode ser na quarta?", received_at: ha(1), created_at: ha(1), ...x });
async function comEnvio(...situacoes: ("sent" | "scheduled")[]) {
    await mundo.inserir("email_envios", { id: ENVIO, titulo: "Zoológico", publico: "4 contatos", assunto: "Zoológico", texto: "Oi", bloco: { titulo: "Zoo", itens: [], imagem: "zoo", botao: null }, created_at: ha(30) });
    for (const [i, status] of situacoes.entries()) await mandou(i * 2, { origem: "massa", envio_id: ENVIO, nome: `Colégio Exemplo ${i * 2}`, status, ...(status === "scheduled" && { scheduled_for: new Date(Date.now() + 9e7).toISOString() }) });
}
const noN8n = async () => (await mundo.saidas()).filter((s) => s.para === "n8n") as unknown as { corpo: { items: { to: string; body: string; replyTo?: string }[] } }[];
beforeEach(async () => { await mundo.zerar(); sessao.userId = "u1"; agenda.fora = false; agenda.eventos = []; });

test("lê a caixa por grupo, e a conversa inteira só quando pede uma", async () => {
    await mandou(0); await respondeu(0); await mandou(2); await mandou(4); await respondeu(4, { from_email: "mailer-daemon@x.com", subject: "falha" });
    type R = { total: number; conversas: { escola: string; conversa_id: string; resposta_id?: string; outro_endereco?: string | null; mensagens?: { texto: string }[]; ultima?: string }[] };
    const todas = await ler<R>("ver_emails"), r = await ler<R>("ver_emails", { grupo: "responder" });
    assert.deepEqual([todas.total, r.conversas.map((c) => [c.escola, c.resposta_id, c.ultima])], [3, [["Colégio Exemplo 0", id("2", 0), "Pode ser na quarta?"]]]);
    assert.deepEqual((await ler<R>("ver_emails", { conversa_id: r.conversas[0].conversa_id })).conversas[0].mensagens!.map((m) => m.texto), ["Segue", "Pode ser na quarta?"]);
    assert.equal((await ler<R>("ver_emails", { grupo: "voltou" })).total, 1);
    await recusa("ver_emails", { conversa_id: id("9", 9) }, /não está mais na caixa/);
    await mundo.regras({ quebrar: ["email_sends"] });
    await recusa("ver_emails", {}, /Não deu para ler/);
});
test("responder só sai com o clique, com o texto inteiro à vista, e não tem volta", async () => {
    await mandou(0); await respondeu(0);
    const a = await pedir("responder_email", { resposta_id: id("2", 0), texto: "Oi, Marina!\n\nQuarta está ótimo." });
    assert.match(a.resumo, /"Termo".*Quarta está ótimo\./s);
    assert.deepEqual([a.alvo, a.cuidado, a.temVolta, (await noN8n()).length], ["Colégio Exemplo 0", true, false, 0]);
    await decide(a);
    const [s] = await noN8n();
    assert.deepEqual([s.corpo.items[0].to, s.corpo.items[0].replyTo], ["contato0@exemplo.com", "r0"]);
    // Chegou outra mensagem depois do pedido: a resposta pode não servir mais.
    await mandou(2); await respondeu(2);
    const b = await pedir("responder_email", { resposta_id: id("2", 2), texto: "Oi!" });
    await respondeu(2, { id: id("2", 90), gmail_message_id: "nova", body_text: "Esquece, mudou", received_at: ha(0) });
    const { confirmar } = await import("@/lib/ia/executar"), r = await confirmar([b.id]);
    assert.ok(Array.isArray(r) && !r[0].ok);
    assert.equal((await noN8n()).length, 1);
    await recusa("responder_email", { resposta_id: id("9", 9), texto: "oi" }, /não está mais na caixa/);
});
test("lê os envios, para o que falta sair e volta atrás", async () => {
    await comEnvio("sent", "sent", "scheduled", "scheduled"); await respondeu(2);
    type R = { envios: { envio_id: string; responderam: number; receberam_sem_responder: number; ainda_vao_sair: number; quem_nao_respondeu?: { nome: string }[] }[] };
    const r = await ler<R>("ver_envios"), d = await ler<R>("ver_envios", { envio_id: ENVIO });
    assert.deepEqual([r.envios[0].responderam, r.envios[0].receberam_sem_responder, r.envios[0].ainda_vao_sair, d.envios[0].quem_nao_respondeu!.map((p) => p.nome)], [1, 1, 2, ["Colégio Exemplo 0"]]);
    await ciclo("parar_envio", { envio_id: ENVIO }, /2 e-mails ainda iam sair/, async () => (await mundo.tabela("email_sends")).map((l) => l.status), (s: string[]) => assert.deepEqual(s, ["sent", "sent", "canceled", "canceled"]));
    await recusa("parar_envio", { envio_id: id("9", 9) }, /não existe mais/);
});
test("prepara um envio com a conta certa de quem recebe, e não manda nada", async () => {
    const base = { assuntos: ["Vamos ao Zoológico?", "Outra"], texto: "Oi, {escola}, tudo bem?", fim: "Um abraço,\nEquipe Alegrando", quadro: { titulo: "Zoológico", itens: ["Ingresso"], desenho: "zoo" } };
    type R = Rascunho & { vao_receber: number };
    const c = await ler<{ com_email: number; por_publico: { publico: string; com_email: number }[] }>("ver_quem_tem_email"), r = await ler<R>("preparar_envio", { ...base, publicos: ["particular"] });
    assert.equal(r.vao_receber, c.por_publico.find((p) => p.publico === "particular")!.com_email);
    assert.deepEqual([r.rascunho.envio!.conteudo.bloco!.imagem, r.rascunho.envio!.assuntos.length, r.rascunho.nome], ["zoo", 2, `${r.vao_receber} contatos`]);
    await recusa("preparar_envio", base, /para quem vai/);
    await recusa("preparar_envio", { ...base, lead_ids: [LEAD(1)] }, /tem e-mail/);
    await comEnvio("sent", "sent"); await respondeu(0);
    const l = await ler<R>("preparar_envio", { ...base, quadro: null, lembrar_envio_id: ENVIO });
    assert.deepEqual([l.vao_receber, l.rascunho.envio!.para.lembra, l.rascunho.envio!.conteudo.bloco?.titulo], [1, ENVIO, "Zoo"]);
    assert.deepEqual([(await noN8n()).length, (await mundo.tabela("email_sends")).length], [0, 2]);
});
test("guarda na ficha só o endereço que o contato escreveu", async () => {
    await mundo.inserir("messages", { telefone: TEL(1), sender_type: "cliente", content: "é diretoria@um.com.br", created_at: ha(9) });
    const c = await ler<{ achados: { lead_id: string; email: string }[] }>("ver_quem_tem_email");
    assert.deepEqual(c.achados.map((a) => [a.lead_id, a.email]), [[LEAD(1), "diretoria@um.com.br"]]);
    await recusa("guardar_emails", { itens: [{ lead_id: LEAD(1), email: "inventado@um.com.br" }] }, /não é o que o contato escreveu/);
    await recusa("guardar_emails", { itens: [{ lead_id: LEAD(0), email: "contato0@exemplo.com" }] }, /já tem e-mail/);
    await ciclo("guardar_emails", { itens: c.achados }, /diretoria@um\.com\.br/, async () => (await mundo.lead(TEL(1)))!.email, (e: string) => assert.equal(e, "diretoria@um.com.br"));
});
test("toda função de E-mails tem teste e está no mapa", () => {
    const nomes = [...LEITURAS_DE_EMAILS, ...MUDANCAS_DE_EMAILS].map((f) => f.nome), mapa = fs.readFileSync("docs/ia-kanban.md", "utf8");
    assert.deepEqual([nomes.filter((n) => !usadas.has(n)), nomes.filter((n) => !mapa.includes(`\`${n}\``))], [[], []]);
});
