-- Isolamento multi-tenant via Row Level Security.
-- Ver DESIGN_WHATSAPP_SCHEDULING_CRM.md > Decision 3 e > Security Considerations.
--
-- current_tenant_id() é SECURITY DEFINER de propósito: resolve o tenant do
-- usuário logado sem reaplicar RLS de `professionals` na subquery, evitando
-- qualquer ambiguidade de recursão nas políticas abaixo.

create or replace function public.current_tenant_id()
returns uuid
language sql
security definer
set search_path = public
stable
as $$
  select tenant_id from professionals where user_id = auth.uid() limit 1;
$$;

alter table tenants enable row level security;
alter table professionals enable row level security;
alter table services enable row level security;
alter table clients enable row level security;
alter table appointments enable row level security;
alter table conversations enable row level security;
alter table message_rules enable row level security;
alter table message_log enable row level security;
alter table whatsapp_instances enable row level security;
alter table business_hours enable row level security;

create policy tenant_isolation_tenants on tenants
  for all
  using (id = current_tenant_id())
  with check (id = current_tenant_id());

create policy tenant_isolation_professionals on professionals
  for all
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

create policy tenant_isolation_services on services
  for all
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

create policy tenant_isolation_clients on clients
  for all
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

create policy tenant_isolation_appointments on appointments
  for all
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

create policy tenant_isolation_conversations on conversations
  for all
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

create policy tenant_isolation_message_rules on message_rules
  for all
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

create policy tenant_isolation_message_log on message_log
  for all
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

create policy tenant_isolation_whatsapp_instances on whatsapp_instances
  for all
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

-- Sem policy: bloqueia acesso via anon/authenticated. Só a service role
-- (rota de webhook) acessa esta tabela de dedupe.
alter table processed_messages enable row level security;

create policy tenant_isolation_business_hours on business_hours
  for all
  using (tenant_id = current_tenant_id())
  with check (tenant_id = current_tenant_id());

-- Rotas de webhook/cron usam a service role key (bypassa RLS por design do
-- Supabase) e DEVEM filtrar tenant_id manualmente em toda query — ver
-- src/lib/supabase/server.ts e Security Considerations no DESIGN.
