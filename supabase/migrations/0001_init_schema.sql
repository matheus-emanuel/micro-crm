-- Schema inicial: tenants (salões), profissionais, serviços, clientes,
-- agendamentos, estado de conversa do bot, regras de lembrete e log de mensagens.
-- Ver DESIGN_WHATSAPP_SCHEDULING_CRM.md > Decision 3 para o racional do modelo.

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

create table tenants (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  whatsapp_number text,
  created_at timestamptz not null default now()
);

create table professionals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  user_id uuid unique references auth.users (id) on delete set null,
  nome text not null,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create index idx_professionals_tenant on professionals (tenant_id);

create table services (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  nome text not null,
  duracao_minutos int not null check (duracao_minutos > 0),
  preco numeric(10, 2) not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create index idx_services_tenant on services (tenant_id);

create table clients (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  telefone text not null,
  nome text,
  criado_em timestamptz not null default now(),
  unique (tenant_id, telefone)
);

create index idx_clients_tenant_telefone on clients (tenant_id, telefone);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  professional_id uuid not null references professionals (id) on delete cascade,
  client_id uuid not null references clients (id) on delete cascade,
  service_id uuid not null references services (id),
  inicio timestamptz not null,
  fim timestamptz not null,
  status text not null default 'pendente'
    check (status in ('pendente', 'confirmado', 'cancelado', 'concluido')),
  created_at timestamptz not null default now(),
  check (fim > inicio)
);

create index idx_appointments_tenant_prof_inicio
  on appointments (tenant_id, professional_id, inicio);

-- Evita dois agendamentos ativos sobrepostos para a mesma profissional
-- (tstzrange, não tsrange: inicio/fim são timestamptz, não timestamp)
alter table appointments
  add constraint no_overlapping_appointments
  exclude using gist (
    professional_id with =,
    tstzrange(inicio, fim) with &&
  )
  where (status in ('pendente', 'confirmado'));

-- NOTA (decisão autônoma de Build, não coberta pelo DESIGN original):
-- o cálculo de disponibilidade (src/lib/booking/availability.ts) precisa de
-- horário de funcionamento por profissional/dia da semana. Ver BUILD_REPORT
-- > Autonomous Decisions.
create table business_hours (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  professional_id uuid not null references professionals (id) on delete cascade,
  weekday int not null check (weekday between 0 and 6), -- 0 = domingo
  opens_at time not null,
  closes_at time not null,
  check (closes_at > opens_at),
  unique (professional_id, weekday)
);

create index idx_business_hours_tenant on business_hours (tenant_id);

create table conversations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  client_phone text not null,
  current_step text not null default 'menu',
  context_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (tenant_id, client_phone)
);

create table message_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  dias_sem_visita int not null check (dias_sem_visita > 0),
  template_mensagem text not null,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create index idx_message_rules_tenant on message_rules (tenant_id);

create table message_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  client_id uuid references clients (id) on delete set null,
  tipo text not null check (tipo in ('lembrete', 'manual', 'confirmacao')),
  conteudo text not null,
  enviado_em timestamptz not null default now(),
  status_envio text not null default 'enviado'
    check (status_envio in ('enviado', 'falhou'))
);

create index idx_message_log_tenant on message_log (tenant_id);

-- NOTA (decisão autônoma de Build): dedupe de webhooks reenviados pela
-- Evolution API (ver DESIGN > Error Handling > "Webhook duplicado"). Sem
-- tenant_id/RLS de propósito — só a service role (rota de webhook) acessa.
create table processed_messages (
  message_id text primary key,
  processed_at timestamptz not null default now()
);

create table whatsapp_instances (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references tenants (id) on delete cascade,
  evolution_instance_id text not null unique,
  status_conexao text not null default 'desconectado'
    check (status_conexao in ('conectado', 'desconectado', 'pendente')),
  created_at timestamptz not null default now()
);
