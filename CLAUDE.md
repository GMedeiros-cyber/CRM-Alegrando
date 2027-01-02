# CRM Alegrando

CRM em produção, usado todo dia. `main` publica sozinho na Vercel: nunca faça commit, merge ou push em `main` sem o Gabriel pedir.

## Terminou uma mudança? Teste tudo

1. Rode `npm run testar`. Confere tipos, regras, todas as telas, o envio e o recebimento de mensagens. Usa dados fictícios em memória: não toca na produção e não envia nada a cliente.
2. Função nova ou comportamento mudado precisa de um cenário em `testes/cenarios/`. Bug corrigido também, com um cenário que falhava antes.
3. Se algo falhar, corrija o código. Não apague, pule nem afrouxe o cenário para passar. Se a regra mudou de propósito, diga isso ao Gabriel.
4. Só diga que está pronto com tudo passando, e mostre o resumo final do comando.

Enquanto trabalha: `npm run testar -- chat` (um arquivo), `npm run testar -- --ver` (com o navegador à vista). Antes de publicar: `npm run testar:completo`, que inclui todas as larguras e o `next build`.

## Como os testes funcionam

- `testes/rodar.mjs`: apaga todos os segredos do ambiente, sobe o CRM e roda os cenários.
- `testes/clerk-servidor-falso.ts`: o login. Como o Clerk de verdade, só funciona dentro do pedido.
- `testes/google-de-mentira.ts`: a agenda do Google, com os eventos na tabela `google_agenda` do banco-falso. Usada pelas telas (`google-falso.ts`) e pelas funções (`funcoes/falsos.ts`).
- `testes/google-local.ts`: a agenda de quem roda `npm run dev` sem GOOGLE_REFRESH_TOKEN. Fica em `.agenda-local.json`, com exemplos; apagar o arquivo recomeça. Não toca na agenda de verdade.
- E-mail no `npm run dev`: com `WHATSAPP_SIMULADO=true` nenhum e-mail sai de verdade, só aparece como enviado (`src/lib/email/despacho.ts`).
- `testes/banco-falso.mjs`: faz papel de Supabase, WhatsApp (Z-API), n8n e R2. Tabela ou função nova do banco precisa ser imitada aqui.
- `testes/dados.mjs`: os leads e mensagens de cada cenário.
- `testes/banco-de-teste.mjs`: confere, só lendo, as funções reais no Supabase de teste.
- Fotos de cada tela: `testes/resultado/telas`. Fotos de falha: `testes/resultado/falhas`.

## Assistente (IA)

- Mapa do que ele lê e muda: `docs/ia-kanban.md`. Código em `src/lib/ia`.
- O modelo só chama `usar` (`executar.ts`). Mudança vira pedido em `ia_acoes` e só roda no clique da pessoa. Nunca dê ao modelo SQL, a service key ou o caminho do `confirmar`.
- O painel é um só, no layout. Tela nova usa `useTelaDoAssistente` e põe as perguntas em `src/components/assistente/sugestoes.ts`. O que ele cobre continua montado, e a seta volta para lá (`volta`).
- O que ele sabe da Alegrando fica em `ia_conhecimento` e é consultado, nunca posto no prompt. Regra da equipe só entra com o clique da pessoa.
- Função nova: entra em `src/lib/ia`, no mapa e em `testes/funcoes`. O teste acusa função sem teste ou fora do mapa. Só elas: `npm run testar -- ia`.

## Regras do projeto

- `SUPABASE_SERVICE_ROLE_KEY` só no servidor. Segredo nunca no código, no log ou no chat.
- Migration antes do deploy, sempre aditiva, e o código tolera o banco sem ela.
- Nada de falha silenciosa: o que não deu certo aparece na tela.
- Toda tela funciona em 320, 375, 768, 1024 e 1440 px, no claro e no escuro.
