-- ===========================================================
-- Conversas: prévia da última mensagem, tempo de espera e "Aguardando"
-- ===========================================================
-- Só ACRESCENTA. O código que está no ar continua funcionando depois desta
-- migration, então a ordem é a de sempre: ela primeiro, deploy depois.
--
-- "Aguardando" = a última mensagem é do cliente e tem até 7 dias. Sem o corte
-- a lista perde o sentido: medido em 29/12/2026, seriam 143 conversas contando
-- qualquer data (quase todas encerradas com um "obrigada") contra 4 em 7 dias.
-- Grupo não entra: ninguém ali está esperando resposta individual.
-- O mesmo 7 está em `DIAS_AGUARDANDO` (src/lib/previa-conversa.ts).

-- 1) Lista: mesma assinatura e mesmas colunas de 20260814152907. Mudam só a
--    coluna interna `aguardando` e o valor novo aceito em `p_aba`.
create or replace function public.list_clientes_by_last_msg(
    p_canal text, p_search text, p_offset integer, p_limit integer, p_label_ids uuid[], p_aba text)
returns table(telefone text, nome text, email text, status text, status_atendimento text, ia_ativa boolean,
    last_seen_at timestamptz, created_at timestamptz, foto_url text, canal text, last_message_at timestamptz,
    unread_count bigint, total_count bigint, labels jsonb, favorito boolean, tem_email boolean,
    count_nao_lidas bigint, count_favoritos bigint, count_emails bigint)
language sql stable set search_path to 'public', 'pg_temp'
as $function$
    WITH msg_agg AS (
        SELECT m.telefone::text AS telefone, m.canal AS canal,
               MAX(m.created_at) AS last_message_at,
               MAX(m.created_at) FILTER (WHERE m.sender_type = 'cliente') AS last_cliente_at,
               COUNT(*) FILTER (WHERE m.sender_type = 'cliente') AS total_cliente_msgs
        FROM messages m
        WHERE (p_canal IS NULL OR m.canal = p_canal)
        GROUP BY m.telefone, m.canal
    ),
    lead_labels_agg AS (
        SELECT ll.lead_id,
               jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'color', l.color) ORDER BY l.name) AS labels,
               array_agg(ll.label_id) AS label_ids
        FROM lead_labels ll JOIN labels l ON l.id = ll.label_id
        GROUP BY ll.lead_id
    ),
    leads_com_email AS (
        SELECT es.lead_id FROM email_sends   es WHERE es.lead_id IS NOT NULL
        UNION
        SELECT er.lead_id FROM email_replies er WHERE er.lead_id IS NOT NULL
    ),
    base AS (
        SELECT
            c.telefone::text AS telefone, c.nome::text AS nome, c.email::text AS email,
            c.status::text AS status, c.status_atendimento::text AS status_atendimento,
            COALESCE(c.ia_ativa, true) AS ia_ativa, c.last_seen_at AS last_seen_at,
            c.created_at AS created_at, c.foto_url::text AS foto_url,
            COALESCE(c.canal, 'alegrando')::text AS canal,
            ma.last_message_at AS last_message_at,
            CASE
                WHEN c.last_seen_at IS NULL THEN COALESCE(ma.total_cliente_msgs, 0)
                ELSE (SELECT COUNT(*) FROM messages m2
                      WHERE m2.telefone::text = c.telefone::text
                        AND m2.canal = COALESCE(c.canal, 'alegrando')
                        AND m2.sender_type = 'cliente'
                        AND m2.created_at > c.last_seen_at)
            END::bigint AS unread_count,
            COALESCE(lla.labels, '[]'::jsonb) AS labels,
            COALESCE(lla.label_ids, ARRAY[]::uuid[]) AS label_ids_arr,
            COALESCE(c.favorito, false) AS favorito,
            (lce.lead_id IS NOT NULL) AS tem_email,
            COALESCE(ma.last_cliente_at = ma.last_message_at
                     AND ma.last_message_at > now() - interval '7 days'
                     AND c.telefone::text NOT LIKE '%-group', false) AS aguardando
        FROM "Clientes _WhatsApp" c
        LEFT JOIN msg_agg ma ON ma.telefone = c.telefone::text
                            AND ma.canal    = COALESCE(c.canal, 'alegrando')
        LEFT JOIN lead_labels_agg lla ON lla.lead_id = c.id
        LEFT JOIN leads_com_email lce ON lce.lead_id = c.id
        WHERE (p_canal IS NULL OR c.canal = p_canal)
          AND (p_search IS NULL
               OR c.nome::text     ILIKE '%' || p_search || '%'
               OR c.telefone::text ILIKE '%' || p_search || '%')
          AND (p_label_ids IS NULL
               OR array_length(p_label_ids, 1) IS NULL
               OR lla.label_ids && p_label_ids)
    ),
    counted AS (
        SELECT *,
            COUNT(*)                                      OVER ()::bigint AS total_count,
            COUNT(*) FILTER (WHERE base.unread_count > 0) OVER ()::bigint AS count_nao_lidas,
            COUNT(*) FILTER (WHERE base.favorito)         OVER ()::bigint AS count_favoritos,
            COUNT(*) FILTER (WHERE base.tem_email)        OVER ()::bigint AS count_emails
        FROM base
    )
    SELECT telefone, nome, email, status, status_atendimento,
           ia_ativa, last_seen_at, created_at, foto_url, canal,
           last_message_at, unread_count, total_count, labels,
           favorito, tem_email, count_nao_lidas, count_favoritos, count_emails
    FROM counted
    WHERE p_aba IS NULL
       OR p_aba = 'todas'
       OR (p_aba = 'nao_lidas'  AND counted.unread_count > 0)
       OR (p_aba = 'aguardando' AND counted.aguardando)
       OR (p_aba = 'favoritos'  AND counted.favorito)
       OR (p_aba = 'emails'     AND counted.tem_email)
    ORDER BY COALESCE(last_message_at, created_at) DESC NULLS LAST
    OFFSET p_offset LIMIT p_limit;
