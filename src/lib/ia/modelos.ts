import { z } from "zod";
import { mudarAutomatica, getAutomaticas, guardarTexto, pularEnvio } from "@/lib/actions/automaticas";
import { getConexoes } from "@/lib/actions/conexoes";
import { apagarPasseio, getPasseios, guardarPasseio, voltarPasseio, type PasseioApagado } from "@/lib/actions/passeios";
import { createRespostaRapida, deleteRespostaRapida, updateRespostaRapida, voltarRespostaRapida } from "@/lib/actions/respostas-rapidas";
import { desconhecidos, HORAS_DO_ENVIO, LIMITE_DE_DIAS, problemaDaMensagem, type TipoAutomatico } from "@/lib/automaticas";
import { NOME_DA_CONEXAO } from "@/lib/conexoes";
import type { ChaveMensagem } from "@/lib/mensagem-placeholders";
import { catalogoDaMensagem } from "@/lib/mensagem-placeholders";
import { lerPasseio, partesDoTexto, type Parte } from "@/lib/passeio";
import { semAcento } from "@/lib/quadro";
import type { RespostaRapida } from "@/lib/respostas-rapidas";
import { conferirDeNovo } from "./conhecimento";
import { banco, feito, leitura, lido, mudanca, recusar, uuid, type Json } from "./tipos";

/** O que o assistente lê e muda em Modelos e em Configurações. Cada função usa a mesma action do botão da tela. */

const MENSAGENS = { avaliacao: ["avaliacao_mensagem", "Avaliação no Google"], fotos: ["pos_passeio_mensagem", "Fotos do passeio"], voltar_a_falar: ["followup_mensagem", "Voltar a falar"], aniversario: ["aniversario_mensagem", "Aniversário"] } as const satisfies Record<string, readonly [ChaveMensagem, string]>;
type Mensagem = keyof typeof MENSAGENS;
const qualMensagem = z.enum(Object.keys(MENSAGENS) as [Mensagem, ...Mensagem[]]), TIPO: Partial<Record<Mensagem, TipoAutomatico>> = { avaliacao: "avaliacao", voltar_a_falar: "followup" };
const QUANDO: Partial<Record<Mensagem, string>> = { fotos: "quando alguém cola o link do álbum na ficha", aniversario: "não sai: o envio no dia do aniversário ainda não existe" };
async function automaticas() { const r = await getAutomaticas(); return r.ok ? r : recusar("Não deu para ler as mensagens automáticas agora."); }
const campos = (c: ChaveMensagem) => catalogoDaMensagem(c).map((p) => `{${p.chave}}`).join(", ");

async function respostas(): Promise<RespostaRapida[]> { return lido(await banco().from("respostas_rapidas").select("id, atalho, titulo, conteudo, ordem, ativo").order("ordem").limit(300), "as respostas prontas") as RespostaRapida[]; }
const acharResposta = async (id: string) => (await respostas()).find((r) => r.id === id) ?? recusar("Esta resposta não existe mais.");
const atalho = z.string().trim().min(2).max(31).describe("começa com /, só letras minúsculas, números, - e _, como /lanche"), titulo = z.string().trim().min(1).max(60), texto = z.string().trim().min(2).max(4000).describe("pode usar {nome} para a escola e {atendente} para quem atende");

async function catalogo() { const r = await getPasseios(); return r.ok ? r : recusar("Não deu para ler o catálogo agora."); }
async function acharPasseio(id: number) { const c = await catalogo(), p = c.passeios.find((x) => x.id === id) ?? recusar("Este passeio não está mais no catálogo."); return { p, tipos: c.tipos }; }
const passeioId = z.number().int().describe("como veio de ver_passeios ou ver_ficha_do_passeio");
const partes = z.array(z.object({ titulo: z.string().trim().min(1).max(120), texto: z.string().trim().max(10_000) })).min(1).max(20);
const SO_O_DITO = "Só escreva o que a pessoa disse ou o que já está na ficha: preço, idade e horário nunca se inventam.";
const semLinhas = (t: string) => t.trim() || "(vazio)";

