/**
 * Endereço e modelos da OpenAI num lugar só, porque eles vencem: o `gpt-4o`,
 * que gerava o texto dos passeios, sai do ar em 14/01/2027. Datas em
 * https://developers.openai.com/api/docs/deprecations
 */
export const MODELO_BARATO = "gpt-6-luna";

/** Trocar o do assistente não pede código novo: basta a variável no servidor. */
export const modeloDoAssistente = () => process.env.IA_MODELO?.trim() || MODELO_BARATO;

/** `OPENAI_URL` só existe no `npm run testar`, que põe uma OpenAI de mentira no lugar. */
export const urlDaOpenAi = (caminho: string) => `${(process.env.VERCEL ? "" : process.env.OPENAI_URL) || "https://api.openai.com"}/v1/${caminho}`;
