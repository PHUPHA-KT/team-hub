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

Run `npm run deploy` from a clean `main`: it runs the tests, builds with `.env.production`, and force-pushes `dist/` to the `gh-pages` branch, which GitHub Pages serves (legacy branch build).
`.env.production` holds only the project URL and the anon key (public by design); never put the `service_role` key in any file.
First-time production database setup: [docs/ops/production-setup.md](docs/ops/production-setup.md).
