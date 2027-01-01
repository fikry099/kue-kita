# Kue-Kita Platform

Multi-tenant bakery management platform with a Laravel API and React/Vite frontend.

## Requirements

- PHP 8.3+ and Composer
- Node.js and npm
- PostgreSQL

## Environment

Copy `backend/.env.example` to `backend/.env`, set `APP_KEY`, and configure the PostgreSQL connection (`DB_CONNECTION=pgsql`, host, port, database, username, and password). Add the Google OAuth client ID to `GOOGLE_CLIENT_ID` if Google sign-in is enabled. Set `GEMINI_API_KEY` in the backend environment to enable the AI setup assistant and cake design. Gemini Helium (`gemini-helium`) is the default model, with Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`) as the fallback; `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL` can override them. OpenRouter fallback is disabled by default to avoid unexpected charges; set `OPENROUTER_FALLBACK_ENABLED=true` only if you want to enable it.

Copy `frontend/.env.example` to `frontend/.env` and set `VITE_GOOGLE_CLIENT_ID` to the same Google OAuth client ID. Do not commit environment files or credentials.

## Run locally

In `backend/`:

```powershell
composer install
php artisan key:generate
php artisan migrate --seed
php artisan storage:link
php artisan serve
```

In `frontend/`:

```powershell
npm install
npm run dev
```

Vite proxies `/api` requests to `http://127.0.0.1:8000`. Change the proxy in `frontend/vite.config.ts` if the Laravel API uses another address.

## Demo account

The database seeder creates the default tenant at `/t/kue-kita` and demo accounts:

| Role | Email | Password |
| --- | --- | --- |
| Owner | `owner@kue-kita.test` | `password` |
| Kasir | `kasir@kue-kita.test` | `password` |
| Pembeli | `pembeli@kue-kita.test` | `password` |

These are local demo credentials only. Never use them in a deployed environment.

## Build and tests

Run the frontend production build from `frontend/`:

```powershell
npm run build
```

Run backend tests from `backend/`:

```powershell
php artisan test
```

## Project layout

- `backend/` — Laravel application and API
- `frontend/src/app/` — app routing and tenant layout
- `frontend/src/components/` — shared UI components
- `frontend/src/features/` — tenant, landing, POS, dashboard, approvals, and 3D cake features
- `frontend/src/lib/` — shared API and formatting helpers
- `frontend/src/styles/` — global styles
- `docs/` — product requirements and project documentation
