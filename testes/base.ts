import { test as base, expect, type Locator, type Page } from "@playwright/test";

export { expect };
export const TEL = (n: number) => `5511900000${String(n).padStart(3, "0")}`;

type Linha = Record<string, unknown> & { id: string };
export type Saida = { para: "whatsapp" | "n8n"; rota: string; metodo: string; corpo: Record<string, unknown> };

export type PassoDaIa = { texto?: string; funcoes?: [string, object][]; recusa?: [number, string]; corta?: boolean; espera?: number };

const URL_BANCO = process.env.URL_BANCO!;
async function pedir<T>(comando: string, corpo: unknown = {}): Promise<T> {
    const r = await fetch(`${URL_BANCO}/_teste/${comando}`, { method: "POST", body: JSON.stringify(corpo) });
    if (!r.ok) throw new Error(`banco-falso ${comando}: ${await r.text()}`);
    return r.json() as Promise<T>;
}

/** O outro lado do CRM: banco, WhatsApp e n8n de mentira. */
export const mundo = {
    zerar: () => pedir("zerar"),
    tabela: (nome: string) => pedir<Linha[]>("tabela", { nome }),
    lead: async (telefone: string) => (await pedir<Linha[]>("tabela", { nome: "Clientes _WhatsApp" })).find((l) => l.telefone === telefone),
    conversa: async (telefone: string) => (await pedir<Linha[]>("tabela", { nome: "messages" })).filter((m) => m.telefone === telefone),
    inserir: (nome: string, linha: object, avisa = true) => pedir<Linha>("inserir", { nome, linha, avisa }),
    mudar: (nome: string, id: string, valores: object) => pedir<Linha>("mudar", { nome, id, valores }),
    /** `recusar`: rotas da Z-API que devolvem erro. `quebrar`: tabelas ou funções que falham. `surdo`: sem tempo real. `atrasar`: demora nas consultas com esse texto, como "PATCH Clientes"; com `depois`, a resposta é de antes da demora. */
    regras: (r: { recusar?: string[]; quebrar?: string[]; surdo?: boolean; lento?: number; atrasar?: { em: string; ms: number; depois?: boolean } | null }) => pedir("regras", r),
    saidas: () => pedir<Saida[]>("saidas"),
    whatsapp: async (rota?: string) => (await pedir<Saida[]>("saidas")).filter((s) => s.para === "whatsapp" && (!rota || s.rota === rota)),
    /** O que a OpenAI de mentira vai responder, na ordem. */
    roteiro: (...passos: PassoDaIa[]) => pedir("roteiro", passos),
    significadosDaIa: () => pedir<number>("significados-ia"),
    pedidosDaIa: () => pedir<{ model: string; store: boolean; instructions: string; input: Record<string, unknown>[]; tools: { name: string }[]; tool_choice: string }[]>("pedidos-ia"),
    consultas: () => pedir<string[]>("consultas"),
    arquivo: (chave: string, tipo: string, corpo: Buffer) => pedir("arquivo", { chave, tipo, base64: corpo.toString("base64") }),
    arquivos: () => pedir<{ chave: string; tipo: string; tamanho: number }[]>("arquivos"),
};

let serial = 0;
/** Mensagem do cliente pela porta de verdade: o webhook da Z-API. */
export async function clienteManda(telefone: string, texto: string, extra: Record<string, unknown> = {}) {
    const r = await fetch(`${process.env.URL_CRM}/api/webhooks/zapi`, {
        method: "POST",
        headers: { "content-type": "application/json", "client-token": "token-de-teste" },
        body: JSON.stringify({
            type: "ReceivedCallback", instanceId: "teste", messageId: `CLI${Date.now()}${serial++}`, phone: telefone, fromMe: false, fromApi: false,
            momment: Date.now(), status: "RECEIVED", chatName: "Bia Souza", senderName: "Bia Souza", isGroup: false, text: { message: texto }, ...extra,
        }),
    });
    expect(r.status, "o webhook da Z-API aceitou a mensagem").toBe(200);
}

