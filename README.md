# AI Operating System for Teams — MVP

A full-stack multi-tenant team collaboration and project management platform with real-time updates, deterministic task dependency impact analysis, and LangGraph-powered AI project planning & assistance.

---

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, TanStack Query, Zustand, React Hook Form, Zod, Recharts, React Flow (`@xyflow/react`), Axios, Lucide React, Socket.IO Client
- **Backend:** Node.js, TypeScript, NestJS, Prisma ORM, PostgreSQL, JWT (access + hashed refresh token rotation), Socket.IO, Swagger, Throttler
- **AI:** LangChain.js (`@langchain/core`, `@langchain/openai`), LangGraph.js (`@langchain/langgraph`), Zod, configurable OpenAI-compatible API
- **Infrastructure:** Docker, Docker Compose, PostgreSQL 16, Nginx

---

## Quick Start (Local Development)

### 1. Prerequisites
- Node.js >= 20
- PostgreSQL 16 running locally (or via Docker)

### 2. Configure Environment
```bash
cd ai-operating-system
cp .env.example .env
```
Update `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and optionally `OPENAI_API_KEY` (the rest of the application and deterministic assistant queries work normally even without an AI key).

### 3. Install, Generate Prisma Client, Migrate & Seed
```bash
npm install
npm run build:packages
npm run prisma:generate
npm run prisma:migrate:deploy
npm run prisma:seed
```

### 4. Run Backend & Frontend
```bash
# Terminal 1 (API on http://localhost:4000/api, Swagger on http://localhost:4000/api/docs)
npm run dev:api

# Terminal 2 (Web on http://localhost:5173)
npm run dev:web
```

### Demo Credentials (Seeded)
- **Organization Owner (`Acme Product Studio`):** `owner@acme.dev` / `Password123!`
- **Project Manager (`Acme Product Studio`):** `pm@acme.dev` / `Password123!`
- **Team Member (`Acme Product Studio`):** `eng@acme.dev` / `Password123!`
- **Separate Tenant (`Northstar Labs`):** `outsider@northstar.dev` / `Password123!`

---

## Running with Docker Compose

```bash
cd ai-operating-system
cp .env.example .env
docker compose up --build -d
```

- **Web App:** http://localhost:3000
- **API & Swagger:** http://localhost:4000/api/docs
- **Health Check:** http://localhost:4000/api/health

To seed the Docker database:
```bash
docker compose exec api npx tsx prisma/seed.ts
```

---

## Verification Commands

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```
