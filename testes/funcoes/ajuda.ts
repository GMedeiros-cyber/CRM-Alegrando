import assert from "node:assert/strict";
import { confirmar, desfazer, novoPedido, usar, type Acao } from "@/lib/ia/executar";

/** Os tempos de toda função do assistente: pedir (nada muda), confirmar, conferir e desfazer. */
export const usadas = new Set<string>();

export const tentar = (nome: string, args: object, ditos?: string) => { usadas.add(nome); return usar(nome, args, novoPedido(), ditos); };
export async function ler<T = Record<string, never>>(nome: string, args: object = {}, ditos?: string): Promise<T> {
    const r = await tentar(nome, args, ditos);
    assert.ok(r.ok && "dados" in r, `${nome}: ${"error" in r ? r.error : "não devolveu dados"}`);
    return r.dados as T;
}
export async function pedir(nome: string, args: object): Promise<Acao> {
    const r = await tentar(nome, args);
    assert.ok(r.ok && "acao" in r, `${nome}: ${"error" in r ? r.error : "não virou pedido"}`);
    assert.equal(r.acao.situacao, "pendente");
    return r.acao;
}
export async function recusa(nome: string, args: object, texto: RegExp, ditos?: string) {
    const r = await tentar(nome, args, ditos);
    assert.ok(!r.ok, `${nome} deveria recusar`);
    assert.match(r.error, texto);
}
export async function decide(a: Acao) {
    const r = await confirmar([a.id]);
    assert.ok(Array.isArray(r));
    assert.ok(r[0].ok, `${a.ferramenta}: ${"error" in r[0] ? r[0].error : ""}`);
}
export async function volta(a: Acao) { const r = await desfazer(a.id); assert.ok(r.ok, `desfazer ${a.ferramenta}: ${"error" in r ? r.error : ""}`); }
/** Pedir não muda nada; confirmar muda; desfazer devolve. */
export async function ciclo(nome: string, args: object, resumo: RegExp, foto: () => Promise<unknown>, mudou: (f: never) => void) {
    const antes = await foto();
    const a = await pedir(nome, args);
    assert.match(a.resumo, resumo);
    assert.deepEqual(await foto(), antes, `${nome} mudou o banco antes do clique`);
    await decide(a);
    mudou((await foto()) as never);
    await volta(a);
    assert.deepEqual(await foto(), antes, `${nome} não voltou ao que era`);
    return a;
}
