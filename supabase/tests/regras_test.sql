-- Testes das regras de negócio. Rodar com: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

-- Base limpa (tudo é desfeito no rollback do final) -------------------------------
delete from public.event_people;
delete from public.people;
delete from public.events where not is_fixed or starts_at >= '2028-01-01';
delete from public.event_series s where not exists (select 1 from public.events e where e.series_id = s.id);
delete from auth.users;
delete from public.audit_log;

-- Usuários de teste ------------------------------------------------------------
create temp table u (k text primary key, id uuid) on commit drop;
insert into u values
  ('master', gen_random_uuid()), ('lider', gen_random_uuid()), ('som', gen_random_uuid()),
  ('admin', gen_random_uuid()), ('outro', gen_random_uuid());
grant select on u to authenticated;

insert into auth.users (id, email, raw_user_meta_data, aud, role)
select id, k || '@teste.local', jsonb_build_object('full_name', initcap(k)), 'authenticated', 'authenticated' from u
 order by case k when 'master' then 0 else 1 end;

create or replace function pg_temp.login(p_k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from u where k = p_k), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.ts(p text) returns timestamptz language sql as $$
  select (p::timestamp at time zone 'America/Sao_Paulo')
$$;
create or replace function pg_temp.mid(p text) returns uuid language sql as $$ select id from public.ministries where name = p $$;
create or replace function pg_temp.sid(p text) returns uuid language sql as $$ select id from public.spaces where name = p $$;
create or replace function pg_temp.stid(p text) returns uuid language sql as $$ select id from public.support_types where name = p $$;

-- 1. Primeiro usuário vira master; os demais ficam pendentes
select is((select role || '/' || status from public.profiles where id = (select id from u where k = 'master')), 'master/ativo', 'primeiro usuário é master ativo');
select is((select role || '/' || status from public.profiles where id = (select id from u where k = 'lider')), 'lider/pendente', 'demais ficam pendentes');

-- 2. Pendente não vê a agenda, mas vê ministérios (formulário de cadastro)
select pg_temp.login('lider');
select is((select count(*) from public.events), 0::bigint, 'pendente não vê eventos');
select ok((select count(*) from public.ministries) > 0, 'pendente vê ministérios');
select lives_ok($$ select public.complete_signup('Líder Louvor', '11999999999', 'Líder', array[pg_temp.mid('Louvor')]) $$, 'pendente envia cadastro');
select throws_ok($$ select public.admin_update_profile((select id from u where k='lider'), 'ativo', 'lider', 'Líder', '{}') $$, '42501', null, 'líder não libera cadastro');
reset role;

-- 3. Master libera usuários
select pg_temp.login('master');
select lives_ok($$ select public.admin_update_profile((select id from u where k='lider'), 'ativo', 'lider', 'Líder', array[pg_temp.mid('Louvor'), pg_temp.mid('Mulheres')]) $$, 'master libera líder com 2 ministérios');
select lives_ok($$ select public.admin_update_profile((select id from u where k='som'), 'ativo', 'lider', 'Coordenador', array[pg_temp.mid('Sonoplastia')]) $$, 'master libera sonoplastia');
select lives_ok($$ select public.admin_update_profile((select id from u where k='admin'), 'ativo', 'admin', 'Líder', '{}') $$, 'master cria admin');
select lives_ok($$ select public.admin_update_profile((select id from u where k='admin'), 'ativo', 'admin', 'Secretária', '{}') $$, 'cargo de secretária aceito');
select lives_ok($$ select public.admin_update_profile((select id from u where k='admin'), 'ativo', 'admin', 'Pastor(a)', '{}') $$, 'função pastor(a) aceita, sem ministério');
select throws_ok($$ select public.admin_update_profile((select id from u where k='admin'), 'ativo', 'admin', 'Tesoureiro', '{}') $$, null, 'Dados inválidos', 'cargo fora da lista é recusado');
select lives_ok($$ select public.admin_update_profile((select id from u where k='outro'), 'ativo', 'lider', 'Líder', array[pg_temp.mid('Eleve (Jovens)')]) $$, 'master libera outro líder');
select throws_ok($$ select public.admin_update_profile((select id from u where k='master'), 'ativo', 'lider', 'Líder', '{}') $$, null, 'É preciso existir ao menos um master ativo', 'não remove o último master');
reset role;

