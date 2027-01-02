import type { Secao } from "@/lib/ia/eventos";

/** `rotulo` é o que gira no botão; `pergunta`, o que vai para o assistente. */
export type Sugestao = { rotulo: string; pergunta: string };
const s = (pergunta: string, rotulo = pergunta): Sugestao => ({ rotulo, pergunta });

/** Perguntas que fazem sentido em cada tela. Só entra o que ele já sabe responder. */
export const SUGESTOES: Record<Secao, Sugestao[]> = {
    dashboard: [s("O que fazer hoje?"), s("Como estamos indo nos últimos meses?", "Como estamos indo?"), s("Quem vale recuperar agora?"), s("Ideia de post para este mês")],
    conversas: [s("Quem responder primeiro?"), s("Quem vale recuperar agora?"), s("Quais passeios temos para educação infantil?", "Passeios para educação infantil")],
    kanban: [s("Organizar meu quadro"), s("O que fazer hoje?"), s("Quem está esfriando?"), s("Quanto vale o quadro?")],
    agenda: [s("O que falta para os próximos passeios?", "O que falta nos passeios?"), s("Que dias estão livres neste mês?"), s("Quais passeios são nesta semana?", "Passeios desta semana")],
    tarefas: [s("Por onde eu começo hoje?"), s("Quais escolas estão sem o termo de agendamento?", "Quais escolas estão sem o termo?"), s("Quais tarefas são minhas nesta semana?", "O que é meu nesta semana?"), s("Quais tarefas estão sem ninguém?", "Tarefas sem ninguém")],
    emails: [s("Quem espera resposta por e-mail?"), s("Quem não respondeu o último envio?"), s("Escreva um convite para as escolas particulares", "Escrever um convite"), s("Quantas escolas têm e-mail na ficha?", "Quantas escolas têm e-mail?")],
    modelos: [s("Quem recebe mensagem automática nos próximos dias?", "Quem recebe nos próximos dias?"), s("Escreva uma resposta pronta sobre segurança", "Resposta sobre segurança"), s("Deixe a mensagem de voltar a falar mais curta", "Encurtar uma mensagem"), s("Como a equipe costuma responder sobre valores?", "Como respondemos sobre valores?")],
    configuracoes: [s("Quais passeios estão com a ficha incompleta?", "Passeios incompletos"), s("Está tudo conectado?"), s("O que você sabe da Alegrando?"), s("Quais passeios temos para educação infantil?", "Passeios para educação infantil")],
};
/** Com um lead à frente, as perguntas são sobre ele. */
export const DO_LEAD: Sugestao[] = [s("Escrever uma resposta"), s("O que falta para fechar?"), s("Resumir este lead"), s("Por que esfriou?")];

const NOMES: Secao[] = ["dashboard", "conversas", "kanban", "agenda", "tarefas", "emails", "modelos", "configuracoes"];
export const secaoDe = (caminho: string): Secao | undefined => NOMES.find((n) => caminho === `/${n}` || caminho.startsWith(`/${n}/`));

export const TITULO: Record<Secao, string> = {
    dashboard: "Como posso ajudar hoje?", conversas: "Como posso ajudar nas conversas?", kanban: "Como posso ajudar no quadro?", agenda: "O que você quer saber da agenda?",
    tarefas: "Vamos organizar as tarefas?", emails: "Que e-mail vamos escrever?", modelos: "Que texto vamos escrever?", configuracoes: "O que você quer saber?",
};
/** Junta sem repetir a mesma pergunta. */
export const juntar = (...listas: Sugestao[][]): Sugestao[] => [...new Map(listas.flat().reverse().map((x) => [x.pergunta, x])).values()].reverse();
