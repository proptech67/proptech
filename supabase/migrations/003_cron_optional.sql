-- Необязательно: ежедневная очистка по срокам хранения в 03:00 UTC.
-- Сначала включите расширение pg_cron: Database → Extensions → pg_cron.
create extension if not exists pg_cron;
select cron.schedule('gdpr-retention', '0 3 * * *', $$select public.run_retention()$$);
