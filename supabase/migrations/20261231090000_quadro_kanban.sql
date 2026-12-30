-- ===========================================================
-- Kanban: fases, prazo da tarefa, quem atende e saída do funil
-- ===========================================================
-- Só ACRESCENTA. O código que está no ar continua funcionando depois desta
-- migration, então a ordem é a de sempre: ela primeiro, deploy depois.

-- 1) Etapa: em que fase do funil está e quantos dias sem novidade ela aguenta.
alter table public.kanban_columns
    add column if not exists fase text check (fase in ('vender', 'organizar', 'fechar', 'acompanhar')),
    add column if not exists dias_limite integer not null default 14 check (dias_limite between 1 and 365);

-- As etapas de hoje, pelo nome. Etapa sem fase herda a da vizinha da esquerda
-- (src/lib/quadro.ts), então nome novo ou trocado não quebra nada.
update public.kanban_columns set fase = f.fase
from (values
    ('LEADS', 'vender'), ('PROSPECÇÃO', 'vender'), ('NEGOCIAÇÃO', 'vender'),
    ('EXCURSÃO CONFIRMADA', 'organizar'), ('AGENDAR LOCAL', 'organizar'), ('AGENDAR TRANSPORTE', 'organizar'), ('AGENDAR MONITORIA', 'organizar'),
    ('ENVIAR CONTRATO', 'fechar'), ('CONFIRMAÇÃO DE ADESÃO', 'fechar'), ('PAGAMENTO', 'fechar'),
    ('PÓS VENDAS', 'acompanhar'), ('REAGENDAR DATA', 'acompanhar'), ('TERMO DE AGENDAMENTO', 'acompanhar')
) as f(nome, fase)
where kanban_columns.fase is null and upper(trim(kanban_columns.name)) = f.nome;

-- 2) Lead: desde quando está na etapa, quem atende e se saiu do funil.
--    `etapa_desde` fica nulo em quem já estava lá: ninguém sabe a data certa.
alter table public."Clientes _WhatsApp"
    add column if not exists etapa_desde timestamptz,
    add column if not exists atendente_id uuid references public.users(id) on delete set null,
    add column if not exists fora_do_funil_em timestamptz,
    add column if not exists fora_do_funil_motivo text;

-- 3) Tarefa do lead com prazo. Só o dia: é como a equipe combina.
alter table public.lead_tasks add column if not exists prazo date;

-- 4) A data da etapa é do banco, e não da tela: a etapa também muda pela ficha
--    da conversa, pelo n8n e por quem apagar uma coluna. Quem grava pode mandar
--    `etapa_desde` junto (é assim que o "Desfazer" devolve a data antiga).
create or replace function public.marcar_troca_de_etapa()
returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $function$
begin
    if tg_op = 'INSERT' then
        new.etapa_desde := coalesce(new.etapa_desde, now());
    elsif new.kanban_column_id is distinct from old.kanban_column_id then
        if new.etapa_desde is not distinct from old.etapa_desde then new.etapa_desde := now(); end if;
        -- Escolher uma etapa traz de volta quem tinha saído do funil.
        if new.kanban_column_id is not null then
            new.fora_do_funil_em := null;
            new.fora_do_funil_motivo := null;
        end if;
    end if;
    return new;
end;
$function$;

drop trigger if exists trigger_troca_de_etapa on public."Clientes _WhatsApp";
create trigger trigger_troca_de_etapa
    before insert or update of kanban_column_id on public."Clientes _WhatsApp"
    for each row execute function public.marcar_troca_de_etapa();

-- 5) O quadro numa ida só. Devolve um JSON, e não linhas, porque a API corta
--    qualquer resposta em 1000 linhas sem avisar.
create or replace function public.quadro_kanban(p_canal text, p_fora boolean default false)
returns jsonb
language sql stable set search_path to 'public', 'pg_temp'
as $function$
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', c.id, 'telefone', c.telefone, 'nome', c.nome, 'foto_url', c.foto_url, 'ia_ativa', COALESCE(c.ia_ativa, true),
        'created_at', c.created_at, 'kanban_column_id', c.kanban_column_id, 'etapa_desde', c.etapa_desde, 'atendente_id', c.atendente_id,
        'fora_em', c.fora_do_funil_em, 'fora_motivo', c.fora_do_funil_motivo,
        'ultima', CASE WHEN u.created_at IS NULL THEN NULL ELSE jsonb_build_object(
            'texto', left(u.content, 300), 'tipo', u.media_type, 'remetente', u.sender_type, 'remetente_nome', u.sender_name, 'em', u.created_at) END,
        'esperando_desde', CASE WHEN u.sender_type = 'cliente' THEN (
            SELECT MIN(m.created_at) FROM messages m
            WHERE m.telefone = c.telefone AND m.canal = c.canal
              AND m.created_at > COALESCE((
                  SELECT MAX(e.created_at) FROM messages e
                  WHERE e.telefone = c.telefone AND e.canal = c.canal AND e.sender_type <> 'cliente'
              ), '-infinity'::timestamptz)) END,
        'labels', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'color', l.color) ORDER BY l.name)
            FROM lead_labels ll JOIN labels l ON l.id = ll.label_id WHERE ll.lead_id = c.id), '[]'::jsonb),
        'contratos', COALESCE((SELECT jsonb_agg(jsonb_build_object('destino', k.destino, 'data_passeio', k.data_passeio, 'qtd_alunos', k.qtd_alunos, 'valor_total', k.valor_total)
            ORDER BY k.created_at DESC) FROM contratos k WHERE k.lead_id = c.id), '[]'::jsonb),
        'tarefas', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'text', t.text, 'done', t.done, 'prazo', t.prazo) ORDER BY t.created_at)
            FROM lead_tasks t WHERE t.telefone::text = c.telefone), '[]'::jsonb)
    )), '[]'::jsonb)
    FROM "Clientes _WhatsApp" c
    LEFT JOIN LATERAL (
        SELECT m.content, m.media_type, m.sender_type, m.sender_name, m.created_at FROM messages m
        WHERE m.telefone = c.telefone AND m.canal = c.canal
        ORDER BY m.created_at DESC LIMIT 1
    ) u ON true
    WHERE c.canal = p_canal
      -- Grupo não é venda: fica só em Conversas.
      AND c.telefone NOT LIKE '%-group'
      AND (c.fora_do_funil_em IS NOT NULL) = p_fora;
$function$;

revoke execute on function public.quadro_kanban(text, boolean) from public, anon, authenticated;
grant execute on function public.quadro_kanban(text, boolean) to service_role;
revoke execute on function public.marcar_troca_de_etapa() from public, anon, authenticated;

notify pgrst, 'reload schema';
