# AI Operating System for Teams

> A full-stack, multi-tenant team collaboration, project governance, and AI-assisted delivery platform built with **TypeScript**, **React**, **NestJS**, **Prisma**, **PostgreSQL**, **Socket.IO + Redis**, **LangGraph.js**, and **Prometheus + Grafana**.

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7.4-DC382D?logo=redis&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph.js-0.2-1C3C3C)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

---

## Overview

**AI Operating System for Teams** unifies project execution, dependency scheduling, real-time team collaboration, enterprise governance, external developer integrations, and grounded AI assistance inside a single modular-monolith TypeScript platform.

Instead of letting an LLM mutate production tables directly, AI capabilities operate through **strictly bounded backend workflows**:
- **AI Project Planner** generates structured milestones, tasks, subtasks, priorities, and acyclic dependencies validated with **Zod**—requiring explicit human review and approval before transactional persistence.
- **AI Project Assistant** answers factual project status questions deterministically from live PostgreSQL queries and grounds optional LLM synthesis in authorized project snapshots.

---

## System Architecture

```mermaid
flowchart LR
    Web["React 19 + Vite SPA\n(TanStack Query, Zustand, React Flow, Recharts)"]
    API["NestJS 11 Modular Monolith\n(REST + Swagger + JWT + RBAC + Rate Limiting)"]
    WS["Socket.IO Gateway\n(JWT Auth + Room Membership Checks)"]
    Redis[("Redis 7.4\nSocket.IO Pub/Sub Adapter")]
    PG[("PostgreSQL 16\nPrisma ORM (17 Models)")]
    AI["LangGraph.js + LangChain.js\n(OpenAI-Compatible Provider + Zod)"]
    Ext["External Integrations\n(GitHub Webhooks, Google Calendar / .ICS, SMTP)"]
    Obs["Prometheus + Grafana\n(/api/metrics + Pre-provisioned Dashboards)"]

    Web -->|"HTTPS / REST + Bearer JWT"| API
    Web <-->|"WebSockets (Presence, Live Tasks & Comments)"| WS
    WS <-->|"Horizontal Scaling Pub/Sub"| Redis
    API -->|"Organization-Isolated Queries"| PG
    API -->|"Structured Planner & Grounded Q&A"| AI
    API <-->|"REST / Webhooks / SMTP"| Ext
    Obs -->|"Scrape Metrics"| API
```

---

## Core & Enterprise Functionalities

### 1. Authentication, Sessions & Security
- User registration, login, logout, and profile management (`fullName`, `jobTitle`, `avatarUrl`).
- Password hashing with **bcrypt** and stateless **JWT** access tokens paired with **SHA-256 hashed refresh-token rotation** stored in PostgreSQL (`refresh_tokens`).
- Active session inspection and revocation across devices.
- Global `JwtAuthGuard`, `Helmet` security headers, `ValidationPipe` DTO whitelisting, centralized `AllExceptionsFilter`, and endpoint-level rate limiting (`@nestjs/throttler`) with stricter quotas on `/auth/*` and `/ai/*`.

### 2. Multi-Tenant Organizations & Role-Based Access Control (RBAC)
- Full workspace isolation enforced at the guard and query layer (`OrgMemberGuard` + `RolesGuard`), ensuring one organization can never read or mutate another organization's records.
- Four hierarchical organization roles: **`OWNER`**, **`ADMIN`**, **`PROJECT_MANAGER`**, and **`MEMBER`**.
- Direct user addition, role management (protecting against removing the last Owner), email-targeted invitations, shareable invitation links (`/invite/:token`), and automated invitation email dispatch when SMTP is configured.
- Global cross-workspace search across projects, tasks, and team members.

### 3. Project Management & Live Dashboards
- Complete project lifecycle management: create, edit, archive, delete, assign project owner, manage project members, and track statuses (`PLANNED`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `ARCHIVED`) and priorities (`LOW`, `MEDIUM`, `HIGH`, `URGENT`).
- Real-time database-backed organization and project dashboards showing total, completed, pending, blocked, and overdue task counts, completion percentage, status distribution charts (**Recharts**), upcoming deadlines, and recent activity.

