/**
 * Banco, arquivos, WhatsApp e n8n de mentira, num processo só, em memória.
 *
 * O CRM roda o código de verdade contra ele: server actions, rotas, webhook e
 * tempo real. Nada sai da máquina, e cada teste começa com os mesmos dados.
 *
 * A OpenAI também é de mentira: cada volta do modelo é um passo do `roteiro` que
 * o teste escreve. Prova o caminho inteiro, menos se o modelo de verdade escolhe
 * bem as funções.
 *
 * O que ele NÃO prova: o SQL das funções do Postgres e as permissões (RLS), que
 * aqui são imitados. Isso quem confere é `banco-de-teste.mjs`.
 */
import http from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dados, MINUTO } from "./dados.mjs";

const { WebSocketServer } = createRequire(import.meta.url)("ws");

let T; // tabelas
let arquivos; // R2 e Storage: chave → { tipo, corpo }
let saidas; // o que sairia para o mundo: { para, rota, corpo }
let regras; // falhas pedidas pelo teste
let consultas;
let ia; // { roteiro: passos que o modelo vai dar, pedidos: o que chegou nele }
let RELOGIO = 0;
const sockets = new Set();

/** WAV mudo, para o player ter o que tocar. */
function silencio(segundos) {
    const b = Buffer.alloc(44 + 8000 * segundos, 128);
    b.write("RIFF", 0); b.writeUInt32LE(b.length - 8, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(b.length - 44, 40);
    return b;
}
function zerar() {
    T = dados();
    arquivos = new Map([
        ["teste/foto.svg", { tipo: "image/svg+xml", corpo: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#9db8c9"/><path d="M0 600 300 260l190 200 130-130 280 270z" fill="#54706b"/><circle cx="700" cy="150" r="60" fill="#f6d089"/></svg>') }],
        ["teste/proposta.pdf", { tipo: "application/pdf", corpo: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>") }],
        ["teste/audio.ogg", { tipo: "audio/wav", corpo: silencio(2) }],
    ]);
    saidas = [];
    regras = { recusar: [], quebrar: [], sumir: [], surdo: false, lento: 0, atrasar: null };
    consultas = [];
    ia = { roteiro: [], pedidos: [], significados: 0 };
}
zerar();

/** Horário sempre crescente: dois inserts no mesmo milissegundo embaralhavam a ordem. */
const agora = () => { RELOGIO = Math.max(Date.now(), RELOGIO + 1); return new Date(RELOGIO).toISOString(); };

const PADRAO = {
    messages: () => ({ sender_name: null, media_type: "text", metadata: null, reactions: {}, pinned: false, created_by: null, canal: "alegrando" }),
    "Clientes _WhatsApp": () => ({ nome: null, favorito: false, ia_ativa: true, foto_url: null, last_seen_at: null, canal: "alegrando", kanban_position: 0 }),
    contratos: () => ({ status: "rascunho" }),
    lead_tasks: () => ({ done: false, prazo: null, quem: [], observacao: null, fazendo: false, feita_em: null, passo_id: null, evento_id: null, evento_dia: null }),
    task_cards: () => ({ description: null, position: 0, assigned_user_id: null, assigned_user_ids: [], prazo: null, feita_em: null }),
    task_lists: () => ({ situacao: null }),
    roteiro_passos: () => ({ quem: [], tirado_em: null }),
    kanban_columns: () => ({ slug: null, fase: null, dias_limite: 14 }),
    respostas_rapidas: () => ({ ordem: 0, ativo: true }),
    // Os passeios são numerados, como no banco real.
    documents: () => ({ id: Math.max(0, ...T.documents.map((d) => d.id)) + 1, metadata: null, embedding: null, destaque: false }),
    ia_acoes: () => ({ situacao: "pendente", aviso: null, cuidado: false, antes: null, depois: null, saida: null, erro: null, decidida_em: null }),
    ia_mensagens: () => ({ texto: "", secao: null, lead_id: null, pedido_id: null, rascunhos: [], erro: null }),
    ia_conhecimento: () => ({ parte: 0, embedding: null, criado_por: null, criado_por_nome: null }),
    email_sends: () => ({ lead_id: null, origem: "individual", status: "pending", error: null, sent_at: null, scheduled_for: null, attachments: null, gmail_thread_id: null, gmail_message_id: null, envio_id: null, nome: null }),
    email_replies: () => ({ from_name: null, subject: null, snippet: null, body_text: null, body_text_full: null, body_html: null, read_at: null, attachments: null, attachments_missing: null, attachments_pending: null, resumo_ia: null }),
    email_envios: () => ({ publico: "", texto: "", fim: "", bloco: null, modelo_id: null, lembra_id: null, criado_por: null }),
    email_modelos: () => ({ assunto: "", texto: "", fim: "", bloco: null, tirado_em: null }),
    email_saidas: () => ({ email_send_id: null }),
};
const CHAVE_UNICA = { crm_settings: ["chave"], "Clientes _WhatsApp": ["telefone", "canal"], labels: ["name"], respostas_rapidas: ["atalho"], lead_labels: ["lead_id", "label_id"], email_saidas: ["email"] };
/** Índice único com mais de uma coluna, em que nulo não conta. */
const UNICAS = { lead_tasks: ["evento_id", "passo_id"] };

// ---------------------------------------------------------------- filtros
const ler = (l, coluna) => {
    const [c, chave] = coluna.split("->>");
    return chave ? (l[c]?.[chave] ?? null) : (l[c] ?? null);
};
function teste(l, coluna, expressao) {
    if (expressao.startsWith("not.")) return !teste(l, coluna, expressao.slice(4));
    const i = expressao.indexOf(".");
    const op = expressao.slice(0, i), v = expressao.slice(i + 1);
    const atual = ler(l, coluna);
    const igual = (x) => String(atual) === x.replace(/^"|"$/g, "");
    switch (op) {
        case "eq": return atual !== null && igual(v);
        case "neq": return atual !== null && !igual(v);
        case "in": return atual !== null && (v.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|[^,]+/g) ?? []).some(igual);
        case "is": return v === "null" ? atual === null : String(atual) === v;
        case "gt": case "gte": case "lt": case "lte": {
            if (atual === null) return false;
            const n = Number(v), a = typeof atual === "number" && !Number.isNaN(n) ? atual - n : String(atual) < v ? -1 : String(atual) > v ? 1 : 0;
            return { gt: a > 0, gte: a >= 0, lt: a < 0, lte: a <= 0 }[op];
        }
        case "like": case "ilike":
            return atual !== null && new RegExp(`^${v.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/[%*]/g, ".*")}$`, op === "ilike" ? "is" : "s").test(String(atual));
        default: throw new Error(`operador não imitado: ${op}`);
    }
}
function partes(texto) { // "a.eq.1,b.in.(x,y)" respeitando parênteses
    const s = []; let nivel = 0, atual = "";
    for (const c of texto) {
        if (c === "(") nivel++;
        if (c === ")") nivel--;
        if (c === "," && !nivel) { s.push(atual); atual = ""; } else atual += c;
    }
    return atual ? [...s, atual] : s;
}
const FORA = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
function filtrar(linhas, q) {
    return linhas.filter((l) => [...q].every(([k, v]) => {
        if (FORA.has(k) || k.endsWith(".order")) return true; // "email_replies.order" ordena as linhas de dentro
        if (k === "or") return partes(v.slice(1, -1)).some((p) => { const i = p.indexOf("."); return teste(l, p.slice(0, i), p.slice(i + 1)); });
        return teste(l, k, v);
    }));
}
function ordenar(linhas, ordem) {
    if (!ordem) return linhas;
    const chaves = ordem.split(",").map((o) => { const [c, dir = "asc", nulos] = o.split("."); return { c, d: dir === "desc" ? -1 : 1, fim: nulos ? nulos === "nullslast" : dir !== "desc" }; });
    return [...linhas].sort((a, b) => {
        for (const { c, d, fim } of chaves) {
            const x = ler(a, c), y = ler(b, c);
            if (x === y) continue;
            if (x === null) return fim ? 1 : -1;
            if (y === null) return fim ? -1 : 1;
            return (x < y ? -1 : 1) * d;
        }
        return 0;
    });
}
const LIGA = { label_id: "labels" };
function escolher(l, select) {
    if (!select || select === "*") return l;
    return Object.fromEntries(partes(select.replace(/\s/g, "")).map((c) => {
        const filhas = /^email_replies\((.*)\)$/.exec(c);
        if (filhas) return ["email_replies", T.email_replies.filter((x) => x.email_send_id === l.id).sort((a, b) => (a.received_at < b.received_at ? -1 : 1)).map((x) => escolher(x, filhas[1]))];
        const m = /^(\w+):(\w+)\((.*)\)$/.exec(c);
        if (!m) return [c, l[c] ?? null];
        const alvo = T[LIGA[m[2]]].find((x) => x.id === l[m[2]]);
        return [m[1], alvo ? escolher(alvo, m[3]) : null];
    }));
}

// ----------------------------------------------------- funções do Postgres
const doCliente = (m) => m.sender_type === "cliente";
function conversas({ p_canal, p_search, p_label_ids }) {
    const busca = p_search?.toLowerCase();
    return T["Clientes _WhatsApp"].filter((c) => c.canal === p_canal
        && (!busca || (c.nome ?? "").toLowerCase().includes(busca) || c.telefone.includes(busca))
        && (!p_label_ids?.length || T.lead_labels.some((x) => x.lead_id === c.id && p_label_ids.includes(x.label_id))),
    ).map((c) => {
        const ms = T.messages.filter((m) => m.telefone === c.telefone && m.canal === c.canal).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
        const u = ms[0];
        return {
            ...c, ms,
            last_message_at: u?.created_at ?? null,
            unread_count: ms.filter((m) => doCliente(m) && (!c.last_seen_at || m.created_at > c.last_seen_at)).length,
            tem_email: T.email_replies.some((r) => r.lead_id === c.id),
            aguardando: !!u && doCliente(u) && !c.telefone.endsWith("-group") && Date.now() - Date.parse(u.created_at) < 7 * 1440 * MINUTO,
            labels: T.lead_labels.filter((x) => x.lead_id === c.id).map((x) => { const l = T.labels.find((t) => t.id === x.label_id); return { id: l.id, name: l.name, color: l.color }; }),
        };
    });
}
const RPC = {
    list_clientes_by_last_msg(p) {
        const base = conversas(p);
        const conta = { total_count: base.length, count_nao_lidas: base.filter((c) => c.unread_count).length, count_favoritos: base.filter((c) => c.favorito).length, count_emails: base.filter((c) => c.tem_email).length };
        const aba = { nao_lidas: (c) => c.unread_count > 0, aguardando: (c) => c.aguardando, favoritos: (c) => c.favorito, emails: (c) => c.tem_email }[p.p_aba] ?? (() => true);
        const quando = (c) => c.last_message_at ?? c.created_at;
        return base.filter(aba).sort((a, b) => (quando(a) < quando(b) ? 1 : -1)).slice(p.p_offset, p.p_offset + p.p_limit).map((c) => ({ ...c, ms: undefined, ...conta }));
    },
    contar_aguardando: (p) => conversas(p).filter((c) => c.aguardando).length,
    previas_das_conversas: ({ p_canal, p_telefones }) => conversas({ p_canal }).filter((c) => p_telefones.includes(c.telefone)).map((c) => {
        const u = c.ms[0];
        let espera = null;
        for (const m of c.ms) { if (!doCliente(m)) break; espera = m.created_at; }
        return { telefone: c.telefone, texto: u?.content ?? null, tipo: u?.media_type ?? null, remetente: u?.sender_type ?? null, remetente_nome: u?.sender_name ?? null, esperando_desde: espera, etapa: T.kanban_columns.find((k) => k.id === c.kanban_column_id)?.name ?? null };
    }),
    quadro_kanban: ({ p_canal, p_fora = false }) => conversas({ p_canal }).filter((c) => !c.telefone.endsWith("-group") && !!c.fora_do_funil_em === p_fora).map((c) => {
        const u = c.ms[0];
        let espera = null;
        for (const m of c.ms) { if (!doCliente(m)) break; espera = m.created_at; }
        return {
            id: c.id, telefone: c.telefone, nome: c.nome, foto_url: c.foto_url, ia_ativa: c.ia_ativa ?? true, created_at: c.created_at,
            kanban_column_id: c.kanban_column_id, etapa_desde: c.etapa_desde ?? null, atendente_id: c.atendente_id ?? null, fora_em: c.fora_do_funil_em ?? null, fora_motivo: c.fora_do_funil_motivo ?? null,
            ultima: u ? { texto: u.content, tipo: u.media_type, remetente: u.sender_type, remetente_nome: u.sender_name, em: u.created_at } : null, esperando_desde: espera, labels: c.labels,
            contratos: ordenar(T.contratos.filter((k) => k.lead_id === c.id), "created_at.desc").map(({ destino, data_passeio, qtd_alunos, valor_total }) => ({ destino, data_passeio, qtd_alunos, valor_total })),
            tarefas: ordenar(T.lead_tasks.filter((t) => String(t.telefone) === c.telefone), "created_at.asc").map(({ id, text, done, prazo }) => ({ id, text, done, prazo: prazo ?? null })),
        };
    }),
    get_dashboard_stats() {
        const l = T["Clientes _WhatsApp"];
        return { leads_total: l.length, leads_alegrando: l.length, leads_festas: 0, ia_ativa: l.filter((c) => c.ia_ativa).length, ia_manual: l.filter((c) => !c.ia_ativa).length, followups_count: 0 };
    },
    /** Conta curta de 20261231200000_dashboard_numeros.sql: um período só vale para os três. O SQL de verdade é provado em `dashboard-sql.test.ts`. */
    dashboard_numeros({ p_canal }) {
        const sp = (iso) => new Date(new Date(iso).getTime() - 3 * 3_600_000), por = {}, horas = {}, espera = [];
        for (const c of T["Clientes _WhatsApp"].filter((x) => x.canal === p_canal)) { const m = sp(c.created_at).toISOString().slice(0, 7); por[m] = (por[m] ?? 0) + 1; }
        for (const c of conversas({ p_canal }).filter((x) => !x.telefone.endsWith("-group"))) {
            const ms = [...c.ms].reverse();
            ms.forEach((m, i) => {
                if (!doCliente(m)) return;
                const d = sp(m.created_at), dia = d.getUTCDay() || 7, h = d.getUTCHours();
                if (dia < 7 && h >= 7 && h <= 19) horas[`${dia},${h}`] = (horas[`${dia},${h}`] ?? 0) + 1;
                if (i && doCliente(ms[i - 1])) return;
                const r = ms.slice(i).find((x) => !doCliente(x));
                espera.push(r ? (new Date(r.created_at) - new Date(m.created_at)) / 60_000 : null);
            });
        }
        const ok = espera.filter((x) => x !== null).sort((a, b) => a - b), tres = (v) => ({ 3: v, 6: v, 12: v });
        return {
            contatos: Object.entries(por).sort().map(([mes, n]) => ({ mes, n })), antes: tres(null),
            resposta: tres({ n: espera.length, ate1h: ok.filter((x) => x <= 60).length, sem: espera.length - ok.length, mediana: ok.length ? Math.round(ok[Math.floor(ok.length / 2)]) : null }),
            mapa: tres(Object.entries(horas).map(([k, n]) => [...k.split(",").map(Number), n])),
        };
    },
    reorder_kanban_columns: ({ column_ids, new_positions }) => { column_ids.forEach((id, i) => { T.kanban_columns.find((k) => k.id === id).position = new_positions[i]; }); return null; },
    reorder_task_lists: ({ list_ids, new_positions }) => { list_ids.forEach((id, i) => { T.task_lists.find((k) => k.id === id).position = new_positions[i]; }); return null; },
};

/**
 * As funções de 20261231170000_ia_conhecimento.sql, em versão curta: contam
 * palavras em comum. O SQL de verdade é provado em `conhecimento-sql.test.ts`.
 */
const semAcento = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const palavras = (t) => new Set((semAcento(t).match(/[a-z0-9]{3,}/g) ?? []).map((p) => p.replace(/(oes|ao|es|s)$/, "")));
const emComum = (a, b) => { const y = palavras(b); return [...palavras(a)].filter((p) => y.has(p)).length; };
const marca = (l) => createHash("md5").update(`${l.titulo}\n${l.conteudo}`).digest("hex");
Object.assign(RPC, {
    ia_conhecimento_sincronizar({ p_metodos = [] }) {
        const fonte = [
            ...T.documents.map((d) => ({ tipo: "passeio", origem_id: String(d.id), titulo: d.tipo_passeio, conteudo: d.content })),
            ...T.respostas_rapidas.filter((r) => r.ativo).map((r) => ({ tipo: "resposta", origem_id: r.id, titulo: r.titulo, conteudo: r.conteudo })),
            ...p_metodos.map((m) => ({ tipo: "metodo", origem_id: m.id, titulo: m.titulo, conteudo: m.conteudo })),
        ];
        const acha = (f) => (l) => l.tipo === f.tipo && l.origem_id === f.origem_id;
        T.ia_conhecimento = T.ia_conhecimento.filter((l) => ["material", "aprendido"].includes(l.tipo) || fonte.some(acha(l)));
        for (const f of fonte) {
            const l = T.ia_conhecimento.find(acha(f));
            if (!l) inserir("ia_conhecimento", { ...f, marca: marca(f) }, { avisa: false });
            else if (marca(l) !== marca(f)) Object.assign(l, f, { marca: marca(f), embedding: null });
        }
        return T.ia_conhecimento.filter((l) => !l.embedding).length;
    },
    ia_conhecimento_indexar: ({ p_itens }) => p_itens.filter((i) => { const l = T.ia_conhecimento.find((x) => x.id === i.id && marca(x) === i.marca); if (l) l.embedding = i.embedding; return !!l; }).length,
    ia_buscar_conhecimento: ({ p_texto, p_tipos, p_quantos }) => T.ia_conhecimento.filter((l) => !p_tipos || p_tipos.includes(l.tipo))
        .map((l) => ({ ...l, embedding: undefined, pontos: emComum(p_texto, `${l.titulo} ${l.conteudo}`) })).filter((l) => l.pontos).sort((a, b) => b.pontos - a.pontos).slice(0, p_quantos),
    ia_exemplos_da_equipe: ({ p_texto, p_canal, p_quantos }) => T.messages.filter((m) => m.canal === p_canal && doCliente(m) && !m.telefone.endsWith("-group") && emComum(p_texto, m.content)).flatMap((m) => {
        const r = T.messages.filter((x) => x.telefone === m.telefone && x.canal === p_canal && x.sender_type === "equipe" && x.created_at > m.created_at).sort((a, b) => (a.created_at < b.created_at ? -1 : 1))[0];
        return r ? [{ em: m.created_at, pergunta: m.content, resposta: r.content }] : [];
    }).slice(0, p_quantos),
    ia_conversas_da_pessoa: ({ p_usuario, p_busca, p_quantas = 50 }) => T.ia_conversas.filter((c) => c.usuario === p_usuario && (!p_busca || T.ia_mensagens.some((m) => m.conversa_id === c.id && semAcento(m.texto).includes(semAcento(p_busca)))))
        .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).slice(0, p_quantas)
        .map((c) => ({ id: c.id, titulo: c.titulo, updated_at: c.updated_at, previa: T.ia_mensagens.filter((m) => m.conversa_id === c.id && m.de === "assistente" && m.texto).at(-1)?.texto.slice(0, 160) ?? null })),
    ia_perguntas_frequentes({ p_secao, p_quantas = 3 }) {
        const conta = new Map();
        for (const m of T.ia_mensagens) if (m.de === "pessoa" && m.secao === p_secao && !m.lead_id && m.texto.length >= 6 && m.texto.length <= 48) { const k = semAcento(m.texto).replace(/[^a-z0-9]+/g, " ").trim(); conta.set(k, { texto: m.texto, vezes: (conta.get(k)?.vezes ?? 0) + 1 }); }
        return [...conta.values()].filter((c) => c.vezes >= 3).sort((a, b) => b.vezes - a.vezes).slice(0, p_quantas);
    },
});

/** `marcar_tarefa_feita`, da migration 20261231220000: vale também ao criar. */
const pronta = (l, sim) => { l.feita_em = sim ? (l.feita_em ?? agora()) : null; };
const AO_GRAVAR = {
    lead_tasks(l, antes) { if (antes && antes.done === l.done) return; if (l.done) l.fazendo = false; pronta(l, l.done); },
    task_cards(l, antes) { if (antes && antes.list_id === l.list_id) return; pronta(l, T.task_lists.find((x) => x.id === l.list_id)?.situacao === "feito"); },
};
/** O gatilho `marcar_troca_de_etapa` da migration 20261231090000. */
const GATILHO = {
    lead_tasks: (l, antes) => { l.updated_at = agora(); AO_GRAVAR.lead_tasks(l, antes); },
    task_cards: (l, antes) => { l.updated_at = agora(); AO_GRAVAR.task_cards(l, antes); },
    "Clientes _WhatsApp"(l, antes) {
        if (l.kanban_column_id === antes.kanban_column_id) return;
        if ((l.etapa_desde ?? null) === (antes.etapa_desde ?? null)) l.etapa_desde = agora();
        if (l.kanban_column_id) l.fora_do_funil_em = l.fora_do_funil_motivo = null;
    },
};

// ------------------------------------------------------------- tempo real
function avisar(tipo, tabela, linha) {
    if (regras.surdo) return;
    for (const w of sockets) for (const [topico, { pedidos, junta }] of w.topicos) {
        const ids = pedidos.filter((p) => p.table === tabela && (p.event === "*" || p.event === tipo)
            && (!p.filter || tipo === "DELETE" || (() => { const [c, e] = p.filter.split(/=(.*)/s); return teste(linha, c, e); })())).map((p) => p.id);
        if (!ids.length) continue;
        const data = {
            schema: "public", table: tabela, commit_timestamp: agora(), type: tipo, errors: null,
            columns: Object.keys(linha).map((name) => ({ name, type: typeof linha[name] === "object" && linha[name] ? "jsonb" : typeof linha[name] === "boolean" ? "bool" : "text" })),
            record: tipo === "DELETE" ? {} : linha, old_record: { id: linha.id },
        };
        w.send(JSON.stringify([junta, null, topico, "postgres_changes", { ids, data }]));
    }
}
/** O jsonb não guarda a ordem das chaves: as curtas vêm primeiro. */
const jsonb = (v) => (Array.isArray(v) ? v.map(jsonb) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1)).map(([k, x]) => [k, jsonb(x)])) : v);
const comoGuarda = (tabela, linha) => (tabela === "ia_acoes" ? jsonb(linha) : linha);
function inserir(tabela, linha, { avisa = true } = {}) {
    linha = comoGuarda(tabela, linha);
    const nova = { id: randomUUID(), created_at: agora(), updated_at: agora(), ...PADRAO[tabela]?.(), ...linha };
    AO_GRAVAR[tabela]?.(nova);
    T[tabela].push(nova);
    if (avisa) avisar("INSERT", tabela, nova);
    return nova;
}