$function$;

-- 2) Quantas conversas estão aguardando. Separada porque a lista não pode
--    ganhar coluna sem DROP, e o DROP quebraria o código que está no ar.
create or replace function public.contar_aguardando(p_canal text, p_search text, p_label_ids uuid[])
returns bigint
language sql stable set search_path to 'public', 'pg_temp'
as $function$
    SELECT COUNT(*)
    FROM "Clientes _WhatsApp" c
    JOIN LATERAL (
        SELECT m.sender_type, m.created_at FROM messages m
        WHERE m.telefone = c.telefone AND m.canal = c.canal
        ORDER BY m.created_at DESC LIMIT 1
    ) u ON u.sender_type = 'cliente' AND u.created_at > now() - interval '7 days'
    WHERE c.canal = p_canal
      AND c.telefone NOT LIKE '%-group'
      AND (p_search IS NULL
           OR c.nome     ILIKE '%' || p_search || '%'
           OR c.telefone ILIKE '%' || p_search || '%')
      AND (p_label_ids IS NULL
           OR array_length(p_label_ids, 1) IS NULL
           OR EXISTS (SELECT 1 FROM lead_labels ll WHERE ll.lead_id = c.id AND ll.label_id = ANY (p_label_ids)));
$function$;

-- 3) O que o card mostra além da lista: última mensagem, desde quando o cliente
--    espera (a primeira dele depois da última nossa) e a etapa do funil.
create or replace function public.previas_das_conversas(p_canal text, p_telefones text[])
returns table(telefone text, texto text, tipo text, remetente text, remetente_nome text,
    esperando_desde timestamptz, etapa text)
language sql stable set search_path to 'public', 'pg_temp'
as $function$
    SELECT c.telefone::text, left(u.content, 300), u.media_type, u.sender_type, u.sender_name,
           CASE WHEN u.sender_type = 'cliente' THEN (
               SELECT MIN(m.created_at) FROM messages m
               WHERE m.telefone = c.telefone AND m.canal = c.canal
                 AND m.created_at > COALESCE((
                     SELECT MAX(e.created_at) FROM messages e
                     WHERE e.telefone = c.telefone AND e.canal = c.canal AND e.sender_type <> 'cliente'
                 ), '-infinity'::timestamptz)
           ) END,
           k.name
    FROM "Clientes _WhatsApp" c
    LEFT JOIN kanban_columns k ON k.id = c.kanban_column_id
    LEFT JOIN LATERAL (
        SELECT m.content, m.media_type, m.sender_type, m.sender_name FROM messages m
        WHERE m.telefone = c.telefone AND m.canal = c.canal
        ORDER BY m.created_at DESC LIMIT 1
    ) u ON true
    WHERE c.canal = p_canal AND c.telefone = ANY (p_telefones);
$function$;

-- As duas novas só são chamadas pelo servidor.
revoke execute on function public.contar_aguardando(text, text, uuid[]) from public, anon, authenticated;
revoke execute on function public.previas_das_conversas(text, text[]) from public, anon, authenticated;
grant execute on function public.contar_aguardando(text, text, uuid[]) to service_role;
grant execute on function public.previas_das_conversas(text, text[]) to service_role;

notify pgrst, 'reload schema';
