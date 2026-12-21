-- Agenda Kairós — funções auxiliares, regras de negócio (RPC), histórico e permissões (RLS)

-- ===========================================================================
-- Auxiliares de permissão
-- ===========================================================================
create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'ativo')
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'ativo' and role in ('admin', 'master'))
$$;

create or replace function public.is_master() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'ativo' and role = 'master')
$$;

create or replace function public.is_member_of(p_ministry uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profile_ministries where profile_id = auth.uid() and ministry_id = p_ministry)
$$;

create or replace function public.app_tz() returns text
language sql stable security definer set search_path = public as $$
  select timezone from public.settings where id = 1
$$;

create or replace function public.local_date(ts timestamptz) returns date
language sql stable set search_path = public as $$
  select (ts at time zone public.app_tz())::date
$$;

create or replace function public.event_label(p_title text, p_starts timestamptz, p_ministry uuid) returns text
language sql stable security definer set search_path = public as $$
  select p_title || ' · ' || to_char(p_starts at time zone public.app_tz(), 'DD/MM/YYYY HH24:MI')
         || coalesce(' · ' || (select name from public.ministries where id = p_ministry), '')
$$;

-- Grava uma linha no histórico (usado pelas funções e triggers)
create or replace function public.log_action(
  p_action text, p_entity text, p_entity_id text, p_summary text,
  p_details jsonb default null, p_reason text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('app.skip_audit', true), '') = 'on' then
    return;
  end if;
  insert into public.audit_log (actor_id, actor_name, action, entity, entity_id, summary, details, reason)
  values (
    auth.uid(),
    coalesce((select nullif(full_name, '') from public.profiles where id = auth.uid()),
             (select email from public.profiles where id = auth.uid()), 'Sistema'),
    p_action, p_entity, p_entity_id, p_summary, p_details, nullif(trim(p_reason), '')
  );
end $$;

-- ===========================================================================
-- Histórico automático por trigger
-- ===========================================================================
create or replace function public.audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_diff jsonb;
  v_action text;
  v_entity text;
  v_summary text;
  v_reason text;
  v_details jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(key, jsonb_build_object('de', v_old -> key, 'para', value))
      into v_diff
      from jsonb_each(v_new)
     where key not in ('updated_at') and (v_new -> key) is distinct from (v_old -> key);
    if v_diff is null then
      return null;
    end if;
    v_details := v_diff;
  else
    v_details := v_row;
  end if;

  case tg_table_name
  when 'events' then
    v_entity := 'evento';
    v_summary := public.event_label(v_row ->> 'title', (v_row ->> 'starts_at')::timestamptz, (v_row ->> 'ministry_id')::uuid);
    if tg_op = 'INSERT' then
      v_action := case when v_new ->> 'status' = 'aprovado' then 'criou' else 'solicitou' end;
      v_details := jsonb_build_object('status', v_new -> 'status', 'conflict_override', v_new -> 'conflict_override',
                                      'lead_override', v_new -> 'lead_override');
    elsif tg_op = 'UPDATE' and v_diff ? 'status' then
      v_action := case v_new ->> 'status'
        when 'aprovado' then 'aprovou' when 'recusado' then 'recusou'
        when 'cancelado' then 'cancelou' else 'reabriu' end;
      v_reason := case v_new ->> 'status'
        when 'recusado' then v_new ->> 'decision_reason'
        when 'cancelado' then v_new ->> 'cancel_reason' end;
    elsif tg_op = 'UPDATE' then
      v_action := 'editou';
    else
      v_action := 'excluiu';
    end if;

  when 'event_changes' then
    v_entity := 'alteração';
    select public.event_label(e.title, e.starts_at, e.ministry_id) into v_summary
      from public.events e where e.id = (v_row ->> 'event_id')::uuid;
    v_summary := coalesce(v_summary, '') || ' → ' ||
      to_char((v_row ->> 'starts_at')::timestamptz at time zone public.app_tz(), 'DD/MM/YYYY HH24:MI');
    if tg_op = 'INSERT' then
      v_action := 'pediu alteração';
    elsif tg_op = 'UPDATE' and v_diff ? 'status' then
      v_action := case v_new ->> 'status'
        when 'aprovado' then 'aprovou alteração' when 'recusado' then 'recusou alteração'
        else 'cancelou alteração' end;
      v_reason := v_new ->> 'decision_reason';
    else
      return null;
    end if;

  when 'event_supports' then
    if tg_op <> 'UPDATE' or not (v_diff ? 'status') then
      return null;
    end if;
    v_entity := 'apoio';
    select st.name || ' · ' || public.event_label(e.title, e.starts_at, e.ministry_id) into v_summary
      from public.support_types st, public.events e
     where st.id = (v_row ->> 'support_type_id')::uuid and e.id = (v_row ->> 'event_id')::uuid;
    v_action := case v_new ->> 'status'
      when 'confirmado' then 'confirmou apoio' when 'indisponivel' then 'marcou apoio indisponível'
      else 'reabriu apoio' end;
    v_reason := v_new ->> 'note';

  when 'profiles' then
    v_entity := 'usuário';
    v_summary := coalesce(nullif(v_row ->> 'full_name', ''), v_row ->> 'email');
    if tg_op = 'INSERT' then
      v_action := 'cadastrou-se';
      v_details := jsonb_build_object('email', v_new -> 'email', 'role', v_new -> 'role', 'status', v_new -> 'status');
    elsif tg_op = 'UPDATE' and v_diff ? 'status' then
      v_action := case
        when v_new ->> 'status' = 'ativo' and v_old ->> 'status' = 'pendente' then 'liberou cadastro'
        when v_new ->> 'status' = 'ativo' then 'reativou usuário'
        when v_new ->> 'status' = 'recusado' then 'recusou cadastro'
        when v_new ->> 'status' = 'inativo' then 'desativou usuário'
        else 'alterou status' end;
      v_reason := v_new ->> 'status_reason';
    elsif tg_op = 'UPDATE' and v_diff ? 'role' then
      v_action := 'alterou papel';
    elsif tg_op = 'UPDATE' and v_diff ? 'onboarded' then
      v_action := 'enviou cadastro';
    elsif tg_op = 'UPDATE' then
      if v_diff - 'decided_by' - 'decided_at' - 'ics_token' = '{}'::jsonb then
        return null;
      end if;
      v_action := 'editou usuário';
    else
      v_action := 'excluiu usuário';
    end if;
    v_details := v_details - 'ics_token';

  when 'event_people' then
    v_entity := 'escala';
    select p.name || ' (' || (v_row ->> 'role') || ') · ' || public.event_label(e.title, e.starts_at, e.ministry_id)
      into v_summary
      from public.people p, public.events e
     where p.id = (v_row ->> 'person_id')::uuid and e.id = (v_row ->> 'event_id')::uuid;
    v_action := case tg_op when 'INSERT' then 'escalou' when 'DELETE' then 'removeu da escala' else 'editou escala' end;

  else
    v_entity := case tg_table_name
      when 'people' then 'pregador/convidado'
      when 'calendar_marks' then 'data do calendário'
      when 'ministries' then 'ministério'
      when 'spaces' then 'espaço'
      when 'support_types' then 'tipo de apoio'
      when 'settings' then 'configurações'
      when 'service_rules' then 'regra de culto'
      else tg_table_name end;
    v_summary := case tg_table_name
      when 'calendar_marks' then concat_ws(' · ', coalesce(v_row ->> 'name_pt', v_row ->> 'name_he'),
                                           to_char((v_row ->> 'date')::date, 'DD/MM/YYYY'))
      when 'settings' then 'Configurações gerais'
      when 'service_rules' then v_row ->> 'title'
      else v_row ->> 'name' end;
    v_action := case tg_op when 'INSERT' then 'criou' when 'DELETE' then 'excluiu' else 'editou' end;
  end case;

  perform public.log_action(v_action, v_entity, v_row ->> 'id', v_summary, v_details, v_reason);
  return null;
