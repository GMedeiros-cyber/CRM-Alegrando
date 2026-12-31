-- ===========================================================
-- Assistente: o que ele sabe da Alegrando e as conversas guardadas
-- ===========================================================
-- Só ACRESCENTA. Nada no CRM que está no ar usa estas tabelas.
--
-- `ia_conhecimento` é um ÍNDICE de busca. Passeio continua morando em
-- `documents`, e resposta rápida em `respostas_rapidas`: aqui fica uma cópia,
-- refeita por `ia_conhecimento_sincronizar`. Só regra aprendida mora aqui.

-- -------------------------------------------------- conhecimento
-- Sem acento dos dois lados: a equipe digita "onibus" e o material diz "ônibus".
create or replace function public.ia_sem_acento(p text)
returns text language sql immutable strict parallel safe
as $$ select translate(lower(p), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') $$;

create table if not exists public.ia_materiais (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    titulo text not null check (length(trim(titulo)) between 1 and 200),
    -- O texto inteiro, como foi enviado. Os pedaços da busca saem daqui.
    conteudo text not null,
    arquivo text,
    criado_por text,
    criado_por_nome text
);

create table if not exists public.ia_conhecimento (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    -- passeio, resposta: cópia do CRM. material: arquivo enviado. metodo: vendas
    -- e marketing, que vem do código. aprendido: regra que a equipe confirmou.
    tipo text not null check (tipo in ('passeio', 'resposta', 'material', 'metodo', 'aprendido')),
    origem_id text not null,
    parte int not null default 0,
    titulo text not null,
    conteudo text not null,
    -- Muda junto com o texto: o significado só vale para a versão que o gerou.
    marca text generated always as (md5(titulo || chr(10) || conteudo)) stored,
    embedding extensions.vector(1536),
    busca tsvector generated always as (to_tsvector('portuguese'::regconfig, public.ia_sem_acento(titulo || ' ' || conteudo))) stored,
    criado_por text,
    criado_por_nome text,
    unique (tipo, origem_id, parte)
);
create index if not exists ia_conhecimento_busca_idx on public.ia_conhecimento using gin (busca);

/** Traz para o índice o que mudou no CRM e devolve quantos ainda esperam o significado (embedding). */
create or replace function public.ia_conhecimento_sincronizar(p_metodos jsonb default '[]'::jsonb)
returns integer language plpgsql set search_path = public, extensions
as $$
begin
    with fonte as (
        select 'passeio' as tipo, d.id::text as origem_id, 0 as parte, coalesce(nullif(trim(d.tipo_passeio), ''), 'Passeio') as titulo, d.content as conteudo
        from documents d where coalesce(trim(d.content), '') <> ''
        union all
        select 'resposta', r.id::text, 0, r.titulo, r.conteudo from respostas_rapidas r where r.ativo and coalesce(trim(r.conteudo), '') <> ''
        union all
        select 'metodo', m.id, 0, m.titulo, m.conteudo from jsonb_to_recordset(p_metodos) as m(id text, titulo text, conteudo text)
    ), sumiram as (
        delete from ia_conhecimento c
        -- Sem a lista de métodos não dá para saber o que saiu dela.
        where (c.tipo in ('passeio', 'resposta') or (c.tipo = 'metodo' and jsonb_array_length(p_metodos) > 0))
          and not exists (select 1 from fonte f where f.tipo = c.tipo and f.origem_id = c.origem_id)
    )
    insert into ia_conhecimento as c (tipo, origem_id, parte, titulo, conteudo)
    select f.tipo, f.origem_id, f.parte, f.titulo, f.conteudo from fonte f
    on conflict (tipo, origem_id, parte) do update
        set titulo = excluded.titulo, conteudo = excluded.conteudo, embedding = null, updated_at = now()
        where (c.titulo, c.conteudo) is distinct from (excluded.titulo, excluded.conteudo);

    return (select count(*) from ia_conhecimento where embedding is null);
end $$;

/** Grava os significados. A marca evita gravar o de um texto que já mudou. */
create or replace function public.ia_conhecimento_indexar(p_itens jsonb)
returns integer language sql set search_path = public, extensions
as $$
    with feito as (
        update ia_conhecimento c set embedding = x.embedding::text::extensions.vector
        from jsonb_to_recordset(p_itens) as x(id uuid, marca text, embedding jsonb)
        where c.id = x.id and c.marca = x.marca
        returning 1
    )
    select count(*)::int from feito;
$$;

/**
 * Busca por palavra e por significado, somando as posições das duas listas.
 * Sem `p_embedding` (OpenAI fora do ar) vale só a de palavra.
 */
create or replace function public.ia_buscar_conhecimento(p_texto text, p_embedding extensions.vector default null, p_tipos text[] default null, p_quantos int default 5)
returns table (id uuid, tipo text, origem_id text, parte int, titulo text, conteudo text, criado_por_nome text, updated_at timestamptz, pontos double precision)
language sql stable set search_path = public, extensions
as $$
    with pergunta as (
        -- Qualquer palavra serve; quem tem mais palavras fica na frente.
        select nullif(replace(plainto_tsquery('portuguese'::regconfig, ia_sem_acento(p_texto))::text, ' & ', ' | '), '')::tsquery as t
    ), palavra as (
        select c.id, row_number() over (order by ts_rank_cd(c.busca, q.t) desc, c.id) as pos
        from ia_conhecimento c, pergunta q
        where q.t is not null and c.busca @@ q.t and (p_tipos is null or c.tipo = any (p_tipos))
        order by pos limit 20
    ), sentido as (
        select c.id, row_number() over (order by c.embedding operator(extensions.<=>) p_embedding, c.id) as pos
        from ia_conhecimento c
        where p_embedding is not null and c.embedding is not null and (p_tipos is null or c.tipo = any (p_tipos))
        order by pos limit 20
    ), juntos as (
        select x.id, sum(1.0 / (60 + x.pos))::double precision as pontos from (select * from palavra union all select * from sentido) x group by x.id
    )
    select c.id, c.tipo, c.origem_id, c.parte, c.titulo, c.conteudo, c.criado_por_nome, c.updated_at, j.pontos
    from juntos j join ia_conhecimento c on c.id = j.id
    order by j.pontos desc, c.id
    limit least(greatest(p_quantos, 1), 20);
$$;

/** Como a equipe já respondeu perguntas parecidas no WhatsApp: a pergunta do cliente e o que veio logo depois. */
create or replace function public.ia_exemplos_da_equipe(p_texto text, p_canal text, p_quantos int default 5)
returns table (em timestamptz, pergunta text, resposta text)
language sql stable set search_path = public, extensions
as $$
    with pergunta as (
        select nullif(replace(plainto_tsquery('portuguese'::regconfig, ia_sem_acento(p_texto))::text, ' & ', ' | '), '')::tsquery as t
    ), achadas as (
        select m.telefone, m.created_at, m.content, ts_rank_cd(to_tsvector('portuguese'::regconfig, ia_sem_acento(m.content)), q.t, 1) as nota
        from messages m, pergunta q
        where q.t is not null and m.canal = p_canal and m.sender_type = 'cliente' and m.telefone not like '%-group'
          and coalesce(m.media_type, 'text') = 'text' and length(m.content) between 8 and 600
          and to_tsvector('portuguese'::regconfig, ia_sem_acento(m.content)) @@ q.t
        order by nota desc, m.created_at desc limit 40
    ), pares as (
        select a.created_at as em, a.content as pergunta, a.nota, (
            select string_agg(left(r.content, 600), chr(10) order by r.created_at) from (
                select s.content, s.created_at from messages s
                where s.telefone = a.telefone and s.canal = p_canal and s.sender_type = 'equipe' and coalesce(s.media_type, 'text') = 'text'
                  and s.content is not null and s.content <> '__DELETED_FOR_ALL__'
                  and s.created_at > a.created_at and s.created_at < a.created_at + interval '2 days'
                  -- Só até o cliente falar de novo, senão a resposta já é de outra pergunta.
                  and s.created_at < coalesce((select min(n.created_at) from messages n where n.telefone = a.telefone and n.canal = p_canal and n.sender_type = 'cliente'
                        and n.created_at > (select min(e.created_at) from messages e where e.telefone = a.telefone and e.canal = p_canal and e.sender_type = 'equipe' and e.created_at > a.created_at)), 'infinity')
                order by s.created_at limit 3
            ) r
        ) as resposta
        from achadas a
    )
    select p.em, p.pergunta, p.resposta from pares p where length(p.resposta) >= 15
    order by p.nota desc, p.em desc limit least(greatest(p_quantos, 1), 10);
$$;

-- -------------------------------------------------- conversas com o assistente
create table if not exists public.ia_conversas (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    -- clerk_id. Cada pessoa só vê as suas.
    usuario text not null,
    titulo text not null
);
create index if not exists ia_conversas_usuario_idx on public.ia_conversas (usuario, updated_at desc);

create table if not exists public.ia_mensagens (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    conversa_id uuid not null references public.ia_conversas (id) on delete cascade,
    de text not null check (de in ('pessoa', 'assistente')),
    texto text not null default '',
    -- Em que tela a pergunta foi feita, e sobre qual lead.
    secao text,
    lead_id uuid,
    -- Liga a resposta às mudanças que ela propôs (`ia_acoes.pedido_id`).
    pedido_id uuid,
    rascunhos jsonb not null default '[]'::jsonb,
    erro text
);
create index if not exists ia_mensagens_conversa_idx on public.ia_mensagens (conversa_id, created_at);
create index if not exists ia_mensagens_secao_idx on public.ia_mensagens (secao, created_at desc) where de = 'pessoa';

/** O histórico de uma pessoa, da conversa mais recente para a mais antiga, com busca dentro do texto. */
create or replace function public.ia_conversas_da_pessoa(p_usuario text, p_busca text default null, p_quantas int default 50)
returns table (id uuid, titulo text, updated_at timestamptz, previa text)
language sql stable set search_path = public, extensions
as $$
    select c.id, c.titulo, c.updated_at,
        (select left(m.texto, 160) from ia_mensagens m where m.conversa_id = c.id and m.de = 'assistente' and m.texto <> '' order by m.created_at desc limit 1)
    from ia_conversas c
    where c.usuario = p_usuario
      and (coalesce(trim(p_busca), '') = '' or exists (
          select 1 from ia_mensagens m where m.conversa_id = c.id and position(ia_sem_acento(trim(p_busca)) in ia_sem_acento(m.texto)) > 0))
    order by c.updated_at desc
    limit least(greatest(p_quantas, 1), 200);
$$;

/** O que a equipe mais pergunta em cada tela: vira o texto que gira no botão. */
create or replace function public.ia_perguntas_frequentes(p_secao text, p_quantas int default 3)
returns table (texto text, vezes bigint)
language sql stable set search_path = public, extensions
as $$
    select (array_agg(m.texto order by m.created_at desc))[1], count(*)
    from ia_mensagens m
    where m.de = 'pessoa' and m.secao = p_secao and m.lead_id is null and length(m.texto) between 6 and 48 and m.created_at > now() - interval '90 days'
    group by trim(regexp_replace(ia_sem_acento(m.texto), '[^a-z0-9]+', ' ', 'g'))
    -- Uma vez pode ter sido acaso; três é costume.
    having count(*) >= 3
    order by count(*) desc, max(m.created_at) desc
    limit least(greatest(p_quantas, 1), 10);
$$;

-- -------------------------------------------------- acesso
-- Sem policy de propósito: o navegador não lê nem grava, só o servidor.
alter table public.ia_materiais enable row level security;
alter table public.ia_conhecimento enable row level security;
alter table public.ia_conversas enable row level security;
alter table public.ia_mensagens enable row level security;
revoke all on public.ia_materiais, public.ia_conhecimento, public.ia_conversas, public.ia_mensagens from public, anon, authenticated;
grant all on public.ia_materiais, public.ia_conhecimento, public.ia_conversas, public.ia_mensagens to service_role;

revoke all on function public.ia_sem_acento(text), public.ia_conhecimento_sincronizar(jsonb), public.ia_conhecimento_indexar(jsonb),
    public.ia_buscar_conhecimento(text, extensions.vector, text[], int), public.ia_exemplos_da_equipe(text, text, int),
    public.ia_conversas_da_pessoa(text, text, int), public.ia_perguntas_frequentes(text, int) from public, anon, authenticated;
grant execute on function public.ia_sem_acento(text), public.ia_conhecimento_sincronizar(jsonb), public.ia_conhecimento_indexar(jsonb),
    public.ia_buscar_conhecimento(text, extensions.vector, text[], int), public.ia_exemplos_da_equipe(text, text, int),
    public.ia_conversas_da_pessoa(text, text, int), public.ia_perguntas_frequentes(text, int) to service_role;

notify pgrst, 'reload schema';