select pg_temp.login('admin');
select throws_ok($$ select public.admin_update_profile((select id from u where k='outro'), 'ativo', 'admin', 'Líder', '{}') $$, '42501', null, 'admin não promove a admin');
select throws_ok($$ select public.admin_update_profile((select id from u where k='outro'), 'recusado', 'lider', 'Líder', '{}') $$, null, 'Informe o motivo da recusa', 'recusa exige motivo');
reset role;

-- 4. Solicitações do líder
select pg_temp.login('lider');
select is((select count(*) from public.events), 106::bigint, 'líder ativo vê a agenda de 2027');

select lives_ok($$ select public.create_events(jsonb_build_object(
  'ministry_id', pg_temp.mid('Louvor'), 'title', 'Sábado Sacerdotal',
  'space_ids', jsonb_build_array(pg_temp.sid('Templo')),
  'support_type_ids', jsonb_build_array(pg_temp.stid('Som')),
  'recurrence', jsonb_build_object('type', 'monthly_nth'), 'summary', 'Todo 2º sábado do mês',
  'occurrences', jsonb_build_array(
     jsonb_build_object('starts_at', pg_temp.ts('2027-02-13 19:00'), 'ends_at', pg_temp.ts('2027-02-13 22:00')),
     jsonb_build_object('starts_at', pg_temp.ts('2027-03-13 19:00'), 'ends_at', pg_temp.ts('2027-03-13 22:00')))
)) $$, 'líder solicita série recorrente');
select is((select count(*) from public.events where title = 'Sábado Sacerdotal' and status = 'pendente'), 2::bigint, 'solicitação fica pendente');
select is((select count(*) from public.event_series where title = 'Sábado Sacerdotal'), 1::bigint, 'série criada');

select throws_ok($$ select public.create_events(jsonb_build_object(
  'ministry_id', pg_temp.mid('Louvor'), 'title', 'Em cima da hora', 'space_ids', jsonb_build_array(pg_temp.sid('Templo')),
  'occurrences', jsonb_build_array(jsonb_build_object('starts_at', now() + interval '2 days', 'ends_at', now() + interval '2 days 2 hours')))) $$,
  null, 'As solicitações precisam de no mínimo 7 dias de antecedência', 'respeita 7 dias de antecedência');

select throws_ok($$ select public.create_events(jsonb_build_object(
  'ministry_id', pg_temp.mid('Koinonia'), 'title', 'Outro ministério', 'space_ids', jsonb_build_array(pg_temp.sid('Templo')),
  'occurrences', jsonb_build_array(jsonb_build_object('starts_at', pg_temp.ts('2027-02-20 10:00'), 'ends_at', pg_temp.ts('2027-02-20 12:00'))))) $$,
  '42501', null, 'líder só solicita pelos seus ministérios');

select throws_ok($$ select public.create_events(jsonb_build_object(
  'ministry_id', pg_temp.mid('Louvor'), 'title', 'Ensaio', 'space_ids', jsonb_build_array(pg_temp.sid('Templo')),
  'occurrences', jsonb_build_array(jsonb_build_object('starts_at', pg_temp.ts('2027-02-04 21:00'), 'ends_at', pg_temp.ts('2027-02-04 23:00'))))) $$,
  null, 'Conflito de horário com outro evento', 'culto bloqueia o Templo');