end $$;

create trigger audit after insert or update or delete on public.events for each row execute function public.audit_trigger();
create trigger audit after insert or update on public.event_changes for each row execute function public.audit_trigger();
create trigger audit after update on public.event_supports for each row execute function public.audit_trigger();
create trigger audit after insert or update or delete on public.profiles for each row execute function public.audit_trigger();
create trigger audit after insert or update or delete on public.event_people for each row execute function public.audit_trigger();
create trigger audit after insert or update or delete on public.people for each row execute function public.audit_trigger();
create trigger audit after insert or update or delete on public.calendar_marks for each row execute function public.audit_trigger();
create trigger audit after insert or update or delete on public.ministries for each row execute function public.audit_trigger();
create trigger audit after insert or update or delete on public.spaces for each row execute function public.audit_trigger();
create trigger audit after insert or update or delete on public.support_types for each row execute function public.audit_trigger();
create trigger audit after update on public.settings for each row execute function public.audit_trigger();
create trigger audit after insert or update or delete on public.service_rules for each row execute function public.audit_trigger();

-- ===========================================================================
-- Cadastro
-- ===========================================================================
-- Cria o perfil quando alguém entra pela primeira vez. O primeiro usuário vira master.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_first boolean := not exists (select 1 from public.profiles where role = 'master');
begin
  insert into public.profiles (id, email, full_name, avatar_url, role, status, onboarded)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    new.raw_user_meta_data ->> 'avatar_url',
    case when v_first then 'master' else 'lider' end,
    case when v_first then 'ativo' else 'pendente' end,
    false
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Formulário do primeiro acesso
create or replace function public.complete_signup(
  p_full_name text, p_phone text, p_title text, p_ministry_ids uuid[]
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Faça login primeiro' using errcode = '42501';
  end if;
  if coalesce(trim(p_full_name), '') = '' then
    raise exception 'Informe seu nome';
  end if;
  if p_title not in ('Líder', 'Coordenador') then
    raise exception 'Título inválido';
  end if;
  update public.profiles
     set full_name = trim(p_full_name),
         phone = nullif(trim(p_phone), ''),
         title = p_title,
         requested_ministry_ids = coalesce(p_ministry_ids, '{}'),
         onboarded = true
   where id = auth.uid() and (status = 'pendente' or not onboarded);
end $$;

-- Usuário ativo atualiza o próprio nome e telefone
create or replace function public.update_my_profile(p_full_name text, p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_full_name), '') = '' then
    raise exception 'Informe seu nome';
  end if;
  update public.profiles set full_name = trim(p_full_name), phone = nullif(trim(p_phone), '')
   where id = auth.uid();
end $$;

