/** Como cada ligação do CRM com o mundo está agora. */
export type IdDaConexao = "whatsapp" | "emails" | "agenda" | "drive" | "assistente" | "jade";
export type Conexao = {
    id: IdDaConexao;
    /** `teste`: ligada a um lugar de mentira, no computador de quem programa. */
    estado: "bem" | "ruim" | "teste";
    texto: string;
    /** Quando foi a última vez que funcionou de verdade. A tela escreve "há 2 minutos". */
    ultima?: string | null;
    /** O que fazer, em ordem. Só quando está ruim. */
    resolver?: string[];
};
export const NOME_DA_CONEXAO: Record<IdDaConexao, string> = { whatsapp: "WhatsApp", emails: "E-mails", agenda: "Google Agenda", drive: "Google Drive", assistente: "Assistente", jade: "Jade" };

/** "há 2 minutos", "hoje, 11h14", "ontem, 9h05", "em 18 de dezembro". */
export function haQuanto(iso: string, agora: Date): string {
    const d = new Date(iso), min = Math.floor((agora.getTime() - d.getTime()) / 60_000), dia = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    if (min < 1) return "agora há pouco";
    if (min < 60) return `há ${min} ${min === 1 ? "minuto" : "minutos"}`;
    const hora = d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).replace(/^0/, "").replace(":00", "h").replace(":", "h");
    if (dia(d) === dia(agora)) return `hoje, ${hora}`;
    if (dia(d) === dia(new Date(agora.getTime() - 86_400_000))) return `ontem, ${hora}`;
    return `em ${d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "numeric", month: "long", ...(dia(d).slice(0, 4) === dia(agora).slice(0, 4) ? {} : { year: "numeric" }) })}`;
}
