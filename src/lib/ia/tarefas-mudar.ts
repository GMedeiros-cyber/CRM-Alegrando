import { z } from "zod";
import * as acoes from "@/lib/actions/tarefas";
import type { MudancaDaTarefa, TarefaApagada } from "@/lib/actions/tarefas";
import { diaEmSaoPaulo } from "@/lib/hora-sao-paulo";
import { rotuloDoPrazo } from "@/lib/quadro";
import { diaEMes, nomeDaSituacao, type Passo, type Situacao, type Tarefa } from "@/lib/tarefas";
import { acharLead, banco, dia, feito, leadId, lido, mudanca, recusar, uuid, type Json } from "./tipos";

/** O que o assistente muda em Tarefas: as mesmas ações da tela, para as de escola e as da equipe, sempre com o clique da pessoa. */

const tarefaId = uuid.describe("id da tarefa, como veio de ver_tarefas, ver_roteiros ou ver_lead");
const pessoas = z.array(uuid).max(20).describe("ids de quem faz, como vieram de ver_tarefas ou ver_equipe; lista vazia = ninguém");
const situacao = z.enum(["fazer", "fazendo", "feito"]);
const prazoDe = (p: string | null) => (p ? rotuloDoPrazo(p, diaEmSaoPaulo(new Date())) : "sem dia");

type Estado = { texto: string; prazo: string | null; quem: string[]; observacao: string; situacao: Situacao; lista: string | null };
const estadoDe = (t: Tarefa): Estado => ({ texto: t.texto, prazo: t.prazo, quem: t.quem, observacao: t.observacao, situacao: t.situacao, lista: t.listaId });
const donoDe = (t: Tarefa) => t.escola?.nome ?? (t.origem === "equipe" ? "Equipe" : "Escola");
async function achar(ids: string[]): Promise<Tarefa[]> { const r = await acoes.getTarefasPor(ids); return r.ok ? r.tarefas : recusar(r.error); }
async function acharUma(id: string): Promise<Tarefa> { return (await achar([id]))[0] ?? recusar("Esta tarefa não existe mais."); }
/** Os nomes, na ordem pedida. Id que não é da equipe derruba o pedido: o modelo não pode inventar gente. */
async function nomesDe(ids: string[]): Promise<string> {
    if (!ids.length) return "ninguém";
    const l = lido(await banco().from("users").select("id, name").in("id", ids), "a equipe") as { id: string; name: string | null }[], nome = new Map(l.map((p) => [p.id, p.name ?? "sem nome"]));
    return ids.map((id) => nome.get(id) ?? recusar("Esta pessoa não está na equipe.")).join(" e ");
}
const iguais = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();

/** Leva uma tarefa até `para`, mexendo só no que é diferente. */
async function levar(t: Tarefa, para: Partial<Estado>, falha: string) {
    const m: MudancaDaTarefa = { ...(para.texto !== undefined && para.texto !== t.texto && { texto: para.texto }), ...(para.prazo !== undefined && para.prazo !== t.prazo && { prazo: para.prazo }), ...(para.quem && !iguais(para.quem, t.quem) && { quem: para.quem }), ...(para.observacao !== undefined && para.observacao !== t.observacao && { observacao: para.observacao }) };
    if (Object.keys(m).length) feito(await acoes.mudarTarefa(t.id, t.origem, m), falha);
    if (para.situacao && (para.situacao !== t.situacao || (para.lista && para.lista !== t.listaId))) feito(await acoes.situarTarefa(t.id, t.origem, para.situacao, para.lista), falha);
}
const VOLTA = "Não deu para desfazer.", NAO_SALVOU = "A tarefa não foi salva.";

type Varias = { tarefa_ids: string[]; passar_para?: string | null; tirar_de?: string; prazo?: string | null; situacao?: Situacao };
/** O que muda em cada uma. Vazio: ela já está assim. */
function novoDe(a: Varias, t: { quem: string[]; prazo: string | null; situacao: Situacao }): Partial<Estado> {
    const quem = a.passar_para === undefined && !a.tirar_de ? null : [...new Set([...(a.tirar_de ? t.quem.filter((q) => q !== a.tirar_de) : []), ...(a.passar_para ? [a.passar_para] : [])])];
    return { ...(quem && !iguais(quem, t.quem) && { quem }), ...(a.prazo !== undefined && a.prazo !== t.prazo && { prazo: a.prazo }), ...(a.situacao && a.situacao !== t.situacao && { situacao: a.situacao }) };
}