### 4. Task & Subtask Execution
- Complete task CRUD with subtasks (`parentTaskId`), assignees (validated against organization membership), start/due dates, estimated effort hours, milestones, and position ordering.
- Multiple views connected to real backend APIs:
  - **Kanban Board** with drag-and-drop status transitions across `To Do`, `In Progress`, `In Review`, `Blocked`, and `Completed`.
  - **Filterable & Sortable Task Table** with inline status, priority, and assignee updates, search, overdue filtering, and multi-column sorting.
  - **Task Detail View** with full metadata editor, subtask checklist, `@mention` comments, dependency links, and downstream delay impact panel.

### 5. Dependency Graph, Impact Analysis & Critical Path Method (CPM)
- Interactive **React Flow** (`@xyflow/react`) dependency visualization with deterministic layered topological layout.
- Automatic **circular dependency prevention** (BFS reachability check before edge creation) and blocked-task detection when predecessors remain incomplete.
- **Deterministic Downstream Delay Impact:** Traces all transitive successor tasks affected if an upstream task slips (e.g., `Task A → Task B → Task C` identifies `B` at hop 1 and `C` at hop 2).
- **Critical Path Method (CPM) Scheduling:** Forward and backward pass calculation computing Early Start (`ES`), Early Finish (`EF`), Late Start (`LS`), Late Finish (`LF`), float/slack hours, total project duration, and visual critical-path highlighting.

### 6. Real-Time Collaboration, Comments & Notifications
- **Socket.IO Gateway** with JWT handshake authentication, organization/project membership verification before joining `project:{projectId}` rooms, and **Redis Pub/Sub Adapter** (`@socket.io/redis-adapter`) for horizontal scaling (with automatic in-memory fallback when Redis is absent).
- Live broadcasts for task creation/updates/deletion, dependency changes, task comments, personal notification delivery, and active online presence indicators.
- Task comments with automatic `@Name` / `@email` mention resolution.
- In-app **Notification Center** for task assignments, updates, comments, user mentions, approaching deadlines, and overdue tasks—with unread counters, mark-as-read, mark-all-read, and deadline sync.

### 7. AI Project Planner & Grounded Project Assistant
- **AI Project Planner (`LangGraph.js` + `Zod`):**
  - Multi-step `StateGraph` (`analyzeRequirements` → `generateStructuredPlan` → `validatePlan`) generating milestones, tasks, subtasks, priorities, effort estimates, day offsets, and acyclic dependencies.
  - Strict Zod validation (`aiProjectPlanSchema`) and cycle rejection before displaying an **editable preview UI** where teams can modify, add, or remove tasks before approving transactional persistence into PostgreSQL.
- **Grounded Project Assistant:**
  - Deterministic database query handlers for completion percentage, overdue tasks, blocked tasks, member-assigned workloads, and project summaries (works even with no LLM key configured).
  - OpenAI-compatible LLM reasoning strictly grounded in the authorized project JSON snapshot when `OPENAI_API_KEY` is provided.

### 8. External Integrations (GitHub, Google Calendar & Email/SMTP)
- **GitHub:** Link pull requests and issues to projects/tasks, sync live PR/issue state via the GitHub REST API, and handle **HMAC-SHA256-verified GitHub webhooks** (`POST /api/integrations/github/webhook/:orgId`) that automatically mark linked tasks `COMPLETED` on PR merge or issue close.
- **Google Calendar:** Export any project's deadlines and task schedule as an **RFC 5545 `.ics` calendar feed**, or push individual task events directly to Google Calendar REST API v3.
- **Email / SMTP:** Configurable per-organization or global **Nodemailer** SMTP integration powering team invitation emails and SMTP health verification, with masked secret handling in the UI.

### 9. Approval Workflows, Compliance Audit Trail & Analytics
- **Multi-Step Approval Workflows:** Configurable role-gated approval chains (e.g., `PROJECT_MANAGER → ADMIN → OWNER`) for projects, tasks, AI plans, and scope/budget changes, supporting `Approve`, `Request Changes`, and `Reject` decisions with reviewer comments and notifications.
- **Governance Audit Logging:** Immutable audit records (`INFO`, `WARNING`, `CRITICAL`) capturing before/after state snapshots for role changes, member removals, and approval decisions, searchable with **CSV export**.
- **Organization Analytics:** 14-day task velocity trend (created vs. completed), team workload distribution charts, project health scorecards (`HEALTHY`, `AT_RISK`, `CRITICAL`), and approval turnaround metrics.

