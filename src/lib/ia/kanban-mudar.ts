import { z } from "zod";
import { deleteAgendamento, getAgendamentosOuErro } from "@/lib/actions/agenda";
import { createContrato, deleteContrato, updateContrato, type CamposContrato } from "@/lib/actions/contratos";
import { addLeadTask, apagarEtapa, definirAtendente, deleteLeadTask, moverLead, mudarPrazo, reordenarEtapas, salvarEtapa, tirarDoFunil, toggleLeadTask } from "@/lib/actions/kanban";
import { assignLabel, createLabel, deleteLabel, removeLabel, updateLabel } from "@/lib/actions/labels";
import { addPasseioHistorico, deletePasseioHistorico, previaFollowup, previaPosPasseio, sendManualFollowup, sendPosPasseio, toggleIaAtiva, updateCliente } from "@/lib/actions/leads";
import { CANAL_ATIVO } from "@/lib/canal";
import { STATUS_CONTRATO } from "@/lib/contratos-status";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { nomeDaEtapa } from "@/lib/previa-conversa";
import { comFases, DIAS_LIMITE_PADRAO, ehFase, ehMotivo, FASES, MOTIVOS, reordenar, rotuloDoPrazo, type FaseId, type Motivo } from "@/lib/quadro";
import { acharLead, banco, dia, feito, leadId, lido, mudanca, recusar, uuid, type Json } from "./tipos";

/**
 * O que o assistente pode mudar no Kanban. Cada função usa a mesma action que o
 * botão da tela usa: a regra de negócio mora num lugar só.
 *
 * Fora daqui de propósito, por não ter volta: excluir o contato e apagar as
 * mensagens da conversa. Quem faz isso é a pessoa, na ficha.
 */

const SEM_VOLTA = "Não dá para desfazer.";
const CHEGA_NO_CLIENTE = "Chega no WhatsApp do cliente assim que você confirmar.";
const br = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const quando = (p: string | null) => (p ? rotuloDoPrazo(p, diaEmSaoPaulo(new Date())) : "sem data");

type Etapa = { id: string; nome: string; posicao: number; fase: FaseId; diasLimite: number };
async function etapas(): Promise<Etapa[]> {
    const linhas = lido(await banco().from("kanban_columns").select("id, name, position, fase, dias_limite").eq("canal", CANAL_ATIVO).order("position", { ascending: true }), "as etapas") as { id: string; name: string; position: number | null; fase: string | null; dias_limite: number | null }[];
    return comFases(linhas.map((e) => ({ id: e.id, nome: e.name, posicao: e.position ?? 0, fase: ehFase(e.fase) ? e.fase : null, diasLimite: e.dias_limite ?? DIAS_LIMITE_PADRAO })));
}
const acharEtapa = (todas: Etapa[], id: string) => todas.find((e) => e.id === id) ?? recusar("Esta etapa não existe mais.");
/** Lead sem etapa aparece na primeira: é nela que a pessoa o vê. */
const nomeNoQuadro = (todas: Etapa[], id: string | null) => nomeDaEtapa((todas.find((e) => e.id === id) ?? todas[0])?.nome ?? "");

