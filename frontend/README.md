# BreakPoint AI Frontend

React 19 + TypeScript + Vite + Tailwind CSS interface for BreakPoint AI.

## Run Locally

### Prerequisites

- Node.js >= 20
- Backend running on `http://localhost:4000` (see [`../backend/`](../backend/))

### Setup

```bash
npm install --legacy-peer-deps
npm run dev
```

Open `http://localhost:3000`. In development, Vite proxies `/api`, `/health`, and `/openapi.json` to `http://localhost:4000` so session cookies and CSRF protection work same-origin.

## Scripts

- `npm run dev` — Start Vite dev server on port 3000
- `npm run build` — Production build to `dist/`
- `npm run lint` — TypeScript check (`tsc --noEmit`)