### 10. Observability (Prometheus + Grafana)
- Instrumented NestJS HTTP interceptor and WebSocket gateway exporting Prometheus metrics at `/api/metrics` (`aios_http_requests_total`, `aios_http_request_duration_seconds`, `aios_websocket_connections_active`, `aios_ai_requests_total`, `aios_integration_events_total`, and Node.js runtime metrics).
- Pre-configured **Prometheus** scrape config and **Grafana** dashboard provisioning (`AI Operating System for Teams — API & Real-Time Overview`).

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, React Router v7, TanStack Query v5, Zustand v5, React Hook Form, Zod, Recharts, React Flow (`@xyflow/react`), Axios, Lucide React, Socket.IO Client |
| **Backend** | Node.js 22, TypeScript, NestJS 11, Passport JWT, bcrypt, Prisma ORM, Socket.IO, `@socket.io/redis-adapter`, ioredis, Nodemailer, `prom-client`, Swagger/OpenAPI, `@nestjs/throttler`, Helmet |
| **AI & Validation** | LangChain.js (`@langchain/core`, `@langchain/openai`), LangGraph.js (`@langchain/langgraph`), Zod (`@ai-os/validation`), OpenAI-compatible LLM provider |
| **Database & Cache** | PostgreSQL 16 (17 Prisma models, relational foreign keys & composite indexes), Redis 7.4 |
| **Monitoring & Infra** | Docker, Docker Compose, Nginx, Prometheus v3.2, Grafana 11.5 |
| **Testing** | Jest + ts-jest (Backend), Vitest + Testing Library + jsdom (Frontend) |

---

## Database Schema Overview

Defined in [prisma/schema.prisma](prisma/schema.prisma) with SQL migrations in [prisma/migrations](prisma/migrations):

- **Identity & Access:** `User`, `RefreshToken`, `Organization`, `OrganizationMember`, `Invitation`
- **Delivery & Collaboration:** `Project`, `ProjectMember`, `Task` (self-referential subtasks), `TaskDependency`, `TaskComment`, `Notification`, `ActivityLog`
- **Governance & Integrations:** `IntegrationConfig`, `GitHubLink`, `ApprovalRequest`, `ApprovalStep`, `AuditLog`

---

## Application Pages & Backend Modules

### Frontend Pages (`apps/web`)
| Route | Page | Purpose |
|---|---|---|
| `/login`, `/register`, `/invite/:token` | Auth & Invite | JWT authentication, registration, and invitation acceptance |
| `/dashboard` | Workspace Overview | Organization KPIs, status chart, upcoming deadlines, activity |
| `/projects` | Project List | Search, filter, create, archive, and delete projects |
| `/projects/:projectId` | Project Details | Project metrics, team roster, `.ics` export, and quick links |
| `/projects/:projectId/board` | Kanban Board | Drag-and-drop workflow columns + online presence |
| `/projects/:projectId/tasks` | Task Table | Filtering, sorting, search, and inline editing |
| `/projects/:projectId/tasks/:taskId` | Task Details | Full editor, subtasks, `@mention` comments, delay impact |
| `/projects/:projectId/dependencies` | Dependency & CPM Graph | React Flow DAG, cycle prevention, CPM slack table |
| `/projects/:projectId/activity` | Project Activity | Chronological project audit timeline |
| `/ai/planner` | AI Project Planner | LangGraph plan generation, editable preview, transactional approval |
| `/ai/assistant` | AI Assistant | Deterministic & LLM-grounded project Q&A |
| `/approvals` | Approval Workflows | Multi-step role-gated sign-offs |
| `/analytics` | Analytics & Audit | Velocity charts, workload balance, health scorecards, CSV audit export |
| `/integrations` | Integrations | GitHub, Google Calendar / `.ICS`, and SMTP configuration |
| `/notifications` | Notifications | Unread filters, mark read, deadline check |
| `/settings/organization`, `/team`, `/profile` | Admin & Profile | Org settings, member/role management, user sessions |

### Backend Modules (`apps/api`)
`AuthModule` · `UsersModule` · `OrganizationsModule` · `MembersModule` · `ProjectsModule` · `TasksModule` · `DependenciesModule` · `CommentsModule` · `NotificationsModule` · `ActivityModule` · `AiModule` · `IntegrationsModule` · `ApprovalsModule` · `AuditModule` · `AnalyticsModule` · `MetricsModule` · `GatewaysModule`

---

## Repository Structure

