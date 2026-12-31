/**
 * Agenda de teste do computador de quem desenvolve. Entra no lugar do pacote
 * `googleapis` quando `next dev` roda sem GOOGLE_REFRESH_TOKEN (ver
 * next.config.ts): dá para testar a Agenda inteira sem tocar na agenda de
 * verdade da Alegrando. Os eventos ficam em `.agenda-local.json`, fora do git.
 * Apagar o arquivo recomeça com os exemplos.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eventos, type EventoFalso } from "./google-de-mentira";

const arquivo = () => join(process.cwd(), ".agenda-local.json");
const HOJE = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
/** Daqui a `n` dias, passando do fim de semana para a segunda. */
function util(n: number, depois = 0) {
    const d = new Date(Date.parse(`${HOJE()}T12:00:00Z`) + n * 86_400_000), semana = d.getUTCDay();
    return new Date(d.getTime() + ((semana === 6 ? 2 : semana === 0 ? 1 : 0) + depois) * 86_400_000).toISOString().slice(0, 10);
}
/** Ligados pelo telefone às escolas fictícias do banco de teste, uma em cada fase do quadro. */
function exemplos(): EventoFalso[] {
    const passeio = (id: string, destino: string, dia: string, escola: number, alunos: number, sai = "08:00", volta = "16:00"): EventoFalso => {
        const nomeEscola = `Escola Exemplo ${String(escola).padStart(2, "0")} (teste)`;
        return { id, status: "confirmed", summary: `${destino}, ${nomeEscola}`, start: { dateTime: `${dia}T${sai}:00-03:00` }, end: { dateTime: `${dia}T${volta}:00-03:00` }, extendedProperties: { private: { tipo: "passeio", destino, nomeEscola, leadId: `55119000001${String(escola).padStart(2, "0")}`, quantidadeAlunos: String(alunos) } } };
    };
    return [
        passeio("exemplo1", "Planetário", util(-6), 23, 54), passeio("exemplo2", "Fazendinha", util(5), 7, 46, "07:30"),
        passeio("exemplo3", "Zoo Safari", util(12), 4, 62), passeio("exemplo4", "Museu", util(12), 5, 38, "13:00", "17:00"), passeio("exemplo5", "Parque aquático", util(19), 10, 90),
        { id: "exemplo6", status: "confirmed", summary: "Reunião com o motorista", start: { dateTime: `${util(8)}T14:00:00-03:00` }, end: { dateTime: `${util(8)}T15:00:00-03:00` }, extendedProperties: { private: { tipo: "compromisso" } } },
        { ...passeio("exemplo7", "Acampamento", util(26), 8, 70), start: { date: util(26) }, end: { date: util(26, 2) } },
    ];
}
const guardar = (l: EventoFalso[]) => writeFileSync(arquivo(), JSON.stringify(l, null, 1));
const todos = async (): Promise<EventoFalso[]> => { if (!existsSync(arquivo())) guardar(exemplos()); return JSON.parse(readFileSync(arquivo(), "utf8")) as EventoFalso[]; };

if (process.env.NODE_ENV === "production") throw new Error("A agenda de teste não pode rodar em produção.");
console.warn("[agenda] sem GOOGLE_REFRESH_TOKEN: usando a agenda de teste em .agenda-local.json");
export const google = {
    auth: { OAuth2: class { setCredentials() {} } },
    calendar: () => ({ events: eventos({ todos, por: async (e) => guardar([...(await todos()).filter((x) => x.id !== e.id), e]) }) }),
    drive: () => { throw new Error("O Google Drive não está configurado neste computador."); },
};
