import { defineConfig } from "@playwright/test";

/** Usado por `npm run testar`. As fotos antigas de `e2e/` são outra coisa. */
export default defineConfig({
    testDir: "./cenarios",
    outputDir: "./resultado/falhas",
    // Um por vez: todos usam o mesmo banco de mentira.
    workers: 1,
    fullyParallel: false,
    timeout: 60_000,
    expect: { timeout: 10_000 },
    reporter: [["list"]],
    use: {
        baseURL: process.env.URL_CRM,
        channel: process.env.CI || !process.env.NAVEGADOR ? "chrome" : undefined,
        launchOptions: {
            executablePath: process.env.NAVEGADOR || undefined,
            args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
        },
        viewport: { width: 1440, height: 900 },
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
        permissions: ["clipboard-read", "clipboard-write", "microphone"],
        actionTimeout: 10_000,
        screenshot: "only-on-failure",
        trace: "retain-on-failure",
    },
});
