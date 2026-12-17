# Architecture — AI Operating System for Teams (MVP)

## 1. Modular Monolith Structure

- **Frontend (`apps/web`)**: React 19 + TypeScript + Vite + Tailwind CSS + TanStack Query + Zustand + React Hook Form + Zod + Recharts + React Flow + Socket.IO Client.
- **Backend (`apps/api`)**: NestJS 11 + Prisma ORM + PostgreSQL + Passport JWT + Socket.IO Gateway + LangChain.js / LangGraph.js.
- **Shared Packages (`packages/shared-types`, `packages/validation`)**: Shared TypeScript enums/interfaces and Zod schemas used by both frontend and backend.

## 2. Multi-Tenant Data Isolation

- Every organization-scoped route accepts `:orgId` and is guarded by `OrgMemberGuard`, which verifies membership in `organization_members` and attaches `orgRole` to the request context.
- Every project-scoped service delegates access checks to `ProjectsService.ensureProjectAccess`, enforcing `organizationId` filtering and project membership verification for `MEMBER` roles.
- Socket.IO connections authenticate the JWT in `handleConnection` and verify both organization and project membership in `join:project` before admitting a client into `project:{projectId}`.

## 3. AI Boundaries & Safety

- `AiModule` is strictly decoupled from core CRUD modules.
- **AI Project Planner**: Runs a LangGraph `StateGraph` (`analyzeRequirements` -> `generateStructuredPlan` -> `validatePlan`), validates output with `aiProjectPlanSchema` (Zod) + cycle detection, and returns a draft JSON plan to the UI. Only after explicit user review and approval does `AiPlannerService.approveAndPersistPlan` write to PostgreSQL inside a Prisma transaction.
- **AI Project Assistant**: Uses `AiToolsService` to fetch authorized database records, answers deterministic queries directly from PostgreSQL without calling an LLM, and falls back to grounded LLM synthesis only when `OPENAI_API_KEY` is configured.

## 4. Future Expansion Seams

The following advanced capabilities can be added as new NestJS modules or adapters without rewriting core domain modules:
- **Multi-agent orchestration & RAG**: Add `KnowledgeModule` / pgvector tables and plug new nodes/tools into `AiModule`.
- **Event streaming (Kafka) & Redis scaling**: Replace or augment `ActivityService` and `EventsGateway` emitters with event-bus publishers and `@socket.io/redis-adapter`.
- **Integrations (GitHub, Google Calendar, Email)**: Subscribe to domain activity hooks in `ActivityService` / `NotificationsService`.
- **Critical path scheduling & advanced analytics**: Extend `DependenciesService` graph algorithms and `ProjectsService` aggregation queries.
- **Monitoring**: Add `/metrics` Prometheus exporter module alongside `HealthController`.