select lives_ok($$ select public.create_events(jsonb_build_object(
  'ministry_id', pg_temp.mid('Louvor'), 'title', 'Ensaio no culto', 'space_ids', jsonb_build_array(pg_temp.sid('Sala dos Espelhos')),
  'occurrences', jsonb_build_array(jsonb_build_object('starts_at', pg_temp.ts('2027-02-04 20:00'), 'ends_at', pg_temp.ts('2027-02-04 22:00'))))) $$,
  'Sala dos Espelhos fica livre durante o culto');

select lives_ok($$ select public.create_events(jsonb_build_object(
  'ministry_id', pg_temp.mid('Louvor'), 'title', 'Logo após o culto', 'space_ids', jsonb_build_array(pg_temp.sid('Templo')),
  'occurrences', jsonb_build_array(jsonb_build_object('starts_at', pg_temp.ts('2027-02-07 12:00'), 'ends_at', pg_temp.ts('2027-02-07 13:00'))))) $$,
  'evento começando no fim do culto não conflita');

select lives_ok($$ select public.create_events(jsonb_build_object(
  'ministry_id', pg_temp.mid('Mulheres'), 'title', 'Ação externa', 'space_ids', jsonb_build_array(pg_temp.sid('Externo')),
  'location_text', 'Praça central',
  'occurrences', jsonb_build_array(jsonb_build_object('starts_at', pg_temp.ts('2027-02-04 20:00'), 'ends_at', pg_temp.ts('2027-02-04 22:00'))))) $$,
  'evento externo não checa conflito');
select throws_ok($$ select public.create_events(jsonb_build_object(
  'ministry_id', pg_temp.mid('Mulheres'), 'title', 'Externo sem local', 'space_ids', jsonb_build_array(pg_temp.sid('Externo')),
  'occurrences', jsonb_build_array(jsonb_build_object('starts_at', pg_temp.ts('2027-02-05 20:00'), 'ends_at', pg_temp.ts('2027-02-05 22:00'))))) $$,
  null, 'Informe o local do evento externo', 'externo exige local');
reset role;

-- 5. Pedido pendente segura o horário
select pg_temp.login('outro');
select throws_ok($$ select public.create_events(jsonb_build_object(
  'ministry_id', pg_temp.mid('Eleve (Jovens)'), 'title', 'Culto jovem', 'space_ids', jsonb_build_array(pg_temp.sid('Templo'), pg_temp.sid('Sala Infantil')),
  'occurrences', jsonb_build_array(jsonb_build_object('starts_at', pg_temp.ts('2027-02-13 20:00'), 'ends_at', pg_temp.ts('2027-02-13 23:00'))))) $$,
  null, 'Conflito de horário com outro evento', 'pendente bloqueia a segunda solicitação');
select is((select count(*) from public.find_conflicts(array[pg_temp.sid('Templo')], array[pg_temp.ts('2027-02-13 20:00')], array[pg_temp.ts('2027-02-13 21:00')])), 1::bigint, 'find_conflicts aponta o conflito');
reset role;

-- 6. Admin aprova; apoio só depois da aprovação
select pg_temp.login('som');
select throws_ok($$ select public.respond_support((select es.id from public.event_supports es join public.events e on e.id = es.event_id where e.starts_at = pg_temp.ts('2027-02-13 19:00')), 'confirmado') $$,
  null, 'O evento ainda não foi aprovado', 'apoio só após aprovação');
reset role;

select pg_temp.login('admin');
select is(public.decide_events(array(select id from public.events where title = 'Sábado Sacerdotal'), true), 2, 'admin aprova série inteira');
select throws_ok($$ select public.decide_events(array(select id from public.events where title = 'Ensaio no culto'), false, '') $$, null, 'Informe o motivo da recusa', 'recusa exige motivo');
select is(public.decide_events(array(select id from public.events where title = 'Ensaio no culto'), false, 'Sala ocupada pela Intercessão'), 1, 'admin recusa com motivo');
reset role;

