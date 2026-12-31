-- ===========================================================
-- Assistente: o que ele pediu para mudar, quem decidiu e o que aconteceu
-- ===========================================================
-- Só ACRESCENTA. Nada no CRM que está no ar usa esta tabela.
--
-- O assistente nunca grava direto: ele deixa o pedido aqui como 'pendente', e
-- só o clique da pessoa executa. Os argumentos que rodam são os guardados, e
-- não os que a tela mandar de volta.

create table if not exists public.ia_acoes (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    -- Agrupa as ações de uma mesma resposta: "organize o quadro" gera várias.
    pedido_id uuid not null,
    -- clerk_id de quem conversava com o assistente. Só essa pessoa decide.
    usuario text not null,
    ferramenta text not null,
    argumentos jsonb not null,
    alvo text not null,
    resumo text not null,
    aviso text,
    -- Apaga sem volta ou chega no cliente: confirma uma por vez.
    cuidado boolean not null default false,
    -- Como estava no pedido e como ficou depois: se outra pessoa mexeu no
    -- meio, a ação (ou o desfazer) é recusada em vez de passar por cima.
    antes jsonb,
    depois jsonb,
    saida jsonb,
    situacao text not null default 'pendente' check (situacao in ('pendente', 'executando', 'feita', 'recusada', 'falhou', 'desfeita')),
    erro text,
    decidida_em timestamptz
);

create index if not exists ia_acoes_usuario_idx on public.ia_acoes (usuario, created_at desc);
create index if not exists ia_acoes_pedido_idx on public.ia_acoes (pedido_id);

-- Sem policy de propósito: o navegador não lê nem grava, só o servidor.
alter table public.ia_acoes enable row level security;
revoke all on public.ia_acoes from public, anon, authenticated;
grant all on public.ia_acoes to service_role;

notify pgrst, 'reload schema';