export const LEITURAS_DE_MODELOS = [
    leitura({
        nome: "ver_mensagens_automaticas",
        descricao: "As mensagens de WhatsApp que o CRM manda depois do passeio (avaliação no Google, fotos, voltar a falar e aniversário): o texto, se está ligada, quantos dias depois e a que horas, o que há de errado no texto e as próximas escolas na fila.",
        esquema: z.object({ qual: qualMensagem.optional().describe("sem isto, todas") }),
        ler: async (a) => {
            const r = await automaticas();
            return { mensagens: (Object.keys(MENSAGENS) as Mensagem[]).filter((m) => !a.qual || m === a.qual).map((m) => {
                const [chave, nome] = MENSAGENS[m], tipo = TIPO[m], t = r.textos[chave], ruins = desconhecidos(chave, t), problema = problemaDaMensagem(chave, t), fila = tipo ? r.filas?.[tipo] : undefined;
                return {
                    qual: m, nome, texto: t, campos_que_pode_usar: campos(chave), ...(tipo ? { ...r.regras[tipo] } : { quando: QUANDO[m] }),
                    ...(ruins.length || problema ? { problema: [ruins.length ? `O envio não reconhece ${ruins.join(", ")}` : null, problema?.texto].filter(Boolean).join(". "), e_erro: !!ruins.length || !!problema?.grave } : {}),
                    ...(tipo ? { fila: r.filas ? { total: fila!.itens.filter((i) => !i.pulada).length, proximas: fila!.itens.slice(0, 12).map((i) => ({ envio_id: i.chave, lead_id: i.leadId, escola: i.nome, passeio: i.destino, foi_em: i.passeio, sai_em: `${i.dia} ${i.hora}`, ...(i.pulada && { pulada: true }) })), com_passeio_mas_desligadas_na_ficha: fila!.desligadas } : "não deu para contar agora" } : {}),
                };
            }) };
        },
    }),
    leitura({
        nome: "ver_respostas_prontas",
        descricao: "As respostas prontas que a equipe chama na conversa digitando a barra e o atalho, com o id para mudar ou apagar.",
        esquema: z.object({ procurar: z.string().trim().min(2).max(80).optional() }),
        ler: async (a) => { const q = a.procurar && semAcento(a.procurar), l = (await respostas()).filter((r) => !q || semAcento(`${r.atalho} ${r.titulo} ${r.conteudo}`).includes(q)); return { total: l.length, respostas: l.map((r) => ({ id: r.id, atalho: r.atalho, nome: r.titulo, texto: r.conteudo, ...(r.ativo ? {} : { escondida: true }) })) }; },
    }),
    leitura({
        nome: "ver_ficha_do_passeio",
        descricao: "A ficha inteira de um passeio do catálogo, parte por parte, e o que falta nela. Use antes de mudar uma ficha. Para responder dúvida de escola, prefira consultar_conhecimento.",
        esquema: z.object({ passeio: z.union([passeioId, z.string().trim().min(2).max(160)]).describe("o id ou o nome") }),
        ler: async (a) => {
            const c = await catalogo(), q = typeof a.passeio === "string" ? semAcento(a.passeio) : null, l = c.passeios.filter((p) => (q === null ? p.id === a.passeio : semAcento(p.nome).includes(q)));
            if (!l.length) return recusar("Não achei este passeio no catálogo. Veja os nomes com ver_passeios.");
            return { achados: l.length, fichas: l.slice(0, 4).map((p) => ({ id: p.id, nome: p.nome, tipo: c.tipos.find((t) => t.slug === p.categoria)?.nome ?? null, falta: lerPasseio(p.conteudo).falta, partes: partesDoTexto(p.conteudo).partes })), ...(l.length > 4 ? { aviso: `Há mais ${l.length - 4}: ${l.slice(4).map((p) => p.nome).join("; ")}. Peça pelo nome inteiro.` } : {}) };
        },
    }),
    leitura({
        nome: "ver_conexoes",
        descricao: "Se o WhatsApp, os e-mails, o Google Agenda, o Google Drive, a OpenAI e a Jade estão funcionando agora, e o que fazer quando não estão.",
        esquema: z.object({}),
        ler: async () => ({ conexoes: (await getConexoes()).map((c) => ({ nome: NOME_DA_CONEXAO[c.id], situacao: c.estado === "bem" ? "funcionando" : c.estado === "teste" ? "modo de teste" : "com problema", detalhe: c.texto, ...(c.ultima && { ultima_vez: c.ultima }), ...(c.resolver && { como_resolver: c.resolver }) })) }),
    }),
];

