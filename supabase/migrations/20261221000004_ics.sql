-- Gera um novo link pessoal da agenda (.ics), invalidando o anterior
create or replace function public.reset_ics_token() returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v uuid := gen_random_uuid();
begin
  update public.profiles set ics_token = v where id = auth.uid();
  return v;
end $$;
revoke execute on function public.reset_ics_token() from public, anon;
grant execute on function public.reset_ics_token() to authenticated;
