import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

/** A migration de Tarefas num Postgres de verdade, em memória, por cima das tabelas como estão hoje. */
let db: PGlite;
const sql = readFileSync("supabase/migrations/20261231220000_tarefas_e_roteiro.sql", "utf8");
before(async () => {
    db = new PGlite();
    await db.exec(`
        create role anon; create role authenticated; create role service_role;
        create table public.lead_tasks (id uuid primary key default gen_random_uuid(), telefone numeric not null, text text not null, done boolean not null default false, created_at timestamptz not null default now(), created_by text, prazo date);
        create table public.task_lists (id uuid primary key default gen_random_uuid(), name text not null, position integer not null default 0);
        create table public.task_cards (id uuid primary key default gen_random_uuid(), list_id uuid not null references public.task_lists(id) on delete cascade, title text not null, position integer not null default 0, assigned_user_ids text[] default '{}');
        insert into public.task_lists (name, position) values ('TO DO', 0), ('IN PROGRESS', 1), ('DONE', 2), ('Ideias', 3), ('Concluído', 4);
        insert into public.task_cards (list_id, title) select id, 'antigo' from public.task_lists;
        insert into public.lead_tasks (telefone, text, done) values (1, 'FORMS', true), (1, 'CORREIOS', false);`);
    await db.exec(sql);
    // Rodar de novo não pode duplicar o roteiro nem dar erro.
    await db.exec(sql);
});
const linhas = async <T,>(q: string, p?: unknown[]) => (await db.query<T>(q, p)).rows;

test("as listas ganham sentido pelo nome e nada some", async () => {
    assert.deepEqual((await linhas<{ situacao: string }>("select situacao from task_lists order by position")).map((l) => l.situacao), ["fazer", "fazendo", "feito", "fazer", "feito"]);
    assert.deepEqual((await linhas<{ n: number }>("select count(*)::int n from task_cards union all select count(*)::int from lead_tasks union all select count(*)::int from roteiro_passos")).map((l) => l.n), [5, 2, 6]);
});
test("a hora em que ficou pronta é marcada e apagada pelo banco", async () => {
    const [{ id }] = await linhas<{ id: string }>("insert into lead_tasks (telefone, text, fazendo) values (2, 'x', true) returning id");
    const [a] = await linhas<{ feita_em: Date | null; fazendo: boolean }>("update lead_tasks set done = true where id = $1 returning feita_em, fazendo", [id]);
    assert.ok(a.feita_em && !a.fazendo);
    assert.equal((await linhas<{ feita_em: Date | null }>("update lead_tasks set done = false where id = $1 returning feita_em", [id]))[0].feita_em, null);
    const ir = (lista: string) => linhas<{ feita_em: Date | null }>("update task_cards set list_id = (select id from task_lists where name = $1) where title = 'novo' returning feita_em", [lista]);
    await db.query("insert into task_cards (list_id, title) select id, 'novo' from task_lists where name = 'TO DO'");
    assert.ok((await ir("DONE"))[0].feita_em);
    assert.equal((await ir("IN PROGRESS"))[0].feita_em, null);
});
test("o mesmo passo não nasce duas vezes para o mesmo passeio, e tarefa solta não esbarra nisso", async () => {
    const [{ id }] = await linhas<{ id: string }>("select id from roteiro_passos where nome = 'Forms'");
    const nascer = () => db.query("insert into lead_tasks (telefone, text, passo_id, evento_id) values (3, 'Forms', $1, 'ev1')", [id]);
    await nascer();
    await assert.rejects(nascer(), /lead_tasks_roteiro_unico/);
    await db.exec("insert into lead_tasks (telefone, text) values (3, 'a'), (3, 'b')");
});
test("o navegador não lê nem grava o roteiro", async () => {
    for (const t of ["roteiro_passos", "roteiro_dispensas"]) for (const papel of ["anon", "authenticated"]) assert.equal((await linhas<{ ok: boolean }>("select has_table_privilege($1, $2, 'select') or has_table_privilege($1, $2, 'insert') ok", [papel, `public.${t}`]))[0].ok, false);
});
