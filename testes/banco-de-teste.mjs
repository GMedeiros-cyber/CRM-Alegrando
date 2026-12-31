/**
 * Confere, só LENDO, se o banco de teste do Supabase tem o que as telas pedem:
 * as funções do Postgres são imitadas no `banco-falso.mjs`, e aqui elas rodam
 * de verdade. Pega migration esquecida e função que mudou de formato.
 *
 * Só aceita o projeto de teste. Com qualquer outro endereço (a produção,
 * inclusive) nem conecta.
 */
import { config } from "dotenv";

const TESTE = "https://ignfkrgdnvzofnwiouxn.supabase.co";
const env = {};
config({ path: [".env.development.local", ".env.local"], processEnv: env, quiet: true });
const url = (process.env.TESTAR_BANCO_URL ?? env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
const chave = env.SUPABASE_SERVICE_ROLE_KEY ?? "";
// 127.0.0.1 é o banco de mentira, para testar este próprio arquivo.
if (url !== TESTE && !/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) {
    console.log("Pulado: este computador não aponta para o banco de teste.");
    process.exit(0);
}

let falhas = 0;
async function chamar(funcao, corpo) {
    const r = await fetch(`${url}/rest/v1/rpc/${funcao}`, {
        method: "POST",
        headers: { apikey: chave, "content-type": "application/json", ...(chave.startsWith("eyJ") ? { authorization: `Bearer ${chave}` } : {}) },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(20_000),
    });
    const texto = await r.text();
    if (!r.ok) throw new Error(`${r.status} ${texto.slice(0, 200)}`);
    return JSON.parse(texto);
}
async function conferir(nome, fn) {
    try {
        const problema = await fn();
        if (problema) throw new Error(problema);
        console.log(`  ✓ ${nome}`);
    } catch (e) { falhas++; console.log(`  ✗ ${nome}: ${e.message}`); }
}
const faltam = (linha, campos) => { const f = campos.filter((c) => !(c in linha)); return f.length ? `faltam os campos ${f.join(", ")}` : null; };
const lista = (p_aba) => chamar("list_clientes_by_last_msg", { p_canal: "alegrando", p_search: null, p_label_ids: null, p_offset: 0, p_limit: 50, p_aba });

let telefones = [];
await conferir("lista de conversas", async () => {
    const linhas = await lista("todas");
    if (!linhas.length) return "o banco de teste está sem leads";
    telefones = linhas.map((l) => String(l.telefone));
    return faltam(linhas[0], ["telefone", "nome", "last_message_at", "unread_count", "favorito", "total_count", "count_nao_lidas", "count_favoritos", "count_emails"]);
});
for (const aba of ["nao_lidas", "aguardando", "favoritos", "emails"]) await conferir(`aba ${aba}`, async () => { await lista(aba); });
await conferir("contagem de Aguardando bate com a aba", async () => {
    const n = await chamar("contar_aguardando", { p_canal: "alegrando", p_search: null, p_label_ids: null });
    const linhas = await lista("aguardando");
    return Number(n) !== Number(linhas[0]?.total_count ?? 0) && linhas.length < 50 && Number(n) !== linhas.length ? `contou ${n}, a aba trouxe ${linhas.length}` : null;
});
await conferir("prévias das conversas", async () => {
    const p = await chamar("previas_das_conversas", { p_canal: "alegrando", p_telefones: telefones.slice(0, 10) });
    return p.length ? faltam(p[0], ["telefone", "texto", "tipo", "remetente", "remetente_nome", "esperando_desde", "etapa"]) : "não voltou nenhuma";
});
await conferir("quadro do Kanban", async () => {
    const q = await chamar("quadro_kanban", { p_canal: "alegrando" });
    return q.length ? faltam(q[0], ["id", "telefone", "kanban_column_id", "etapa_desde", "atendente_id", "ultima", "esperando_desde", "labels", "contratos", "tarefas"]) : "não voltou nenhum lead";
});
await conferir("números do painel", async () => faltam(await chamar("get_dashboard_stats", {}), ["leads_total", "ia_ativa", "ia_manual"]));
await conferir("números do Dashboard", async () => {
    const n = await chamar("dashboard_numeros", { p_canal: "alegrando" });
    return faltam(n, ["contatos", "antes", "resposta", "mapa"]) ?? faltam(n.resposta["3"], ["n", "ate1h", "sem", "mediana"]);
});
await conferir("pedidos do Assistente (ia_acoes)", async () => {
    const r = await fetch(`${url}/rest/v1/ia_acoes?select=id,situacao,cuidado,antes,depois,saida&limit=1`, { headers: { apikey: chave, ...(chave.startsWith("eyJ") ? { authorization: `Bearer ${chave}` } : {}) }, signal: AbortSignal.timeout(20_000) });
    return r.ok ? null : `${r.status} ${(await r.text()).slice(0, 200)}`;
});
await conferir("o que o Assistente sabe (ia_conhecimento)", async () => {
    // Só busca e lista: não cria nem muda nada.
    await chamar("ia_buscar_conhecimento", { p_texto: "ônibus com cinto", p_embedding: null, p_tipos: null, p_quantos: 3 });
    await chamar("ia_exemplos_da_equipe", { p_texto: "qual o valor", p_canal: "alegrando", p_quantos: 1 });
    await chamar("ia_perguntas_frequentes", { p_secao: "kanban" });
    return null;
});
await conferir("histórico do Assistente (ia_conversas)", async () => { await chamar("ia_conversas_da_pessoa", { p_usuario: "ninguem" }); return null; });
process.exit(falhas ? 1 : 0);
