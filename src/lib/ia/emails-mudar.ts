import { z } from "zod";
import * as acoes from "@/lib/actions/correio";
import { replyToEmailReply } from "@/lib/actions/emails";
import { contar } from "@/lib/email/correio";
import { lerCaixa, lerEnvios } from "./emails-ler";
import { feito, leadId, mudanca, recusar, uuid, type Json } from "./tipos";

/** O que o assistente muda em E-mails. Mandar é sempre um por vez, com o texto inteiro à vista. */
const VOLTA = "Não deu para desfazer.";
async function acharEnvio(id: string) { return (await lerEnvios()).envios.find((e) => e.id === id) ?? recusar("Este envio não existe mais."); }

export const MUDANCAS_DE_EMAILS = [
    mudanca({
        nome: "responder_email",
        descricao: "Responde a uma escola por e-mail, na mesma conversa. Leia a conversa inteira antes, com ver_emails. A pessoa vê o texto todo e confirma. Depois de enviado não tem volta.",
        cuidado: true,
        esquema: z.object({ resposta_id: uuid.describe("como veio de ver_emails"), texto: z.string().trim().min(2).max(6000).describe("o e-mail inteiro, com saudação e assinatura, sem assunto") }),
        ver: async (a) => { const c = (await lerCaixa()).find((x) => x.respostaId === a.resposta_id) ?? recusar("Esta conversa não está mais na caixa."); return { alvo: c.nome, estado: { assunto: c.assunto, email: c.email, mensagens: c.mensagens.length } }; },
        propor: (a, v) => ({ resumo: `Responder por e-mail "${v.estado.assunto}":\n\n${a.texto}` }),
        fazer: async (a) => { const r = await replyToEmailReply({ replyId: a.resposta_id, body: a.texto }); if (!r.ok) recusar(r.error); },
    }),
    mudanca({
        nome: "parar_envio",
        descricao: "Para um envio em massa que ainda não terminou de sair. O que já foi não volta.",
        esquema: z.object({ envio_id: uuid.describe("como veio de ver_envios") }),
        ver: async (a) => { const e = await acharEnvio(a.envio_id); return { alvo: e.titulo, estado: { fila: contar(e.pontos, "fila"), parados: contar(e.pontos, "parado") } }; },
        propor: (_a, v) => (v.estado.fila ? { resumo: `Não enviar mais: ${v.estado.fila} ${v.estado.fila === 1 ? "e-mail ainda ia sair" : "e-mails ainda iam sair"}` } : recusar("Este envio já saiu inteiro.")),
        fazer: async (a) => { const r = await acoes.pararEnvio({ envioId: a.envio_id }); return r.ok ? r.ids : recusar(r.error); },
        desfazer: async (_a, _antes, ids) => feito(await acoes.voltarEnvio(ids as string[]), VOLTA),
    }),
    mudanca({
        nome: "guardar_emails",
        descricao: "Guarda na ficha o e-mail que o contato escreveu no WhatsApp. Só para quem está sem e-mail. Use os endereços de ver_quem_tem_email, sem mudar nada neles.",
        esquema: z.object({ itens: z.array(z.object({ lead_id: leadId, email: z.string().email().max(254) })).min(1).max(100) }),
        ver: async (a) => {
            const r = await acoes.getContatos();
            if (!r.ok) return recusar("Não deu para ler os contatos agora.");
            const ids = new Set(a.itens.map((i) => i.lead_id)), l = r.contatos.filter((c) => ids.has(c.id));
            return { alvo: l.length === 1 ? l[0].nome : `${l.length} contatos`, estado: l.map((c) => ({ id: c.id, nome: c.nome, email: c.email, achado: c.achado?.email ?? null })) as Json };
        },
        propor: (a, v) => {
            const fichas = v.estado as { id: string; nome: string; email: string | null; achado: string | null }[], de = (id: string) => fichas.find((f) => f.id === id);
            // O modelo copia o endereço: conferir evita que um errado entre na ficha.
            if (a.itens.some((i) => de(i.lead_id)?.achado !== i.email.toLowerCase())) return recusar("Um destes endereços não é o que o contato escreveu, ou a ficha já tem e-mail. Leia de novo com ver_quem_tem_email.");
            return { resumo: `Guardar o e-mail na ficha:\n\n${a.itens.map((i) => `${de(i.lead_id)!.nome}: ${i.email.toLowerCase()}`).join("\n")}` };
        },
        fazer: async (a) => { const r = await acoes.guardarEmails(a.itens.map((i) => ({ leadId: i.lead_id, email: i.email }))); return r.ok ? r.guardados : recusar(r.error); },
        desfazer: async (_a, _antes, guardados) => feito(await acoes.tirarEmails(guardados as { leadId: string; email: string }[]), VOLTA),
    }),
];
