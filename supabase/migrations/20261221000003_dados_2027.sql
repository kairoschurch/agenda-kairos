-- Agenda Kairós — dados iniciais (ministérios, espaços, apoios, cultos e datas de 2027)
-- Fonte: planilha "Kairos_Church_Agenda_2027.xlsx".
select set_config('app.skip_audit', 'on', false);

insert into public.ministries (name, color, is_general, sort) values
  ('Igreja (geral)',      '#6b7280', true,   0),
  ('Eleve (Jovens)',      '#f97316', false, 10),
  ('Louvor',              '#8b5cf6', false, 20),
  ('Sonoplastia',         '#0ea5e9', false, 30),
  ('Mídia',               '#14b8a6', false, 40),
  ('Ministério Infantil', '#eab308', false, 50),
  ('Koinonia',            '#22c55e', false, 60),
  ('Eventos',             '#b45309', false, 70),
  ('Social Kairós',       '#ef4444', false, 80),
  ('Obreiros',            '#78716c', false, 90),
  ('Intercessão',         '#6366f1', false, 100),
  ('Mulheres',            '#ec4899', false, 110);

insert into public.spaces (name, is_external, sort) values
  ('Templo', false, 10),
  ('Sala Infantil', false, 20),
  ('Sala dos Espelhos', false, 30),
  ('Externo', true, 90);

insert into public.support_types (name, ministry_id, sort)
select t.name, m.id, t.sort
  from (values ('Som', 'Sonoplastia', 10), ('Mídia', 'Mídia', 20), ('Louvor', 'Louvor', 30), ('Limpeza', 'Obreiros', 40))
       as t(name, ministry, sort)
  join public.ministries m on m.name = t.ministry;

-- Cultos fixos: quinta 20h–22h e domingo 10h–12h (Ceia no 1º domingo), Templo + Sala Infantil
insert into public.service_rules (title, weekday, start_time, end_time, ceia_first_week, space_ids, sort)
select t.title, t.weekday, t.st, t.et, t.ceia,
       array(select id from public.spaces where name in ('Templo', 'Sala Infantil')), t.sort
  from (values ('Culto de Quinta-feira', 4, time '20:00', time '22:00', false, 10),
               ('Culto de Domingo', 0, time '10:00', time '12:00', true, 20)) as t(title, weekday, st, et, ceia, sort);

-- Conferência / Aniversário: 14 a 17/10/2027, horários a definir (dia inteiro, todos os espaços internos)
do $$
declare
  v_general uuid := (select id from public.ministries where is_general);
  v_series uuid;
  v_id uuid;
  r record;
begin
  insert into public.event_series (ministry_id, title, summary)
  values (v_general, 'Conferência / Aniversário 2027', '14 a 17 de outubro de 2027')
  returning id into v_series;
  for r in select * from (values
      (date '2027-10-14', 'Conferência / Aniversário — Abertura'),
      (date '2027-10-15', 'Conferência / Aniversário — 2º dia'),
      (date '2027-10-16', 'Conferência / Aniversário — 3º dia'),
      (date '2027-10-17', 'Conferência / Aniversário — Encerramento + Aniversário da Igreja')) as t(d, title)
  loop
    insert into public.events (series_id, ministry_id, title, category, starts_at, ends_at, time_tbd, status, is_fixed, decided_at)
    values (v_series, v_general, r.title, 'conferencia',
            r.d::timestamp at time zone 'America/Sao_Paulo',
            (r.d + 1)::timestamp at time zone 'America/Sao_Paulo',
            true, 'aprovado', true, now())
    returning id into v_id;
    insert into public.event_spaces (event_id, space_id)
    select v_id, id from public.spaces where not is_external;
  end loop;
end $$;

-- Cultos de 2027 (pula os dias da Conferência)
select public._generate_fixed_year(2027, null);

