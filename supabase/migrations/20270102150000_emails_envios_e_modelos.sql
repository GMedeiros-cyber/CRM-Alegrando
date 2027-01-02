-- ===========================================================
-- E-mails: envios em massa, modelos e quem saiu da lista
-- ===========================================================
-- Só ACRESCENTA. O CRM que está no ar e os fluxos do n8n continuam funcionando
-- depois dela: eles não leem nada do que nasce aqui. A ordem é a de sempre, ela
-- primeiro e o deploy depois.

-- 1) Modelos: o texto pronto, com ou sem o quadro do passeio.
create table if not exists public.email_modelos (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    nome text not null check (char_length(btrim(nome)) between 1 and 80),
    assunto text not null default '',
    texto text not null default '',
    fim text not null default '',
    -- {titulo, itens[], imagem, botao{texto, link}} ou nulo.
    bloco jsonb,
    -- Excluído. A linha fica para o Desfazer e para a conta de uso.
    tirado_em timestamptz
);
insert into public.email_modelos (nome, assunto, texto, fim, bloco)
select m.nome, m.assunto, m.texto, m.fim, m.bloco::jsonb from (values
    ('Convite para passeio', 'Que tal levar a turma ao Zoológico?',
     E'Oi, {escola}, tudo bem?\n\nSeparei uma ideia para a turma de vocês: um dia no Zoológico de São Paulo. A gente cuida do transporte, e cada ônibus vai com um monitor.\n\nVocês já têm uma data em mente?',
     E'É só responder este e-mail que eu monto a proposta.\n\nUm abraço,\nEquipe Alegrando',
     '{"titulo":"Zoológico de São Paulo","itens":["Mais de 230 espécies de animais","Espaço ao ar livre para piquenique","Ingresso e transporte no pacote"],"imagem":"zoo","botao":null}'),
    ('Passeio para os pequenos', 'Um dia de fazendinha para a educação infantil',
     E'Oi, {escola}, tudo bem?\n\nPara os pequenos daí, separei a Cia dos Bichos, em Cotia: eles chegam perto dos animais, visitam a horta e brincam ao ar livre.\n\nSe chover, a diversão continua: eles preparam pãezinhos e fazem oficina de reciclagem.',
     E'Quer que eu veja as datas livres?\n\nUm abraço,\nEquipe Alegrando',
     '{"titulo":"A Cia dos Bichos","itens":["Ordenha de vaca e berçário de filhotes","Passeio a cavalo e de charrete","Transporte e monitoria no pacote"],"imagem":"fazenda","botao":null}'),
    ('Volta às aulas', 'Vamos planejar os passeios do semestre?',
     E'Oi, {escola}, tudo bem?\n\nNo começo do semestre ainda dá para escolher as melhores datas. Posso montar com vocês um calendário com um passeio por turma.',
     E'Me conta quantas turmas são e eu já mando uma ideia.\n\nUm abraço,\nEquipe Alegrando',
     '{"titulo":"Calendário do semestre","itens":["Um passeio por turma","Datas combinadas com o conteúdo"],"imagem":"onibus","botao":null}')
) as m(nome, assunto, texto, fim, bloco)
where not exists (select 1 from public.email_modelos);

-- 2) Um envio para várias pessoas. Cada e-mail dele continua sendo uma linha de
--    `email_sends`, que é o que o n8n lê e atualiza.
create table if not exists public.email_envios (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    -- Clerk, como em `ia_acoes.usuario`.
    criado_por text,
    titulo text not null,
    -- Para quem foi, do jeito que a equipe lê: "23 escolas particulares".
    publico text not null default '',
    assunto text not null,
    texto text not null default '',
    fim text not null default '',
    bloco jsonb,
    modelo_id uuid references public.email_modelos(id) on delete set null,
    -- O envio de que este é o lembrete.
    lembra_id uuid references public.email_envios(id) on delete set null
);

alter table public.email_sends
    add column if not exists envio_id uuid references public.email_envios(id) on delete set null,
    -- Como a pessoa foi chamada no e-mail. Endereço colado não tem ficha.
    add column if not exists nome text;
create index if not exists email_sends_envio_idx on public.email_sends (envio_id) where envio_id is not null;

-- 3) Quem clicou em "Sair da lista". Vale só para envio em massa: a conversa
--    com a escola continua.
create table if not exists public.email_saidas (
    email text primary key check (email = lower(btrim(email)) and email <> ''),
    created_at timestamptz not null default now(),
    email_send_id uuid references public.email_sends(id) on delete set null
);

-- 4) O que o assistente entendeu da resposta. Guardado, ele lê cada uma uma vez só.
alter table public.email_replies add column if not exists resumo_ia text;

-- Sem policy de propósito: o navegador não lê nem grava, só o servidor.
alter table public.email_modelos enable row level security;
alter table public.email_envios enable row level security;
alter table public.email_saidas enable row level security;
revoke all on public.email_modelos, public.email_envios, public.email_saidas from public, anon, authenticated;
grant all on public.email_modelos, public.email_envios, public.email_saidas to service_role;

notify pgrst, 'reload schema';
