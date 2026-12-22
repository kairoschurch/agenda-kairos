-- Função Pastor(a): para pastores que não lideram ministério e precisam consultar a agenda.
-- Como na secretária, o ministério é opcional e as permissões vêm do papel (líder ou admin).
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%title%'
  loop
    execute format('alter table public.profiles drop constraint %I', c);
  end loop;
end $$;
alter table public.profiles add constraint profiles_title_check check (title in ('Líder', 'Coordenador', 'Secretária', 'Pastor(a)'));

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
  if p_title not in ('Líder', 'Coordenador', 'Secretária', 'Pastor(a)') then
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
     or p_title not in ('Líder', 'Coordenador', 'Secretária', 'Pastor(a)') then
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
