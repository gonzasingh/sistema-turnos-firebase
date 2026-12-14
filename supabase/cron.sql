create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'recordatorios-taller-ruta-9',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://turnos.tallerruta9.com/api/recordatorios',
    headers := jsonb_build_object(
      'Authorization', 'Bearer CAMBIAR_POR_CRON_SECRET',
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- select cron.unschedule('recordatorios-taller-ruta-9');
