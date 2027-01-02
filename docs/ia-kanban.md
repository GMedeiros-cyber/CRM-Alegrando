# Assistente: o que ele lê, o que ele muda e o que ele sabe

O assistente abre em todas as telas. As funções de ler e mudar alcançam leads, quadro, ficha, agenda, tarefas, e-mails, contratos, mensagens automáticas, respostas prontas e o catálogo de passeios. O conhecimento vale para o CRM inteiro. Código em `src/lib/ia`.

## Como funciona

1. A pessoa pede. O modelo escolhe funções desta lista e chama `usar` (`executar.ts`).
2. **Ler** responde na hora.
3. **Mudar** não muda nada: vira um pedido guardado em `ia_acoes`, com o texto do que vai acontecer.
4. A pessoa confere e clica. Só o clique executa (`src/lib/actions/ia.ts`), com os dados guardados no pedido.
5. Fica registrado quem pediu, o quê, quando e o resultado. Quase tudo tem Desfazer.

Regras que valem para todas:

- Várias mudanças comuns saem num clique só, até 50. As de **cuidado** (chegam no cliente ou não têm volta) são confirmadas uma por vez.
- Se alguém mexeu no mesmo lead entre o pedido e o clique, a ação é recusada. O Desfazer também não passa por cima do que outra pessoa fez depois.
- Só quem pediu confirma. Pedido com mais de uma hora não roda. Dois cliques rodam uma vez.
- Usa a sessão da pessoa e as mesmas ações dos botões da tela.
- Só o canal `alegrando`. Grupos de WhatsApp ficam de fora.
- CPF e CNPJ não vão para o modelo: ele só sabe se estão preenchidos.
- Texto de cliente é tratado como dado. Mesmo que uma mensagem engane o modelo, o máximo que sai é um pedido que a pessoa pode recusar.

## Onde ele fica

Código em `src/components/assistente`. O painel é um só e mora em `src/app/(app)/layout.tsx` (`provedor.tsx`), por isso a conversa continua ao trocar de tela.

- **Menu**: botão Assistente na cápsula. No celular é o botão do meio. Também abre com Ctrl K.
- **Em cada tela**: a pílula `PergunteAqui`, com perguntas daquela tela que se revezam (`sugestoes.ts`). O texto para com o mouse em cima e não gira para quem pede menos movimento. Nada é enviado à OpenAI até a pessoa perguntar.
- **Tela nova**: chame `useTelaDoAssistente({ onMudou })` para ela reler os dados quando a IA mudar algo, e ponha as perguntas em `sugestoes.ts`.
- A partir de 1280px o painel fica ao lado e a tela encolhe. Abaixo disso abre por cima.
- **Voltar**: a seta no canto anda um passo de cada vez (texto aberto, O que eu sei, Histórico, conversa, ficha). A tela não fecha nada para ele abrir: só cobre, e ao sair a ficha está na mesma aba, com o texto pela metade. Tela nova que ele cobrir passa `volta` em `useTelaDoAssistente`. Lead citado que abre a ficha deixa nela uma seta de volta para o assistente.
- Em Conversas ele já sabe qual lead está aberto. "Usar na conversa" escreve na caixa, depois do que já estava digitado, e não envia.

## Ler (21)