-- Festas do Senhor (Lv 23) e Outras datas — calendário judaico padrão (diáspora), como na planilha
insert into public.calendar_marks (date, category, name_pt, name_he, note) values
  ('2027-01-22', 'outra_data', null, 'Tu BiShvat', null),
  ('2027-01-23', 'outra_data', null, 'Tu BiShvat', null),
  ('2027-03-22', 'outra_data', null, 'Purim', 'Início ao pôr do sol'),
  ('2027-03-23', 'outra_data', null, 'Purim', null),
  ('2027-04-21', 'festa_senhor', 'Páscoa', 'Pessach', 'Início ao pôr do sol'),
  ('2027-04-22', 'festa_senhor', 'Páscoa · Pães Ázimos', 'Pessach · Chag HaMatzot', '1º dia'),
  ('2027-04-23', 'festa_senhor', 'Primícias · Pães Ázimos', 'Bikkurim · Chag HaMatzot', '2º dia'),
  ('2027-04-24', 'festa_senhor', 'Pães Ázimos', 'Chag HaMatzot', '3º dia'),
  ('2027-04-25', 'festa_senhor', 'Pães Ázimos', 'Chag HaMatzot', '4º dia'),
  ('2027-04-26', 'festa_senhor', 'Pães Ázimos', 'Chag HaMatzot', '5º dia'),
  ('2027-04-27', 'festa_senhor', 'Pães Ázimos', 'Chag HaMatzot', '6º dia'),
  ('2027-04-28', 'festa_senhor', 'Pães Ázimos', 'Chag HaMatzot', '7º dia'),
  ('2027-04-29', 'festa_senhor', 'Pães Ázimos', 'Chag HaMatzot', '8º dia (diáspora) — término ao anoitecer'),
  ('2027-05-20', 'outra_data', 'Segunda Páscoa', 'Pessach Sheni', 'Início ao pôr do sol'),
  ('2027-05-21', 'outra_data', 'Segunda Páscoa', 'Pessach Sheni', null),
  ('2027-05-24', 'outra_data', null, 'Lag BaÔmer', 'Início ao pôr do sol'),
  ('2027-05-25', 'outra_data', null, 'Lag BaÔmer', null),
  ('2027-06-10', 'festa_senhor', 'Pentecostes', 'Shavuot', 'Início ao pôr do sol'),
  ('2027-06-11', 'festa_senhor', 'Pentecostes', 'Shavuot', null),
  ('2027-06-12', 'festa_senhor', 'Pentecostes', 'Shavuot', '2º dia (diáspora) — término ao anoitecer'),
  ('2027-07-22', 'outra_data', 'Jejum de Tamuz', 'Tzom Tammuz', null),
  ('2027-08-11', 'outra_data', 'Jejum de 9 de Av', 'Tish''a B''Av', 'Início ao pôr do sol'),
  ('2027-08-12', 'outra_data', 'Jejum de 9 de Av', 'Tish''a B''Av', null),
  ('2027-08-17', 'outra_data', null, 'Tu B''Av', 'Início ao pôr do sol'),
  ('2027-08-18', 'outra_data', null, 'Tu B''Av', null),
  ('2027-10-01', 'festa_senhor', 'Trombetas', 'Yom Teruá', 'Início ao pôr do sol'),
  ('2027-10-02', 'festa_senhor', 'Trombetas', 'Yom Teruá', '1º dia'),
  ('2027-10-03', 'festa_senhor', 'Trombetas', 'Yom Teruá', '2º dia — término ao anoitecer'),
  ('2027-10-04', 'outra_data', 'Jejum de Gedalias', 'Tzom Gedaliah', null),
  ('2027-10-10', 'festa_senhor', 'Dia da Expiação', 'Yom Kippur', 'Início ao pôr do sol'),
  ('2027-10-11', 'festa_senhor', 'Dia da Expiação', 'Yom Kippur', null),
  ('2027-10-15', 'festa_senhor', 'Tabernáculos', 'Sukkot', 'Início ao pôr do sol'),
  ('2027-10-16', 'festa_senhor', 'Tabernáculos', 'Sukkot', '1º dia'),
  ('2027-10-17', 'festa_senhor', 'Tabernáculos', 'Sukkot', '2º dia'),
  ('2027-10-18', 'festa_senhor', 'Tabernáculos', 'Sukkot', '3º dia'),
  ('2027-10-19', 'festa_senhor', 'Tabernáculos', 'Sukkot', '4º dia'),
  ('2027-10-20', 'festa_senhor', 'Tabernáculos', 'Sukkot', '5º dia'),
  ('2027-10-21', 'festa_senhor', 'Tabernáculos', 'Sukkot', '6º dia'),
  ('2027-10-22', 'festa_senhor', 'Tabernáculos', 'Sukkot', '7º dia (Hoshaná Rabá)'),
  ('2027-10-23', 'festa_senhor', 'Oitavo Dia', 'Shemini Atzeret', null),
  ('2027-10-24', 'outra_data', 'Alegria da Torá', 'Simchat Torah', null),
  ('2027-12-24', 'outra_data', 'Festa da Dedicação', 'Chanukah', 'Início ao pôr do sol'),
  ('2027-12-25', 'outra_data', 'Festa da Dedicação', 'Chanukah', null),
  ('2027-12-26', 'outra_data', 'Festa da Dedicação', 'Chanukah', null),
  ('2027-12-27', 'outra_data', 'Festa da Dedicação', 'Chanukah', null),
  ('2027-12-28', 'outra_data', 'Festa da Dedicação', 'Chanukah', null),
  ('2027-12-29', 'outra_data', 'Festa da Dedicação', 'Chanukah', null),
  ('2027-12-30', 'outra_data', 'Festa da Dedicação', 'Chanukah', null),
  ('2027-12-31', 'outra_data', 'Festa da Dedicação', 'Chanukah', null);

select set_config('app.skip_audit', 'off', false);
