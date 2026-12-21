-- Substitui as Festas do Senhor / Outras datas de um ano inteiro (gerador automático), com um único registro no histórico
create or replace function public.replace_year_marks(p_year int, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
  v_old int;
begin
  if not public.is_admin() then
    raise exception 'Apenas admins' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Dados inválidos';
  end if;
  perform set_config('app.skip_audit', 'on', true);
  delete from public.calendar_marks where date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31);
  get diagnostics v_old = row_count;
  insert into public.calendar_marks (date, category, name_pt, name_he, note)
  select (r ->> 'date')::date, r ->> 'category', nullif(r ->> 'name_pt', ''), nullif(r ->> 'name_he', ''), nullif(r ->> 'note', '')
    from jsonb_array_elements(p_rows) r
   where extract(year from (r ->> 'date')::date) = p_year;
  get diagnostics v_n = row_count;
  perform set_config('app.skip_audit', 'off', true);
  perform public.log_action('gerou datas do ano', 'data do calendário', null,
    p_year || ' — ' || v_n || ' datas' || case when v_old > 0 then ' (substituiu ' || v_old || ')' else '' end);
  return v_n;
end $$;
revoke execute on function public.replace_year_marks(int, jsonb) from public, anon;
grant execute on function public.replace_year_marks(int, jsonb) to authenticated;

-- Usado pelo GitHub Actions para manter o projeto ativo no plano gratuito (evita a pausa por inatividade)
create or replace function public.ping() returns boolean
language sql stable security definer set search_path = public as $$ select exists (select 1 from public.settings) $$;
revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