export const MUDANCAS_DE_MODELOS = [
    mudanca({
        nome: "mudar_mensagem_automatica",
        descricao: "Troca o texto de uma mensagem que o CRM manda depois do passeio. Vale para todas as escolas dali em diante. Leia o texto de hoje antes, com ver_mensagens_automaticas, e mande o texto novo inteiro. Os campos entre chaves são trocados no envio: use só os da lista daquela mensagem. Link escrito fica fora de chaves.",
        esquema: z.object({ qual: qualMensagem, texto: z.string().trim().min(5).max(4000) }),
        ver: async (a) => { const [chave, nome] = MENSAGENS[a.qual]; return { alvo: nome, estado: { texto: (await automaticas()).textos[chave] } }; },
        propor: (a, v) => {
            const [chave] = MENSAGENS[a.qual], ruins = desconhecidos(chave, a.texto), p = problemaDaMensagem(chave, a.texto);
            if (v.estado.texto === a.texto) return recusar("O texto já está assim.");
            if (ruins.length) return recusar(`Esta mensagem não reconhece ${ruins.join(", ")}. Use só ${campos(chave)}, e link fora de chaves.`);
            if (p?.grave) return recusar(`${p.texto} Use ${campos(chave)}.`);
            return { resumo: `Trocar o texto para:\n\n${a.texto}` };
        },
        fazer: async (a) => feito(await guardarTexto(MENSAGENS[a.qual][0], a.texto), "O texto não foi guardado."),
        desfazer: async (a, antes) => feito(await guardarTexto(MENSAGENS[a.qual][0], antes.texto), "O texto de antes não voltou."),
    }),
    mudanca({
        nome: "configurar_automatica",
        descricao: "Liga, desliga ou muda quando sai uma mensagem automática, para todas as escolas. Escola com prazo próprio na ficha continua com o dela. Para uma escola só, use configurar_followup ou pular_envio.",
        cuidado: true,
        esquema: z.object({ qual: z.enum(["avaliacao", "voltar_a_falar"]), ligada: z.boolean().optional(), dias: z.number().int().min(1).max(365).optional().describe(`dias depois do passeio: avaliacao de ${LIMITE_DE_DIAS.avaliacao.join(" a ")}, voltar_a_falar de ${LIMITE_DE_DIAS.followup.join(" a ")}`), hora: z.enum(HORAS_DO_ENVIO).optional() }),
        ver: async (a) => ({ alvo: MENSAGENS[a.qual][1], estado: { ...(await automaticas()).regras[TIPO[a.qual]!] } }),
        propor: (a, v) => {
            const e = v.estado, n = { ligada: a.ligada ?? e.ligada, dias: a.dias ?? e.dias, hora: a.hora ?? e.hora }, [menor, maior] = LIMITE_DE_DIAS[TIPO[a.qual]!];
            if (n.dias < menor || n.dias > maior) return recusar(`Aqui o prazo vai de ${menor} a ${maior} dias.`);
            if (n.ligada === e.ligada && n.dias === e.dias && n.hora === e.hora) return recusar("Já está assim.");
            if (!n.ligada) return { resumo: "Desligar para todas as escolas", aviso: "Quem passar do dia enquanto ela estiver desligada fica sem receber." };
            return { resumo: `${e.ligada ? "Mandar" : "Ligar e mandar"} ${n.dias} ${n.dias === 1 ? "dia" : "dias"} depois do passeio, às ${n.hora}`, aviso: "Vale para todas as escolas com o envio ligado na ficha." };
        },
        fazer: async (a) => feito(await mudarAutomatica(TIPO[a.qual]!, { ligada: a.ligada, dias: a.dias, hora: a.hora }), "Nada mudou."),
        desfazer: async (a, antes) => feito(await mudarAutomatica(TIPO[a.qual]!, antes), "Não voltou ao que era."),
    }),
    mudanca({
        nome: "pular_envio",
        descricao: "Faz uma escola não receber uma mensagem automática que está na fila, ou volta a mandar. Vale só para aquele passeio.",
        esquema: z.object({ envio_id: z.string().max(80).describe("como veio de ver_mensagens_automaticas"), pular: z.boolean() }),
        ver: async (a) => { const f = (await automaticas()).filas ?? recusar("Não deu para ler a fila agora."), i = [...f.avaliacao.itens, ...f.followup.itens].find((x) => x.chave === a.envio_id) ?? recusar("Este envio não está mais na fila."); return { alvo: i.nome, estado: { pulada: i.pulada, mensagem: MENSAGENS[a.envio_id.startsWith("avaliacao") ? "avaliacao" : "voltar_a_falar"][1], sai: `${i.dia} ${i.hora}` } }; },
        propor: (a, v) => (v.estado.pulada === a.pular ? recusar(a.pular ? "Este envio já foi pulado." : "Este envio já vai sair.") : { resumo: a.pular ? `Não mandar "${v.estado.mensagem}" para esta escola` : `Voltar a mandar "${v.estado.mensagem}", em ${v.estado.sai.slice(8, 10)}/${v.estado.sai.slice(5, 7)}` }),
        fazer: async (a) => feito(await pularEnvio(a.envio_id, a.pular), "Nada mudou."),
        desfazer: async (a) => feito(await pularEnvio(a.envio_id, !a.pular), "Não voltou ao que era."),
    }),

    // ==================================================== respostas prontas
    mudanca({
        nome: "criar_resposta_pronta",
        descricao: "Cria uma resposta pronta, que a equipe usa na conversa digitando a barra e o atalho. Veja antes se já não existe uma parecida.",
        esquema: z.object({ atalho, nome: titulo, texto }),
        ver: async (a, saida?: string) => ({ alvo: a.nome, estado: saida ? ((await respostas()).find((r) => r.id === saida) ?? null) as Json : null }),
        propor: async (a) => { const igual = (await respostas()).find((r) => r.atalho === `/${a.atalho.replace(/^\//, "").toLowerCase()}`); return igual ? recusar(`O atalho ${igual.atalho} já é de "${igual.titulo}". Escolha outro ou mude aquela.`) : { resumo: `Criar /${a.atalho.replace(/^\//, "")}:\n\n${a.texto}` }; },
        fazer: async (a) => { const r = await createRespostaRapida({ atalho: a.atalho, titulo: a.nome, conteudo: a.texto }); if (!r.ok) return recusar(r.error); conferirDeNovo(); return r.resposta.id; },
        desfazer: async (_a, _antes, id) => { feito(await deleteRespostaRapida(id), "A resposta não saiu."); conferirDeNovo(); },
    }),
    mudanca({
        nome: "mudar_resposta_pronta",
        descricao: "Muda o texto, o nome ou o atalho de uma resposta pronta, ou esconde e mostra ela na conversa. Mande só o que muda.",
        esquema: z.object({ id: uuid.describe("como veio de ver_respostas_prontas"), atalho: atalho.optional(), nome: titulo.optional(), texto: texto.optional(), escondida: z.boolean().optional() }),
        ver: async (a) => { const r = await acharResposta(a.id); return { alvo: `${r.titulo} (${r.atalho})`, estado: { ...r } }; },
        propor: (a, v) => {
            const e = v.estado, muda = [a.atalho && `/${a.atalho.replace(/^\//, "")}` !== e.atalho && `Atalho: /${a.atalho.replace(/^\//, "")}`, a.nome && a.nome !== e.titulo && `Nome: ${a.nome}`, a.escondida !== undefined && a.escondida === e.ativo && (a.escondida ? "Esconder da conversa" : "Mostrar na conversa"), a.texto && a.texto !== e.conteudo && `Texto novo:\n\n${a.texto}`].filter((x): x is string => !!x);
            return muda.length ? { resumo: muda.join("\n") } : recusar("A resposta já está assim.");
        },
        fazer: async (a, antes) => { feito(await updateRespostaRapida({ id: a.id, atalho: a.atalho ?? antes.atalho, titulo: a.nome ?? antes.titulo, conteudo: a.texto ?? antes.conteudo, ativo: a.escondida === undefined ? antes.ativo : !a.escondida }), "A resposta não mudou."); conferirDeNovo(); },
        desfazer: async (_a, antes) => { feito(await updateRespostaRapida(antes), "A resposta não voltou ao que era."); conferirDeNovo(); },
    }),
    mudanca({
        nome: "apagar_resposta_pronta",
        descricao: "Apaga uma resposta pronta.",
        esquema: z.object({ id: uuid.describe("como veio de ver_respostas_prontas") }),
        ver: async (a, saida?: RespostaRapida) => { const r = saida ? (await respostas()).find((x) => x.id === a.id) : await acharResposta(a.id); return { alvo: r ? `${r.titulo} (${r.atalho})` : (saida?.titulo ?? ""), estado: (r ?? null) as Json }; },
        propor: (_a, v) => ({ resumo: `Apagar ${(v.estado as RespostaRapida).atalho}:\n\n${(v.estado as RespostaRapida).conteudo}` }),
        fazer: async (a) => { const r = await acharResposta(a.id); feito(await deleteRespostaRapida(a.id), "A resposta não foi apagada."); conferirDeNovo(); return r; },
        desfazer: async (_a, _antes, r) => { feito(await voltarRespostaRapida(r), "A resposta não voltou."); conferirDeNovo(); },
    }),

    // =============================================================== catálogo
    mudanca({
        nome: "criar_passeio_no_catalogo",
        descricao: `Põe um passeio novo no catálogo, que é de onde a Jade e você tiram o que dizem às escolas. ${SO_O_DITO} Partes de costume: "Descrição", "Pacote Incluso" (um item por linha, com "- "), "Valores" (um por linha, "- nome: R$ 0,00 por aluno") e "Só da equipe" (mínimo de pagantes, ônibus, comissão). Passeio que já aconteceu com uma escola é adicionar_passeio.`,
        esquema: z.object({ nome: z.string().trim().min(2).max(160), tipo: z.string().trim().max(80).optional().describe("um dos tipos de ver_passeios"), partes }),
        ver: async (a, saida?: number) => ({ alvo: a.nome, estado: saida ? { conteudo: (await catalogo()).passeios.find((p) => p.id === saida)?.conteudo ?? null } : null as Json }),
        propor: async (a) => {
            const c = await catalogo(), falta = lerPasseio(a.partes.map((p) => `## ${p.titulo}\n${p.texto}`).join("\n\n")).falta;
            if (c.passeios.some((p) => semAcento(p.nome) === semAcento(a.nome))) return recusar("Já existe um passeio com este nome no catálogo.");
            return { resumo: `Pôr no catálogo:\n\n${a.partes.map((p) => `${p.titulo}\n${semLinhas(p.texto)}`).join("\n\n")}`, ...(falta ? { aviso: `${falta}. A IA vai dizer à escola que confirma.` } : {}) };
        },
        fazer: async (a) => { const c = await catalogo(), t = a.tipo && semAcento(a.tipo), r = await guardarPasseio(null, { nome: a.nome, categoria: c.tipos.find((x) => x.slug === a.tipo || (t && semAcento(x.nome) === t))?.slug ?? null, desenho: null, partes: a.partes }); return r.ok ? r.passeio.id : recusar(r.error); },
        desfazer: async (_a, _antes, id) => feito(await apagarPasseio(id), "O passeio não saiu do catálogo."),
    }),
    mudanca({
        nome: "mudar_passeio_do_catalogo",
        descricao: `Muda a ficha de um passeio do catálogo: o nome ou uma ou mais partes. Leia antes com ver_ficha_do_passeio. Cada parte enviada substitui a parte de mesmo título inteira, então inclua o que continua valendo. Título que não existe vira parte nova. Texto vazio tira a parte. ${SO_O_DITO}`,
        esquema: z.object({ passeio_id: passeioId, nome: z.string().trim().min(2).max(160).optional(), partes: partes.optional() }),
        ver: async (a) => { const { p } = await acharPasseio(a.passeio_id); return { alvo: p.nome, estado: { nome: p.nome, categoria: p.categoria, desenho: p.desenho, conteudo: p.conteudo } }; },
        propor: (a, v) => {
            const hoje = partesDoTexto(v.estado.conteudo).partes, mudam = (a.partes ?? []).filter((n) => hoje.find((h) => semAcento(h.titulo) === semAcento(n.titulo))?.texto !== n.texto), nome = a.nome && a.nome !== v.estado.nome ? `Nome: ${a.nome}` : null;
            if (!mudam.length && !nome) return recusar("A ficha já está assim.");
            return { resumo: [nome, ...mudam.map((p) => (p.texto ? `${p.titulo}:\n${p.texto}` : `Tirar a parte "${p.titulo}"`))].filter(Boolean).join("\n\n"), aviso: "A Jade passa a responder às escolas com este texto." };
        },
        fazer: async (a, antes) => feito(await guardarPasseio(a.passeio_id, { nome: a.nome ?? antes.nome, categoria: antes.categoria, desenho: antes.desenho, partes: juntarPartes(partesDoTexto(antes.conteudo).partes, a.partes ?? []) }, antes.conteudo), "A ficha não mudou."),
        desfazer: async (a, antes) => feito(await guardarPasseio(a.passeio_id, { nome: antes.nome, categoria: antes.categoria, desenho: antes.desenho, partes: partesDoTexto(antes.conteudo).partes }), "A ficha não voltou ao que era."),
    }),
    mudanca({
        nome: "tirar_passeio_do_catalogo",
        descricao: "Apaga um passeio do catálogo. A Jade e você deixam de falar dele. Não mexe nos passeios já feitos nem na agenda.",
        cuidado: true,
        esquema: z.object({ passeio_id: passeioId }),
        ver: async (a, saida?: PasseioApagado & { [k: string]: Json }) => { if (saida) return { alvo: saida.tipo_passeio ?? "", estado: ((await catalogo()).passeios.find((p) => p.id === a.passeio_id)?.conteudo ?? null) as Json }; const { p } = await acharPasseio(a.passeio_id); return { alvo: p.nome, estado: p.conteudo as Json }; },
        propor: () => ({ resumo: "Tirar do catálogo", aviso: "A Jade para de responder sobre ele." }),
        fazer: async (a) => { const r = await apagarPasseio(a.passeio_id); return r.ok ? (r.apagado as PasseioApagado & { [k: string]: Json }) : recusar(r.error); },
        desfazer: async (_a, _antes, l) => feito(await voltarPasseio(l), "O passeio não voltou."),
    }),
];

/** Troca a parte de mesmo nome no lugar dela; a nova entra antes dos valores, que a equipe espera por último. */
function juntarPartes(hoje: Parte[], novas: Parte[]): Parte[] {
    const r = hoje.map((h) => novas.find((n) => semAcento(n.titulo) === semAcento(h.titulo)) ?? h), extras = novas.filter((n) => !hoje.some((h) => semAcento(h.titulo) === semAcento(n.titulo))), i = r.findIndex((p) => /^valor/i.test(p.titulo));
    return i < 0 ? [...r, ...extras] : [...r.slice(0, i), ...extras, ...r.slice(i)];
}