select pg_temp.login('som');
select lives_ok($$ select public.respond_support((select es.id from public.event_supports es join public.events e on e.id = es.event_id where e.starts_at = pg_temp.ts('2027-02-13 19:00')), 'confirmado') $$, 'Sonoplastia confirma apoio');
select is((select count(*) from public.events where title = 'Ensaio no culto'), 0::bigint, 'outro ministério não vê evento recusado');
select is((select count(*) from public.audit_log), 0::bigint, 'líder não vê histórico');
select throws_ok($$ insert into public.events (ministry_id, title, starts_at, ends_at) values (pg_temp.mid('Sonoplastia'), 'x', now(), now() + interval '1 hour') $$, '42501', null, 'líder não grava direto na tabela');
reset role;

-- 7. Edição de evento aprovado gera pedido de alteração
select pg_temp.login('lider');
select is((public.update_event((select id from public.events where starts_at = pg_temp.ts('2027-03-13 19:00')),
  jsonb_build_object('starts_at', pg_temp.ts('2027-03-13 18:00'), 'ends_at', pg_temp.ts('2027-03-13 21:00')))) ->> 'pending_changes', '1',
  'líder altera horário de aprovado → pedido de alteração');
select is((select to_char(starts_at at time zone 'America/Sao_Paulo', 'HH24:MI') from public.events where title = 'Sábado Sacerdotal' and public.local_date(starts_at) = '2027-03-13'), '19:00', 'horário original continua valendo');
reset role;

select pg_temp.login('admin');
select lives_ok($$ select public.decide_change((select id from public.event_changes where status = 'pendente'), true) $$, 'admin aprova alteração');
select is((select to_char(starts_at at time zone 'America/Sao_Paulo', 'HH24:MI') from public.events where title = 'Sábado Sacerdotal' and public.local_date(starts_at) = '2027-03-13'), '18:00', 'novo horário aplicado');

-- 8. Admin cria por cima de conflito com override
select lives_ok($$ select public.create_events(jsonb_build_object(
  'ministry_id', pg_temp.mid('Intercessão'), 'title', 'Vigília', 'override', true, 'space_ids', jsonb_build_array(pg_temp.sid('Templo')),
  'occurrences', jsonb_build_array(jsonb_build_object('starts_at', pg_temp.ts('2027-02-13 21:00'), 'ends_at', pg_temp.ts('2027-02-14 02:00'))))) $$,
  'admin cria por cima do conflito');
select ok((select conflict_override and status = 'aprovado' from public.events where title = 'Vigília'), 'marcado como conflito liberado e já aprovado');
select ok((select count(*) from public.audit_log where action in ('solicitou', 'aprovou', 'recusou', 'criou', 'pediu alteração', 'aprovou alteração', 'confirmou apoio')) >= 8, 'histórico registra as ações');
reset role;

-- 8b. Desfazer decisão
select pg_temp.login('admin');
select is(public.reopen_events(array(select id from public.events where title = 'Sábado Sacerdotal' and public.local_date(starts_at) = '2027-02-13')), 1, 'admin desfaz aprovação recente');
select is((select status from public.events where title = 'Sábado Sacerdotal' and public.local_date(starts_at) = '2027-02-13'), 'pendente', 'evento volta a pendente');
select is(public.decide_events(array(select id from public.events where title = 'Sábado Sacerdotal' and public.local_date(starts_at) = '2027-02-13'), true), 1, 'aprova de novo');
reset role;
select pg_temp.login('lider');
select throws_ok($$ select public.reopen_events(array(select id from public.events where title = 'Sábado Sacerdotal')) $$, '42501', null, 'líder não desfaz decisão');
reset role;

-- 9. Cancelamento libera o horário
select pg_temp.login('lider');
select is(public.cancel_events(array(select id from public.events where title = 'Logo após o culto'), 'Mudou o plano'), 1, 'líder cancela o próprio evento');
reset role;

select * from finish();
rollback;
