# TS TonyAI Translation Dashboard

Node/React dashboard for `ts.tonyai.au`. The app manages translation jobs, user access, job progress, and links to published translated training documents.

## Requirements

- Node.js 20 or newer
- npm
- PostgreSQL
- Existing Paperclip job/result directories when running on the production host:
  - `/home/paperclip/jobs`
  - `/home/paperclip/inbox`
  - `/home/paperclip/uploads`

## Install From GitHub

```bash
git clone <github-repo-url> translation-dashboard-app
cd translation-dashboard-app
./scripts/install.sh
```

Edit `.env` before production use:

```bash
nano .env
```

To initialize the database tables and seed the admin user:

```bash
RUN_DB_INIT=1 ./scripts/install.sh
```

Start the app:

```bash
npm start
```

## Useful Scripts

```bash
npm run dev:server
npm run dev:client
npm run build
npm run db:init
npm run import:jobs
```

## Production Notes

Default service settings:

- App port: `4300`
- Public base path: `/app`
- Default app URL: `https://base.tonyai.au/app`

For `ts.tonyai.au`, set these in `.env`:

```bash
PORT=4300
APP_URL=https://ts.tonyai.au/app
APP_BASE_PATH=/app
SESSION_SECRET=replace-with-a-long-random-secret
DATABASE_URL=postgres://translation_app:translation_app_pw@127.0.0.1:5432/translation_dashboard
DEFAULT_TIMEZONE=Australia/Sydney
SEED_ADMIN_EMAIL=admin@tonyai.au
SEED_ADMIN_NAME=Admin
SEED_ADMIN_PASSWORD=replace-before-db-init
```

Do not commit `.env`; it contains secrets.