-- Admin libera, recusa, desativa ou ajusta um usuário
create or replace function public.admin_update_profile(
  p_profile_id uuid, p_status text, p_role text, p_title text, p_ministry_ids uuid[], p_reason text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_target public.profiles;
  v_old_m text[];
  v_new_m text[];
begin
  if not public.is_admin() then
    raise exception 'Apenas admins podem gerenciar usuários' using errcode = '42501';
  end if;
  select * into v_target from public.profiles where id = p_profile_id for update;
  if not found then
    raise exception 'Usuário não encontrado';
  end if;
  if p_status not in ('pendente', 'ativo', 'recusado', 'inativo') or p_role not in ('master', 'admin', 'lider')
     or p_title not in ('Líder', 'Coordenador') then
    raise exception 'Dados inválidos';
  end if;
  if not public.is_master() then
    if p_role <> v_target.role then
      raise exception 'Apenas o master pode alterar papéis' using errcode = '42501';
    end if;
    if v_target.role in ('admin', 'master') and v_target.id <> auth.uid() then
      raise exception 'Apenas o master pode alterar outros admins' using errcode = '42501';
    end if;
  end if;
  if v_target.role = 'master' and (p_role <> 'master' or p_status <> 'ativo')
     and (select count(*) from public.profiles where role = 'master' and status = 'ativo') <= 1 then
    raise exception 'É preciso existir ao menos um master ativo';
  end if;
  if p_status = 'recusado' and coalesce(trim(p_reason), '') = '' then
    raise exception 'Informe o motivo da recusa';
  end if;

  update public.profiles
     set status = p_status, role = p_role, title = p_title,
         status_reason = case when p_status in ('recusado', 'inativo') then nullif(trim(p_reason), '') end,
         decided_by = case when p_status is distinct from v_target.status then auth.uid() else decided_by end,
         decided_at = case when p_status is distinct from v_target.status then now() else decided_at end
   where id = p_profile_id;

  select coalesce(array_agg(m.name order by m.name), '{}') into v_old_m
    from public.profile_ministries pm join public.ministries m on m.id = pm.ministry_id
   where pm.profile_id = p_profile_id;

  delete from public.profile_ministries where profile_id = p_profile_id;
  insert into public.profile_ministries (profile_id, ministry_id)
  select p_profile_id, m from unnest(coalesce(p_ministry_ids, '{}')) m
   where exists (select 1 from public.ministries where id = m);

  select coalesce(array_agg(m.name order by m.name), '{}') into v_new_m
    from public.profile_ministries pm join public.ministries m on m.id = pm.ministry_id
   where pm.profile_id = p_profile_id;

  if v_old_m is distinct from v_new_m then
    perform public.log_action('alterou ministérios', 'usuário', p_profile_id::text,
      coalesce(nullif(v_target.full_name, ''), v_target.email),
      jsonb_build_object('ministérios', jsonb_build_object('de', to_jsonb(v_old_m), 'para', to_jsonb(v_new_m))));
  end if;
end $$;

-- ===========================================================================
-- Conflitos de horário
-- ===========================================================================
-- Para cada ocorrência (p_starts[i], p_ends[i]) lista o que já ocupa algum dos espaços internos pedidos.
-- Considera eventos pendentes e aprovados, e pedidos de alteração pendentes.
create or replace function public.find_conflicts(
  p_space_ids uuid[], p_starts timestamptz[], p_ends timestamptz[],
  p_exclude_event uuid default null, p_exclude_change uuid default null
) returns table (
  idx int, kind text, event_id uuid, title text, ministry text,
  starts_at timestamptz, ends_at timestamptz, status text, space_names text[]
)
language sql stable security definer set search_path = public as $$
  with occ as (
    select i as idx, p_starts[i] as s, p_ends[i] as e from generate_subscripts(p_starts, 1) as i
  ),
  req as (
    select coalesce(array_agg(id), '{}') as ids from public.spaces
     where id = any(p_space_ids) and not is_external
  ),
  busy as (
    select 'evento'::text as kind, e.id as event_id, e.title, m.name as ministry,
           e.starts_at, e.ends_at, e.status, array_agg(es.space_id) as space_ids
      from public.events e
      join public.event_spaces es on es.event_id = e.id
      join public.ministries m on m.id = e.ministry_id
     where e.status in ('pendente', 'aprovado')
       and (p_exclude_event is null or e.id <> p_exclude_event)
     group by e.id, m.name
    union all
    select 'alteração', e.id, e.title, m.name, c.starts_at, c.ends_at, 'pendente', c.space_ids
      from public.event_changes c
      join public.events e on e.id = c.event_id
      join public.ministries m on m.id = e.ministry_id
     where c.status = 'pendente' and e.status in ('pendente', 'aprovado')
       and (p_exclude_event is null or c.event_id <> p_exclude_event)
       and (p_exclude_change is null or c.id <> p_exclude_change)
  )
  select o.idx, b.kind, b.event_id, b.title, b.ministry, b.starts_at, b.ends_at, b.status,
         (select array_agg(sp.name order by sp.sort) from public.spaces sp
           where sp.id = any(b.space_ids) and sp.id = any(req.ids))
    from occ o
    cross join req
    join busy b on tstzrange(o.s, o.e) && tstzrange(b.starts_at, b.ends_at)
               and b.space_ids && req.ids
   where public.is_active()
   order by o.idx, b.starts_at
$$;

-- Valida espaços pedidos; devolve se é evento externo
create or replace function public._validate_spaces(p_space_ids uuid[], p_location text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_count int;
  v_ext boolean;
  v_int boolean;
begin
  if coalesce(array_length(p_space_ids, 1), 0) = 0 then
    raise exception 'Escolha ao menos um espaço';
  end if;
  select count(*), bool_or(is_external), bool_or(not is_external)
    into v_count, v_ext, v_int
    from public.spaces where id = any(p_space_ids) and active;
  if v_count <> (select count(distinct x) from unnest(p_space_ids) x) then
    raise exception 'Espaço inválido';
  end if;
  if v_ext and v_int then
    raise exception 'Evento externo não pode usar espaços da igreja ao mesmo tempo';
  end if;
  if v_ext and coalesce(trim(p_location), '') = '' then
    raise exception 'Informe o local do evento externo';
  end if;
  return v_ext;
end $$;

create or replace function public._raise_conflicts(p_conflicts jsonb) returns void
language plpgsql as $$
begin
  raise exception 'Conflito de horário com outro evento'
    using detail = p_conflicts::text, hint = 'conflict';
end $$;

-- ===========================================================================
-- Criar eventos (solicitação do líder ou criação direta do admin)
-- ===========================================================================
create or replace function public.create_events(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := public.is_admin();
  v_ministry uuid := nullif(p ->> 'ministry_id', '')::uuid;
  v_spaces uuid[] := array(select distinct jsonb_array_elements_text(coalesce(p -> 'space_ids', '[]'))::uuid);
  v_supports uuid[] := array(select distinct jsonb_array_elements_text(coalesce(p -> 'support_type_ids', '[]'))::uuid);
  v_override boolean := coalesce((p ->> 'override')::boolean, false) and v_admin;
  v_starts timestamptz[];
  v_ends timestamptz[];
  v_n int;
  v_set public.settings;
  v_today date;
  v_external boolean;
  v_conflicts jsonb;
  v_lead_bad boolean[] := '{}';
  v_series uuid;
  v_id uuid;
  v_ids uuid[] := '{}';
  v_status text := case when v_admin then 'aprovado' else 'pendente' end;
  i int;
begin
  if not public.is_active() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if v_ministry is null or not exists (select 1 from public.ministries where id = v_ministry and active) then
    raise exception 'Ministério inválido';
  end if;
  if not v_admin and not public.is_member_of(v_ministry) then
    raise exception 'Você não é líder deste ministério' using errcode = '42501';
  end if;
  if coalesce(trim(p ->> 'title'), '') = '' then
    raise exception 'Informe o nome do evento';
  end if;

  select array_agg((o ->> 'starts_at')::timestamptz order by ord),
         array_agg((o ->> 'ends_at')::timestamptz order by ord)
    into v_starts, v_ends
    from jsonb_array_elements(coalesce(p -> 'occurrences', '[]')) with ordinality as t(o, ord);
  v_n := coalesce(array_length(v_starts, 1), 0);
  if v_n = 0 then
    raise exception 'Escolha ao menos uma data';
  end if;
  if v_n > 400 then
    raise exception 'Quantidade de datas acima do limite (400)';
  end if;

  v_external := public._validate_spaces(v_spaces, p ->> 'location_text');

  select * into v_set from public.settings where id = 1;
  v_today := (now() at time zone v_set.timezone)::date;
  for i in 1 .. v_n loop
    if v_ends[i] <= v_starts[i] then
      raise exception 'O término precisa ser depois do início';
    end if;
    if v_ends[i] - v_starts[i] > interval '7 days' then
      raise exception 'Um evento pode durar no máximo 7 dias';
    end if;
    v_lead_bad := v_lead_bad || (public.local_date(v_starts[i]) < v_today + v_set.min_lead_days);
    if not v_admin then
      if v_lead_bad[i] then
        raise exception 'As solicitações precisam de no mínimo % dias de antecedência', v_set.min_lead_days;
      end if;
      if public.local_date(v_starts[i]) > (v_today + make_interval(months => v_set.max_horizon_months))::date then
        raise exception 'Só é possível solicitar até % meses à frente', v_set.max_horizon_months;
      end if;
    end if;
  end loop;

  perform pg_advisory_xact_lock(hashtext('kairos_booking'));
  select jsonb_agg(to_jsonb(c)) into v_conflicts
    from public.find_conflicts(v_spaces, v_starts, v_ends) c;
  if v_conflicts is not null and not v_override then
    perform public._raise_conflicts(v_conflicts);
  end if;

  if v_n > 1 or (p ? 'recurrence' and jsonb_typeof(p -> 'recurrence') = 'object') then
    insert into public.event_series (ministry_id, title, recurrence, rrule, summary, created_by)
    values (v_ministry, trim(p ->> 'title'), p -> 'recurrence', p ->> 'rrule', p ->> 'summary', v_uid)
    returning id into v_series;
  end if;

  for i in 1 .. v_n loop
    insert into public.events (
      series_id, ministry_id, title, description, category, starts_at, ends_at, time_tbd,
      location_text, expected_attendance, responsible, status, conflict_override, lead_override,
      decided_by, decided_at, created_by, is_fixed
    ) values (
      v_series, v_ministry, trim(p ->> 'title'), nullif(trim(p ->> 'description'), ''),
      case when v_admin and p ->> 'category' in ('culto', 'ceia', 'conferencia', 'evento') then p ->> 'category' else 'evento' end,
      v_starts[i], v_ends[i], v_admin and coalesce((p ->> 'time_tbd')::boolean, false),
      case when v_external then trim(p ->> 'location_text') end,
      nullif(p ->> 'expected_attendance', '')::int, nullif(trim(p ->> 'responsible'), ''),
      v_status,
      v_conflicts is not null and exists (select 1 from jsonb_array_elements(v_conflicts) c where (c ->> 'idx')::int = i),
      v_admin and v_lead_bad[i],
      case when v_admin then v_uid end, case when v_admin then now() end, v_uid,
      -- cultos e conferência criados por admin entram na agenda fixa (o gerador anual pula esses dias)
      v_admin and coalesce(p ->> 'category', '') in ('culto', 'ceia', 'conferencia')
    ) returning id into v_id;

    insert into public.event_spaces (event_id, space_id) select v_id, s from unnest(v_spaces) s;
    insert into public.event_supports (event_id, support_type_id)
    select v_id, s from unnest(v_supports) s where exists (select 1 from public.support_types where id = s and active);
    v_ids := v_ids || v_id;
  end loop;

  return jsonb_build_object('series_id', v_series, 'event_ids', to_jsonb(v_ids), 'status', v_status);
end $$;

-- ===========================================================================
-- Aprovar / recusar solicitações
-- ===========================================================================
create or replace function public.decide_events(p_event_ids uuid[], p_approve boolean, p_reason text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
begin
  if not public.is_admin() then
    raise exception 'Apenas admins podem aprovar ou recusar' using errcode = '42501';
  end if;
  if not p_approve and coalesce(trim(p_reason), '') = '' then
    raise exception 'Informe o motivo da recusa';
  end if;
  update public.events
     set status = case when p_approve then 'aprovado' else 'recusado' end,
         decided_by = auth.uid(), decided_at = now(),
         decision_reason = nullif(trim(p_reason), ''), updated_at = now()
   where id = any(p_event_ids) and status = 'pendente';
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ===========================================================================
-- Cancelar eventos (líder do ministério ou admin)
-- ===========================================================================
create or replace function public.cancel_events(p_event_ids uuid[], p_reason text default null) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
  v_admin boolean := public.is_admin();
begin
  if not public.is_active() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.events
     where id = any(p_event_ids) and status in ('pendente', 'aprovado')
       and not (v_admin or (public.is_member_of(ministry_id) and not is_fixed))
  ) then
    raise exception 'Você não pode cancelar um ou mais destes eventos' using errcode = '42501';
  end if;
  update public.event_changes set status = 'cancelado', decided_by = auth.uid(), decided_at = now()
   where event_id = any(p_event_ids) and status = 'pendente';
  update public.events
     set status = 'cancelado', cancelled_by = auth.uid(), cancelled_at = now(),
         cancel_reason = nullif(trim(p_reason), ''), updated_at = now()
   where id = any(p_event_ids) and status in ('pendente', 'aprovado');
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ===========================================================================
-- Editar evento
--   p_scope = 'one' (só este) | 'following' (este e os seguintes da série)
--   Em 'following', a data de cada ocorrência é mantida; muda só horário/duração.
--   Líder alterando data/horário/espaço de evento APROVADO gera pedido de alteração.
-- ===========================================================================
create or replace function public.update_event(p_event_id uuid, p jsonb, p_scope text default 'one') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean := public.is_admin();
  v_override boolean := coalesce((p ->> 'override')::boolean, false) and v_admin;
  v_set public.settings;
  v_today date;
  v_base public.events;
  v_ev public.events;
  v_target uuid;
  v_targets uuid[];
  v_spaces uuid[];
  v_supports uuid[];
  v_cur_spaces uuid[];
  v_use_spaces uuid[];
  v_external boolean;
  v_location text;
  v_new_start timestamptz;
  v_new_end timestamptz;
  v_slot_changed boolean;
  v_conf jsonb;
  v_old_sup text[];
  v_new_sup text[];
  v_old_sp text[];
  v_new_sp text[];
  v_applied int := 0;
  v_pending int := 0;
begin
  select * into v_base from public.events where id = p_event_id;
  if not found then
    raise exception 'Evento não encontrado';
  end if;
  if not public.is_active() or not (v_admin or (public.is_member_of(v_base.ministry_id) and not v_base.is_fixed)) then
    raise exception 'Você não pode editar este evento' using errcode = '42501';
  end if;
  if v_base.status not in ('pendente', 'aprovado') then
    raise exception 'Este evento não pode mais ser editado';
  end if;
  if p ? 'title' and coalesce(trim(p ->> 'title'), '') = '' then
    raise exception 'Informe o nome do evento';
  end if;

  select * into v_set from public.settings where id = 1;
  v_today := (now() at time zone v_set.timezone)::date;

  if p_scope = 'following' and v_base.series_id is not null then
    select array_agg(id order by starts_at) into v_targets
      from public.events
     where series_id = v_base.series_id and starts_at >= v_base.starts_at and status in ('pendente', 'aprovado');
  else
    v_targets := array[p_event_id];
  end if;

  if p ? 'space_ids' then
    v_spaces := array(select distinct jsonb_array_elements_text(p -> 'space_ids')::uuid order by 1);
  end if;
  if p ? 'support_type_ids' then
    v_supports := array(select distinct jsonb_array_elements_text(p -> 'support_type_ids')::uuid);
  end if;

  perform pg_advisory_xact_lock(hashtext('kairos_booking'));

  foreach v_target in array v_targets loop
    select * into v_ev from public.events where id = v_target for update;

    -- Novo horário
    if p ? 'starts_at' then
      if p_scope = 'following' and v_base.series_id is not null then
        v_new_start := (public.local_date(v_ev.starts_at)
                        + ((p ->> 'starts_at')::timestamptz at time zone v_set.timezone)::time)
                       at time zone v_set.timezone;
        v_new_end := v_new_start + ((p ->> 'ends_at')::timestamptz - (p ->> 'starts_at')::timestamptz);
      else
        v_new_start := (p ->> 'starts_at')::timestamptz;
        v_new_end := (p ->> 'ends_at')::timestamptz;
      end if;
    else
      v_new_start := v_ev.starts_at;
      v_new_end := v_ev.ends_at;
    end if;
    if v_new_end <= v_new_start then
      raise exception 'O término precisa ser depois do início';
    end if;
    if v_new_end - v_new_start > interval '7 days' then
      raise exception 'Um evento pode durar no máximo 7 dias';
    end if;

    v_cur_spaces := array(select space_id from public.event_spaces where event_id = v_ev.id order by 1);
    v_use_spaces := coalesce(v_spaces, v_cur_spaces);
    v_location := case when p ? 'location_text' then nullif(trim(p ->> 'location_text'), '') else v_ev.location_text end;
    v_external := public._validate_spaces(v_use_spaces, v_location);
    if not v_external then
      v_location := null;
    end if;

    v_slot_changed := v_new_start <> v_ev.starts_at or v_new_end <> v_ev.ends_at
                      or v_use_spaces <> v_cur_spaces
                      or v_location is distinct from v_ev.location_text;

    -- Campos que não exigem nova aprovação
    update public.events
       set title = case when p ? 'title' then trim(p ->> 'title') else title end,
           description = case when p ? 'description' then nullif(trim(p ->> 'description'), '') else description end,
           expected_attendance = case when p ? 'expected_attendance' then nullif(p ->> 'expected_attendance', '')::int else expected_attendance end,
           responsible = case when p ? 'responsible' then nullif(trim(p ->> 'responsible'), '') else responsible end,
           ministry_id = case when v_admin and p ? 'ministry_id' then (p ->> 'ministry_id')::uuid else ministry_id end,
           category = case when v_admin and p ->> 'category' in ('culto', 'ceia', 'conferencia', 'evento') then p ->> 'category' else category end,
           time_tbd = case when v_admin and p ? 'time_tbd' then (p ->> 'time_tbd')::boolean else time_tbd end,
           updated_at = now()
     where id = v_ev.id;

    -- Apoios
    if v_supports is not null then
      select coalesce(array_agg(st.name order by st.name), '{}') into v_old_sup
        from public.event_supports es join public.support_types st on st.id = es.support_type_id
       where es.event_id = v_ev.id;
      delete from public.event_supports where event_id = v_ev.id and not (support_type_id = any(v_supports));
      insert into public.event_supports (event_id, support_type_id)
      select v_ev.id, s from unnest(v_supports) s
       where exists (select 1 from public.support_types where id = s and active)
      on conflict (event_id, support_type_id) do nothing;
      select coalesce(array_agg(st.name order by st.name), '{}') into v_new_sup
        from public.event_supports es join public.support_types st on st.id = es.support_type_id
       where es.event_id = v_ev.id;
      if v_old_sup is distinct from v_new_sup then
        perform public.log_action('alterou apoios', 'evento', v_ev.id::text,
          public.event_label(v_ev.title, v_ev.starts_at, v_ev.ministry_id),
          jsonb_build_object('apoios', jsonb_build_object('de', to_jsonb(v_old_sup), 'para', to_jsonb(v_new_sup))));
      end if;
    end if;

    -- Data / horário / espaço
    if v_slot_changed then
      if not v_admin then
        if public.local_date(v_new_start) < v_today + v_set.min_lead_days then
          raise exception 'As solicitações precisam de no mínimo % dias de antecedência', v_set.min_lead_days;
        end if;
        if public.local_date(v_new_start) > (v_today + make_interval(months => v_set.max_horizon_months))::date then
          raise exception 'Só é possível solicitar até % meses à frente', v_set.max_horizon_months;
        end if;
      end if;
      select jsonb_agg(to_jsonb(c)) into v_conf
        from public.find_conflicts(v_use_spaces, array[v_new_start], array[v_new_end], v_ev.id) c;
      if v_conf is not null and not v_override then
        perform public._raise_conflicts(v_conf);
      end if;

      if v_admin or v_ev.status = 'pendente' then
        update public.event_changes set status = 'cancelado', decided_by = auth.uid(), decided_at = now()
         where event_id = v_ev.id and status = 'pendente';
        update public.events
           set starts_at = v_new_start, ends_at = v_new_end, location_text = v_location,
               conflict_override = conflict_override or v_conf is not null, updated_at = now()
         where id = v_ev.id;
        if v_use_spaces <> v_cur_spaces then
          select coalesce(array_agg(name order by sort), '{}') into v_old_sp from public.spaces where id = any(v_cur_spaces);
          select coalesce(array_agg(name order by sort), '{}') into v_new_sp from public.spaces where id = any(v_use_spaces);
          delete from public.event_spaces where event_id = v_ev.id;
          insert into public.event_spaces (event_id, space_id) select v_ev.id, s from unnest(v_use_spaces) s;
          perform public.log_action('alterou espaços', 'evento', v_ev.id::text,
            public.event_label(v_ev.title, v_new_start, v_ev.ministry_id),
            jsonb_build_object('espaços', jsonb_build_object('de', to_jsonb(v_old_sp), 'para', to_jsonb(v_new_sp))));
        end if;
        v_applied := v_applied + 1;
      else
        update public.event_changes set status = 'cancelado', decided_by = auth.uid(), decided_at = now()
         where event_id = v_ev.id and status = 'pendente';
        insert into public.event_changes (event_id, starts_at, ends_at, space_ids, location_text, requested_by)
        values (v_ev.id, v_new_start, v_new_end, v_use_spaces, v_location, auth.uid());
        v_pending := v_pending + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('applied', v_applied, 'pending_changes', v_pending, 'targets', coalesce(array_length(v_targets, 1), 0));
end $$;

-- ===========================================================================
-- Aprovar / recusar pedido de alteração
-- ===========================================================================
create or replace function public.decide_change(p_change_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_c public.event_changes;
  v_conf jsonb;
begin
  if not public.is_admin() then
    raise exception 'Apenas admins podem aprovar ou recusar' using errcode = '42501';
  end if;
  select * into v_c from public.event_changes where id = p_change_id for update;
  if not found or v_c.status <> 'pendente' then
    raise exception 'Pedido de alteração não está mais pendente';
  end if;
  if not p_approve then
    if coalesce(trim(p_reason), '') = '' then
      raise exception 'Informe o motivo da recusa';
    end if;
    update public.event_changes set status = 'recusado', decided_by = auth.uid(), decided_at = now(),
           decision_reason = trim(p_reason)
     where id = p_change_id;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext('kairos_booking'));
  select jsonb_agg(to_jsonb(c)) into v_conf
    from public.find_conflicts(v_c.space_ids, array[v_c.starts_at], array[v_c.ends_at], v_c.event_id, v_c.id) c;

  update public.event_changes set status = 'aprovado', decided_by = auth.uid(), decided_at = now(),
         decision_reason = nullif(trim(p_reason), '')
   where id = p_change_id;
  update public.events
     set starts_at = v_c.starts_at, ends_at = v_c.ends_at, location_text = v_c.location_text,
         conflict_override = conflict_override or v_conf is not null, updated_at = now()
   where id = v_c.event_id;
  delete from public.event_spaces where event_id = v_c.event_id;
  insert into public.event_spaces (event_id, space_id) select v_c.event_id, s from unnest(v_c.space_ids) s;
end $$;

-- ===========================================================================
-- Ministério de apoio responde (confirmado / indisponível / aguardando)
-- ===========================================================================
create or replace function public.respond_support(p_support_id uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ministry uuid;
  v_event_status text;
begin
  select st.ministry_id, e.status into v_ministry, v_event_status
    from public.event_supports es
    join public.support_types st on st.id = es.support_type_id
    join public.events e on e.id = es.event_id
   where es.id = p_support_id;
  if not found then
    raise exception 'Pedido de apoio não encontrado';
  end if;
  if not public.is_active() or not (public.is_admin() or public.is_member_of(v_ministry)) then
    raise exception 'Apenas o ministério responsável pode responder' using errcode = '42501';
  end if;
  if v_event_status <> 'aprovado' then
    raise exception 'O evento ainda não foi aprovado';
  end if;
  if p_status not in ('aguardando', 'confirmado', 'indisponivel') then
    raise exception 'Status inválido';
  end if;
  if p_status = 'indisponivel' and coalesce(trim(p_note), '') = '' then
    raise exception 'Informe o motivo';
  end if;
  update public.event_supports
     set status = p_status, note = nullif(trim(p_note), ''),
         responded_by = case when p_status = 'aguardando' then null else auth.uid() end,
         responded_at = case when p_status = 'aguardando' then null else now() end
   where id = p_support_id;
end $$;

-- ===========================================================================
-- Gerar cultos fixos de um ano a partir de service_rules
-- (pula datas que já têm evento fixo, ex.: dias de Conferência)
-- ===========================================================================
create or replace function public._generate_fixed_year(p_year int, p_actor uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_tz text := public.app_tz();
  v_general uuid := (select id from public.ministries where is_general limit 1);
  v_rule public.service_rules;
  v_series uuid;
  v_day date;
  v_ceia boolean;
  v_id uuid;
  v_n int := 0;
begin
  if v_general is null then
    raise exception 'Cadastre o ministério geral (Igreja) antes';
  end if;
  for v_rule in select * from public.service_rules where active order by sort loop
    v_series := null;
    for v_day in
      select d::date from generate_series(make_date(p_year, 1, 1), make_date(p_year, 12, 31), interval '1 day') d
       where extract(dow from d) = v_rule.weekday
    loop
      continue when exists (
        select 1 from public.events e where e.is_fixed and public.local_date(e.starts_at) = v_day
      );
      if v_series is null then
        insert into public.event_series (ministry_id, title, summary, created_by)
        values (v_general, v_rule.title || ' ' || p_year, 'Culto fixo', p_actor)
        returning id into v_series;
      end if;
      v_ceia := v_rule.ceia_first_week and extract(day from v_day) <= 7;
      insert into public.events (series_id, ministry_id, title, category, starts_at, ends_at, status, is_fixed,
                                 decided_by, decided_at, created_by)
      values (v_series, v_general,
              v_rule.title || case when v_ceia then ' + Ceia do Senhor' else '' end,
              case when v_ceia then 'ceia' else 'culto' end,
              (v_day + v_rule.start_time) at time zone v_tz,
              (v_day + v_rule.end_time) at time zone v_tz,
              'aprovado', true, p_actor, now(), p_actor)
      returning id into v_id;
      insert into public.event_spaces (event_id, space_id)
      select v_id, s from unnest(v_rule.space_ids) s where exists (select 1 from public.spaces where id = s);
      v_n := v_n + 1;
    end loop;
  end loop;
  return v_n;
end $$;

create or replace function public.generate_fixed_year(p_year int) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
begin
  if not public.is_admin() then
    raise exception 'Apenas admins' using errcode = '42501';
  end if;
  perform set_config('app.skip_audit', 'on', true);
  v_n := public._generate_fixed_year(p_year, auth.uid());
  perform set_config('app.skip_audit', 'off', true);
  perform public.log_action('gerou cultos do ano', 'evento', null, p_year::text || ' — ' || v_n || ' cultos');
  return v_n;
end $$;

-- ===========================================================================
-- Permissões das funções
-- ===========================================================================
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.is_active(), public.is_admin(), public.is_master(), public.is_member_of(uuid),
  public.app_tz(), public.local_date(timestamptz), public.event_label(text, timestamptz, uuid),
  public.complete_signup(text, text, text, uuid[]), public.update_my_profile(text, text),
  public.admin_update_profile(uuid, text, text, text, uuid[], text),
  public.find_conflicts(uuid[], timestamptz[], timestamptz[], uuid, uuid),
  public.create_events(jsonb), public.decide_events(uuid[], boolean, text),
  public.cancel_events(uuid[], text), public.update_event(uuid, jsonb, text),
  public.decide_change(uuid, boolean, text), public.respond_support(uuid, text, text),
  public.generate_fixed_year(int)
to authenticated;
revoke execute on function public._generate_fixed_year(int, uuid), public.log_action(text, text, text, text, jsonb, text),
  public._validate_spaces(uuid[], text), public._raise_conflicts(jsonb)
from authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

-- ===========================================================================
-- RLS
-- ===========================================================================
alter table public.settings enable row level security;
alter table public.profiles enable row level security;
alter table public.ministries enable row level security;
alter table public.profile_ministries enable row level security;
alter table public.spaces enable row level security;
alter table public.support_types enable row level security;
alter table public.event_series enable row level security;
alter table public.events enable row level security;
alter table public.event_spaces enable row level security;
alter table public.event_supports enable row level security;
alter table public.event_changes enable row level security;
alter table public.service_rules enable row level security;
alter table public.calendar_marks enable row level security;
alter table public.people enable row level security;
alter table public.event_people enable row level security;
alter table public.audit_log enable row level security;

-- Configurações
create policy settings_read on public.settings for select to authenticated using (true);
create policy settings_update on public.settings for update to authenticated
  using (public.is_master()) with check (public.is_master());

-- Perfis: cada um vê o seu; ativos veem os ativos; admins veem todos. Escrita só por RPC.
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin() or (public.is_active() and status = 'ativo'));

-- Ministérios / espaços / apoios: leitura para todo logado (o formulário de cadastro usa); escrita admins
create policy ministries_read on public.ministries for select to authenticated using (true);
create policy ministries_insert on public.ministries for insert to authenticated with check (public.is_admin());
create policy ministries_update on public.ministries for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy spaces_read on public.spaces for select to authenticated using (true);
create policy spaces_insert on public.spaces for insert to authenticated with check (public.is_admin());
create policy spaces_update on public.spaces for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy support_types_read on public.support_types for select to authenticated using (true);
create policy support_types_insert on public.support_types for insert to authenticated with check (public.is_admin());
create policy support_types_update on public.support_types for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy profile_ministries_read on public.profile_ministries for select to authenticated
  using (profile_id = auth.uid() or public.is_active());

-- Eventos: ativos veem pendentes e aprovados; recusados/cancelados só o próprio ministério e admins
create policy event_series_read on public.event_series for select to authenticated using (public.is_active());
create policy events_read on public.events for select to authenticated
  using (public.is_active() and (status in ('pendente', 'aprovado') or public.is_admin() or public.is_member_of(ministry_id)));
create policy event_spaces_read on public.event_spaces for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id));
create policy event_supports_read on public.event_supports for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id));
create policy event_changes_read on public.event_changes for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id));

