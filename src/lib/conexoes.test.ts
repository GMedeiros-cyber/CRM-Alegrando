import { test } from "node:test";
import assert from "node:assert/strict";
import { haQuanto } from "./conexoes";

test("diz há quanto tempo, no fuso de São Paulo", () => {
    const agora = new Date("2027-01-02T18:00:00Z");
    assert.deepEqual(["2027-01-02T17:59:40Z", "2027-01-02T17:58:30Z", "2027-01-02T17:20:00Z", "2027-01-02T14:14:00Z", "2027-01-02T03:30:00Z", "2027-01-02T02:30:00Z", "2026-12-18T12:00:00Z"].map((x) => haQuanto(x, agora)),
        ["agora há pouco", "há 1 minuto", "há 40 minutos", "hoje, 11h14", "hoje, 0h30", "ontem, 23h30", "em 18 de dezembro de 2026"]);
});