type EstadoDoPasso = { nome: string; dias_antes: number; quem: string[] };
const paraPasso = (e: EstadoDoPasso): Omit<Passo, "id"> => ({ nome: e.nome, diasAntes: e.dias_antes, quem: e.quem });
async function acharPasso(id: string): Promise<EstadoDoPasso | null> {
    const r = await acoes.getRoteiro(), p = r.ok ? r.passos.find((x) => x.id === id) : recusar(r.error);
    return p ? { nome: p.nome, dias_antes: p.diasAntes, quem: p.quem } : null;
}
const antes = (n: number) => (n ? `${n} ${n === 1 ? "dia" : "dias"} antes` : "no dia do passeio");
const TODAS = "Vale para todos os passeios da agenda, inclusive as tarefas que já estão abertas.";

export const MUDANCAS_DE_TAREFAS = [
    mudanca({
        nome: "criar_tarefa",
        descricao: "Cria uma tarefa. Com lead_id ela é da escola (o próximo passo dela) e aparece na ficha; sem lead_id, é da equipe. Não crie os passos do roteiro: eles nascem sozinhos quando o passeio entra na agenda.",
        esquema: z.object({ lead_id: leadId.optional(), texto: z.string().trim().min(1).max(300), prazo: dia.nullable().describe("o dia, ou null se a pessoa não disse"), pessoas: pessoas.optional(), observacao: z.string().trim().max(1000).optional() }),
        ver: async (a, criada?: string) => {
            const alvo = a.lead_id ? (await acharLead(a.lead_id)).apelido : "Equipe";
            return { alvo, estado: (criada ? estadoDe(await acharUma(criada)) : null) as Json };
        },
        propor: async (a) => ({ resumo: `Nova tarefa: ${a.texto} (${prazoDe(a.prazo)})${a.pessoas?.length ? `, com ${await nomesDe(a.pessoas)}` : ""}` }),
        fazer: async (a) => {
            const r = await acoes.criarTarefa({ texto: a.texto, prazo: a.prazo, quem: a.pessoas ?? [], telefone: a.lead_id ? (await acharLead(a.lead_id)).telefone : null, ...(a.observacao && { observacao: a.observacao }) });
            return r.ok ? r.tarefa.id : recusar(r.error);
        },
        desfazer: async (_a, _antes, criada) => feito(await acoes.apagarTarefa(criada, (await acharUma(criada)).origem), VOLTA),
    }),
    mudanca({
        nome: "concluir_tarefa",
        descricao: "Marca uma tarefa como feita, ou reabre (feita = false).",
        esquema: z.object({ tarefa_id: tarefaId, feita: z.boolean() }),
        ver: async (a) => { const t = await acharUma(a.tarefa_id); return { alvo: donoDe(t), estado: { texto: t.texto, situacao: t.situacao, lista: t.listaId } }; },
        propor: (a, v) => ((v.estado.situacao === "feito") === a.feita ? recusar(a.feita ? "Esta tarefa já está feita." : "Esta tarefa já está aberta.") : { resumo: `${a.feita ? "Concluir" : "Reabrir"}: ${v.estado.texto}` }),
        fazer: async (a) => levar(await acharUma(a.tarefa_id), { situacao: a.feita ? "feito" : "fazer" }, "A tarefa não foi marcada."),
        desfazer: async (a, era) => levar(await acharUma(a.tarefa_id), { situacao: era.situacao, lista: era.lista }, VOLTA),
    }),
    mudanca({
        nome: "mudar_tarefa",
        descricao: "Muda uma tarefa: texto, dia, quem faz, observação ou situação (fazer, fazendo, feito). Mande só o que muda. Para fazer a mesma mudança em várias, use mudar_varias_tarefas.",
        esquema: z.object({ tarefa_id: tarefaId, texto: z.string().trim().min(1).max(300).optional(), prazo: dia.nullable().optional().describe("null tira o dia"), pessoas: pessoas.optional().describe("a lista completa de quem fica com a tarefa"), observacao: z.string().trim().max(1000).optional(), situacao: situacao.optional() }),
        ver: async (a) => { const t = await acharUma(a.tarefa_id); return { alvo: donoDe(t), estado: estadoDe(t) }; },
        propor: async (a, v) => {
            const e = v.estado, partes = [
                a.texto !== undefined && a.texto !== e.texto && `texto → ${a.texto}`, a.prazo !== undefined && a.prazo !== e.prazo && `${prazoDe(e.prazo)} → ${prazoDe(a.prazo)}`, a.pessoas && !iguais(a.pessoas, e.quem) && `quem faz → ${await nomesDe(a.pessoas)}`,
                a.observacao !== undefined && a.observacao !== e.observacao && `observação → ${a.observacao || "vazia"}`, a.situacao && a.situacao !== e.situacao && `${nomeDaSituacao(e.situacao).toLocaleLowerCase("pt-BR")} → ${nomeDaSituacao(a.situacao).toLocaleLowerCase("pt-BR")}`,
            ].filter(Boolean);
            return partes.length ? { resumo: `${e.texto}: ${partes.join("; ")}` } : recusar("A tarefa já está assim.");
        },
        fazer: async (a) => levar(await acharUma(a.tarefa_id), { texto: a.texto, prazo: a.prazo, quem: a.pessoas, observacao: a.observacao, situacao: a.situacao }, NAO_SALVOU),
        desfazer: async (a, era) => levar(await acharUma(a.tarefa_id), era, VOLTA),
    }),
    mudanca({
        nome: "mudar_varias_tarefas",
        descricao: "Faz a mesma mudança em várias tarefas de uma vez: passar para outra pessoa, trocar o dia ou a situação. Para 'passe para a Ana o que é da Carla', mande tirar_de = Carla e passar_para = Ana.",
        esquema: z.object({
            tarefa_ids: z.array(uuid).min(1).max(50).describe("ids das tarefas, como vieram de ver_tarefas"), passar_para: uuid.nullable().optional().describe("id de quem vai fazer; null deixa sem ninguém. Sozinho, troca todas as pessoas da tarefa"),
            tirar_de: uuid.optional().describe("id de quem deixa de fazer; as outras pessoas da tarefa continuam"), prazo: dia.nullable().optional(), situacao: situacao.optional(),
        }),
        ver: async (a) => {
            const l = await achar([...new Set(a.tarefa_ids)]);
            return { alvo: l.length === 1 ? donoDe(l[0]) : `${l.length} tarefas`, estado: l.map((t) => ({ id: t.id, dono: donoDe(t), ...estadoDe(t) })) };
        },
        propor: async (a, v) => {
            if (a.passar_para === undefined && !a.tirar_de && a.prazo === undefined && !a.situacao) return recusar("Diga o que mudar nas tarefas.");
            if (v.estado.length < new Set(a.tarefa_ids).size) return recusar("Uma destas tarefas não existe mais. Leia de novo.");
            const mudam = v.estado.filter((t) => Object.keys(novoDe(a, t)).length);
            if (!mudam.length) return recusar("Estas tarefas já estão assim.");
            const oque = [a.passar_para && `passar para ${await nomesDe([a.passar_para])}`, a.passar_para === null && "deixar sem ninguém", a.tirar_de && `tirar de ${await nomesDe([a.tirar_de])}`, a.prazo !== undefined && `mudar o dia para ${prazoDe(a.prazo)}`, a.situacao && `mudar para ${nomeDaSituacao(a.situacao).toLocaleLowerCase("pt-BR")}`].filter(Boolean).join(" e ");
            return { resumo: `${oque[0].toLocaleUpperCase("pt-BR")}${oque.slice(1)}:\n\n${mudam.map((t) => `${t.texto}, ${t.dono}${t.prazo ? `, ${diaEMes(t.prazo)}` : ""}`).join("\n")}` };
        },
        fazer: async (a) => { for (const t of await achar([...new Set(a.tarefa_ids)])) await levar(t, novoDe(a, t), "Nem todas as tarefas mudaram. Confira a lista."); },
        desfazer: async (a, era) => { for (const t of await achar(a.tarefa_ids)) { const e = era.find((x) => x.id === t.id); if (e) await levar(t, e, "Nem todas as tarefas voltaram. Confira a lista."); } },
    }),
    mudanca({
        nome: "apagar_tarefa",
        descricao: "Apaga uma tarefa. Se ela já foi cumprida, prefira concluir_tarefa. Num passo do roteiro, quer dizer que ele não precisa neste passeio.",
        esquema: z.object({ tarefa_id: tarefaId }),
        ver: async (a) => { const t = (await achar([a.tarefa_id]))[0]; return { alvo: t ? donoDe(t) : "", estado: t ? { ...estadoDe(t), do_roteiro: !!t.passoId } : null }; },
        propor: (_a, v) => (v.estado ? { resumo: v.estado.do_roteiro ? `Não precisa neste passeio: ${v.estado.texto}` : `Apagar tarefa: ${v.estado.texto}` } : recusar("Esta tarefa não existe mais.")),
        fazer: async (a) => { const r = await acoes.apagarTarefa(a.tarefa_id, (await acharUma(a.tarefa_id)).origem); return r.ok ? (r.apagada as unknown as Json) : recusar(r.error); },
        desfazer: async (_a, _antes, apagada) => feito(await acoes.devolverTarefa(apagada as unknown as TarefaApagada), VOLTA),
    }),
    mudanca({
        nome: "mudar_roteiro",
        descricao: "Muda o roteiro que toda escola segue: nome do passo, quantos dias antes do passeio e quem faz. Sem passo_id, cria um passo novo (precisa de nome e dias_antes). Para um passeio só, use mudar_tarefa ou apagar_tarefa.",
        esquema: z.object({ passo_id: uuid.optional().describe("como veio de ver_roteiros"), nome: z.string().trim().min(1).max(80).optional(), dias_antes: z.number().int().min(0).max(365).optional(), pessoas: pessoas.optional() }),
        ver: async (a, criado?: string) => ({ alvo: "Roteiro do passeio", estado: (a.passo_id || criado ? await acharPasso(a.passo_id ?? criado!) : null) as Json }),
        propor: async (a, v) => {
            const e = v.estado as EstadoDoPasso | null;
            if (!a.passo_id) return a.nome && a.dias_antes !== undefined ? { resumo: `Novo passo: ${a.nome}, ${antes(a.dias_antes)}${a.pessoas?.length ? `, com ${await nomesDe(a.pessoas)}` : ""}`, aviso: TODAS } : recusar("Diga o nome do passo e quantos dias antes do passeio.");
            if (!e) return recusar("Este passo não está mais no roteiro.");
            const partes = [a.nome && a.nome !== e.nome && `nome → ${a.nome}`, a.dias_antes !== undefined && a.dias_antes !== e.dias_antes && `${antes(e.dias_antes)} → ${antes(a.dias_antes)}`, a.pessoas && !iguais(a.pessoas, e.quem) && `quem faz → ${await nomesDe(a.pessoas)}`].filter(Boolean);
            return partes.length ? { resumo: `${e.nome}: ${partes.join("; ")}`, aviso: TODAS } : recusar("O passo já está assim.");
        },
        fazer: async (a, era) => {
            const e = era as EstadoDoPasso | null, r = await acoes.salvarPasso(a.passo_id ?? null, paraPasso({ nome: a.nome ?? e!.nome, dias_antes: a.dias_antes ?? e!.dias_antes, quem: a.pessoas ?? e?.quem ?? [] }));
            return r.ok ? r.id : recusar(r.error);
        },
        desfazer: async (a, era, criado) => feito(a.passo_id ? await acoes.salvarPasso(a.passo_id, paraPasso(era as EstadoDoPasso)) : await acoes.tirarPasso(criado, true), VOLTA),
    }),
    mudanca({
        nome: "tirar_do_roteiro",
        descricao: "Tira um passo do roteiro de todas as escolas. As tarefas abertas dele saem junto; as feitas ficam.",
        esquema: z.object({ passo_id: uuid.describe("como veio de ver_roteiros") }),
        ver: async (a) => ({ alvo: "Roteiro do passeio", estado: (await acharPasso(a.passo_id)) as Json }),
        propor: async (a, v) => {
            if (!v.estado) return recusar("Este passo não está mais no roteiro.");
            const r = await banco().from("lead_tasks").select("id", { count: "exact", head: true }).eq("passo_id", a.passo_id).eq("done", false);
            if (r.error) return recusar("Não deu para contar as tarefas agora.");
            return { resumo: `Tirar do roteiro: ${(v.estado as EstadoDoPasso).nome}`, aviso: `${r.count ?? 0} ${r.count === 1 ? "tarefa aberta sai" : "tarefas abertas saem"} da lista.` };
        },
        fazer: async (a) => feito(await acoes.tirarPasso(a.passo_id, true), "O passo continua no roteiro."),
        desfazer: async (a) => feito(await acoes.tirarPasso(a.passo_id, false), VOLTA),
    }),
];