| Função | O que traz | Opções |
|---|---|---|
| `ver_resumo` | Etapas com fase, limite de dias, total de leads, esperando resposta, esfriando, sem próximo passo, tarefa atrasada e soma dos passeios | |
| `ver_numeros` | Os números do Dashboard: contatos novos por mês e a comparação com antes, tempo da primeira resposta, horário das escolas, Jade e equipe | 3, 6 ou 12 meses |
| `ver_quadro` | Leads, do mais urgente para o menos | etapa, situação, nome ou telefone, quem atende, tag, incluir parados há mais de 90 dias, limite (até 200) |
| `ver_lead` | Ficha inteira: contatos, escola, diretora, coordenadora, tags, tarefas, contratos com link do Word, o que está na agenda, passeios feitos, follow-up, Jade | |
| `ver_conversa` | Mensagens de WhatsApp, sem os arquivos | quantas (até 100), mais antigas |
| `ver_encerrados` | Quem saiu do funil e por quê | motivo, limite |
| `ver_tags` | Todas as tags | |
| `ver_equipe` | Quem pode atender | |
| `ver_agenda` | Passeios e compromissos, o que falta em cada um e os contratos com data fora da agenda | período, só de um lead |
| `ver_dias_livres` | Dias de aula sem passeio e sem feriado. Na Agenda, ficam marcados no calendário | período de até 3 meses |
| `ver_tarefas` | Tarefas de escola e da equipe, das atrasadas às sem dia, com quem faz e o passeio. Traz a equipe | atrasadas, até hoje, até o fim da semana, sem dia, feitas; pessoa ou ninguém; escola; palavra |
| `ver_roteiros` | O roteiro de cada passeio: o que foi feito, o que atrasou e até quando vai cada passo. Em Tarefas, a coluna do passo pedido fica marcada | passo, escola |
| `ver_emails` | A caixa de e-mails: quem espera resposta, quem ainda não respondeu, programados e os que não chegaram, com outro endereço quando existe | grupo, escola, ou uma conversa inteira |
| `ver_envios` | Envios em massa: quantos responderam, receberam, não receberam e ainda vão sair. Não existe dado de quem abriu | um envio, com os nomes |
| `ver_quem_tem_email` | Quantos têm e-mail por público e etiqueta, quem saiu da lista e quem escreveu o e-mail no WhatsApp | |
| `ver_mensagens_automaticas` | O que sai sozinho depois do passeio: texto, ligada ou não, dias, hora, o que há de errado e as próximas escolas da fila | uma das quatro |
| `ver_respostas_prontas` | As respostas da barra, com o id | palavra |
| `ver_ficha_do_passeio` | A ficha do catálogo, parte por parte, e o que falta | id ou nome |
| `ver_conexoes` | Se WhatsApp, e-mails, Agenda, Drive, OpenAI e Jade estão funcionando, e o que fazer quando não | |
| `preparar_envio` | Deixa um e-mail em massa pronto em Novo envio, com o texto e para quem vai. Não envia | público, etiquetas, leads, quem já passeou ou quem não respondeu a outro envio |
| `rascunhar_resposta` | Mostra um texto para responder o cliente. Não envia: o botão leva para a caixa de Conversas | |

## Mudar (42)

"Grava em" é a tabela ou o serviço. "Desfaz" diz se existe volta com um clique.

### Cartões

| Função | O que faz | Grava em | Desfaz | Cuidado |
|---|---|---|---|---|
| `mover_lead` | Muda de etapa, ou traz de volta quem saiu do funil | `Clientes _WhatsApp` | sim | |
| `encerrar_lead` | Tira do funil: concluído, preço, data, sumiu, fechou com outra | `Clientes _WhatsApp` | sim | |
| `definir_atendente` | Define quem atende, ou ninguém | `Clientes _WhatsApp` | sim | |

### Tarefas

As de escola ficam em `lead_tasks`; as da equipe, em `task_cards`. As funções valem para as duas.

| Função | O que faz | Grava em | Desfaz | Cuidado |
|---|---|---|---|---|
| `criar_tarefa` | Cria, com ou sem dia e pessoas. Com lead, é da escola; sem, da equipe | `lead_tasks` ou `task_cards` | sim | |
| `concluir_tarefa` | Marca como feita ou reabre | `lead_tasks` ou `task_cards` | sim | |
| `mudar_tarefa` | Troca texto, dia, quem faz, observação ou situação | `lead_tasks` ou `task_cards` | sim | |
| `mudar_varias_tarefas` | A mesma troca de pessoa, dia ou situação em até 50 | `lead_tasks` ou `task_cards` | sim | |
| `apagar_tarefa` | Apaga. Passo do roteiro fica dispensado naquele passeio | `lead_tasks` ou `task_cards`, `roteiro_dispensas` | sim | |
| `mudar_roteiro` | Cria um passo ou muda nome, dias e pessoas para todas as escolas | `roteiro_passos`, `lead_tasks` | sim | |
| `tirar_do_roteiro` | Tira um passo de todas as escolas, com as tarefas abertas dele | `roteiro_passos`, `lead_tasks` | sim | |

### E-mails

Mandar em massa não existe para ele: `preparar_envio` abre a tela pronta e quem manda é a pessoa.

| Função | O que faz | Grava em | Desfaz | Cuidado |
|---|---|---|---|---|
| `responder_email` | Responde a uma escola na mesma conversa, com o texto inteiro à vista | `email_sends`, n8n | não | sim |
| `parar_envio` | Para o que ainda não saiu de um envio | `email_sends` | sim | |
| `guardar_emails` | Põe na ficha o e-mail que o contato escreveu no WhatsApp. Confere o endereço com a mensagem | `Clientes _WhatsApp` | sim | |

### Mensagens automáticas e respostas prontas

Ficam em `crm_settings` (`automaticas`, `automaticas_puladas` e os textos). O cron lê as mesmas chaves: sem conseguir ler, não manda nada.