```text
ai-operating-system/
├── apps/
│   ├── api/                        # NestJS 11 REST + Socket.IO + LangGraph backend
│   │   ├── src/
│   │   │   ├── common/             # Guards (JWT, OrgMember, Roles), decorators, exception filter
│   │   │   ├── config/             # Typed environment configuration
│   │   │   ├── database/           # PrismaService
│   │   │   ├── gateways/           # Socket.IO gateway & RedisIoAdapter
│   │   │   ├── modules/            # Domain, AI, Integrations, Approvals, Audit, Analytics, Metrics
│   │   │   └── __tests__/          # Jest unit & domain test suites
│   │   └── Dockerfile
│   └── web/                        # React 19 + Vite + Tailwind frontend
│       ├── src/
│       │   ├── app/                # Router & React Query provider
│       │   ├── components/         # UI primitives, badges, loading/error/empty states
│       │   ├── features/           # Feature modules for all 19 routes
│       │   ├── hooks/              # Socket.IO real-time hook
│       │   ├── layouts/            # AppLayout (sidebar, org/project switchers, search, notifications)
│       │   ├── services/           # Axios client (auto JWT refresh) & typed API endpoints
│       │   └── stores/             # Persisted Zustand auth & active workspace store
│       ├── nginx.conf
│       └── Dockerfile
├── packages/
│   ├── shared-types/               # Shared enums & TypeScript contracts
│   └── validation/                 # Shared Zod validation schemas
├── prisma/
│   ├── schema.prisma               # PostgreSQL data model (17 models)
│   ├── migrations/                 # Versioned SQL migrations
│   └── seed.ts                     # 21-member realistic team + isolated tenant seed
├── monitoring/
│   ├── prometheus/                 # Prometheus scrape configuration
│   └── grafana/                    # Provisioned datasource & overview dashboard JSON
├── docs/
│   └── ARCHITECTURE.md             # Architecture & future expansion notes
├── scripts/
│   └── dev-setup.ps1               # Windows PowerShell bootstrap script
├── docker-compose.yml              # Postgres, Redis, API, Web, Prometheus, Grafana
├── .env.example
└── package.json
```

---

## Testing & Verification

| Check | Command | Coverage |
|---|---|---|
| **Type Checking** | `npm run typecheck` | All 4 workspaces (`shared-types`, `validation`, `api`, `web`) |
| **Linting** | `npm run lint` | ESLint across backend and frontend |
| **Unit & Component Tests** | `npm run test` | Backend Jest (Auth, Cross-Tenant Isolation, CRUD, Cycles, CPM, Approvals, GitHub Webhooks, Calendar `.ics`, Prometheus metrics, AI Zod validation) & Frontend Vitest (Login, Project creation, Task CRUD, AI plan approval) |
| **Production Build** | `npm run build` | Shared packages, NestJS build, and Vite production bundle |

---

## Quick Start (Local or Docker)

<details>
<summary><strong>Option A: Full Stack with Docker Compose (Postgres, Redis, API, Web, Prometheus, Grafana)</strong></summary>

```bash
cd ai-operating-system
cp .env.example .env
docker compose up --build -d
docker compose exec api npx tsx prisma/seed.ts
```

- **Web App:** `http://localhost:3000`
- **API & Swagger Docs:** `http://localhost:4000/api/docs`
- **Prometheus:** `http://localhost:9090` (scraping `/api/metrics`)
- **Grafana:** `http://localhost:3001` (`admin` / `admin123`)

</details>

<details>
<summary><strong>Option B: Local Node.js Development</strong></summary>

```bash
cd ai-operating-system
cp .env.example .env
npm install
npm run build:packages
npm run prisma:generate
npm run prisma:migrate:deploy
npm run prisma:seed
npm run dev:api   # http://localhost:4000/api
npm run dev:web   # http://localhost:5173
```

**Seeded Workspace (`KarmaTech Engineering Pune`, 21 accounts across roles, password `Password123!`):**
- Owner: `pranav.deshmukh@karmatech.in` · Admins: `swayam.kulkarni@karmatech.in`, `om.patil@karmatech.in`
- Project Managers: `sahil.sharma@karmatech.in`, `vikas.jadhav@karmatech.in`, `ananya.joshi@karmatech.in`
- Isolated Tenant (`Deccan Labs`): `meera.rao@deccanlabs.in`

</details>
