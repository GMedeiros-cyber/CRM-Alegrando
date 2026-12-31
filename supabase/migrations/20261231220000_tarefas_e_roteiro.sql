-- ===========================================================
-- Tarefas: quem faz, prazo em tudo e o roteiro de cada passeio
-- ===========================================================
-- Só ACRESCENTA. O CRM que está no ar continua funcionando depois dela, então a
-- ordem é a de sempre: ela primeiro, deploy depois.
--
-- As tarefas continuam onde estavam: as de escola em `lead_tasks`, as da equipe
-- em `task_cards`. Nada é movido nem apagado.

-- 1) O roteiro: o que toda escola precisa antes do passeio, contado para trás a
--    partir do dia dele. A equipe muda pela tela de Tarefas.
create table if not exists public.roteiro_passos (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    nome text not null check (char_length(btrim(nome)) between 1 and 80),
    dias_antes integer not null check (dias_antes between 0 and 365),
    -- ids de `users`, como em `task_cards.assigned_user_ids`.
    quem text[] not null default '{}',
    -- Saiu do roteiro. A linha fica para o Desfazer e para as tarefas já feitas.
    tirado_em timestamptz
);
-- Os nomes são os que a equipe já digitava à mão em cada escola. Os dias são um começo.
insert into public.roteiro_passos (nome, dias_antes)
select * from (values ('Contrato', 40), ('Forms', 30), ('Termo de agendamento', 21), ('E-mail para o parque', 14), ('Correios', 10), ('Vídeo de entrada', 2)) as p(nome, dias)
where not exists (select 1 from public.roteiro_passos);

-- Passo que não vale para um passeio. Sem isto, a tarefa apagada nasceria de novo.
create table if not exists public.roteiro_dispensas (
    evento_id text not null,
    passo_id uuid not null references public.roteiro_passos(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (evento_id, passo_id)
);

-- 2) Tarefa de escola.
alter table public.lead_tasks
    add column if not exists quem text[] not null default '{}',
    add column if not exists observacao text,
    add column if not exists fazendo boolean not null default false,
    add column if not exists feita_em timestamptz,
    -- De que passo do roteiro ela nasceu, para qual evento da agenda, e em que
    -- dia o passeio estava. Se o passeio muda de dia, o prazo vai junto.
    add column if not exists passo_id uuid references public.roteiro_passos(id) on delete set null,
    add column if not exists evento_id text,
    add column if not exists evento_dia date;
-- Duas pessoas abrindo a tela ao mesmo tempo não criam a tarefa em dobro. Nulos não contam.
create unique index if not exists lead_tasks_roteiro_unico on public.lead_tasks (evento_id, passo_id);

-- 3) Tarefa da equipe.
alter table public.task_cards
    add column if not exists prazo date,
    add column if not exists feita_em timestamptz;
-- O que a lista quer dizer. As de hoje, pelo nome; a tela deixa trocar.
alter table public.task_lists
    add column if not exists situacao text check (situacao in ('fazer', 'fazendo', 'feito'));
update public.task_lists set situacao = case
    when lower(name) ~ '(done|feit|conclu|pront|finaliz)' then 'feito'
    when lower(name) ~ '(progress|fazendo|andamento|doing)' then 'fazendo'
    else 'fazer' end
where situacao is null;

-- 4) A hora em que ficou pronta é do banco: a tarefa também é marcada pela ficha,
--    pelo Kanban e pelo assistente.
create or replace function public.marcar_tarefa_feita()
returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $function$
declare pronta boolean;
begin
    if tg_table_name = 'lead_tasks' then
        pronta := new.done;
        if pronta then new.fazendo := false; end if;
    else
        select l.situacao = 'feito' into pronta from public.task_lists l where l.id = new.list_id;
    end if;
    if coalesce(pronta, false) then new.feita_em := coalesce(new.feita_em, now());
    else new.feita_em := null; end if;
    return new;
end;
$function$;

drop trigger if exists trigger_lead_tasks_feita on public.lead_tasks;
create trigger trigger_lead_tasks_feita before insert or update of done on public.lead_tasks
    for each row execute function public.marcar_tarefa_feita();
drop trigger if exists trigger_task_cards_feita on public.task_cards;
create trigger trigger_task_cards_feita before insert or update of list_id on public.task_cards
    for each row execute function public.marcar_tarefa_feita();

-- Sem policy de propósito: o navegador não lê nem grava, só o servidor.
alter table public.roteiro_passos enable row level security;
alter table public.roteiro_dispensas enable row level security;
revoke all on public.roteiro_passos, public.roteiro_dispensas from public, anon, authenticated;
grant all on public.roteiro_passos, public.roteiro_dispensas to service_role;

notify pgrst, 'reload schema';
