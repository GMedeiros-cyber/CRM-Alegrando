-- Números do Dashboard que só o banco consegue contar sem trazer milhares de
-- mensagens: contatos novos, tempo da primeira resposta e horário das escolas.
-- Só cria uma função de leitura. Nenhuma tabela muda.

/**
 * Volta os períodos de 3, 6 e 12 meses de uma vez: trocar de período na tela não
 * busca de novo. Mês é o do calendário de São Paulo, e o atual entra incompleto.
 *
 * contatos: contatos criados por mês, nos últimos 12.
 * antes:    contatos no mesmo intervalo, N meses atrás ("1º de outubro até agora"
 *           contra "1º de julho até a mesma altura"). null se o CRM ainda não existia.
 * resposta: conversa que o cliente começou no horário de atendimento (segunda a
 *           sexta, 9h às 18h) e quanto esperou. Mensagem de domingo não conta
 *           contra a equipe; a que chegou há menos de 1 hora ainda está no prazo.
 * mapa:     mensagens de clientes por [dia da semana, hora, quantas]; 1 = segunda.
 */
create or replace function public.dashboard_numeros(p_canal text default 'alegrando')
returns jsonb
language sql stable set search_path = public
as $$
with periodos as (
    select n as meses, (date_trunc('month', now() at time zone 'America/Sao_Paulo') - make_interval(months => n - 1)) at time zone 'America/Sao_Paulo' as desde
    from unnest(array[3, 6, 12]) n
),
leads as (select created_at from "Clientes _WhatsApp" where canal = p_canal and created_at is not null),
por_mes as (
    select to_char(created_at at time zone 'America/Sao_Paulo', 'YYYY-MM') as mes, count(*) as n
    from leads where created_at >= (select min(desde) from periodos) group by 1
),
antes as (
    select p.meses, case when (select min(created_at) from leads) <= p.desde - make_interval(months => p.meses)
        then (select count(*) from leads l where l.created_at >= p.desde - make_interval(months => p.meses) and l.created_at < now() - make_interval(months => p.meses)) end as n
    from periodos p
),
conversa as (
    select m.created_at as em, m.sender_type = 'cliente' as do_cliente, m.created_at at time zone 'America/Sao_Paulo' as aqui,
        lag(m.sender_type) over linha as antes_quem, lag(m.created_at) over linha as antes_em,
        -- Do fim para o começo, a menor data já vista é a próxima resposta da equipe ou da Jade.
        min(m.created_at) filter (where m.sender_type <> 'cliente') over (partition by m.telefone order by m.created_at desc rows between unbounded preceding and 1 preceding) as respondida
    from messages m
    where m.canal = p_canal and m.telefone not like '%-group' and m.created_at >= (select min(desde) from periodos)
    window linha as (partition by m.telefone order by m.created_at)
),
comecos as (
    select em, respondida - em as espera
    from conversa
    where do_cliente and antes_quem is distinct from 'cliente' and (antes_em is null or em - antes_em > interval '4 hours')
      and em < now() - interval '1 hour' and extract(isodow from aqui) < 6 and extract(hour from aqui) between 9 and 17
),
resposta as (
    select p.meses, count(c.em) as n, count(*) filter (where c.espera <= interval '1 hour') as ate1h, count(c.em) filter (where c.espera is null) as sem,
        round((percentile_cont(0.5) within group (order by extract(epoch from c.espera) / 60))::numeric) as mediana
    from periodos p left join comecos c on c.em >= p.desde group by p.meses
),
celulas as (
    select p.meses, extract(isodow from c.aqui)::int as dia, extract(hour from c.aqui)::int as hora, count(*) as n
    from periodos p join conversa c on c.do_cliente and c.em >= p.desde and extract(isodow from c.aqui) < 7 and extract(hour from c.aqui) between 7 and 19
    group by 1, 2, 3
)
select jsonb_build_object(
    'contatos', (select coalesce(jsonb_agg(jsonb_build_object('mes', mes, 'n', n) order by mes), '[]'::jsonb) from por_mes),
    'antes', (select jsonb_object_agg(meses, n) from antes),
    'resposta', (select jsonb_object_agg(meses, jsonb_build_object('n', n, 'ate1h', ate1h, 'sem', sem, 'mediana', mediana)) from resposta),
    'mapa', (select jsonb_object_agg(p.meses, coalesce((select jsonb_agg(jsonb_build_array(c.dia, c.hora, c.n) order by c.dia, c.hora) from celulas c where c.meses = p.meses), '[]'::jsonb)) from periodos p)
);
$$;

-- Só o servidor chama.
revoke all on function public.dashboard_numeros(text) from public, anon, authenticated;
grant execute on function public.dashboard_numeros(text) to service_role;

notify pgrst, 'reload schema';