| Função | O que faz | Grava em | Desfaz | Cuidado |
|---|---|---|---|---|
| `mudar_mensagem_automatica` | Troca o texto. Recusa campo que o envio não reconhece e texto sem o link que ele leva | `crm_settings` | sim | |
| `configurar_automatica` | Liga, desliga, dias e hora para todas as escolas | `crm_settings` | sim | sim |
| `pular_envio` | Uma escola da fila deixa de receber, só naquele passeio | `crm_settings` | sim | |
| `criar_resposta_pronta` | Cria, com atalho | `respostas_rapidas` | sim | |
| `mudar_resposta_pronta` | Texto, nome, atalho, esconder | `respostas_rapidas` | sim | |
| `apagar_resposta_pronta` | Apaga | `respostas_rapidas` | sim | |

### Catálogo de passeios

O texto de cada ficha é o que a Jade e o assistente leem. Guardar refaz a busca das duas.

| Função | O que faz | Grava em | Desfaz | Cuidado |
|---|---|---|---|---|
| `criar_passeio_no_catalogo` | Ficha nova, só com o que a pessoa disse | `documents` | sim | |
| `mudar_passeio_do_catalogo` | Nome ou partes. O que não foi citado fica igual | `documents` | sim | |
| `tirar_passeio_do_catalogo` | Apaga a ficha | `documents` | sim | sim |

### Etapas

| Função | O que faz | Grava em | Desfaz | Cuidado |
|---|---|---|---|---|
| `criar_etapa` | Nome, fase, limite de dias e posição | `kanban_columns` | sim | |
| `editar_etapa` | Muda nome, fase ou limite | `kanban_columns` | sim | |
| `reordenar_etapas` | Nova ordem do quadro inteiro | `kanban_columns` | sim | |
| `apagar_etapa` | Apaga e passa os leads para outra | `kanban_columns`, `Clientes _WhatsApp` | não | sim |

### Ficha

| Função | O que faz | Grava em | Desfaz | Cuidado |
|---|---|---|---|---|
| `editar_ficha` | Nome, e-mail, CPF, CNPJ, endereço, responsável, aniversariante, redes, escola, diretora e coordenadora | `Clientes _WhatsApp` | sim | |
| `configurar_followup` | Liga, desliga, dias e hora do follow-up automático | `Clientes _WhatsApp` | sim | sim |
| `ligar_jade` | Liga ou desliga a Jade na conversa | `Clientes _WhatsApp` | sim | sim |

### Tags

| Função | O que faz | Grava em | Desfaz | Cuidado |
|---|---|---|---|---|
| `marcar_tag` | Põe no lead | `lead_labels` | sim | |
| `desmarcar_tag` | Tira do lead | `lead_labels` | sim | |
| `criar_tag` | Cria uma tag nova | `labels` | sim | |
| `editar_tag` | Muda nome ou cor em todos os leads | `labels` | sim | |
| `apagar_tag` | Apaga do CRM inteiro | `labels`, `lead_labels` | não | sim |

### Contratos, passeios e agenda

| Função | O que faz | Grava em | Desfaz | Cuidado |
|---|---|---|---|---|
| `criar_contrato` | Data, destino, alunos, professores, valores, pagamento, observações, situação | `contratos` | sim | |
| `editar_contrato` | Muda qualquer um desses campos | `contratos` | sim | |
| `apagar_contrato` | Apaga | `contratos` | não | sim |
| `adicionar_passeio` | Registra passeio já feito e atualiza o último passeio | `passeios_historico`, `Clientes _WhatsApp` | sim | |
| `apagar_passeio` | Tira do histórico | `passeios_historico`, `Clientes _WhatsApp` | sim | |
| `agendar` | Põe passeio ou compromisso na agenda, sem avisar a escola | Google Agenda | sim | |
| `mudar_agendamento` | Muda dia, horário, nome, alunos, observação ou a escola | Google Agenda | sim | |
| `apagar_agendamento` | Apaga da agenda | Google Agenda | sim | sim |

### Sai no WhatsApp do cliente

| Função | O que faz | Grava em | Desfaz | Cuidado |
|---|---|---|---|---|
| `enviar_followup` | Manda o texto de Modelos (ou o pedido de avaliação, até um dia depois do passeio) | Z-API, `messages`, `Clientes _WhatsApp` | não | sim |
| `enviar_pos_passeio` | Manda o texto de Modelos com o link das fotos | Z-API, `messages`, `Clientes _WhatsApp` | não | sim |

A pessoa lê o texto inteiro antes. Se ele mudar em Modelos entre o pedido e o clique, não envia.

## O que ele sabe da Alegrando

Nada disso vai no prompt. Ele procura e lê só os trechos que a pergunta pede (RAG), então o custo não cresce com o tamanho do material.

