import assert from "node:assert/strict";
import fs from "node:fs";
import { before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { NumerosDoBanco } from "@/lib/painel";

/** O SQL de verdade da migration do Dashboard, num Postgres que roda na memória. */
let db: PGlite;
const numeros = async (canal = "alegrando") => (await db.query<{ r: NumerosDoBanco }>("select dashboard_numeros($1) r", [canal])).rows[0].r;
/** Um dia útil passado, às `h` de São Paulo. `atras` conta dias úteis: 1 é o último. */
function util(atras: number, h: number, min = 0): Date {
    const d = new Date(Date.now() - 86_400_000);
    for (let n = 0; ; d.setUTCDate(d.getUTCDate() - 1)) if (![0, 6].includes(d.getUTCDay()) && ++n >= atras) break;
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h + 3, min));
}
const mais = (d: Date, min: number) => new Date(d.getTime() + min * 60_000);
const msg = (telefone: string, quem: string, em: Date, canal = "alegrando") => db.query("insert into messages (telefone, canal, sender_type, content, created_at) values ($1, $2, $3, 'x', $4)", [telefone, canal, quem, em.toISOString()]);
const lead = (em: Date, canal = "alegrando") => db.query('insert into "Clientes _WhatsApp" (canal, created_at) values ($1, $2)', [canal, em.toISOString()]);

before(async () => {
    db = await PGlite.create();
    await db.exec(`create role anon; create role authenticated; create role service_role;
        create table "Clientes _WhatsApp" (id uuid primary key default gen_random_uuid(), telefone varchar, canal text, created_at timestamptz);
        create table messages (id uuid primary key default gen_random_uuid(), telefone varchar, canal text, sender_type text, content text, created_at timestamptz);`);
    const sql = fs.readFileSync("supabase/migrations/20261231200000_dashboard_numeros.sql", "utf8");
    await db.exec(sql);
    await db.exec(sql); // roda duas vezes sem quebrar
});
beforeEach(() => db.exec('truncate "Clientes _WhatsApp", messages'));

test("banco vazio devolve zeros, e não erro", async () => {
    const r = await numeros();
    assert.deepEqual(r.contatos, []);
    assert.deepEqual(r.antes, { 3: null, 6: null, 12: null });
    assert.deepEqual(r.resposta["3"], { n: 0, ate1h: 0, sem: 0, mediana: null });
    assert.deepEqual(r.mapa, { 3: [], 6: [], 12: [] });
});
test("primeira resposta: mediana, até 1 hora, sem resposta e o que não conta", async () => {
    const d = util(1, 10);
    // Respondida em 10 min; o cliente insistiu no meio, e vale a primeira mensagem.
    await msg("1", "cliente", d); await msg("1", "cliente", mais(d, 5)); await msg("1", "equipe", mais(d, 10));
    // Continuação da mesma conversa: menos de 4 horas depois, não é começo.
    await msg("1", "cliente", mais(d, 20)); await msg("1", "equipe", mais(d, 200));
    // Pela Jade, em 60 min exatos; pela equipe, em 90; e nunca.
    await msg("2", "cliente", d); await msg("2", "ia", mais(d, 60));
    await msg("3", "cliente", d); await msg("3", "equipe", mais(d, 90));
    await msg("4", "cliente", d);
    // Fora: antes das 9h, depois das 18h, grupo e outro canal.
    await msg("5", "cliente", util(1, 8, 59)); await msg("6", "cliente", util(1, 18)); await msg("7-group", "cliente", d); await msg("8", "cliente", d, "festas");
    const r = await numeros();
    assert.deepEqual(r.resposta["3"], { n: 4, ate1h: 2, sem: 1, mediana: 60 });
    assert.deepEqual(r.resposta["12"], r.resposta["3"]);
});
test("fim de semana não conta no tempo de resposta, mas aparece no mapa no sábado", async () => {
    const sabado = util(1, 11);
    while (sabado.getUTCDay() !== 6) sabado.setUTCDate(sabado.getUTCDate() - 1);
    const domingo = new Date(sabado.getTime() + 86_400_000);
    await msg("1", "cliente", sabado);
    if (domingo.getTime() < Date.now()) await msg("2", "cliente", domingo);
    const r = await numeros();
    assert.equal(r.resposta["3"].n, 0);
    assert.deepEqual(r.mapa["3"], [[6, 11, 1]]);
});
test("mensagem que chegou agora ainda está no prazo", async () => {
    await msg("1", "cliente", new Date(Date.now() - 10 * 60_000));
    assert.equal((await numeros()).resposta["3"].n, 0);
});
test("contatos por mês, e a comparação só quando o período anterior existe", async () => {
    const meses = (n: number) => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1, 15)); };
    await lead(meses(1)); await lead(meses(1)); await lead(meses(4)); await lead(meses(1), "festas");
    let r = await numeros();
    assert.deepEqual(r.contatos.map((c) => c.n), [1, 2]);
    assert.equal(r.contatos[1].mes, meses(1).toISOString().slice(0, 7));
    assert.equal(r.antes["3"], null, "o CRM só começou no meio do período anterior");
    await lead(meses(7));
    r = await numeros();
    assert.equal(r.antes["3"], 1);
    assert.equal(r.antes["6"], null);
});
test("o navegador não chama a função", async () => {
    for (const papel of ["anon", "authenticated"]) assert.equal((await db.query<{ p: boolean }>("select has_function_privilege($1, 'public.dashboard_numeros(text)', 'execute') p", [papel])).rows[0].p, false);
});
