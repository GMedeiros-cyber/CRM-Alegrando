import test from "node:test";
import assert from "node:assert/strict";
import { naFila } from "./envio-chat";

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("mesmo cliente sai em ordem, mesmo se a primeira demora ou falha", async () => {
    const saiu: string[] = [];
    const a = naFila("1", async () => { await espera(30); saiu.push("a"); throw new Error("caiu"); });
    const b = naFila("1", async () => { saiu.push("b"); return 2; });
    await assert.rejects(a, /caiu/);
    assert.equal(await b, 2);
    assert.deepEqual(saiu, ["a", "b"]);
});

test("um cliente não espera o outro", async () => {
    const saiu: string[] = [];
    const lenta = naFila("1", async () => { await espera(40); saiu.push("1"); });
    await naFila("2", async () => { saiu.push("2"); });
    assert.deepEqual(saiu, ["2"]);
    await lenta;
});