async function acharTarefa(id: string) {
    const t = lido(await banco().from("lead_tasks").select("id, telefone, text, done, prazo").eq("id", id).maybeSingle(), "a tarefa") as { id: string; telefone: string | number; text: string; done: boolean; prazo: string | null } | null;
    if (!t) return recusar("Esta tarefa não existe mais.");
    const lead = lido(await banco().from("Clientes _WhatsApp").select("nome").eq("telefone", String(t.telefone)).eq("canal", CANAL_ATIVO).maybeSingle(), "o lead") as { nome: string | null } | null;
    return { ...t, telefone: String(t.telefone), prazo: t.prazo ?? null, apelido: lead?.nome?.trim() || String(t.telefone) };
}
async function acharTag(id: string) {
    return (lido(await banco().from("labels").select("id, name, color").eq("id", id).maybeSingle(), "a tag") as { id: string; name: string; color: string } | null) ?? recusar("Esta tag não existe mais.");
}
async function leadsCom(tabela: "lead_labels" | "Clientes _WhatsApp", coluna: string, id: string): Promise<number> {
    const r = await banco().from(tabela).select("id", { count: "exact", head: true }).eq(coluna, id);
    if (r.error) return recusar("Não deu para contar os leads agora.");
    return r.count ?? 0;
}
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// ------------------------------------------------------------ campos da ficha
const texto = (max: number) => z.string().trim().max(max).nullable().optional();
const CAMPOS_DA_FICHA = z.object({
    nome: texto(255), email: texto(255), cpf: texto(14), cnpj: texto(20), endereco: texto(500), responsavel: texto(200), aniversariante: texto(200),
    instagram: texto(500), facebook: texto(500), linkedin: texto(500), instituicaoEmail: texto(255),
    diretoraNome: texto(255), diretoraNumero: texto(255), diretoraEmail: texto(255), diretoraCpf: texto(255), diretoraAniversario: dia.nullable().optional(),
    coordenadoraNome: texto(255), coordenadoraNumero: texto(255), coordenadoraEmail: texto(255), coordenadoraCpf: texto(255), coordenadoraAniversario: dia.nullable().optional(),
}).strict().refine((c) => Object.values(c).some((v) => v !== undefined), "Diga o que mudar.");
type CampoDaFicha = keyof z.infer<typeof CAMPOS_DA_FICHA>;
const ROTULOS: Record<CampoDaFicha, string> = {
    nome: "Nome", email: "E-mail", cpf: "CPF", cnpj: "CNPJ", endereco: "Endereço", responsavel: "Responsável", aniversariante: "Aniversariante",
    instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", instituicaoEmail: "E-mail da escola",
    diretoraNome: "Diretora", diretoraNumero: "Telefone da diretora", diretoraEmail: "E-mail da diretora", diretoraCpf: "CPF da diretora", diretoraAniversario: "Aniversário da diretora",
    coordenadoraNome: "Coordenadora", coordenadoraNumero: "Telefone da coordenadora", coordenadoraEmail: "E-mail da coordenadora", coordenadoraCpf: "CPF da coordenadora", coordenadoraAniversario: "Aniversário da coordenadora",
};
const coluna = (campo: string) => campo.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`);
const camposDe = (c: object) => (Object.keys(c) as CampoDaFicha[]).filter((k) => (c as Record<string, unknown>)[k] !== undefined);
const vazio = (v: Json) => v === null || v === "";

const CAMPOS_DO_CONTRATO = z.object({
    dataPasseio: dia.nullable().optional(), destino: texto(200), qtdAlunos: z.number().int().min(0).max(100000).nullable().optional(), qtdProfessores: z.number().int().min(0).max(100000).nullable().optional(),
    valorPorAluno: z.number().min(0).max(99999999.99).nullable().optional(), valorTotal: z.number().min(0).max(99999999.99).nullable().optional(),
    formaPagamento: texto(120), observacoes: texto(4000), status: z.enum(STATUS_CONTRATO).optional(),
}).strict().refine((c) => Object.values(c).some((v) => v !== undefined), "Diga o que vai no contrato.");
type CamposDoContrato = z.infer<typeof CAMPOS_DO_CONTRATO>;
const ROTULOS_CONTRATO: Record<keyof CamposDoContrato, string> = { dataPasseio: "Data", destino: "Destino", qtdAlunos: "Alunos", qtdProfessores: "Professores", valorPorAluno: "Valor por aluno", valorTotal: "Valor total", formaPagamento: "Pagamento", observacoes: "Observações", status: "Situação" };
type ContratoLido = Required<{ [K in keyof CamposDoContrato]: Json }>;
async function acharContrato(id: string): Promise<{ leadId: string; campos: ContratoLido }> {
    const c = lido(await banco().from("contratos").select("lead_id, data_passeio, destino, qtd_alunos, qtd_professores, valor_por_aluno, valor_total, forma_pagamento, observacoes, status").eq("id", id).maybeSingle(), "o contrato") as Record<string, string | number | null> | null;
    if (!c) return recusar("Este contrato não existe mais.");
    const n = (v: string | number | null) => (v === null ? null : Number(v));
    return {
        leadId: String(c.lead_id),
        campos: { dataPasseio: c.data_passeio, destino: c.destino, qtdAlunos: c.qtd_alunos, qtdProfessores: c.qtd_professores, valorPorAluno: n(c.valor_por_aluno), valorTotal: n(c.valor_total), formaPagamento: c.forma_pagamento, observacoes: c.observacoes, status: c.status },
    };
}
function valorDoContrato(k: keyof CamposDoContrato, v: Json): string {
    if (vazio(v)) return "vazio";
    if (k === "dataPasseio") return br(String(v));
    if (k === "valorPorAluno" || k === "valorTotal") return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    return String(v);
}
const listar = <K extends string>(campos: K[], linha: (k: K) => string) => campos.map(linha).join("; ");

export const MUDANCAS_DO_KANBAN = [
    // ============================================================ cartões
    mudanca({
        nome: "mover_lead",
        descricao: "Põe o lead em outra etapa. Também traz de volta quem tinha saído do funil.",
        esquema: z.object({ lead_id: leadId, etapa_id: uuid }),
        ver: async (a) => { const l = await acharLead(a.lead_id); return { alvo: l.apelido, estado: { etapa: l.kanban_column_id, desde: l.etapa_desde, fora: l.fora_do_funil_em, motivo: l.fora_do_funil_motivo } }; },
        propor: async (a, v) => {
            const todas = await etapas(), para = acharEtapa(todas, a.etapa_id);
            if (!v.estado.fora && nomeNoQuadro(todas, v.estado.etapa) === nomeDaEtapa(para.nome)) return recusar(`${v.alvo} já está em ${nomeDaEtapa(para.nome)}.`);
            return { resumo: v.estado.fora ? `Trazer de volta para ${nomeDaEtapa(para.nome)}` : `${nomeNoQuadro(todas, v.estado.etapa)} → ${nomeDaEtapa(para.nome)}` };
        },
        fazer: async (a) => feito(await moverLead(a.lead_id, a.etapa_id), "O lead não mudou de etapa."),
        desfazer: async (a, antes) => {
            if (antes.fora) return feito(await tirarDoFunil(a.lead_id, ehMotivo(antes.motivo) ? antes.motivo : "concluido"), "Não deu para desfazer.");
            const volta = antes.etapa ?? (await etapas())[0]?.id;
            feito(await moverLead(a.lead_id, volta ?? recusar("O quadro está sem etapas."), antes.desde), "Não deu para desfazer.");
        },
    }),
    mudanca({
        nome: "encerrar_lead",
        descricao: "Tira o lead do funil com um motivo. Ele continua em Conversas e pode voltar.",
        esquema: z.object({ lead_id: leadId, motivo: z.enum(Object.keys(MOTIVOS) as [Motivo]).describe(Object.entries(MOTIVOS).map(([k, v]) => `${k} = ${v}`).join("; ")) }),
        ver: async (a) => { const l = await acharLead(a.lead_id); return { alvo: l.apelido, estado: { etapa: l.kanban_column_id, desde: l.etapa_desde, fora: !!l.fora_do_funil_em } }; },
        propor: (a, v) => (v.estado.fora ? recusar(`${v.alvo} já saiu do funil.`) : { resumo: `Tirar do quadro: ${MOTIVOS[a.motivo].toLowerCase()}` }),
        fazer: async (a) => feito(await tirarDoFunil(a.lead_id, a.motivo), "O lead continua no quadro."),
        desfazer: async (a, antes) => {
            const volta = antes.etapa ?? (await etapas())[0]?.id;
            feito(await moverLead(a.lead_id, volta ?? recusar("O quadro está sem etapas."), antes.desde), "Não deu para desfazer.");
        },
    }),
    mudanca({
        nome: "definir_atendente",
        descricao: "Define quem da equipe atende o lead. null = ninguém.",
        esquema: z.object({ lead_id: leadId, pessoa_id: uuid.nullable() }),
        ver: async (a) => { const l = await acharLead(a.lead_id); return { alvo: l.apelido, estado: { atendente: l.atendente_id } }; },
        propor: async (a, v) => {
            if (v.estado.atendente === a.pessoa_id) return recusar(a.pessoa_id ? "Esta pessoa já atende o lead." : "Ninguém atende este lead.");
            if (!a.pessoa_id) return { resumo: "Deixar sem ninguém atendendo" };
            const p = lido(await banco().from("users").select("name").eq("id", a.pessoa_id).maybeSingle(), "a equipe") as { name: string | null } | null;
            return p ? { resumo: `Quem atende: ${p.name ?? "sem nome"}` } : recusar("Esta pessoa não está na equipe.");
        },
        fazer: async (a) => feito(await definirAtendente(a.lead_id, a.pessoa_id), "Não deu para salvar quem atende."),
        desfazer: async (a, antes) => feito(await definirAtendente(a.lead_id, antes.atendente), "Não deu para desfazer."),
    }),

    // ============================================================ tarefas
    mudanca({
        nome: "criar_tarefa",
        descricao: "Cria uma tarefa (próximo passo) no lead, com ou sem dia.",
        esquema: z.object({ lead_id: leadId, texto: z.string().trim().min(1).max(300), prazo: dia.nullable() }),
        ver: async (a, criada?: string) => {
            const l = await acharLead(a.lead_id);
            if (!criada) return { alvo: l.apelido, estado: null as Json };
            const t = await acharTarefa(criada);
            return { alvo: l.apelido, estado: { texto: t.text, prazo: t.prazo, feita: t.done } };
        },
        propor: (a) => ({ resumo: `Nova tarefa: ${a.texto} (${quando(a.prazo)})` }),
        fazer: async (a) => { const l = await acharLead(a.lead_id); return (await addLeadTask(Number(l.telefone), a.texto, a.prazo))?.id ?? recusar("A tarefa não foi criada."); },
        desfazer: async (_a, _antes, criada) => feito(await deleteLeadTask(criada), "Não deu para desfazer."),
    }),
    mudanca({
        nome: "concluir_tarefa",
        descricao: "Marca uma tarefa como feita, ou reabre (feita = false).",
        esquema: z.object({ tarefa_id: uuid, feita: z.boolean() }),
        ver: async (a) => { const t = await acharTarefa(a.tarefa_id); return { alvo: t.apelido, estado: { texto: t.text, feita: t.done } }; },
        propor: (a, v) => (v.estado.feita === a.feita ? recusar(a.feita ? "Esta tarefa já está feita." : "Esta tarefa já está aberta.") : { resumo: `${a.feita ? "Concluir" : "Reabrir"}: ${v.estado.texto}` }),
        fazer: async (a) => feito(await toggleLeadTask(a.tarefa_id, a.feita), "A tarefa não foi marcada."),
        desfazer: async (a) => feito(await toggleLeadTask(a.tarefa_id, !a.feita), "Não deu para desfazer."),
    }),
    mudanca({
        nome: "mudar_prazo",
        descricao: "Muda o dia de uma tarefa. null = sem data.",
        esquema: z.object({ tarefa_id: uuid, prazo: dia.nullable() }),
        ver: async (a) => { const t = await acharTarefa(a.tarefa_id); return { alvo: t.apelido, estado: { texto: t.text, prazo: t.prazo } }; },
        propor: (a, v) => (v.estado.prazo === a.prazo ? recusar("A tarefa já está nesse dia.") : { resumo: `${v.estado.texto}: ${quando(v.estado.prazo)} → ${quando(a.prazo)}` }),
        fazer: async (a) => feito(await mudarPrazo(a.tarefa_id, a.prazo), "O dia não foi salvo."),
        desfazer: async (a, antes) => feito(await mudarPrazo(a.tarefa_id, antes.prazo), "Não deu para desfazer."),
    }),
    mudanca({
        nome: "apagar_tarefa",
        descricao: "Apaga uma tarefa. Se ela já foi cumprida, prefira concluir_tarefa.",
        esquema: z.object({ tarefa_id: uuid }),
        ver: async (a, recriada?: string) => {
            const t = await acharTarefaOuNada(recriada ?? a.tarefa_id);
            return { alvo: t?.apelido ?? "", estado: t ? { telefone: t.telefone, texto: t.text, prazo: t.prazo, feita: t.done } : null };
        },
        propor: (_a, v) => (v.estado ? { resumo: `Apagar tarefa: ${v.estado.texto}` } : recusar("Esta tarefa não existe mais.")),
        fazer: async (a) => feito(await deleteLeadTask(a.tarefa_id), "A tarefa não foi apagada."),
        desfazer: async (_a, antes) => {
            if (!antes) return recusar("Não deu para desfazer.");
            const nova = (await addLeadTask(Number(antes.telefone), antes.texto, antes.prazo)) ?? recusar("Não deu para desfazer.");
            if (antes.feita) feito(await toggleLeadTask(nova.id, true), "A tarefa voltou, mas aberta.");
        },
    }),

    // ============================================================ etapas
    mudanca({
        nome: "criar_etapa",
        descricao: "Cria uma etapa (coluna) no quadro. Vai para o fim, ou logo depois de outra.",
        esquema: z.object({ nome: z.string().trim().min(1).max(60), fase: z.enum(FASES.map((f) => f.id) as [FaseId]), dias_limite: z.number().int().min(1).max(365).optional(), depois_de: uuid.nullable().optional().describe("id da etapa da esquerda; null = no começo; sem o campo = no fim") }),
        ver: async (_a, criada?: string) => {
            if (!criada) return { alvo: "Quadro", estado: null as Json };
            const e = acharEtapa(await etapas(), criada);
            return { alvo: "Quadro", estado: { nome: e.nome, fase: e.fase, dias: e.diasLimite, leads: await leadsCom("Clientes _WhatsApp", "kanban_column_id", criada) } };
        },
        propor: async (a) => {
            const todas = await etapas();
            const onde = a.depois_de === undefined ? "no fim" : a.depois_de === null ? "no começo" : `depois de ${nomeDaEtapa(acharEtapa(todas, a.depois_de).nome)}`;
            return { resumo: `Criar etapa ${a.nome}, ${onde}`, ...(todas.some((e) => e.nome.toLowerCase() === a.nome.toLowerCase()) ? { aviso: "Já existe uma etapa com este nome." } : {}) };
        },
        fazer: async (a) => {
            const antes = (await etapas()).map((e) => e.id);
            const r = await salvarEtapa(null, { nome: a.nome, fase: a.fase, diasLimite: a.dias_limite ?? DIAS_LIMITE_PADRAO });
            if (!r.ok) return recusar(r.error);
            // A etapa já existe: se só a ordem falhar, ela fica no fim e a pessoa arrasta.
            if (a.depois_de !== undefined) { const o = await reordenarEtapas(reordenar([...antes, r.id], r.id, a.depois_de)); if (!o.ok) console.error("[ia] criar_etapa: ficou no fim"); }
            return r.id;
        },
        desfazer: async (_a, _antes, criada) => {
            const todas = await etapas(), i = todas.findIndex((e) => e.id === criada);
            const vizinha = todas[i - 1] ?? todas[i + 1];
            feito(await apagarEtapa(criada, vizinha?.id ?? recusar("Não dá para apagar a única etapa do quadro.")), "Não deu para desfazer.");
        },
    }),
    mudanca({
        nome: "editar_etapa",
        descricao: "Muda nome, fase ou limite de dias de uma etapa.",
        esquema: z.object({ etapa_id: uuid, nome: z.string().trim().min(1).max(60).optional(), fase: z.enum(FASES.map((f) => f.id) as [FaseId]).optional(), dias_limite: z.number().int().min(1).max(365).optional() }),
        ver: async (a) => { const e = acharEtapa(await etapas(), a.etapa_id); return { alvo: nomeDaEtapa(e.nome), estado: { nome: e.nome, fase: e.fase as string, dias: e.diasLimite } }; },
        propor: (a, v) => {
            const m = [
                a.nome !== undefined && a.nome !== v.estado.nome && `nome → ${a.nome}`,
                a.fase !== undefined && a.fase !== v.estado.fase && `fase → ${FASES.find((f) => f.id === a.fase)!.nome}`,
                a.dias_limite !== undefined && a.dias_limite !== v.estado.dias && `limite → ${plural(a.dias_limite, "dia", "dias")}`,
            ].filter(Boolean);
            return m.length ? { resumo: `Mudar etapa: ${m.join("; ")}` } : recusar("A etapa já está assim.");
        },
        fazer: async (a, antes) => { const r = await salvarEtapa(a.etapa_id, { nome: a.nome ?? antes.nome, fase: a.fase ?? (antes.fase as FaseId), diasLimite: a.dias_limite ?? antes.dias }); if (!r.ok) recusar(r.error); },
        desfazer: async (a, antes) => { const r = await salvarEtapa(a.etapa_id, { nome: antes.nome, fase: antes.fase as FaseId, diasLimite: antes.dias }); if (!r.ok) recusar(r.error); },
    }),
    mudanca({
        nome: "reordenar_etapas",
        descricao: "Põe as etapas em outra ordem. Mande TODAS, da esquerda para a direita.",
        esquema: z.object({ etapas: z.array(uuid).min(1).max(100) }),
        ver: async () => ({ alvo: "Quadro", estado: { ordem: (await etapas()).map((e) => e.id) } }),
        propor: async (a, v) => {
            const todas = await etapas();
            if (new Set(a.etapas).size !== todas.length || a.etapas.length !== todas.length || a.etapas.some((id) => !todas.some((e) => e.id === id))) return recusar("A ordem precisa ter todas as etapas do quadro, uma vez cada.");
            if (a.etapas.join() === v.estado.ordem.join()) return recusar("As etapas já estão nessa ordem.");
            return { resumo: `Nova ordem: ${a.etapas.map((id) => nomeDaEtapa(acharEtapa(todas, id).nome)).join(", ")}` };
        },
        fazer: async (a) => feito(await reordenarEtapas(a.etapas), "A ordem não foi salva."),
        desfazer: async (_a, antes) => feito(await reordenarEtapas(antes.ordem), "Não deu para desfazer."),
    }),
    mudanca({
        nome: "apagar_etapa",
        descricao: "Apaga uma etapa e passa os leads dela para outra.",
        esquema: z.object({ etapa_id: uuid, destino_id: uuid }),
        cuidado: true,
        ver: async (a) => {
            const e = (await etapas()).find((x) => x.id === a.etapa_id);
            return { alvo: e ? nomeDaEtapa(e.nome) : "", estado: e ? { nome: e.nome, leads: await leadsCom("Clientes _WhatsApp", "kanban_column_id", e.id) } : null };
        },
        propor: async (a, v) => {
            if (!v.estado) return recusar("Esta etapa não existe mais.");
            if (a.etapa_id === a.destino_id) return recusar("Escolha outra etapa para receber os leads.");
            const destino = acharEtapa(await etapas(), a.destino_id);
            return { resumo: `Apagar a etapa e passar ${plural(v.estado.leads, "lead", "leads")} para ${nomeDaEtapa(destino.nome)}`, aviso: SEM_VOLTA };
        },
        fazer: async (a) => feito(await apagarEtapa(a.etapa_id, a.destino_id), "A etapa não foi apagada."),
    }),

    // ============================================================ ficha
    mudanca({
        nome: "editar_ficha",
        descricao: "Muda dados do lead: nome, contatos, escola, diretora e coordenadora. Mande só os campos que mudam; null apaga o campo.",
        esquema: z.object({ lead_id: leadId, campos: CAMPOS_DA_FICHA }),
        ver: async (a) => {
            const l = await acharLead(a.lead_id), campos = camposDe(a.campos);
            const linha = lido(await banco().from("Clientes _WhatsApp").select(campos.map(coluna).join(", ")).eq("id", l.id).maybeSingle(), "a ficha") as unknown as Record<string, string | null>;
            return { alvo: l.apelido, estado: Object.fromEntries(campos.map((k) => [k, linha[coluna(k)] ?? null])) as { [k: string]: string | null } };
        },
        propor: (a, v) => {
            const mudam = camposDe(a.campos).filter((k) => (a.campos[k] || null) !== (v.estado[k] || null));
            if (!mudam.length) return recusar("A ficha já está assim.");
            // Documento que já estava na ficha não aparece no texto: ele volta para o modelo.
            const sobrepoe = mudam.filter((k) => !vazio(v.estado[k]));
            return {
                resumo: listar(mudam, (k) => `${ROTULOS[k]}: ${a.campos[k] ? (/aniversario/i.test(k) && k !== "aniversariante" ? br(a.campos[k]!) : a.campos[k]) : "apagar"}`),
                ...(sobrepoe.length ? { aviso: `Troca o que já está na ficha: ${listar(sobrepoe, (k) => (/cpf|cnpj/i.test(k) ? ROTULOS[k] : `${ROTULOS[k]} (${v.estado[k]})`))}.` } : {}),
            };
        },
        fazer: async (a) => { const l = await acharLead(a.lead_id); await updateCliente(l.telefone, Object.fromEntries(camposDe(a.campos).map((k) => [k, a.campos[k] || null])), CANAL_ATIVO); },
        desfazer: async (a, antes) => { const l = await acharLead(a.lead_id); await updateCliente(l.telefone, antes, CANAL_ATIVO); },
    }),
    mudanca({
        nome: "configurar_followup",
        descricao: "Liga, desliga ou muda o follow-up automático do lead: mensagem de WhatsApp que sai sozinha tantos dias depois do último passeio.",
        esquema: z.object({ lead_id: leadId, ativo: z.boolean(), dias: z.number().int().min(1).max(365).optional(), hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional() }),
        cuidado: true,
        ver: async (a) => { const l = await acharLead(a.lead_id); return { alvo: l.apelido, estado: { ativo: l.followup_ativo ?? false, dias: l.followup_dias ?? 45, hora: l.followup_hora || "09:00", ultimo_passeio: l.ultimo_passeio } }; },
        propor: (a, v) => {
            const e = v.estado, dias = a.dias ?? e.dias, hora = a.hora ?? e.hora;
            if (e.ativo === a.ativo && e.dias === dias && e.hora === hora) return recusar("O follow-up já está assim.");
            if (!a.ativo) return { resumo: "Desligar o follow-up automático" };
            return { resumo: `Follow-up automático ${dias} dias depois do passeio, às ${hora}`, aviso: e.ultimo_passeio ? "A mensagem sai sozinha para o cliente no dia." : "Sem data do último passeio, a mensagem não sai." };
        },
        fazer: async (a) => { const l = await acharLead(a.lead_id); await updateCliente(l.telefone, { followupAtivo: a.ativo, ...(a.dias ? { followupDias: a.dias } : {}), ...(a.hora ? { followupHora: a.hora } : {}) }, CANAL_ATIVO); },
        desfazer: async (a, antes) => { const l = await acharLead(a.lead_id); await updateCliente(l.telefone, { followupAtivo: antes.ativo, followupDias: antes.dias, followupHora: antes.hora }, CANAL_ATIVO); },
    }),
    mudanca({
        nome: "ligar_jade",
        descricao: "Liga ou desliga a Jade, a IA que responde o cliente no WhatsApp, nesta conversa.",
        esquema: z.object({ lead_id: leadId, ligada: z.boolean() }),
        cuidado: true,
        ver: async (a) => { const l = await acharLead(a.lead_id); return { alvo: l.apelido, estado: { ligada: l.ia_ativa ?? true } }; },
        propor: (a, v) => (v.estado.ligada === a.ligada ? recusar(a.ligada ? "A Jade já responde esta conversa." : "A Jade já está desligada nesta conversa.")
            : a.ligada ? { resumo: "Ligar a Jade", aviso: "Ela passa a responder o cliente sozinha." } : { resumo: "Desligar a Jade e assumir a conversa" }),
        fazer: async (a) => { const l = await acharLead(a.lead_id); await toggleIaAtiva(l.telefone, a.ligada, CANAL_ATIVO); },
        desfazer: async (a) => { const l = await acharLead(a.lead_id); await toggleIaAtiva(l.telefone, !a.ligada, CANAL_ATIVO); },
    }),

    // ============================================================ tags
    ...([["marcar_tag", "Põe uma tag no lead.", true], ["desmarcar_tag", "Tira uma tag do lead.", false]] as const).map(([nome, descricao, por]) => mudanca({
        nome, descricao,
        esquema: z.object({ lead_id: leadId, tag_id: uuid }),
        ver: async (a) => {
            const l = await acharLead(a.lead_id);
            const tem = lido(await banco().from("lead_labels").select("lead_id").eq("lead_id", l.id).eq("label_id", a.tag_id).limit(1), "as tags do lead") as unknown[];
            return { alvo: l.apelido, estado: { tem: tem.length > 0 } };
        },
        propor: async (a, v) => {
            const t = await acharTag(a.tag_id);
            return v.estado.tem === por ? recusar(por ? `${v.alvo} já tem a tag ${t.name}.` : `${v.alvo} não tem a tag ${t.name}.`) : { resumo: `${por ? "Pôr" : "Tirar"} a tag ${t.name}` };
        },
        fazer: async (a) => { const l = await acharLead(a.lead_id); feito(await (por ? assignLabel : removeLabel)({ telefone: l.telefone, canal: CANAL_ATIVO, labelId: a.tag_id }), "A tag não foi salva."); },
        desfazer: async (a) => { const l = await acharLead(a.lead_id); feito(await (por ? removeLabel : assignLabel)({ telefone: l.telefone, canal: CANAL_ATIVO, labelId: a.tag_id }), "Não deu para desfazer."); },
    })),
    mudanca({
        nome: "criar_tag",
        descricao: "Cria uma tag nova para usar em qualquer lead.",
        esquema: z.object({ nome: z.string().trim().min(1).max(40), cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).describe("hex claro, como #bedbff") }),
        ver: async (_a, criada?: string) => {
            if (!criada) return { alvo: "Tags", estado: null as Json };
            const t = await acharTag(criada);
            return { alvo: "Tags", estado: { nome: t.name, leads: await leadsCom("lead_labels", "label_id", criada) } };
        },
        propor: (a) => ({ resumo: `Criar a tag ${a.nome}` }),
        fazer: async (a) => { const r = await createLabel({ name: a.nome, color: a.cor }); return r.ok ? r.label.id : recusar(r.error); },
        desfazer: async (_a, _antes, criada) => feito(await deleteLabel(criada), "Não deu para desfazer."),
    }),
    mudanca({
        nome: "editar_tag",
        descricao: "Muda o nome ou a cor de uma tag, em todos os leads que a usam.",
        esquema: z.object({ tag_id: uuid, nome: z.string().trim().min(1).max(40).optional(), cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }),
        ver: async (a) => { const t = await acharTag(a.tag_id); return { alvo: t.name, estado: { nome: t.name, cor: t.color } }; },
        propor: async (a, v) => {
            const m = [a.nome && a.nome !== v.estado.nome && `nome → ${a.nome}`, a.cor && a.cor.toLowerCase() !== v.estado.cor && `cor → ${a.cor}`].filter(Boolean);
            return m.length ? { resumo: `Mudar a tag: ${m.join("; ")}`, aviso: `Vale para ${plural(await leadsCom("lead_labels", "label_id", a.tag_id), "lead", "leads")}.` } : recusar("A tag já está assim.");
        },
        fazer: async (a) => feito(await updateLabel({ id: a.tag_id, name: a.nome, color: a.cor }), "A tag não foi salva."),
        desfazer: async (a, antes) => feito(await updateLabel({ id: a.tag_id, name: antes.nome, color: antes.cor }), "Não deu para desfazer."),
    }),
    mudanca({
        nome: "apagar_tag",
        descricao: "Apaga uma tag do CRM inteiro. Para tirar de um lead só, use desmarcar_tag.",
        esquema: z.object({ tag_id: uuid }),
        cuidado: true,
        ver: async (a) => {
            const t = lido(await banco().from("labels").select("name").eq("id", a.tag_id).maybeSingle(), "a tag") as { name: string } | null;
            return { alvo: t?.name ?? "", estado: t ? { nome: t.name, leads: await leadsCom("lead_labels", "label_id", a.tag_id) } : null };
        },
        propor: (_a, v) => (v.estado ? { resumo: `Apagar a tag de ${plural(v.estado.leads, "lead", "leads")}`, aviso: SEM_VOLTA } : recusar("Esta tag não existe mais.")),
        fazer: async (a) => feito(await deleteLabel(a.tag_id), "A tag não foi apagada."),
    }),

    // ============================================================ contratos
    mudanca({
        nome: "criar_contrato",
        descricao: "Cria um contrato (um por passeio) no lead, com o que já se sabe.",
        esquema: z.object({ lead_id: leadId, campos: CAMPOS_DO_CONTRATO }),
        ver: async (a, criado?: string) => { const l = await acharLead(a.lead_id); return { alvo: l.apelido, estado: criado ? (await acharContrato(criado)).campos as Json : null }; },
        propor: (a) => ({ resumo: `Novo contrato: ${listar(camposDe(a.campos) as unknown as (keyof CamposDoContrato)[], (k) => `${ROTULOS_CONTRATO[k]} ${valorDoContrato(k, a.campos[k] ?? null)}`)}` }),
        fazer: async (a) => { const r = await createContrato(a.lead_id, a.campos); return r.ok ? r.contrato.id : recusar(r.error); },
        desfazer: async (_a, _antes, criado) => feito(await deleteContrato(criado), "Não deu para desfazer."),
    }),
    mudanca({
        nome: "editar_contrato",
        descricao: "Muda campos de um contrato. Mande só os que mudam; null apaga o campo.",
        esquema: z.object({ contrato_id: uuid, campos: CAMPOS_DO_CONTRATO }),
        ver: async (a) => {
            const c = await acharContrato(a.contrato_id), l = await acharLead(c.leadId);
            return { alvo: l.apelido, estado: Object.fromEntries((camposDe(a.campos) as unknown as (keyof CamposDoContrato)[]).map((k) => [k, c.campos[k]])) as { [k: string]: Json } };
        },
        propor: (a, v) => {
            const mudam = (camposDe(a.campos) as unknown as (keyof CamposDoContrato)[]).filter((k) => (a.campos[k] === "" ? null : a.campos[k]) !== v.estado[k]);
            return mudam.length ? { resumo: `Mudar contrato: ${listar(mudam, (k) => `${ROTULOS_CONTRATO[k]}: ${valorDoContrato(k, v.estado[k])} → ${valorDoContrato(k, a.campos[k] ?? null)}`)}` } : recusar("O contrato já está assim.");
        },
        fazer: async (a) => feito(await updateContrato(a.contrato_id, a.campos), "O contrato não foi salvo."),
        desfazer: async (a, antes) => feito(await updateContrato(a.contrato_id, antes as CamposContrato), "Não deu para desfazer."),
    }),
    mudanca({
        nome: "apagar_contrato",
        descricao: "Apaga um contrato do lead.",
        esquema: z.object({ contrato_id: uuid }),
        cuidado: true,
        ver: async (a) => { const c = await acharContrato(a.contrato_id), l = await acharLead(c.leadId); return { alvo: l.apelido, estado: c.campos as { [k: string]: Json } }; },
        propor: (_a, v) => ({ resumo: `Apagar o contrato: ${vazio(v.estado.destino) ? "sem destino" : v.estado.destino}${v.estado.dataPasseio ? `, ${br(String(v.estado.dataPasseio))}` : ""}`, aviso: v.estado.status === "assinado" ? `Este contrato está assinado. ${SEM_VOLTA}` : SEM_VOLTA }),
        fazer: async (a) => feito(await deleteContrato(a.contrato_id), "O contrato não foi apagado."),
    }),

    // ============================================================ passeios e agenda
    mudanca({
        nome: "adicionar_passeio",
        descricao: "Registra um passeio JÁ FEITO no histórico do lead. O mais recente passa a contar para o follow-up.",
        esquema: z.object({ lead_id: leadId, destino: z.string().trim().min(1).max(200), data: dia }),
        ver: async (a, criado?: string) => {
            const l = await acharLead(a.lead_id);
            return { alvo: l.apelido, estado: criado ? (await acharPasseio(criado)) as Json : { ultimo: l.ultimo_passeio } };
        },
        propor: (a) => ({ resumo: `Passeio feito: ${a.destino}, ${br(a.data)}`, ...(a.data > diaEmSaoPaulo(new Date()) ? { aviso: "Esta data ainda não chegou." } : {}) }),
        fazer: async (a) => { const l = await acharLead(a.lead_id); return (await addPasseioHistorico(l.telefone, a.destino, a.data))?.id ?? recusar("O passeio não foi salvo."); },
        desfazer: async (a, _antes, criado) => { const l = await acharLead(a.lead_id); feito(await deletePasseioHistorico(criado, l.telefone), "Não deu para desfazer."); },
    }),
    mudanca({
        nome: "apagar_passeio",
        descricao: "Tira um passeio do histórico do lead.",
        esquema: z.object({ lead_id: leadId, passeio_id: uuid }),
        ver: async (a) => {
            const l = await acharLead(a.lead_id), p = await acharPasseio(a.passeio_id);
            return { alvo: l.apelido, estado: p && p.telefone === l.telefone ? p : null };
        },
        propor: (_a, v) => (v.estado ? { resumo: `Tirar do histórico: ${v.estado.destino}, ${br(v.estado.data)}` } : recusar("Este passeio não está no histórico do lead.")),
        fazer: async (a) => { const l = await acharLead(a.lead_id); feito(await deletePasseioHistorico(a.passeio_id, l.telefone), "O passeio não foi apagado."); },
        desfazer: async (_a, antes) => { if (!antes || !(await addPasseioHistorico(antes.telefone, antes.destino, antes.data))) recusar("Não deu para desfazer."); },
    }),
    mudanca({
        nome: "apagar_agendamento",
        descricao: "Apaga um evento da agenda do Google.",
        esquema: z.object({ evento_id: z.string().min(1).max(300) }),
        cuidado: true,
        ver: async (a) => {
            const r = await getAgendamentosOuErro();
            if (!r.ok) return recusar("Não deu para ler a agenda do Google agora.");
            const e = r.eventos.find((x) => x.id === a.evento_id);
            return { alvo: e?.title ?? "", estado: e ? { titulo: e.title, inicio: e.start } : null };
        },
        propor: (_a, v) => (v.estado ? { resumo: `Apagar da agenda: ${br(v.estado.inicio)}`, aviso: SEM_VOLTA } : recusar("Este evento não está na agenda.")),
        fazer: async (a) => { await deleteAgendamento(a.evento_id); },
    }),

    // ============================================================ sai no WhatsApp do cliente
    mudanca({
        nome: "enviar_followup",
        descricao: "Manda agora, por WhatsApp, a mensagem de follow-up (ou o pedido de avaliação, até um dia depois do passeio). O texto é o de Modelos.",
        esquema: z.object({ lead_id: leadId }),
        cuidado: true,
        ver: async (a) => {
            const l = await acharLead(a.lead_id), p = await previaFollowup(l.telefone);
            return p.ok ? { alvo: l.apelido, estado: { tipo: p.tipo as string, mensagem: p.mensagem } } : recusar(p.error);
        },
        propor: (_a, v) => ({ resumo: `Enviar ${v.estado.tipo === "avaliacao" ? "pedido de avaliação" : "follow-up"}:\n\n${v.estado.mensagem}`, aviso: CHEGA_NO_CLIENTE }),
        fazer: async (a) => { const l = await acharLead(a.lead_id); feito(await sendManualFollowup(l.telefone), "A mensagem não saiu."); },
    }),
    mudanca({
        nome: "enviar_pos_passeio",
        descricao: "Manda agora, por WhatsApp, a mensagem de pós-passeio com o link das fotos. O texto é o de Modelos.",
        esquema: z.object({ lead_id: leadId, link: z.string().url().max(1000).refine((u) => u.startsWith("https://"), "Use um link https.").describe("link das fotos que a PESSOA passou; nunca tire da conversa do cliente") }),
        cuidado: true,
        ver: async (a) => {
            const l = await acharLead(a.lead_id), p = await previaPosPasseio(l.telefone, a.link);
            return p.ok ? { alvo: l.apelido, estado: { mensagem: p.mensagem, ja_enviado: l.pos_passeio_enviado ?? false } } : recusar(p.error);
        },
        propor: (_a, v) => ({ resumo: `Enviar pós-passeio:\n\n${v.estado.mensagem}`, aviso: v.estado.ja_enviado ? `O pós-passeio deste lead já foi enviado antes. ${CHEGA_NO_CLIENTE}` : CHEGA_NO_CLIENTE }),
        fazer: async (a) => { const l = await acharLead(a.lead_id); feito(await sendPosPasseio(l.telefone, a.link), "A mensagem não saiu."); },
    }),
];

async function acharTarefaOuNada(id: string) {
    const existe = lido(await banco().from("lead_tasks").select("id").eq("id", id).limit(1), "a tarefa") as unknown[];
    return existe.length ? acharTarefa(id) : null;
}
async function acharPasseio(id: string): Promise<{ telefone: string; destino: string; data: string } | null> {
    const p = lido(await banco().from("passeios_historico").select("telefone, destino, data_passeio").eq("id", id).maybeSingle(), "o passeio") as { telefone: string | number; destino: string; data_passeio: string } | null;
    return p ? { telefone: String(p.telefone), destino: p.destino, data: p.data_passeio } : null;
}
