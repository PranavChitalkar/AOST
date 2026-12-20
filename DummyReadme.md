# AI Operating System for Teams

A full-stack multi-tenant team collaboration and project management platform with real-time Socket.IO updates (Redis adapter ready), Critical Path Method (CPM) scheduling, multi-step approval workflows, compliance audit logging & analytics, external integrations (GitHub, Google Calendar, Email/SMTP), Prometheus + Grafana monitoring, and LangGraph-powered AI project planning & assistance.

---

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, TanStack Query, Zustand, React Hook Form, Zod, Recharts, React Flow (`@xyflow/react`), Axios, Lucide React, Socket.IO Client
- **Backend:** Node.js, TypeScript, NestJS, Prisma ORM, PostgreSQL, JWT (access + hashed refresh token rotation), Socket.IO + `@socket.io/redis-adapter`, Nodemailer, `prom-client`, Swagger, Throttler
- **AI:** LangChain.js (`@langchain/core`, `@langchain/openai`), LangGraph.js (`@langchain/langgraph`), Zod, configurable OpenAI-compatible API
- **Infrastructure & Observability:** Docker, Docker Compose, PostgreSQL 16, Redis 7.4, Prometheus, Grafana, Nginx

---

## Quick Start (Local Development)

### 1. Prerequisites
- Node.js >= 20
- PostgreSQL 16 running locally (or via Docker)
- Optional: Redis 7 (if `REDIS_URL` is unreachable or unset, Socket.IO automatically falls back to the in-memory adapter)

### 2. Configure Environment
```bash
cd ai-operating-system
cp .env.example .env
```
Update `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and optionally `OPENAI_API_KEY`, `GITHUB_TOKEN`, `GOOGLE_ACCESS_TOKEN`, or `SMTP_HOST`.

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
# Terminal 1 (API on http://localhost:4000/api, Swagger on http://localhost:4000/api/docs, Metrics on /api/metrics)
npm run dev:api

# Terminal 2 (Web on http://localhost:5173)
npm run dev:web
```

### Demo Credentials (Seeded: 21 KarmaTech Members + 1 Isolated Tenant)
Password for all seeded accounts: `Password123!`

- **Owner (`KarmaTech Engineering Pune`):** `pranav.deshmukh@karmatech.in` (Pranav Deshmukh)
- **Admin:** `swayam.kulkarni@karmatech.in` (Swayam Kulkarni), `om.patil@karmatech.in` (Om Patil)
- **Project Manager:** `sahil.sharma@karmatech.in` (Sahil Sharma), `vikas.jadhav@karmatech.in` (Vikas Jadhav), `ananya.joshi@karmatech.in` (Ananya Joshi)
- **Team Members:** `rohan.chavan@karmatech.in`, `sneha.sawant@karmatech.in`, `aditya.nair@karmatech.in`, `karthik.iyer@karmatech.in`, `neha.verma@karmatech.in`, plus 10 more specialists across backend, frontend, QA, security, data, and cloud roles.
- **Isolated Tenant (`Deccan Labs`):** `meera.rao@deccanlabs.in` (Meera Rao)

---

## Running with Docker Compose (Full Stack + Monitoring)

```bash
cd ai-operating-system
cp .env.example .env
docker compose up --build -d
```

- **Web App:** http://localhost:3000
- **API & Swagger:** http://localhost:4000/api/docs
- **Prometheus Metrics Endpoint:** http://localhost:4000/api/metrics
- **Prometheus UI:** http://localhost:9090
- **Grafana Dashboard:** http://localhost:3001 (`admin` / `admin123`, pre-provisioned with `AI Operating System for Teams — API & Real-Time Overview`)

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
