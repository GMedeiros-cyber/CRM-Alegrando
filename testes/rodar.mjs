/**
 * `npm run testar` — confere o CRM inteiro sem tocar em nada de verdade.
 *
 *   npm run testar                 tipos, regras e todos os cenários de tela
 *   npm run testar -- chat         só os cenários de um arquivo
 *   npm run testar -- ia           só as funções do assistente
 *   npm run testar -- --ver        abre o navegador para acompanhar
 *   npm run testar -- -g "áudio"   só os cenários com esse nome
 *   npm run testar:completo        tudo, mais as larguras 375 e 1024 e o `next build`
 *
 * Os cenários rodam contra `banco-falso.mjs`. Toda variável dos arquivos .env é
 * apagada antes: mesmo que o computador aponte para a produção, o teste não
 * tem como chegar lá.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// Letra do disco sempre maiúscula: aberto por `c:`, o Next trata cada arquivo
// como dois (c: e C:) e o CRM não abre.
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..").replace(/^[a-z]:/, (d) => d.toUpperCase());
process.chdir(RAIZ);
const achar = createRequire(path.join(RAIZ, "package.json")).resolve;
const bin = (pacote, nome) => { const p = achar(`${pacote}/package.json`); const b = JSON.parse(fs.readFileSync(p)).bin; return path.join(path.dirname(p), typeof b === "string" ? b : b[nome]); };

const args = process.argv.slice(2);
const completo = args.includes("--completo");
const ver = args.includes("--ver");
const filtros = args.filter((a) => a !== "--completo" && a !== "--ver");

const resultado = [];
let filhos = [];
function parar() {
    for (const f of filhos) {
        if (f.exitCode !== null) continue;
        // No Windows matar o pai deixa os netos do Next rodando.
        if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(f.pid), "/T", "/F"]);
        else try { process.kill(-f.pid, "SIGTERM"); } catch { /* já saiu */ }
    }
    filhos = [];
}
process.on("exit", parar);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(1));

async function etapa(nome, comando, env = process.env) {
    console.log(`\n▶ ${nome}`);
    const t = Date.now();
    const codigo = await new Promise((ok) => spawn(process.execPath, comando, { stdio: "inherit", env }).on("close", (c, sinal) => { if (sinal) console.error(`interrompido por ${sinal}`); ok(c); }).on("error", (e) => { console.error(e.message); ok(1); }));
    resultado.push({ nome, ok: codigo === 0, tempo: Math.round((Date.now() - t) / 1000) });
}
const portaLivre = () => new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
async function esperar(url, segundos, vivo) {
    for (const fim = Date.now() + segundos * 1000; Date.now() < fim;) {
        if (!vivo()) return false;
        try { if ((await fetch(url, { redirect: "manual" })).status < 500) return true; } catch { /* ainda subindo */ }
        await new Promise((r) => setTimeout(r, 400));
    }
    return false;
}

/** Ambiente sem nenhum segredo: variável vazia ganha do arquivo .env no Next. */
function ambiente(banco, crm) {
    const env = { ...process.env };
    for (const arquivo of fs.readdirSync(RAIZ).filter((f) => f.startsWith(".env"))) {
        for (const m of fs.readFileSync(arquivo, "utf8").matchAll(/^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=/gm)) env[m[1]] = "";
    }
    const url = `http://127.0.0.1:${banco}`;
    return Object.assign(env, {
        // Sem isto o Chrome do Linux salva "Colégio.docx" como "download".
        ...(process.platform === "linux" ? { LANG: "C.UTF-8", LC_ALL: "C.UTF-8" } : {}),
        CRM_TESTE: "1", NODE_ENV: "development", VERCEL: "", NEXT_TELEMETRY_DISABLED: "1",
        TODAS_AS_LARGURAS: completo || filtros.length ? "1" : "", PORTA_BANCO: String(banco), URL_BANCO: url, URL_CRM: `http://localhost:${crm}`,
        NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: "teste", SUPABASE_SERVICE_ROLE_KEY: "teste",
        WHATSAPP_SIMULADO: "true", WHATSAPP_SIMULADO_URL: url,
        ZAPI_INSTANCE: "teste", ZAPI_TOKEN: "token-de-teste", ZAPI_CLIENT_TOKEN: "teste",
        OPENAI_API_KEY: "teste", OPENAI_URL: `${url}/openai`, IA_MODELO: "",
        N8N_EMAIL_WEBHOOK_URL: `${url}/n8n/email`, N8N_ZAPI_WEBHOOK_URL: `${url}/n8n/zapi`,
        R2_ENDPOINT: url, R2_ACCOUNT_ID: "teste", R2_BUCKET_NAME: "midia", R2_PUBLIC_URL: `${url}/midia`, R2_ACCESS_KEY_ID: "teste", R2_SECRET_ACCESS_KEY: "teste",
    });
}