create policy service_rules_read on public.service_rules for select to authenticated using (public.is_active());
create policy service_rules_insert on public.service_rules for insert to authenticated with check (public.is_admin());
create policy service_rules_update on public.service_rules for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Datas informativas
create policy calendar_marks_read on public.calendar_marks for select to authenticated using (public.is_active());
create policy calendar_marks_insert on public.calendar_marks for insert to authenticated with check (public.is_admin());
create policy calendar_marks_update on public.calendar_marks for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy calendar_marks_delete on public.calendar_marks for delete to authenticated using (public.is_admin());

-- Pregadores e escala
create policy people_read on public.people for select to authenticated using (public.is_active());
create policy people_insert on public.people for insert to authenticated with check (public.is_admin());
create policy people_update on public.people for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy event_people_read on public.event_people for select to authenticated
  using (public.is_active() and exists (select 1 from public.events e where e.id = event_id));
create policy event_people_insert on public.event_people for insert to authenticated with check (public.is_admin());
create policy event_people_update on public.event_people for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy event_people_delete on public.event_people for delete to authenticated using (public.is_admin());

-- Histórico
create policy audit_log_read on public.audit_log for select to authenticated using (public.is_admin());

-- Ninguém (fora o dono do banco) altera tabelas sensíveis diretamente
revoke insert, update, delete on public.profiles, public.profile_ministries, public.events, public.event_spaces,
  public.event_supports, public.event_changes, public.event_series, public.audit_log from anon, authenticated;
revoke all on all tables in schema public from anon;
