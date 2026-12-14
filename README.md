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
