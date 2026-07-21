# Appointment OS

An AI-first business operating system for appointment-based businesses — salons, spas, barbers,
clinics, studios, trainers, and more. See [`docs/roadmap.md`](docs/roadmap.md) for the full product
roadmap, [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the system design, and
[`docs/DEVELOPER_GUIDE.md`](docs/DEVELOPER_GUIDE.md) for a practical map of the current codebase —
folder structure, how to navigate it, and what to configure to run everything for real.

## Stack

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript (strict)
- **API**: tRPC v11
- **Database**: PostgreSQL + Prisma 7
- **Auth**: Auth.js v5 (credentials + OAuth), RBAC via database-backed roles/permissions
- **UI**: Tailwind CSS v4 + shadcn/ui
- **State**: Zustand (client), TanStack Query (server cache, via tRPC)
- **Validation**: Zod
- **Testing**: Vitest + Testing Library (unit/integration), Playwright (e2e)

## Prerequisites

- Node.js 22 (see `.nvmrc` — run `nvm use`)
- Docker (for local PostgreSQL)

## Getting Started

```bash
nvm use
npm install
docker compose up -d          # starts local Postgres on localhost:5433
cp .env.example .env          # then fill in AUTH_SECRET (npx auth secret)
npm run db:migrate            # applies the Prisma schema
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

| Script               | Purpose                               |
| -------------------- | ------------------------------------- |
| `npm run dev`        | Start the dev server                  |
| `npm run build`      | Production build                      |
| `npm run lint`       | ESLint                                |
| `npm run typecheck`  | TypeScript, no emit                   |
| `npm run format`     | Prettier write                        |
| `npm run test`       | Unit/integration tests (Vitest)       |
| `npm run test:e2e`   | End-to-end tests (Playwright)         |
| `npm run db:migrate` | Create/apply a Prisma migration (dev) |
| `npm run db:studio`  | Prisma Studio                         |
| `npm run db:seed`    | Seed the database                     |

## Project Structure

```
src/
  app/                # Next.js routes (App Router) — thin, delegates to features
  features/            # Feature modules (auth, organizations, users, roles, ...)
  server/              # tRPC root router, context, Prisma client, Auth.js config
  components/ui/       # shadcn/ui primitives
  lib/                 # Shared utilities
docs/                  # Architecture and per-phase design docs
prisma/                # Schema and migrations
e2e/                   # Playwright tests
```

See `docs/ARCHITECTURE.md` for the reasoning behind this structure, the multi-tenancy model, and
the RBAC/security design.