/** Chaves estrangeiras do banco real (pg_constraint, produção e teste iguais em 30/12/2026): apagar o pai apaga ou solta os filhos. */
const FILHOS = {
    labels: [["lead_labels", "label_id", "apaga"]],
    "Clientes _WhatsApp": [["lead_labels", "lead_id", "apaga"], ["contratos", "lead_id", "apaga"], ["email_sends", "lead_id", "solta"], ["email_replies", "lead_id", "solta"]],
    email_sends: [["email_replies", "email_send_id", "apaga"], ["email_saidas", "email_send_id", "solta"]],
    email_envios: [["email_sends", "envio_id", "solta"], ["email_envios", "lembra_id", "solta"]],
    email_modelos: [["email_envios", "modelo_id", "solta"]],
    ia_conversas: [["ia_mensagens", "conversa_id", "apaga"]],
    kanban_columns: [["Clientes _WhatsApp", "kanban_column_id", "solta"]],
    task_lists: [["task_cards", "list_id", "apaga"]],
    roteiro_passos: [["lead_tasks", "passo_id", "solta"], ["roteiro_dispensas", "passo_id", "apaga"]],
};
function apagar(tabela, linhas) {
    if (!linhas.length) return;
    const ids = new Set(linhas.map((l) => l.id));
    T[tabela] = T[tabela].filter((l) => !linhas.includes(l));
    for (const [filha, coluna, acao] of FILHOS[tabela] ?? []) {
        const presas = T[filha].filter((l) => ids.has(l[coluna]));
        if (acao === "apaga") apagar(filha, presas);
        else presas.forEach((l) => { l[coluna] = null; avisar("UPDATE", filha, l); });
    }
    linhas.forEach((l) => avisar("DELETE", tabela, l));
}

