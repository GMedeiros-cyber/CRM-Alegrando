/** Dados fictícios de cada teste. Mude aqui e veja se algum teste contava com o valor antigo. */
export const MINUTO = 60_000;
const DIA = 1440 * MINUTO;
const uuid = (grupo, n) => `${grupo}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const TEL = (n) => `5511900000${String(n).padStart(3, "0")}`;

export function dados() {
    const J = Date.now();
    const iso = (atras) => new Date(J - atras).toISOString();
    const labels = [
        ["ESCOLA PARTICULAR", "#ffd6a7"], ["TRANSPORTADOR", "#a7c7ff"], ["INFANTIL", "#c7f0c0"], ["MAIRIPORÃ - PÚBLICA", "#f7b4c9"],
        ["FUNDAMENTAL I E II", "#ddd0ff"], ["ZOO", "#ffe08a"], ["AQUÁRIO", "#a7ecff"],
    ].map(([name, color], i) => ({ id: uuid("a", i + 1), name, color, created_at: iso(DIA * 30), updated_at: iso(DIA * 30) }));
    const kanban_columns = ["NOVO CONTATO", "NEGOCIAÇÃO", "EXCURSÃO CONFIRMADA"].map((name, i) => ({ id: uuid("b", i + 1), name, slug: name.toLowerCase().replaceAll(" ", "-"), position: i, color: "#3b82f6", canal: "alegrando", created_at: iso(DIA * 90) }));

    const clientes = [], lead_labels = [], messages = [];
    let n = 0;
    const msg = (telefone, sender_type, content, atras, extra = {}) => messages.push({
        id: uuid("d", ++n), telefone, canal: "alegrando", sender_type, sender_name: sender_type === "cliente" ? "Bia Souza" : "Alegrando", content,
        media_type: "text", created_at: iso(atras), created_by: sender_type === "cliente" ? null : "u1", metadata: { messageId: `ANT${n}` }, reactions: {}, pinned: false, ...extra,
    });

    for (let i = 0; i < 120; i++) {
        const grupo = i === 7 || i === 60;
        const telefone = grupo ? `1203630000000000${String(i).padStart(2, "0")}-group` : TEL(i);
        const id = uuid("c", i + 1);
        clientes.push({
            id, telefone, canal: "alegrando", kanban_column_id: kanban_columns[i % 3].id, kanban_position: i, favorito: i === 0 || i === 2,
            nome: i === 1 ? "Centro Educacional Professora Maria Aparecida de Souza Albuquerque" : i === 5 ? null : grupo ? `Grupo Passeio ${i}` : `Colégio Exemplo ${i}`,
            ia_ativa: i === 3, status_atendimento: "novo", status: null, foto_url: null, created_at: iso(9 * DIA), last_seen_at: iso(i < 6 ? 2 * DIA : 0),
            email: i % 2 ? null : `contato${i}@exemplo.com`, instituicao_email: null, coordenadora_email: null, diretora_email: null, responsavel: null, cnpj: null, endereco: null,
            followup_dias: 45, followup_ativo: false, followup_enviado: false, followup_hora: "09:00", ultimo_passeio: null,
        });
        const tags = i === 1 ? [0, 1, 2, 3, 4, 5] : i === 4 ? [1] : i === 6 ? [] : i % 2 ? [0, 2] : [0];
        for (const t of tags) lead_labels.push({ id: uuid("e", lead_labels.length + 1), lead_id: id, label_id: labels[t].id, created_at: iso(DIA) });

        const base = (i * 47 + 5) * MINUTO;
        msg(telefone, "equipe", "Bom dia! Segue a proposta do passeio", base + 300 * MINUTO);
        if ((i % 4 < 2 && i < 20) || grupo) {
            msg(telefone, "cliente", "Oi, tudo bem?\nQueria saber o valor para 80 alunos", base + 5 * MINUTO);
            msg(telefone, "cliente", i === 1 ? "http://127.0.0.1/f.jpg|||Foto do pátio" : "Consegue me responder ainda hoje?", base, i === 1 ? { media_type: "image" } : {});
        } else msg(telefone, "equipe", "Combinado, obrigado!", base);
    }
    // Conversa longa, para carregar antigas e buscar.
    for (let i = 0; i < 140; i++) msg(TEL(8), i % 3 ? "cliente" : "equipe", `Mensagem antiga ${i}${i % 7 ? "" : " sobre a excursão"}`, 3 * DIA - i * 9 * MINUTO);
    // Conversa com um pouco de tudo.
    const f = process.env.URL_BANCO ?? "http://127.0.0.1:5544";
    const rica = (tipo, texto, atras, extra) => msg(TEL(9), tipo, texto, atras * MINUTO, extra);
    rica("cliente", "Fechamos com *82 alunos* e _6 professores_. Veja https://alegrando.com.br/roteiros/um-endereco-bem-comprido-para-testar-a-quebra-de-linha-no-celular.", 40);
    rica("equipe", `${f}/midia/teste/proposta.pdf|||Proposta Parque Vale Verde com nome bem comprido para a turma do quinto ano.pdf`, 36, { media_type: "document" });
    rica("equipe", "O valor por aluno ficou em R$ 118.", 32, { pinned: true });
    rica("cliente", `${f}/midia/teste/audio.ogg`, 28, { media_type: "audio", metadata: { messageId: "AUD", audioSeconds: 24 } });
    rica("cliente", `${f}/midia/teste/foto.svg|||Olha o pátio da escola`, 24, { media_type: "image", reactions: { "👍": ["x", "y"] } });
    rica("cliente", "-23.5,-46.6|||Rua das Flores, 120", 20, { media_type: "location" });
    rica("ia", "Oi! Sou a Jade. Já avisei a equipe.", 16, { sender_name: "Jade" });
    rica("equipe", "__DELETED_FOR_ALL__", 12);

    const lead9 = clientes[9].id;
    return {
        "Clientes _WhatsApp": clientes, messages, labels, lead_labels, kanban_columns,
        respostas_rapidas: [
            { id: uuid("f", 1), atalho: "/oi", titulo: "Boas-vindas", conteudo: "Olá, {nome}! Aqui é {atendente}, da Alegrando.", ordem: 1, ativo: true },
            { id: uuid("f", 2), atalho: "/pix", titulo: "Pagamento", conteudo: "Segue a chave Pix da Alegrando.", ordem: 2, ativo: true },
            { id: uuid("f", 3), atalho: "/recesso", titulo: "Aviso de recesso", conteudo: "Estamos em recesso.", ordem: 3, ativo: false },
        ].map((r) => ({ ...r, created_at: iso(DIA), updated_at: iso(DIA) })),
        contratos: [{ id: uuid("9", 1), lead_id: lead9, data_passeio: "2027-03-13", destino: "Parque Vale Verde", qtd_alunos: 82, qtd_professores: 6, valor_por_aluno: 118, valor_total: 9676, forma_pagamento: "Pix", observacoes: null, status: "rascunho", created_at: iso(DIA), updated_at: iso(DIA) }],
        email_sends: [], email_replies: [], email_envios: [], email_saidas: [],
        email_modelos: [["Convite para passeio", "Que tal levar a turma ao Zoológico?", "zoo"], ["Volta às aulas", "Vamos planejar os passeios do semestre?", "onibus"]].map(([nome, assunto, imagem], i) => ({ id: uuid("e", i + 1), nome, assunto, texto: "Oi, {escola}, tudo bem?\n\nSeparei uma ideia para a turma de vocês.", fim: "É só responder este e-mail.\n\nUm abraço,\nEquipe Alegrando", bloco: { titulo: "Zoológico de São Paulo", itens: ["Mais de 230 espécies", "Um monitor por ônibus"], imagem, botao: null }, tirado_em: null, created_at: iso(DIA + i), updated_at: iso(DIA) })),
        passeios_historico: [], lead_tasks: [], documents: [
            { id: 1, tipo_passeio: "Fazendinha", categoria: "day_camps_e_fazendinhas", content: "# Fazendinha\n\nOrdenha, horta e animais para a educação infantil. Mínimo de 35 pagantes.", metadata: null, embedding: null },
            { id: 2, tipo_passeio: "Paranapiacaba", categoria: "estudos_do_meio", content: "# Paranapiacaba\n\nTrilha, museu e história da ferrovia.", metadata: null, embedding: null },
        ], crm_settings: [], google_agenda: [], webhook_events: [], zapi_eventos_descartados: [], ia_acoes: [], ia_materiais: [], ia_conhecimento: [], ia_conversas: [], ia_mensagens: [],
        users: [{ id: uuid("8", 1), clerk_id: "u1", name: "Gabriel", email: "teste@exemplo.com", avatar_url: null, theme: "light", created_at: iso(DIA), updated_at: iso(DIA) }],
        task_lists: [["A fazer", "fazer"], ["Fazendo", "fazendo"], ["Feito", "feito"]].map(([name, situacao], i) => ({ id: uuid("7", i + 1), name, situacao, position: i, created_by: "u1", created_at: iso(DIA) })),
        task_cards: [{ id: uuid("6", 1), list_id: uuid("7", 1), title: "Ligar para a escola", description: null, position: 0, assigned_user_id: null, assigned_user_ids: [], prazo: null, feita_em: null, created_by: "u1", created_at: iso(DIA), updated_at: iso(DIA) }],
        // Os mesmos que a migration 20261231220000 põe.
        roteiro_passos: [["Contrato", 40], ["Forms", 30], ["Termo de agendamento", 21], ["E-mail para o parque", 14], ["Correios", 10], ["Vídeo de entrada", 2]].map(([nome, dias_antes], i) => ({ id: uuid("5", i + 1), nome, dias_antes, quem: [], tirado_em: null, created_at: iso(DIA) })),
        roteiro_dispensas: [],
    };
}
