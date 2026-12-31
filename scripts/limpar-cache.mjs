/**
 * Roda antes do `npm run dev`. Depois de um `git pull`, o Next já serviu o CSS
 * da versão anterior, guardado em `.next/dev`: a tela abria com a letra e as
 * cores velhas. Commit diferente do da última vez, começa do zero.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// A marca mora junto do cache que ela descreve: ao abrir, o Next apaga o resto de `.next/dev`.
const pasta = path.join(process.cwd(), ".next", "dev"), marca = path.join(pasta, "cache", "commit.txt");
const ler = (f) => { try { return f(); } catch { return ""; } };
const agora = ler(() => execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim());
if (agora && agora !== ler(() => fs.readFileSync(marca, "utf8"))) {
    let limpou = true;
    // Os registros em `logs` ficam: servem para achar erro.
    for (const p of ["cache", "server", "static"]) {
        try { fs.rmSync(path.join(pasta, p), { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch (e) { limpou = false; console.warn(`Não deu para limpar .next/dev/${p} (${e.code}). Feche o outro "npm run dev" e tente de novo; se a tela parecer antiga, apague a pasta .next.`); }
    }
    if (limpou) { fs.mkdirSync(path.dirname(marca), { recursive: true }); fs.writeFileSync(marca, agora); console.log("Versão nova do CRM: a primeira abertura de cada tela demora um pouco mais."); }
}