| Função | O que faz | Grava em | Desfaz |
|---|---|---|---|
| `consultar_conhecimento` | Procura por palavra e por significado: catálogo, respostas rápidas, materiais, regras da equipe e método de vendas e marketing | | |
| `ver_passeios` | Nome, tipo, menor valor e o que falta na ficha de todos os passeios | | |
| `ver_como_a_equipe_responde` | O que a equipe já respondeu a perguntas parecidas no WhatsApp, sem telefone nem e-mail | | |
| `guardar_aprendizado` | Guarda uma regra que a pessoa ensinou, para a equipe toda | `ia_conhecimento` | sim |
| `corrigir_aprendizado` | Troca o texto de uma regra | `ia_conhecimento` | sim |
| `esquecer_aprendizado` | Apaga uma regra | `ia_conhecimento` | sim |

- `ia_conhecimento` é um índice. Passeio e resposta rápida continuam nas tabelas deles, e a cópia se refaz sozinha quando mudam (confere a cada 5 minutos).
- Regra só entra com o clique de confirmar. Mensagem de cliente nunca vira regra sozinha.
- Vendas e marketing moram em `src/lib/ia/fichas.ts`. O prompt leva só o essencial.
- Se a OpenAI falhar no significado, a busca por palavra continua.
- O significado usa `text-embedding-3-small`. Trocar o modelo exige limpar a coluna `embedding`.

## Conversas guardadas

`ia_conversas` e `ia_mensagens` guardam o que foi perguntado, em que tela, e a resposta. Cada pessoa só vê as suas (`historico.ts`). Pergunta feita três vezes numa tela vira sugestão dela para a equipe. Se não der para guardar, a resposta sai do mesmo jeito.

Em **Histórico** a pessoa procura, reabre e exclui uma conversa ou todas, com confirmação. Excluir apaga as falas de vez. O que a IA já mudou no CRM continua, e o registro em `ia_acoes` também.

## O que eu sei

A tela mostra de onde vem o conhecimento e deixa a equipe cuidar dele (`materiais.ts`):

- **Material**: PDF, Word, texto, planilha CSV ou foto, até 3 MB. O texto lido aparece para conferir antes de guardar. PDF e foto são lidos pela OpenAI e gastam um pouco de saldo.
- **Aprendido com a equipe**: regras que dá para ensinar, corrigir e esquecer.
- Tudo ali vale para a equipe inteira.

## Botões que escrevem

Fora da conversa, alguns botões pedem um texto só (`uma-vez.ts`, `modelos-escrever.ts`, `emails-escrever.ts`): mudar uma mensagem automática, achar perguntas que voltam sempre (uma leitura por semana, sem contato de cliente, e só com três conversas de prova), ler o folheto de um parque e testar o que a IA responderia com uma ficha. Nenhum guarda nada sozinho.

## Fora, de propósito

- **Excluir contato** e **apagar a conversa**: não têm volta. Continuam na ficha, pela pessoa.
- **Mandar e-mail para várias escolas**: ele prepara, a pessoa manda.
- **SQL livre**: o assistente não escreve direto em tabela nenhuma. Cada tabela é alcançada pelas funções acima, que conferem os dados e deixam registro.

## Próximas seções

O assistente já abre em todas, mas por enquanto só muda o que está na lista acima. As funções de cada tela entram do mesmo jeito, com um arquivo em `src/lib/ia`: Conversas (enviar mensagem, anexos). As colunas do quadro de Tarefas e o arquivo do modelo de contrato também ficam com a pessoa.

## O modelo

- `gpt-6-luna`, da OpenAI, pela Responses API (`modelo.ts`). Para trocar, basta a variável `IA_MODELO` no servidor. A chave é a `OPENAI_API_KEY`, a mesma dos passeios.
- `store: false`: a OpenAI não guarda a conversa.
- O jeito de responder mora em `prompt.ts`. As travas moram no código, não no prompt.
- Cada volta registra no log quantos tokens gastou, sem o texto.
- Os testes usam uma OpenAI de mentira. Eles provam o caminho, não se o modelo de verdade escolhe bem: isso se confere usando.

## Para publicar

1. Aplicar na produção as migrations `20261231150000_ia_acoes.sql`, `20261231170000_ia_conhecimento.sql`, `20261231200000_dashboard_numeros.sql`, `20261231220000_tarefas_e_roteiro.sql` e `20270102150000_emails_envios_e_modelos.sql` (no banco de teste já estão).
2. Guardar o material "Como a Alegrando atende" em **O que eu sei** (no banco de teste já está).
3. Conferir a `OPENAI_API_KEY` na Vercel e o saldo da conta.
