import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

/** A migration de E-mails num Postgres de verdade, em memória, por cima das tabelas como estão hoje. */
let db: PGlite;
const sql = readFileSync("supabase/migrations/20270102150000_emails_envios_e_modelos.sql", "utf8");
before(async () => {
    db = new PGlite();
    await db.exec(`
        create role anon; create role authenticated; create role service_role;
        create table public.email_sends (id uuid primary key default gen_random_uuid(), lead_id uuid, origem text not null default 'individual', recipient_email text not null, subject text not null, body text not null, status text not null default 'pending', created_at timestamptz not null default now());
        create table public.email_replies (id uuid primary key default gen_random_uuid(), email_send_id uuid references public.email_sends(id) on delete cascade, from_email text not null);
        insert into public.email_sends (recipient_email, subject, body) values ('a@b.com', 'antigo', 'x');`);
    await db.exec(sql);
    // Rodar de novo não pode duplicar os modelos nem dar erro.
    await db.exec(sql);
});
const linhas = async <T,>(q: string, p?: unknown[]) => (await db.query<T>(q, p)).rows;

test("os modelos nascem uma vez, com o quadro inteiro, e nada some", async () => {
    const m = await linhas<{ nome: string; texto: string; bloco: { titulo: string; itens: string[]; imagem: string; botao: null } }>("select nome, texto, bloco from email_modelos order by nome");
    assert.deepEqual(m.map((l) => l.nome), ["Convite para passeio", "Passeio para os pequenos", "Volta às aulas"]);
    assert.ok(m.every((l) => l.bloco.itens.length >= 2 && l.bloco.botao === null && l.texto.startsWith("Oi, {escola}, tudo bem?\n\n")));
    assert.equal((await linhas<{ n: number }>("select count(*)::int n from email_sends where envio_id is null and nome is null"))[0].n, 1);
});
test("apagar o envio solta os e-mails dele, sem apagar", async () => {
    const [{ id }] = await linhas<{ id: string }>("insert into email_envios (titulo, assunto) values ('t', 'a') returning id");
    await db.query("insert into email_sends (recipient_email, subject, body, envio_id, nome) values ('c@d.com', 'a', 'x', $1, 'Escola')", [id]);
    await db.query("delete from email_envios where id = $1", [id]);
    assert.deepEqual(await linhas("select envio_id, nome from email_sends where recipient_email = 'c@d.com'"), [{ envio_id: null, nome: "Escola" }]);
});
test("o endereço de quem saiu é guardado em minúsculas, uma vez só", async () => {
    await db.exec("insert into email_saidas (email) values ('a@b.com')");
    await assert.rejects(db.exec("insert into email_saidas (email) values ('A@b.com')"), /check/);
    await assert.rejects(db.exec("insert into email_saidas (email) values ('a@b.com')"), /duplicate/);
});
test("o navegador não lê nem grava envio, modelo e saída", async () => {
    for (const t of ["email_envios", "email_modelos", "email_saidas"]) for (const papel of ["anon", "authenticated"]) assert.equal((await linhas<{ ok: boolean }>("select has_table_privilege($1, $2, 'select') or has_table_privilege($1, $2, 'insert') ok", [papel, `public.${t}`]))[0].ok, false);
});
