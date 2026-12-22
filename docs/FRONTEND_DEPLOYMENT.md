# Frontend Deployment

Branch: feat/frontend-deploy

## Files

- infra/hosting/nginx-uniaxis.conf: gzip, static caching, clean 404, SPA routing.
- src/app/not-found.tsx: custom Arabic 404 page.
- infra/hosting/deploy-frontend.sh: deploy script with backup and rollback.

## Rollback

    cp -a /var/backups/uniaxis/latest_backup/.next /var/www/uniaxis/
    cp -a /var/backups/uniaxis/latest_backup/public /var/www/uniaxis/
    systemctl restart uniaxis-web.service
