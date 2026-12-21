-- Desfazer uma aprovação ou recusa feita há pouco (até 30 min): o pedido volta para "pendente".
-- Recusados só voltam se o horário continuar livre.
create or replace function public.reopen_events(p_event_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
  v_conf jsonb;
  r record;
begin
  if not public.is_admin() then
    raise exception 'Apenas admins podem desfazer uma decisão' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('kairos_booking'));
  for r in
    select e.id, e.starts_at, e.ends_at, array_agg(es.space_id) as space_ids
      from public.events e join public.event_spaces es on es.event_id = e.id
     where e.id = any(p_event_ids) and e.status = 'recusado'
     group by e.id
  loop
    select jsonb_agg(to_jsonb(c)) into v_conf
      from public.find_conflicts(r.space_ids, array[r.starts_at], array[r.ends_at], r.id) c;
    if v_conf is not null then
      perform public._raise_conflicts(v_conf);
    end if;
  end loop;
  update public.events
     set status = 'pendente', decided_by = null, decided_at = null, decision_reason = null, updated_at = now()
   where id = any(p_event_ids) and status in ('aprovado', 'recusado') and not is_fixed
     and decided_at > now() - interval '30 minutes';
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.reopen_events(uuid[]) from public, anon;
grant execute on function public.reopen_events(uuid[]) to authenticated;
