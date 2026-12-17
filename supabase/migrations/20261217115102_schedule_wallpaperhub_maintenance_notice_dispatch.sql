select cron.schedule(
  'wallpaperhub-maintenance-notices',
  '* * * * *',
  $maintenance$
    select net.http_get(
      url := 'https://wallpaperhub-morocco.vercel.app/api/cron/maintenance-notices',
      headers := jsonb_build_object(
        'Authorization',
        'Bearer ' || (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'maintenance_cron_secret'
        )
      ),
      timeout_milliseconds := 10000
    );
  $maintenance$
);
