import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// A agenda de teste do computador: exemplos na primeira vez, e o que a pessoa faz continua lá depois.
test("agenda local começa com exemplos e guarda o que muda", async () => {
    process.chdir(mkdtempSync(join(tmpdir(), "agenda-")));
    const { google } = await import("../google-local"), agenda = google.calendar().events;
    const lista = async () => (await agenda.list()).data.items;
    assert.equal((await lista()).length, 7);
    const { data } = await agenda.insert({ requestBody: { summary: "Visita", start: { dateTime: "2027-02-10T14:00:00" }, end: { dateTime: "2027-02-10T15:00:00" } } });
    await agenda.patch({ eventId: data.id, requestBody: { summary: "Visita ao sítio" } });
    await agenda.delete({ eventId: "exemplo1" });
    assert.deepEqual([(await lista()).length, (await lista()).find((e) => e.id === data.id)?.summary], [7, "Visita ao sítio"]);
    assert.equal(JSON.parse(readFileSync(".agenda-local.json", "utf8")).length, 8);
    await agenda.patch({ eventId: "exemplo1", requestBody: { status: "confirmed" } });
    assert.equal((await lista()).length, 8);
});