export class Conversas {
    constructor(readonly page: Page) {}
    async abrir(n?: number) {
        await this.page.goto(n === undefined ? "/conversas" : `/conversas?canal=alegrando&telefone=${TEL(n)}`);
        if (n === undefined) await expect(this.card("Colégio Exemplo 0")).toBeVisible();
        else await expect(this.historico).toBeVisible();
    }
    get caixa() { return this.page.getByRole("textbox", { name: "Mensagem", exact: true }); }
    get historico() { return this.page.getByRole("log"); }
    get rolagem() { return this.historico.locator("xpath=.."); }
    card(nome: string) { return this.page.locator(`button[title^="${nome} ·"]`); }
    nomes() { return this.page.locator('button[title*=" · "]').evaluateAll((e) => e.map((x) => (x as HTMLElement).title.split(" · ")[0])); }
    aba(nome: string) { return this.page.locator(`[role=tab][aria-label^="${nome}"]`); }
    async conta(nome: string) { return Number(((await this.aba(nome).getAttribute("aria-label")) ?? "").split(", ")[1] ?? 0); }
    balao(texto: string) { return this.page.locator("[data-msg]", { hasText: texto }); }
    /** Por CSS, e não por papel: com uma janela aberta o resto da tela fica escondido do leitor. */
    get ficha() { return this.page.getByRole("complementary", { name: "Ficha do lead" }).or(this.page.getByRole("dialog", { name: "Ficha do lead" })); }
    async parte(nome: string) { await this.ficha.getByRole("tab", { name: new RegExp(`^${nome}`) }).click(); }
    aviso(texto: string | RegExp) { return this.page.locator("[role=status]").filter({ hasText: texto }); }
    distanciaDoFim() { return this.rolagem.evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight); }
    async enviar(texto: string) { await this.caixa.fill(texto); await this.caixa.press("Enter"); }
    async menu(texto: string, item: string) {
        const m = this.balao(texto).last();
        await m.scrollIntoViewIfNeeded();
        await m.hover();
        await m.getByRole("button", { name: "Opções da mensagem" }).click();
        await this.page.getByRole("menuitem", { name: item }).first().click();
    }
    async mais(item: string) {
        await this.page.getByRole("button", { name: "Mais ações" }).click();
        await this.page.getByText(item, { exact: true }).click();
    }
    async anexar(...arquivos: { name: string; mimeType: string; buffer: Buffer }[]) {
        await this.page.locator('input[type=file][multiple]').first().setInputFiles(arquivos);
    }
}

/** Foto de verdade, desenhada no navegador: serve para o editor e para conferir tamanho. */
export async function foto(page: Page, largura: number, altura: number, nome = "foto.jpg") {
    const url = await page.evaluate(([w, h]) => {
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const x = c.getContext("2d")!;
        x.fillStyle = "#88aacc"; x.fillRect(0, 0, w, h);
        x.fillStyle = "#334455"; x.fillRect(0, 0, w / 2, h / 2);
        return c.toDataURL("image/jpeg", 0.8);
    }, [largura, altura]);
    return { name: nome, mimeType: "image/jpeg", buffer: Buffer.from(url.split(",")[1], "base64") };
}

/** Erros que o navegador ou o React registram derrubam o teste, mesmo com a tela bonita. */
const FORA = /^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/;
const IGNORAR = [/Download the React DevTools/, /\[HMR\]|\[Fast Refresh\]/];

/** O Next em desenvolvimento às vezes numera os ids do Radix diferente no servidor. Só isso é tolerado. */
const soIdDoRadix = (t: string) => t.includes("hydrated but some attributes")
    && (t.match(/^[+-]\s{2,}\S.*$/gm) ?? ["outra coisa"]).every((l) => /radix-_R_/.test(l));

export const test = base.extend<{ c: Conversas; erros: { permitir: (r: RegExp) => void } }>({
    erros: [async ({ page }, use) => {
        await mundo.zerar();
        // Nada sai da máquina: fonte, Google e estatística ficam de fora e o
        // teste dá o mesmo resultado sem internet.
        await page.context().route(FORA, (r) => r.abort());
        // WebGL travou o Chrome do Windows por mais de 10 s (liquid-glass/README.md).
        // O convite do Assistente aparece uma vez por dia e cobriria os cartões. O cenário dele limpa isto.
        await page.addInitScript(() => { if (!sessionStorage.getItem("com-convite")) localStorage.setItem("crm_ia_balao", new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })); });
        await page.addInitScript(() => {
            const original = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) {
                if (String(a[0]).includes("webgl")) console.error("WebGL usado na tela: não é permitido no CRM");
                return (original as (...x: unknown[]) => unknown).apply(this, a);
            } as typeof original;
        });
        // Sair da página cancela o que estava carregando; isso não é defeito. Vale do
        // pedido da página nova até ela abrir, porque num PC ocupado isso passou de 5 s.
        const saidas: { de: number; ate: number }[] = [], cancelados: { texto: string; em: number }[] = [];
        page.on("request", (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) saidas.push({ de: Date.now(), ate: Infinity }); });
        page.on("domcontentloaded", () => { const s = saidas.at(-1); if (s?.ate === Infinity) s.ate = Date.now(); });
        const vistos: string[] = [], permitidos = [...IGNORAR];
        page.on("pageerror", (e) => vistos.push(`${e.message}\n${e.stack?.split("\n").slice(1, 4).join("\n")}`));
        page.on("console", (m) => { if (m.type() === "error" && !FORA.test(m.location().url) && !soIdDoRadix(m.text())) {
            if (m.text().includes("Failed to fetch")) cancelados.push({ texto: m.text(), em: Date.now() });
            else vistos.push(`${m.text()} ${m.location().url}`);
        } });
        await use({ permitir: (r) => permitidos.push(r) });
        vistos.push(...cancelados.filter((c) => !saidas.some((s) => c.em > s.de - 1500 && c.em < s.ate + 1500)).map((c) => c.texto));
        expect(vistos.filter((v) => !permitidos.some((r) => r.test(v))), "erros no console").toEqual([]);
    }, { auto: true }],
    c: async ({ page }, use) => use(new Conversas(page)),
});

export async function semRolagemLateral(page: Page) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "rolagem para o lado").toBeLessThanOrEqual(0);
}
export type { Locator, Page };
