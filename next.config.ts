import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const nextConfig: NextConfig = {
  // As regras do projeto ficam no CLAUDE.md; sem isto o `next dev` cria um AGENTS.md a cada vez que abre.
  agentRules: false,
  experimental: {
    // O cache guardado já devolveu CSS de uma versão anterior. No que vai ao ar, montar do zero vale os segundos a mais.
    turbopackFileSystemCacheForBuild: false,
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
  // Otimização de imagens externas (fotos de perfil WhatsApp + Supabase Storage)
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "pps.whatsapp.net",
      },
      {
        protocol: "https",
        hostname: "mmg.whatsapp.net",
      },
      {
        protocol: "https",
        hostname: "*.supabase.co",
      },
      {
        protocol: "https",
        hostname: "img.clerk.com",
      },
    ],
  },

  // Headers de segurança em todas as rotas
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(self), geolocation=()",
          },
        ],
      },
    ];
  },
};

/**
 * Só no `npm run testar`: troca o login do Clerk e a agenda do Google por
 * outros de mentira e usa outra
 * pasta de saída. Precisa das DUAS condições. A fase vem do próprio comando, e
 * `next build` nunca é a de desenvolvimento: a variável esquecida num deploy
 * não abre o CRM.
 */
const nextConfigDeTeste: NextConfig = {
  ...nextConfig,
  // Sem cache guardado: o teste confere o código de agora, nunca o da vez passada.
  experimental: { ...nextConfig.experimental, turbopackFileSystemCacheForDev: false },
  distDir: ".next-teste",
  typescript: { tsconfigPath: "testes/tsconfig.json" },
  devIndicators: false,
  images: { unoptimized: true, remotePatterns: [{ protocol: "http", hostname: "127.0.0.1" }] },
  turbopack: {
    resolveAlias: {
      "@clerk/nextjs": "./testes/clerk-falso.tsx",
      "@clerk/nextjs/server": "./testes/clerk-servidor-falso.ts",
      googleapis: "./testes/google-falso.ts",
    },
  },
};

/** `next dev` sem a chave do Google: a Agenda usa um arquivo do computador, com exemplos. Nunca vale no `next build`. */
const nextConfigSemGoogle: NextConfig = { ...nextConfig, turbopack: { resolveAlias: { googleapis: "./testes/google-local.ts" } } };

export default function config(phase: string): NextConfig {
  if (phase !== PHASE_DEVELOPMENT_SERVER) return nextConfig;
  if (process.env.CRM_TESTE === "1") return nextConfigDeTeste;
  return process.env.GOOGLE_REFRESH_TOKEN ? nextConfig : nextConfigSemGoogle;
}
