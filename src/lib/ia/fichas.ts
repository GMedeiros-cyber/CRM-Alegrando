/**
 * Fichas de vendas e marketing que o assistente consulta quando precisa
 * (`consultar_conhecimento`). O prompt leva só o essencial; o detalhe mora aqui
 * para não ser pago em toda pergunta.
 *
 * Os 14 conceitos de marketing são os do vídeo que o Gabriel escolheu como
 * referência, já traduzidos para excursão escolar. Mudou o texto, o índice se
 * refaz sozinho na próxima consulta.
 */
export type Ficha = { id: string; titulo: string; conteudo: string };

export const FICHAS: Ficha[] = [
    // ------------------------------------------------------------ marketing
    { id: "mkt-4ps", titulo: "Marketing: os 4 Ps (produto, preço, praça e promoção)", conteudo: `Serve para revisar um passeio inteiro antes de divulgar.
Produto: o que a escola recebe de fato. Roteiro, idade indicada, monitores, ônibus, seguro, alimentação e o que a turma aprende.
Preço: valor por aluno, mínimo de pagantes, cortesias e prazo. Mostre sempre junto do que está incluso.
Praça: onde a escola encontra o passeio. WhatsApp, site, indicação de outra escola, visita à coordenação.
Promoção: como ela fica sabendo. Post, mensagem para um grupo de escolas, e-mail, material para o mural.
Se a venda não anda, veja qual dos quatro está fraco antes de mexer no preço, que costuma ser o último a precisar mudar.` },
    { id: "mkt-swot", titulo: "Marketing: análise SWOT (forças, fraquezas, oportunidades e ameaças)", conteudo: `Serve para decidir onde focar no semestre.
Forças: o que a empresa faz bem e a escola percebe, como experiência, organização no dia e monitores.
Fraquezas: o que atrasa a venda por dentro, como demora para responder ou proposta que sai tarde.
Oportunidades: o que está mudando fora, como datas comemorativas, projeto novo da escola, destino novo na região.
Ameaças: o que pode tirar a venda, como outra agência, verba cortada, chuva, exigência nova de documento.
Preencha com fatos do CRM, por exemplo o motivo dos encerrados e o tempo de resposta. O que não estiver lá, pergunte à pessoa. Termine com uma ação: usar uma força para aproveitar uma oportunidade.` },
    { id: "mkt-aida", titulo: "Marketing: AIDA para mensagem e post", conteudo: `Quatro passos, nesta ordem, em qualquer texto curto.
Atenção: a primeira linha fala da situação da escola. "Já escolheu o passeio da turma para o segundo bimestre?"
Interesse: um fato que faz continuar lendo, ligado à idade da turma ou ao que ela estuda.
Desejo: faça imaginar o dia, com um detalhe concreto do roteiro, e tire o peso da organização.
Ação: um pedido só, fácil de responder. "Me diz a série e eu mando duas opções."
Erro comum: começar pela empresa. A escola só se interessa por quem somos depois de se reconhecer no texto. No WhatsApp, tudo cabe em 4 frases.` },
    { id: "mkt-stp", titulo: "Marketing: segmentar, escolher o público e se posicionar (STP)", conteudo: `Segmentar: separe as escolas por algo que muda a compra. Educação infantil, fundamental 1, fundamental 2, escola pública, particular, quem já viajou, tamanho da turma.
Escolher: comece por um grupo só. O melhor é o que já compra, responde rápido e tem passeio que combina com a idade.
Posicionar: decida o que esse grupo deve lembrar. Para a infantil, cuidado e ritmo leve. Para o fundamental, aula fora da sala. Para a pública, documentação e pagamento descomplicados.
No CRM, use as tags para montar o grupo e diga quantas escolas ele tem. Um texto por grupo rende mais do que um texto igual para todas.` },
    { id: "mkt-ansoff", titulo: "Marketing: como crescer (matriz de Ansoff)", conteudo: `Quatro caminhos, do mais seguro ao mais arriscado.
1. Mesmo passeio, mesmas escolas: vender de novo para quem já viajou e para outras séries da mesma escola.
2. Passeio novo, mesmas escolas: oferecer outro destino a quem já confia.
3. Mesmo passeio, escolas novas: procurar escolas parecidas com as que já compram, na mesma região.
4. Passeio novo, público novo: colônia de férias, igrejas, empresas. Só depois que os três primeiros andam bem.
Quando perguntarem como vender mais, comece contando quantas escolas já viajaram e estão sem próximo passeio: é o caminho 1.` },
    { id: "mkt-95-5", titulo: "Marketing: regra 95/5, quem ainda não está comprando", conteudo: `Em qualquer momento, só uma pequena parte das escolas está escolhendo passeio. O número 5% é uma aproximação, não uma medida da Alegrando.
Para quem está escolhendo agora: resposta rápida, proposta clara, próximo passo com dia.
Para a maioria que ainda não está: ser útil e ser lembrada. Ideia de atividade ligada ao calendário, checklist de saída pedagógica, foto autorizada de um passeio, sem cobrar decisão.
Escola que respondeu "agora não" não é venda perdida, é da maioria. Anote a época que ela citou e crie a tarefa para voltar nela. Insistir fora de hora gasta a confiança que faria ela lembrar da gente.` },
    { id: "mkt-circulo", titulo: "Marketing: começar pelo porquê (círculo dourado)", conteudo: `Ordem da conversa: por que fazemos, como fazemos, o que vendemos.
Por quê: a criança aprende de um jeito que a sala não alcança, e a escola não deveria deixar de sair por causa do trabalho que dá.
Como: a gente cuida do ônibus, dos monitores, do seguro e do roteiro.
O quê: o passeio, a data e o valor.
Serve para apresentação, página do site e primeira conversa. Para quem já pediu preço, inverta: responda o preço primeiro. É um jeito de contar, não prova de que vende mais.` },
    { id: "mkt-jtbd", titulo: "Marketing: o que a escola quer resolver (jobs to be done)", conteudo: `A escola "contrata" o passeio para três coisas ao mesmo tempo.
Prática: cumprir o projeto pedagógico, marcar a data comemorativa, sair e voltar no horário.
Emocional: a coordenadora quer dormir tranquila na véspera e não ser culpada se algo der errado.
Social: ser vista pelas famílias como escola que cuida e faz coisas diferentes.
Para descobrir: em que situação surgiu a ideia? O que ela quer evitar? O que travou da última vez? Como resolvem hoje sem agência?
O concorrente nem sempre é outra agência: pode ser não fazer passeio, ou a professora organizar tudo sozinha.` },
    { id: "mkt-vaca-roxa", titulo: "Marketing: ser diferente e lembrado (vaca roxa)", conteudo: `Entre muitas agências iguais, a escola lembra da que tem algo que vale contar para outra coordenadora.
Precisa ser verdade, útil para a escola e repetido sempre, não um truque de um post.
Onde procurar: no que acontece no dia do passeio, no cuidado antes e depois, no jeito de avisar as famílias, em um material que a professora usa na aula seguinte.
Teste: se outra agência puder assinar a mesma frase, ainda não é diferente. "Qualidade e segurança" todo mundo diz. "A professora recebe a lista de presença pronta por ônibus" ninguém esquece, se for verdade.
Peça à equipe um exemplo real antes de escrever.` },
    { id: "mkt-valor", titulo: "Marketing e vendas: equação de valor, quando acham caro", conteudo: `O passeio parece valer mais quando sobem duas coisas e descem outras duas.
Suba o resultado: o que a turma vai viver e aprender, com um detalhe do roteiro.
Suba a certeza: seguro, monitores, experiência, passeio que outra escola já fez, com autorização para citar.
Desça a espera: proposta no mesmo dia, data reservada, etapas com prazo.
Desça o trabalho: modelo de autorização, texto pronto para as famílias, uma pessoa só para falar.
Antes de baixar o preço, veja qual desses quatro a escola ainda não entendeu. Só cite o que está incluso neste passeio.` },
    { id: "mkt-pipoca", titulo: "Marketing: método da pipoca, um tema vira muitos posts", conteudo: `Escolha um tema (o milho) e estoure em ângulos diferentes. Exemplo com "passeio na fazendinha":
Dúvida: a partir de que idade dá para ir?
Mito: passeio com os pequenos dá trabalho demais.
Bastidor: como a gente prepara o ônibus na véspera.
Benefício: o que a turma aprende tirando leite.
Passo a passo: do pedido à autorização das famílias.
Comparação: fazendinha ou zoológico para a infantil?
Caso real: como foi com uma escola, com autorização.
Tendência: o que está em alta e combina com o tema.
Lista: 5 coisas para pôr na mochila.
Opinião: por que o primeiro passeio deve ser perto.
Depois distribua no calendário, mudando o formato: vídeo curto, carrossel, story, mensagem. Repita o que mais trouxe conversa, não o que mais trouxe curtida.` },
    { id: "mkt-5cs", titulo: "Marketing: 5 Cs para entender o cenário", conteudo: `Cinco perguntas antes de planejar uma campanha.
Clientes: que escolas compram, o que pedem, por que desistem. Responda com o CRM.
Concorrentes: com quem a escola compara e o que eles fazem bem. Procure nas conversas; se não houver, pergunte à equipe.
Companhia: o que a Alegrando consegue atender bem neste mês, com quantos ônibus e pessoas.
Colaboradores: parques, transportadores e monitores que podem ajudar ou limitar.
Contexto: calendário escolar, feriados, clima, provas, verba pública.
Saia com uma frase: "Neste mês, vale falar com tal grupo, sobre tal passeio, por causa de tal motivo."` },
    { id: "mkt-proposta-valor", titulo: "Marketing: proposta de valor em uma frase", conteudo: `Responda quatro perguntas e junte numa frase.
Para quem é? O que ela ganha? Por que é diferente? Por que acreditar?
Modelo: "Para [público], [passeio] é o jeito de [benefício], porque [diferença], com [prova]."
Exemplo: "Para turmas da educação infantil, a fazendinha é a primeira saída sem susto, porque o roteiro é curto e tem pausa para o lanche, com monitores do embarque à volta."
Troque o exemplo pelos dados do passeio real. Faltou a prova? Não invente: peça à equipe ou deixe de fora.` },
    { id: "mkt-funil", titulo: "Marketing: funil, o que dizer em cada momento", conteudo: `Não conhece: conteúdo útil para coordenação, sem preço. O objetivo é ser lembrado.
Está avaliando: comparação entre passeios, resposta de dúvidas, segurança, roteiro que dá para encaminhar à direção.
Está decidindo: proposta clara, data, o que falta, forma de pagamento, um próximo passo com dia.
Já viajou: pergunta de como foi, fotos, pedido de indicação, sugestão para a próxima época.
No CRM, a fase da etapa mostra o momento. Mandar conteúdo de quem não conhece para quem já pediu o contrato atrasa a venda.` },
    { id: "mkt-calendario", titulo: "Marketing: calendário escolar e datas para oferecer passeio", conteudo: `Datas fixas que costumam puxar passeio: 22/03 Dia da Água, 19/04 Dia dos Povos Indígenas, 22/04 Descobrimento e Dia da Terra, 05/06 Meio Ambiente, 22/08 Folclore, 07/09 Independência, 21/09 Dia da Árvore, 12/10 Crianças, 20/11 Consciência Negra.
Ritmo do ano: janeiro e fevereiro a escola planeja; março a junho sai a primeira leva; julho é férias; agosto a novembro sai a segunda; dezembro é formatura e encerramento.
Ofereça com antecedência: a escola precisa aprovar, avisar as famílias, juntar autorização e receber. Pergunte em quanto tempo ela costuma resolver isso, porque muda de escola para escola.
Confira o calendário da própria escola antes de sugerir data de prova ou recesso.` },
    // --------------------------------------------------------------- vendas
    { id: "vnd-objecoes", titulo: "Vendas: respostas para as objeções mais comuns", conteudo: `Primeiro entenda, depois responda. Uma pergunta antes de defender.
"Está caro": pergunte com o que está comparando. Mostre o que está incluso. Se o limite é real, ajuste destino, data ou número de alunos.
"Vou ver com a direção": ofereça um resumo para encaminhar e combine o dia do retorno.
"As famílias não vão pagar": pergunte quanto costuma ser o valor aceito e quantas aderem. Sugira passeio mais perto ou prazo maior para receber.
"Já temos uma agência": pergunte o que mais gostam nela e ofereça ser a segunda opção em uma data específica. Sem falar mal.
"E se chover?": responda com a regra do passeio que está no CRM. Se não houver, confirme com a equipe antes.
"Não é o momento": pergunte qual é a época e crie a tarefa para lá.` },
    { id: "vnd-perguntas", titulo: "Vendas: perguntas que descobrem o que a escola precisa", conteudo: `Uma ou duas por mensagem, na ordem do que trava.
Situação: qual a série e quantos alunos? A escola costuma sair quantas vezes no ano?
Objetivo: tem algum tema ou projeto que o passeio precisa acompanhar?
Experiência: como foi o último passeio? O que fariam diferente?
Decisão: além de você, quem precisa aprovar? Até quando precisa estar definido?
Dinheiro: a escola paga, ou é recolhido das famílias? Há um valor que costuma funcionar?
Fechamento: se o roteiro e o valor estiverem certos, o que faltaria para confirmar?
Guarde a resposta na ficha: na próxima conversa ninguém pergunta de novo.` },
    { id: "vnd-direcao", titulo: "Vendas: resumo para a coordenadora convencer a direção", conteudo: `Quando a venda para na direção, escreva um texto curto para encaminhar, com o que a direção pergunta:
1. O que é e para qual turma.
2. O que os alunos aprendem, ligado ao que já estudam.
3. Segurança: transporte, monitores, seguro, idade indicada.
4. Quanto custa e o que está incluso.
5. O que a escola precisa fazer e até quando.
Escreva como se a coordenadora estivesse falando, sem propaganda. Use só dados do passeio que estão no CRM e deixe entre colchetes o que ela precisa completar.` },
    { id: "vnd-retomada", titulo: "Vendas: mensagens para retomar quem parou de responder", conteudo: `Regra: cada tentativa traz algo novo e uma pergunta fácil. Nunca "viu minha mensagem?".
Primeira, alguns dias depois: volte ao assunto dela. "Lembrei da sua turma de 60 alunos: consegui separar duas datas em maio. Alguma serve?"
Segunda, na semana seguinte: ajude a decidir. "Quer que eu mande um resumo de uma página para a direção?"
Terceira, mais adiante: deixe a porta aberta. "Imagino que a correria esteja grande. Prefere que eu volte no próximo semestre?"
Se a falha foi nossa: "Desculpe a demora, você tinha perguntado sobre o valor e eu não respondi." Depois a resposta.
Só cite data ou vaga que esteja confirmada no CRM.` },
    { id: "vnd-proposta", titulo: "Vendas: proposta que ajuda a decidir", conteudo: `Uma recomendação e no máximo uma alternativa. Com muitas opções, a escola adia.
Abra com o que ela pediu, com as palavras dela.
Diga qual passeio você recomenda e por quê, com um motivo tirado da conversa.
Mostre data, número de alunos, valor por aluno e o que está incluso.
Diga o que acontece se ela disser sim: reserva, contrato, autorização, pagamento, com datas.
Feche com um pedido só. "Posso reservar o dia 14 no nome da escola até sexta?"
Prazo só se for real, como data que o parque segura ou ônibus que precisa confirmar.` },
    { id: "vnd-adesao", titulo: "Vendas: poucas adesões das famílias", conteudo: `Entre o sim da escola e o passeio, a adesão das famílias pode derrubar a venda. Acompanhe como etapa.
Combine com a escola a data limite e quantos alunos são o mínimo daquele passeio, que está no catálogo.
Ofereça um texto pronto para o grupo de famílias: o que é, o que está incluso, valor, prazo, o que levar, quem cuida.
No meio do prazo, pergunte quantos confirmaram. Se estiver abaixo do mínimo, resolva cedo: juntar turmas, mudar a data ou trocar por um passeio com mínimo menor.
Dúvida que mais de uma família faz deve virar mensagem para todas.` },
    { id: "vnd-pos", titulo: "Vendas: depois do passeio, indicação e próximo", conteudo: `No dia seguinte: agradeça e pergunte como foi. Só isso.
Se foi bom: peça uma indicação específica. "Tem outra coordenadora que você acha que gostaria?" E pergunte se a escola autoriza usar um elogio ou foto.
Se teve problema: reconheça, diga o que vai mudar e passe para quem resolve. Não peça indicação.
Algumas semanas depois: sugira o próximo, para outra série ou para a mesma turma no semestre seguinte, com destino diferente.
Registre o passeio no histórico da ficha: é dele que sai a lista de quem procurar no ano que vem.` },
    { id: "vnd-prioridade", titulo: "Vendas: quem atender primeiro quando há muita gente", conteudo: `1. Cliente com pergunta sem resposta, do que espera há mais tempo.
2. Quem disse sim e depende da gente para andar: contrato, reserva, confirmação.
3. Passeio com data chegando e algo faltando.
4. Quem já avaliou a proposta e está parado há poucos dias.
5. Quem já viajou e está sem próximo passeio.
6. Contato novo com turma e data definidas.
7. O resto, em bloco, uma vez por semana.
Valor alto não passa na frente de promessa feita. Quem está há meses sem conversa entra em uma mensagem de retomada, não na fila do dia.` },
];
