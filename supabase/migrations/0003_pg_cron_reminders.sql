-- Job diário que dispara o envio de lembretes automáticos.
-- Ver DESIGN_WHATSAPP_SCHEDULING_CRM.md > Components > "Job de lembretes".
--
-- app_settings guarda a URL do endpoint e o CRON_SECRET (mesmo valor da env
-- var CRON_SECRET do app Next.js) para autenticar a chamada. Popule esses
-- valores manualmente após o primeiro deploy:
--   update app_settings set value = 'https://SEU_DOMINIO/api/cron/reminders'
--     where key = 'cron_reminders_url';
--   update app_settings set value = 'MESMO_VALOR_DE_CRON_SECRET'
--     where key = 'cron_secret';

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists app_settings (
  key text primary key,
  value text not null
);

insert into app_settings (key, value) values
  ('cron_reminders_url', 'https://CHANGE_ME.vercel.app/api/cron/reminders'),
  ('cron_secret', 'CHANGE_ME')
on conflict (key) do nothing;

-- Bloqueia acesso via anon/authenticated: só o owner da função
-- SECURITY DEFINER abaixo (ou a service role) pode ler estes segredos.
alter table app_settings enable row level security;

create or replace function public.trigger_daily_reminders()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_secret text;
begin
  select value into v_url from app_settings where key = 'cron_reminders_url';
  select value into v_secret from app_settings where key = 'cron_secret';

  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secret
    ),
    body := '{}'::jsonb
  );
end;
$$;

select cron.schedule(
  'daily-appointment-reminders',
  '0 10 * * *', -- todo dia às 10h UTC — ajustar ao fuso do público-alvo em produção
  $$select public.trigger_daily_reminders();$$
);