// ------------------------------------------------------------------ http
const erro = (r, status, code, message, details = null) => { r.statusCode = status; r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ code, message, details, hint: null })); };

function rest(q, r, url, corpo) {
    const nome = decodeURIComponent(url.pathname.replace("/rest/v1/", ""));
    const json = corpo.length ? JSON.parse(corpo) : null;
    consultas.push(`${q.method} ${nome}`);
    if (regras.quebrar.some((x) => nome.includes(x) || `${q.method} ${nome}`.includes(x))) return erro(r, 500, "XX000", "falha pedida pelo teste");

    if (nome.startsWith("rpc/")) {
        const f = RPC[nome.slice(4)];
        if (!f || regras.sumir.includes(nome.slice(4))) return erro(r, 404, "PGRST202", "função não existe");
        r.setHeader("content-type", "application/json");
        return r.end(JSON.stringify(f(json)));
    }
    // Tabela que a migration ainda não criou: `sumir` com o nome dela.
    if (regras.sumir.includes(nome)) return erro(r, 404, "PGRST205", `Could not find the table 'public.${nome}' in the schema cache`);
    if (!T[nome]) { console.error("[banco-falso] tabela não imitada:", nome); return erro(r, 404, "42P01", `tabela ${nome} não existe`); }

    const p = url.searchParams, prefer = q.headers.prefer ?? "";
    // `lead_tasks.telefone` é numérico de verdade: grupo de WhatsApp ("...-group") derruba a consulta.
    if (nome === "lead_tasks" && [p.get("telefone") ?? "", ...[].concat(json ?? []).map((l) => String(l.telefone ?? ""))].some((t) => t.includes("-group"))) return erro(r, 400, "22P02", "invalid input syntax for type numeric");
    let linhas = [];
    const semColuna = json && Object.keys([].concat(json)[0] ?? {}).find((c) => regras.sumir.includes(c));
    if (semColuna) return erro(r, 400, "PGRST204", `Could not find the '${semColuna}' column of '${nome}' in the schema cache`);
    if (q.method === "POST") {
        const unica = p.get("on_conflict")?.split(",") ?? CHAVE_UNICA[nome] ?? UNICAS[nome];
        for (const l of [].concat(json)) {
            const igual = unica && T[nome].find((x) => unica.every((c) => l[c] !== undefined && l[c] !== null && String(x[c]) === String(l[c])));
            if (igual && prefer.includes("merge-duplicates")) { Object.assign(igual, l); avisar("UPDATE", nome, igual); linhas.push(igual); }
            else if (igual && prefer.includes("ignore-duplicates")) continue;
            else if (igual) return erro(r, 409, "23505", `duplicate key value violates unique constraint em ${nome}`);
            else linhas.push(inserir(nome, l));
        }
        r.statusCode = 201;
    } else {
        // Coluna que a migration ainda não criou: `sumir` com o nome dela.
        const falta = (p.get("select") ?? "").split(",").find((c) => regras.sumir.includes(c.trim()));
        if (falta) return erro(r, 400, "42703", `column ${falta} does not exist`);
        linhas = filtrar(T[nome], p);
        if (q.method === "PATCH") linhas.forEach((l) => { const antes = { ...l }; Object.assign(l, comoGuarda(nome, json)); GATILHO[nome]?.(l, antes); avisar("UPDATE", nome, l); });
        if (q.method === "DELETE") apagar(nome, linhas);
    }
    const total = linhas.length;
    linhas = ordenar(linhas, p.get("order"));
    const de = Number(p.get("offset") ?? 0);
    linhas = linhas.slice(de, p.has("limit") ? de + Number(p.get("limit")) : undefined).map((l) => escolher(l, p.get("select")));
    r.setHeader("content-range", `${linhas.length ? `0-${linhas.length - 1}` : "*"}/${prefer.includes("count=") ? total : "*"}`);
    r.setHeader("content-type", "application/json");
    if ((q.headers.accept ?? "").includes("vnd.pgrst.object")) {
        if (linhas.length !== 1) return erro(r, 406, "PGRST116", "JSON object requested, multiple (or no) rows returned", `The result contains ${linhas.length} rows`);
        return r.end(JSON.stringify(linhas[0]));
    }
    r.end(q.method === "HEAD" ? undefined : JSON.stringify(q.method === "GET" || prefer.includes("return=representation") ? linhas : null));
}

