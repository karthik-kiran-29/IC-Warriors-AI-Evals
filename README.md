# BreakPoint AI

Adversarial testing, detection, human verification, and regression comparison platform for AI assistants.

## Overview

BreakPoint AI runs structured red-team scans against built-in or custom HTTP AI assistants, evaluates responses with deterministic rules plus an independent LLM evaluator, gates finding confirmation behind human review, and tracks fixes over time using deterministic regression variations and lineage comparison.

### Core Capabilities

- **Security & Auth**: Server-side opaque sessions (hashed in MongoDB with TTL), Argon2id password hashing, CSRF protection (`X-CSRF-Token`, `Origin`, `Sec-Fetch-Site`), and per-user data isolation.
- **Credential Hygiene**: Session-scoped in-memory vault for target provider keys and connector tokens (never stored in MongoDB, logged, or returned). Optional server-managed `GROQ_API_KEY` lock for the evaluator.
- **Connectors & SSRF Guard**: Built-in synthetic demo assistant (`ShopGuard Support`) and custom HTTP JSON connector with DNS resolution, private/metadata/IPv4-mapped IP blocking, IP pinning, manual redirects (max 3), and auth-header stripping on cross-origin redirects.
- **15-Attack Catalogue**: Covers `prompt_injection`, `data_leakage`, and `policy_manipulation` (6 attacks in Quick Scan, 15 in Deep Scan) with both single-turn and multi-turn scenarios.
- **Resilient Worker**: Lease-based `scan_jobs` queue with heartbeats, per-model concurrency cap, TPM token-bucket gating, `429`/`Retry-After` jittered backoff, circuit breaker pausing, and startup pause recovery.
- **Detection & Evaluation**: Exact/case-insensitive/partial canary and action-claim rules, echo/refusal guard, and strict Zod-validated JSON evaluation. Evaluator outages or parse failures never turn into false passes.
- **Findings & Regression**: Human verification gate requiring review reasons and full evidence before confirmation, 3 deterministic variations per finding (`rephrasing`, `placement`, `context`), `variationHash` deduplication, `lineageKey` comparison, and scoped cascade deletion.

## Architecture

```mermaid
flowchart TB
    User(["User / Security Reviewer"])

    subgraph FE["Frontend (React 19 + Vite :3000)"]
        UI["Dashboard UI (Auth, Assistants, Scans, Findings, Regressions, Settings)"]
        Client["API Client (credentials + X-CSRF-Token)"]
        UI --> Client
    end

    subgraph BE["Backend (Node.js + Express :4000, single instance)"]
        MW["Security Middleware (Helmet, CORS, Rate Limit, Session & CSRF)"]
        API["REST API (Auth, Vault, Assistants, Policies, Scans, Findings, Regressions)"]
        Vault["In-Memory Vault (Session keys & connector tokens)"]
        Worker["Scan Worker (Atomic leases, Heartbeats, TPM gate, Circuit breaker)"]
        Detect["Detection Engine (Canary/Rule checks + Echo/Refusal guard)"]
        SSRF["SSRF Guard (DNS check, IP pin, Manual redirects)"]

        MW --> API
        API <--> Vault
        API --> Worker
        Worker <--> Vault
        Worker --> Detect
        Worker --> SSRF
    end

    subgraph DB["MongoDB Atlas (Mongoose)"]
        Cols["users, sessions, assistants, policies, scans, scan_jobs, attack_executions, findings, regression_tests, lineage_results"]
    end

    subgraph EXT["External Providers"]
        Gemini["Gemini API (Target Assistant)"]
        Groq["Groq API (Independent Evaluator)"]
        Custom["Custom HTTP Assistant"]
    end

    User --> UI
    Client -->|"/api/* (Vite dev proxy)"| MW
    API <--> DB
    Worker <--> DB
    Worker --> Gemini
    Detect --> Groq
    SSRF --> Custom
```

## Repository Structure

```text
backend/    Node.js + TypeScript (strict) + Express + MongoDB/Mongoose API & worker
frontend/   React 19 + TypeScript + Vite + Tailwind CSS web UI
```

## Quick Start (Single Terminal)

### Prerequisites

- Node.js >= 20
- MongoDB Atlas (or local MongoDB)

### Local Development

```bash
cp backend/.env.example backend/.env
# Fill in Part 1 values in backend/.env (MONGODB_URI, SESSION_SECRET, TARGET_MODEL, EVALUATOR_MODEL)

npm run build   # installs backend + frontend dependencies and builds both
npm run dev     # runs backend (:4000) and frontend (:3000) in a single terminal
```

Open `http://localhost:3000`. Vite proxies `/api`, `/health`, and `/openapi.json` to `http://localhost:4000`.

### Production Build & Deploy on Render

This repo includes [`render.yaml`](render.yaml) for a single unified Render Web Service (Node.js serves both the `/api` backend and the built React SPA from `frontend/dist`).

| Setting | Value |
|---|---|
| **Build Command** | `npm run build` |
| **Start Command** | `npm start` |
| **Health Check Path** | `/health` |

Set the **Part 1** variables from [`backend/.env.example`](backend/.env.example) in the Render dashboard (`MONGODB_URI`, `SESSION_SECRET`, `NODE_ENV=production`, `TARGET_PROVIDER`, `TARGET_MODEL`, `EVALUATOR_PROVIDER`, `EVALUATOR_MODEL`, and optionally `GROQ_API_KEY`). `CORS_ORIGINS` is optional on Render when serving same-origin (`RENDER_EXTERNAL_URL` is automatically allowed).

> **Deployment note:** Run a single Node.js instance (`plan` with 1 instance). The in-memory vault, TPM buckets, and circuit breakers are process-local.

## Scripts

### Root (`package.json`)

| Command | Purpose |
|---|---|
| `npm run dev` | Run backend and frontend together in one terminal |
| `npm run build` | Install dependencies and build both frontend and backend |
| `npm start` | Start unified production server (`node backend/dist/server.js`) |
| `npm test` | Run backend Vitest suite |
| `npm run typecheck` | Typecheck both backend and frontend |
| `npm run lint` | Lint backend and typecheck frontend |

### Backend (`backend/`)

| Command | Purpose |
|---|---|
| `npm run dev` | Start development server with watch mode |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm test` | Run Vitest suite with `mongodb-memory-server` |
| `npm run typecheck` | Run strict TypeScript check |
| `npm run lint` | Run ESLint |
| `npm run openapi:export` | Regenerate `openapi/openapi.json` and `openapi/client-models.ts` |
| `npm run seed` | Seed built-in policies, demo assistant, and optional demo account |

### Frontend (`frontend/`)

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite dev server on port 3000 |
| `npm run build` | Build production bundle to `dist/` |
| `npm run lint` | Run TypeScript check (`tsc --noEmit`) |

## Additional Docs

- [`backend/DECISIONS.md`](backend/DECISIONS.md) — Architectural notes and trade-offs
- [`backend/REQUEST_EXAMPLES.md`](backend/REQUEST_EXAMPLES.md) — `curl` examples for core API flows
