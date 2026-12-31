import assert from "node:assert/strict";
import fs from "node:fs";
import { before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";

/**
 * O SQL de verdade da migration, num Postgres de verdade que roda na memória.
 * O banco de mentira imita estas funções; aqui se prova que elas funcionam.
 */
const MIGRATION = "supabase/migrations/20261231170000_ia_conhecimento.sql";
let db: PGlite;
/** Vetor que aponta para um lado só: dá para saber qual texto está "perto". */
const vetor = (eixo: number) => JSON.stringify(Array.from({ length: 1536 }, (_, i) => (i === eixo ? 1 : 0)));
const linhas = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;
const buscar = (texto: string, eixo: number | null = null, tipos: string[] | null = null) => linhas<{ titulo: string; tipo: string }>("select * from ia_buscar_conhecimento($1, $2::extensions.vector, $3, 5)", [texto, eixo === null ? null : vetor(eixo), tipos]);

before(async () => {
    db = await PGlite.create({ extensions: { vector } });
    await db.exec(`create role anon; create role authenticated; create role service_role;
        create schema extensions; create extension vector schema extensions;
        create table documents (id bigserial primary key, content text, tipo_passeio text, categoria text);
        create table respostas_rapidas (id uuid primary key default gen_random_uuid(), titulo text, conteudo text, ativo boolean default true);
        create table messages (id uuid primary key default gen_random_uuid(), telefone varchar, canal text, sender_type text, content text, media_type text, created_at timestamptz);`);
    const sql = fs.readFileSync(MIGRATION, "utf8");
    await db.exec(sql);
    await db.exec(sql); // roda duas vezes sem quebrar
});
beforeEach(async () => {
    await db.exec(`truncate documents, respostas_rapidas, messages, ia_conhecimento, ia_conversas, ia_mensagens restart identity cascade;
        insert into documents (content, tipo_passeio) values ('# Paranapiacaba. Trilha, museu e história da ferrovia.', 'Paranapiacaba'), ('# Fazendinha. Ordenha, horta e animais para a educação infantil.', 'Fazendinha');
        insert into respostas_rapidas (titulo, conteudo, ativo) values ('Ônibus e vans', 'Os ônibus são executivos, com cinto de segurança.', true), ('Antiga', 'Texto desligado.', false);`);
});

test("sincronizar copia, atualiza só o que mudou e tira o que saiu", async () => {
    const metodos = JSON.stringify([{ id: "esfriou", titulo: "Lead esfriando", conteudo: "Descubra o motivo antes de escrever." }]);
    const [{ n }] = await linhas<{ n: number }>("select ia_conhecimento_sincronizar($1::jsonb) n", [metodos]);
    assert.equal(n, 4, "dois passeios, uma resposta ativa e um método");
    await db.exec(`update ia_conhecimento set embedding = '${vetor(0)}'`);
    assert.equal((await linhas<{ n: number }>("select ia_conhecimento_sincronizar($1::jsonb) n", [metodos]))[0].n, 0, "nada mudou: não refaz nem gasta de novo");
    await db.exec("update documents set content = '# Paranapiacaba. Roteiro novo.' where id = 1; delete from documents where id = 2");
    assert.equal((await linhas<{ n: number }>("select ia_conhecimento_sincronizar('[]') n"))[0].n, 1);
    assert.deepEqual((await linhas<{ titulo: string }>("select titulo from ia_conhecimento order by titulo")).map((l) => l.titulo), ["Lead esfriando", "Ônibus e vans", "Paranapiacaba"].sort((a, b) => (a < b ? -1 : 1)).sort());
});
test("acha por palavra sem acento e sem a OpenAI", async () => {
    await linhas("select ia_conhecimento_sincronizar('[]')");
    assert.equal((await buscar("tem cinto no onibus?"))[0].titulo, "Ônibus e vans");
    assert.equal((await buscar("passeio com animais para o infantil"))[0].titulo, "Fazendinha");
    assert.deepEqual(await buscar("de para o"), [], "só palavra vazia não acha qualquer coisa");
    assert.deepEqual(await buscar("' | & ! :* ("), [], "símbolo não quebra a busca");
});
test("acha por significado quando nenhuma palavra bate, e respeita o tipo", async () => {
    await linhas("select ia_conhecimento_sincronizar('[]')");
    const itens = (await linhas<{ id: string; marca: string; titulo: string }>("select id, marca, titulo from ia_conhecimento")).map((l) => ({ id: l.id, marca: l.marca, embedding: JSON.parse(vetor(l.titulo === "Fazendinha" ? 3 : 9)) as number[] }));
    assert.equal((await linhas<{ n: number }>("select ia_conhecimento_indexar($1::jsonb) n", [JSON.stringify(itens)]))[0].n, 3);
    assert.equal((await buscar("bichinhos", 3))[0].titulo, "Fazendinha");
    assert.ok((await buscar("bichinhos", 3, ["resposta"])).every((l) => l.tipo === "resposta"));
});
test("significado de texto que já mudou não é gravado", async () => {
    await linhas("select ia_conhecimento_sincronizar('[]')");
    const [l] = await linhas<{ id: string }>("select id from ia_conhecimento where tipo = 'passeio' limit 1");
    assert.equal((await linhas<{ n: number }>("select ia_conhecimento_indexar($1::jsonb) n", [JSON.stringify([{ id: l.id, marca: "velha", embedding: [1] }])]))[0].n, 0);
});
test("exemplos da equipe: pega a resposta certa e deixa grupo e mídia de fora", async () => {
    const m = (tel: string, de: string, texto: string, min: number, tipo: string | null = "text", canal = "alegrando") => linhas("insert into messages (telefone, canal, sender_type, content, media_type, created_at) values ($1,$2,$3,$4,$5, timestamptz '2026-12-01 10:00Z' + $6 * interval '1 minute')", [tel, canal, de, texto, tipo, min]);
    await m("1", "cliente", "O ônibus tem cinto de segurança?", 0);
    await m("1", "equipe", "Tem sim! Todos os ônibus são executivos.", 2);
    await m("1", "equipe", "E vão monitores junto com a turma.", 3);
    await m("1", "cliente", "Ótimo, e o valor?", 5);
    await m("1", "equipe", "Fica 118 por aluno.", 6);
    await m("2-group", "cliente", "O ônibus tem cinto?", 0);
    await m("2-group", "equipe", "Resposta de grupo não vale aqui.", 1);
    await m("3", "cliente", "Qual ônibus vai buscar a escola?", 0);
    await m("4", "cliente", "O ônibus de festa tem cinto?", 0, "text", "festas");
    await m("4", "equipe", "Resposta de outro canal não vale.", 1, "text", "festas");
    const r = await linhas<{ pergunta: string; resposta: string }>("select * from ia_exemplos_da_equipe('cinto do onibus', 'alegrando', 5)");
    assert.deepEqual(r.map((x) => x.resposta), ["Tem sim! Todos os ônibus são executivos.\nE vão monitores junto com a turma."]);
});
test("histórico é só da pessoa, com busca dentro do texto; apagar leva as mensagens", async () => {
    await db.exec(`insert into ia_conversas (id, usuario, titulo, updated_at) values ('10000000-0000-4000-8000-000000000001', 'u1', 'Organizar', now()), ('10000000-0000-4000-8000-000000000002', 'u1', 'Post', now() - interval '1 day'), ('10000000-0000-4000-8000-000000000003', 'u2', 'De outra pessoa', now());
        insert into ia_mensagens (conversa_id, de, texto) values ('10000000-0000-4000-8000-000000000001', 'assistente', 'Movi a Escola Sol'), ('10000000-0000-4000-8000-000000000002', 'pessoa', 'Ideia para as férias');`);
    const h = (busca: string | null) => linhas<{ titulo: string; previa: string | null }>("select * from ia_conversas_da_pessoa('u1', $1)", [busca]);
    assert.deepEqual((await h(null)).map((l) => l.titulo), ["Organizar", "Post"]);
    assert.deepEqual((await h("FERIAS")).map((l) => l.titulo), ["Post"]);
    assert.deepEqual(await h("50% de _"), []);
    await db.exec("delete from ia_conversas where usuario = 'u1'");
    assert.equal((await linhas("select 1 from ia_mensagens")).length, 0);
});
test("pergunta vira sugestão da tela na terceira vez", async () => {
    await db.exec("insert into ia_conversas (id, usuario, titulo) values ('10000000-0000-4000-8000-000000000001', 'u1', 'x')");
    const p = (t: string, secao = "agenda", lead: string | null = null) => linhas("insert into ia_mensagens (conversa_id, de, texto, secao, lead_id) values ('10000000-0000-4000-8000-000000000001', 'pessoa', $1, $2, $3)", [t, secao, lead]);
    await p("Quem está sem ônibus?"); await p("quem esta sem onibus");
    const f = () => linhas<{ texto: string }>("select texto from ia_perguntas_frequentes('agenda')");
    assert.deepEqual(await f(), []);
    await p("Quem está sem ônibus ?");
    assert.equal((await f()).length, 1);
    for (let i = 0; i < 4; i++) await p("Resumir este lead", "agenda", "10000000-0000-4000-8000-000000000009");
    assert.equal((await f()).length, 1, "pergunta sobre um lead não serve de sugestão geral");
});
test("o navegador não lê nem executa nada daqui", async () => {
    const abertas = await linhas(`select 1 from information_schema.role_table_grants where grantee in ('anon', 'authenticated', 'PUBLIC') and table_name like 'ia\\_%'
        union all select 1 from information_schema.role_routine_grants where grantee in ('anon', 'authenticated', 'PUBLIC') and routine_name like 'ia\\_%'`);
    assert.equal(abertas.length, 0);
    assert.equal((await linhas("select 1 from pg_class where relname like 'ia\\_%' and relkind = 'r' and not relrowsecurity")).length, 0);
});