function arquivo(q, r, chave, corpo) {
    if (regras.quebrar.includes("arquivo") && q.method === "PUT") { r.statusCode = 500; return r.end(); }
    if (q.method === "PUT" || q.method === "POST") { arquivos.set(chave, { tipo: q.headers["content-type"], corpo, em: agora() }); r.setHeader("content-type", "application/json"); return r.end(q.method === "POST" ? JSON.stringify({ Key: chave }) : undefined); }
    if (q.method === "DELETE") { arquivos.delete(chave); r.statusCode = 204; return r.end(); }
    const a = arquivos.get(chave);
    if (!a) { r.statusCode = 404; return r.end(q.method === "HEAD" ? undefined : '{"statusCode":"404","error":"not_found","message":"Object not found"}'); }
    r.setHeader("content-type", a.tipo ?? "application/octet-stream");
    r.setHeader("content-length", a.corpo.length);
    r.end(q.method === "HEAD" ? undefined : a.corpo);
}

/** Passo do roteiro: `{ texto }`, `{ funcoes: [[nome, args]] }`, `{ recusa: [status, corpo] }`, `{ corta: true }` ou `{ espera: ms }` junto de qualquer um. */
async function openai(r, corpo) {
    ia.pedidos.push(JSON.parse(corpo));
    const passo = ia.roteiro.shift() ?? { texto: "Sem roteiro." };
    if (passo.espera) await new Promise((ok) => setTimeout(ok, passo.espera));
    if (passo.recusa) { r.statusCode = passo.recusa[0]; r.setHeader("content-type", "application/json"); return r.end(JSON.stringify({ error: { code: passo.recusa[1], message: passo.recusa[1] } })); }
    // Ler arquivo não usa streaming: a resposta vem inteira.
    if (!ia.pedidos.at(-1).stream) { r.setHeader("content-type", "application/json"); return r.end(JSON.stringify({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: passo.texto ?? "" }] }] })); }
    r.setHeader("content-type", "text/event-stream");
    const manda = (type, resto = {}) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...resto })}\n\n`);
    manda("response.created", { response: { status: "in_progress" } });
    manda("response.output_item.done", { item: { type: "reasoning", id: `rs_${randomUUID()}`, summary: [], encrypted_content: "cifrado" } });
    if (passo.texto) {
        for (const delta of passo.texto.match(/.{1,12}/gs)) { manda("response.output_text.delta", { delta }); await new Promise((ok) => setTimeout(ok, 4)); }
        if (passo.corta) return r.end();
        manda("response.output_item.done", { item: { type: "message", id: `msg_${randomUUID()}`, role: "assistant", content: [{ type: "output_text", text: passo.texto }] } });
    }
    for (const [name, args] of passo.funcoes ?? []) manda("response.output_item.done", { item: { type: "function_call", id: `fc_${randomUUID()}`, call_id: `call_${randomUUID()}`, name, arguments: JSON.stringify(args) } });
    manda("response.completed", { response: { status: "completed", usage: { input_tokens: 100, output_tokens: 20, input_tokens_details: { cached_tokens: 50 } } } });
    r.end();
}

const COMANDOS = {
    roteiro: (passos) => { ia.roteiro.push(...passos); return {}; },
    "pedidos-ia": () => ia.pedidos,
    "significados-ia": () => ia.significados,
    zerar: () => { zerar(); return {}; },
    tabela: ({ nome }) => T[nome],
    inserir: ({ nome, linha, avisa }) => inserir(nome, linha, { avisa }),
    mudar: ({ nome, id, valores }) => { const l = T[nome].find((x) => x.id === id); Object.assign(l, valores); avisar("UPDATE", nome, l); return l; },
    regras: (r) => { Object.assign(regras, r); return regras; },
    saidas: () => saidas,
    consultas: () => { const c = consultas; consultas = []; return c; },
    arquivo: ({ chave, tipo, base64 }) => { arquivos.set(chave, { tipo, corpo: Buffer.from(base64, "base64"), em: agora() }); return {}; },
    arquivos: () => [...arquivos].map(([chave, a]) => ({ chave, tipo: a.tipo, tamanho: a.corpo.length })),
};

const servidor = http.createServer((q, r) => {
    const pedacos = [];
    q.on("data", (d) => pedacos.push(d));
    q.on("end", async () => {
        const corpo = Buffer.concat(pedacos);
        const url = new URL(q.url, "http://x");
        const via = decodeURIComponent(url.pathname);
        r.setHeader("access-control-allow-origin", "*");
        r.setHeader("access-control-allow-headers", "*");
        r.setHeader("access-control-allow-methods", "*");
        r.setHeader("access-control-expose-headers", "*");
        try {
            if (q.method === "OPTIONS") return r.end();
            if (via.startsWith("/_teste/")) { r.setHeader("content-type", "application/json"); return r.end(JSON.stringify(COMANDOS[via.slice(8)](corpo.length ? JSON.parse(corpo) : {}) ?? null)); }
            if (regras.atrasar && `${q.method} ${via.slice(9)}`.includes(regras.atrasar.em)) {
                const { ms, depois } = regras.atrasar;
                // `depois`: lê agora e entrega tarde, como uma rede lenta. A resposta chega velha.
                if (depois) { const fim = r.end.bind(r); r.end = (...a) => setTimeout(() => fim(...a), ms); } else await new Promise((ok) => setTimeout(ok, ms));
            }
            if (via === "/openai/v1/responses") return await openai(r, corpo);
            if (via.startsWith("/openai/v1/models/")) { r.statusCode = regras.recusar.includes("openai") ? 401 : 200; r.setHeader("content-type", "application/json"); return r.end("{}"); }
            if (via === "/openai/v1/embeddings") {
                // A busca da Jade manda um texto só; a do assistente, uma lista.
                const cru = JSON.parse(corpo).input, input = Array.isArray(cru) ? cru : [cru];
                ia.significados += input.length;
                if (regras.quebrar.includes("embeddings")) return erro(r, 500, "IA", "falha pedida pelo teste");
                r.setHeader("content-type", "application/json");
                return r.end(JSON.stringify({ data: input.map((_, index) => ({ index, embedding: [1, 0, 0] })) }));
            }
            if (via.startsWith("/rest/v1/")) return rest(q, r, url, corpo);
            if (via.startsWith("/zapi/") || via.startsWith("/n8n/")) {
                const para = via.startsWith("/zapi/") ? "whatsapp" : "n8n";
                const rota = via.split("/").pop();
                const json = corpo.length ? JSON.parse(corpo) : Object.fromEntries(url.searchParams);
                if (regras.lento) await new Promise((ok) => setTimeout(ok, regras.lento));
                r.setHeader("content-type", "application/json");
                if (rota === "me") return r.end('{"receiveCallbackSentByMe":true,"receivedAndDeliveryCallbackUrl":"teste"}');
                if (rota === "profile-picture") return r.end('{"link":null}');
                if (rota === "status") return r.end(JSON.stringify({ connected: !regras.recusar.includes("status"), error: "You are not connected." }));
                saidas.push({ para, rota, metodo: q.method, corpo: json });
                if (regras.recusar.includes(rota)) { r.statusCode = 400; return r.end('{"error":"recusado pelo teste"}'); }
                return r.end(JSON.stringify({ messageId: `WPP${saidas.length}` }));
            }
            // O R2 e o Storage do Supabase guardam no mesmo lugar; muda o prefixo.
            if (via.startsWith("/midia/")) return arquivo(q, r, via.slice(7), corpo);
            if (via.startsWith("/storage/v1/object/list/")) { const { prefix = "" } = JSON.parse(corpo); r.setHeader("content-type", "application/json"); return r.end(JSON.stringify([...arquivos.keys()].filter((k) => k.startsWith(`${via.slice(24)}/${prefix}`)).map((k) => ({ name: k.split("/").pop(), id: k, updated_at: arquivos.get(k).em, created_at: arquivos.get(k).em, metadata: {} })))); }
            if (via.startsWith("/storage/v1/object/")) return arquivo(q, r, via.slice(19).replace(/^(public|authenticated)\//, ""), corpo);
            r.statusCode = 404;
            r.end();
        } catch (e) {
            console.error("[banco-falso]", q.method, q.url, e);
            erro(r, 500, "TESTE", String(e));
        }
    });
});

new WebSocketServer({ server: servidor }).on("connection", (w) => {
    w.topicos = new Map();
    sockets.add(w);
    w.on("close", () => sockets.delete(w));
    w.on("message", (cru) => {
        const [junta, ref, topico, evento, carga] = JSON.parse(cru);
        const responder = (ev, c, rf = null) => w.send(JSON.stringify([junta, rf, topico, ev, c]));
        if (evento === "phx_join") {
            const pedidos = (carga.config?.postgres_changes ?? []).map((p, i) => ({ ...p, id: i + 1 + w.topicos.size * 100 }));
            w.topicos.set(topico, { pedidos, junta });
            responder("phx_reply", { status: "ok", response: { postgres_changes: pedidos } }, ref);
            responder("system", { status: "ok", extension: "postgres_changes", message: "Subscribed", channel: topico });
        } else {
            if (evento === "phx_leave") w.topicos.delete(topico);
            responder("phx_reply", { status: "ok", response: {} }, ref);
        }
    });
});

const porta = Number(process.env.PORTA_BANCO ?? 5544);
servidor.listen(porta, "127.0.0.1", () => console.log(`[banco-falso] pronto em ${porta}`));
