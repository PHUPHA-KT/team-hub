# Team Hub

Vite + React + TypeScript SPA (GitHub Pages, base `/team-hub/`) backed by Supabase.

## Dev

```bash
npm install
npx supabase start        # needs Docker
# copy the API URL and anon key it prints into .env.local (see .env.example)
npm run dev
```

## Tests

```bash
npm test             # unit tests (vitest)
npx supabase test db # database tests (pgTAP)
```

## Deploy

GitHub Actions (`.github/workflows/deploy.yml`) builds and deploys `main` to GitHub Pages.
Set repo **variables** `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the anon key is public by design; never use the `service_role` key).
First-time production database setup: [docs/ops/production-setup.md](docs/ops/production-setup.md).