async function cenarios() {
    const [banco, crm] = [await portaLivre(), await portaLivre()];
    const env = ambiente(banco, crm);
    fs.mkdirSync("testes/resultado", { recursive: true });
    const log = fs.openSync("testes/resultado/servidor.log", "w");
    const subir = (comando) => { const f = spawn(process.execPath, comando, { env, stdio: ["ignore", log, log], detached: process.platform !== "win32" }); filhos.push(f); return f; };
    const b = subir(["testes/banco-falso.mjs"]);
    const n = subir([bin("next", "next"), "dev", "-H", "localhost", "-p", String(crm)]);
    console.log("\n▶ Abrindo o CRM com dados fictícios");
    const pronto = await esperar(`http://127.0.0.1:${banco}/_teste/regras`, 20, () => b.exitCode === null)
        // A primeira abertura compila a tela: num PC lento passa de um minuto.
        && await esperar(`${env.URL_CRM}/conversas`, 240, () => n.exitCode === null);
    if (!pronto) {
        console.error(fs.readFileSync("testes/resultado/servidor.log", "utf8").slice(-3000));
        resultado.push({ nome: "Abrir o CRM", ok: false, tempo: 0 });
        return;
    }
    // O Next compila cada tela na primeira visita (27 s num PC com OneDrive).
    // Abrir todas antes tira essa espera de dentro dos cenários.
    for (const rota of ["conversas", "api/conversas/enviar", "api/webhooks/zapi", "dashboard", "kanban", "agenda", "tarefas", "emails", "modelos", "configuracoes"]) await esperar(`${env.URL_CRM}/${rota}`, 120, () => n.exitCode === null);
    await etapa("Cenários de tela e de mensagem", [bin("@playwright/test", "playwright"), "test", "-c", "testes/playwright.config.ts", ...(ver ? ["--headed"] : []), ...filtros], env);
    parar();
}

/** As funções do assistente, pelas actions de verdade, sem navegador. */
async function funcoes() {
    const banco = await portaLivre();
    const env = ambiente(banco, 0);
    const b = spawn(process.execPath, ["testes/banco-falso.mjs"], { env, stdio: "ignore", detached: process.platform !== "win32" });
    filhos.push(b);
    if (await esperar(`http://127.0.0.1:${banco}/_teste/regras`, 20, () => b.exitCode === null)) await etapa("Funções do assistente", [bin("tsx", "tsx"), "--tsconfig", "testes/funcoes/tsconfig.json", "--test", "--test-concurrency=1", "--test-reporter=spec", ...["ia-kanban", "tarefas", "ia-agenda", "ia-tarefas", "emails", "ia-emails", "modelos", "ia-modelos", "google-local", "ia-conhecimento", "conhecimento-sql", "dashboard-sql", "tarefas-sql", "emails-sql"].map((t) => `testes/funcoes/${t}.test.ts`)], env);
    else resultado.push({ nome: "Funções do assistente", ok: false, tempo: 0 });
    parar();
}

if (!filtros.length) {
    await etapa("Tipos", [bin("typescript", "tsc"), "--noEmit"]);
    const testes = fs.readdirSync("src/lib", { recursive: true }).map(String).filter((f) => f.endsWith(".test.ts")).map((f) => `src/lib/${f.replaceAll("\\", "/")}`);
    await etapa("Regras (testes de unidade)", [bin("tsx", "tsx"), "--test", "--test-reporter=dot", ...testes]);
}
const soAssistente = filtros.length === 1 && filtros[0] === "ia";
if (soAssistente || !filtros.length) await funcoes();
if (!soAssistente) await cenarios();
if (!filtros.length) await etapa("Funções do banco de teste (só leitura)", ["testes/banco-de-teste.mjs"]);
if (completo) {
    // O build só confere o formato da chave pública. Sem nenhuma configurada
    // (GitHub), vai uma de exemplo; a do computador, se houver, continua valendo.
    const temChave = Object.values(process.env).some((v) => v?.startsWith("pk_")) || fs.readdirSync(RAIZ).some((f) => /^\.env/.test(f) && f !== ".env.example" && /^NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=.*pk_/m.test(fs.readFileSync(f, "utf8")));
    const exemplo = { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_ZXhlbXBsby5jbGVyay5hY2NvdW50cy5kZXYk", CLERK_SECRET_KEY: "sk_test_exemplo", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:1", NEXT_PUBLIC_SUPABASE_ANON_KEY: "exemplo", SUPABASE_SERVICE_ROLE_KEY: "exemplo" };
    await etapa("Versão de produção (next build)", [bin("next", "next"), "build"], { ...(temChave ? {} : exemplo), ...process.env });
}

console.log("\n────────────────────────────");
for (const r of resultado) console.log(`${r.ok ? "✓ passou" : "✗ FALHOU"}  ${r.nome}${r.tempo ? ` (${r.tempo}s)` : ""}`);
const falhou = resultado.some((r) => !r.ok);
console.log(falhou ? "\nTem coisa quebrada. As fotos de cada falha estão em testes/resultado/falhas." : "\nTudo funcionando.");
process.exit(falhou ? 1 : 0);
