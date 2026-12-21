-- Agenda Kairós — estrutura do banco
-- Todas as alterações de negócio passam por funções (RPC) no arquivo de migração *_functions.sql.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Configurações gerais (linha única)
-- ---------------------------------------------------------------------------
create table public.settings (
  id int primary key default 1 check (id = 1),
  min_lead_days int not null default 7 check (min_lead_days >= 0),
  max_horizon_months int not null default 12 check (max_horizon_months between 1 and 36),
  timezone text not null default 'America/Sao_Paulo',
  updated_at timestamptz not null default now()
);
insert into public.settings default values;

-- ---------------------------------------------------------------------------
-- Pessoas com acesso (líderes, admins, master)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  phone text,
  avatar_url text,
  title text not null default 'Líder' check (title in ('Líder', 'Coordenador')),
  role text not null default 'lider' check (role in ('master', 'admin', 'lider')),
  status text not null default 'pendente' check (status in ('pendente', 'ativo', 'recusado', 'inativo')),
  status_reason text,
  requested_ministry_ids uuid[] not null default '{}',
  onboarded boolean not null default false,
  ics_token uuid not null default gen_random_uuid() unique,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Ministérios, espaços e tipos de apoio
-- ---------------------------------------------------------------------------
create table public.ministries (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  color text not null default '#64748b',
  is_general boolean not null default false,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create unique index ministries_one_general on public.ministries (is_general) where is_general;

create table public.profile_ministries (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  ministry_id uuid not null references public.ministries (id) on delete cascade,
  primary key (profile_id, ministry_id)
);
create index on public.profile_ministries (ministry_id);

create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  is_external boolean not null default false,
  active boolean not null default true,
  sort int not null default 0
);

create table public.support_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  ministry_id uuid not null references public.ministries (id),
  active boolean not null default true,
  sort int not null default 0
);

-- ---------------------------------------------------------------------------
-- Eventos
-- ---------------------------------------------------------------------------
create table public.event_series (
  id uuid primary key default gen_random_uuid(),
  ministry_id uuid not null references public.ministries (id),
  title text not null,
  recurrence jsonb,
  rrule text,
  summary text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  series_id uuid references public.event_series (id) on delete set null,
  ministry_id uuid not null references public.ministries (id),
  title text not null check (length(trim(title)) > 0),
  description text,
  category text not null default 'evento' check (category in ('culto', 'ceia', 'conferencia', 'evento')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  time_tbd boolean not null default false,
  location_text text,
  expected_attendance int check (expected_attendance is null or expected_attendance >= 0),
  responsible text,
  status text not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado', 'cancelado')),
  is_fixed boolean not null default false,
  conflict_override boolean not null default false,
  lead_override boolean not null default false,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  decision_reason text,
  cancelled_by uuid references public.profiles (id) on delete set null,
  cancelled_at timestamptz,
  cancel_reason text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index on public.events (starts_at);
create index on public.events (series_id);
create index on public.events (ministry_id);
create index on public.events (status);

create table public.event_spaces (
  event_id uuid not null references public.events (id) on delete cascade,
  space_id uuid not null references public.spaces (id),
  primary key (event_id, space_id)
);
create index on public.event_spaces (space_id);

create table public.event_supports (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  support_type_id uuid not null references public.support_types (id),
  status text not null default 'aguardando' check (status in ('aguardando', 'confirmado', 'indisponivel')),
  note text,
  responded_by uuid references public.profiles (id) on delete set null,
  responded_at timestamptz,
  unique (event_id, support_type_id)
);

-- Pedido de alteração de data/horário/espaço de um evento já aprovado.
-- Enquanto pendente, o horário original continua valendo e o novo também fica reservado.
create table public.event_changes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  space_ids uuid[] not null,
  location_text text,
  status text not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado', 'cancelado')),
  requested_by uuid references public.profiles (id) on delete set null,
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  decision_reason text,
  check (ends_at > starts_at)
);
create unique index event_changes_one_pending on public.event_changes (event_id) where status = 'pendente';

-- Regras dos cultos fixos (usadas para gerar a agenda de cada ano)
create table public.service_rules (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  weekday int not null check (weekday between 0 and 6), -- 0 = domingo
  start_time time not null,
  end_time time not null,
  ceia_first_week boolean not null default false,
  space_ids uuid[] not null default '{}',
  active boolean not null default true,
  sort int not null default 0,
  check (end_time > start_time)
);

-- ---------------------------------------------------------------------------
-- Festas do Senhor (Lv 23) e Outras datas — apenas marcações informativas
-- ---------------------------------------------------------------------------
create table public.calendar_marks (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  category text not null check (category in ('festa_senhor', 'outra_data')),
  name_pt text,
  name_he text,
  note text,
  created_at timestamptz not null default now(),
  check (coalesce(name_pt, name_he) is not null)
);
create index on public.calendar_marks (date);

-- ---------------------------------------------------------------------------
-- Pregadores e convidados
-- ---------------------------------------------------------------------------
create table public.people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  church text,
  kind text not null default 'pregador' check (kind in ('pregador', 'convidado')),
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.event_people (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  person_id uuid not null references public.people (id),
  role text not null default 'Pregador' check (role in ('Pregador', 'Ministração', 'Convidado')),
  confirmed boolean not null default false,
  notes text,
  unique (event_id, person_id, role)
);
create index on public.event_people (event_id);

-- ---------------------------------------------------------------------------
-- Histórico (somente leitura para admins; gravado por triggers e funções)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_name text,
  action text not null,
  entity text not null,
  entity_id text,
  summary text,
  details jsonb,
  reason text
);
create index on public.audit_log (at desc);
create index on public.audit_log (entity, entity_id);
