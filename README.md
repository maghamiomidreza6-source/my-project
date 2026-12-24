# Issue & Task Tracker API Service

> **Repository:** `maghamiomidreza6-source/my-project`  
> **Architecture:** 3-Tier Layered Architecture + Security Guards (`Controllers -> Services -> Repositories`)  
> **Tech Stack:** Node.js, Express, Docker, PBKDF2-SHA512, Stateful Sessions, RBAC

A production-oriented REST API engineered for agile sprint tracking, issue lifecycle management, and team collaboration. Built with strict role-based security (`member`, `manager`, `admin`), revocable stateful sessions, automated QA & GitLab CI pipelines, and Docker containerization.

---

## Core Capabilities

- **Stateful Authentication & PBKDF2-SHA512 Security:** Salted 100,000-iteration PBKDF2 password hashing, HMAC-bound revocable session tokens (`/signup`, `/signin`, `/signout`, `/profile`), and immediate session revocation upon sign-out or account removal.
- **Role-Based Access Control (RBAC):** Tiered authorization for **`member`**, **`manager`**, and **`admin`**, including horizontal assignee ownership checks on issue status transitions.
- **Issue Lifecycle Workflows:** Supports `BUG`, `FEATURE`, `TASK`, and `DOCS` items progressing across `BACKLOG -> TODO -> IN_PROGRESS -> IN_REVIEW -> DONE`, with priority tagging and estimated effort tracking.
- **Defensive Hardening:** Fixed-window IP throttling (`429`), recursive prototype-pollution sanitization, `64kb` body caps, HSTS/CSP security headers, and admin security telemetry (`/api/v1/security/events`).

---

## System Architecture Breakdown

| Layer | Component | Responsibility |
|---|---|---|
| **Front-End** | Client Applications & Consumers | Web dashboards, mobile clients, or Postman/cURL tools communicating over JSON HTTP/HTTPS requests. |
| **API** | Versioned REST Interface (`/api/v1/*`) | Strict endpoint contracts, Bearer session headers, query filtering, and semantic HTTP status codes (`200`–`429`). |
| **Back-End** | 3-Tier Node.js / Express Service | Security pipeline (headers, payload sanitizer, throttle, RBAC guard), controllers, domain services (`AuthService`, `UserService`, `TaskService`), and session manager. |
| **Database** | Indexed Repository Layer | `MemoryRepository` enforcing unique usernames/emails, secret stripping (`passwordHash` omission), and cascading task dissociation on user deletion. |

```mermaid
flowchart TD
    subgraph Ingress["Front-End & Networking"]
        ClientApp["Client Application / SPA / CLI"]
        PortForward["Host Port Forwarding (8080:8080)"]
    end

    subgraph ServiceContainer["Container Runtime (issue-tracker-app)"]
        subgraph Middlewares["Security & Middleware Pipeline"]
            SecHeaders["HSTS / CSP / X-Frame-Options"]
            Sanitizer["Payload Sanitizer & 64kb Limit"]
            Throttle["Auth Throttle (429 Guard)"]
            RBAC["Stateful Session & RBAC Guard"]
        end

        subgraph Routes["REST API Tier"]
            HealthRoute["/api/v1/health"]
            AuthRouter["/api/v1/auth"]
            UserRouter["/api/v1/users"]
            TaskRouter["/api/v1/tasks"]
            SecRouter["/api/v1/security/events"]
        end

        subgraph Services["Back-End Controllers & Domain Services"]
            AuthSvc["AuthService (PBKDF2 + Sessions)"]
            UserSvc["UserService (RBAC & Profiles)"]
            TaskSvc["TaskService (Workflow & Ownership)"]
            EvtSvc["SecurityEventTracker"]
        end

        subgraph Repository["Database / Repository Tier"]
            MemRepo["MemoryRepository (Users & Tasks)"]
        end
    end

    ClientApp -->|HTTP/HTTPS Request| PortForward
    PortForward --> Middlewares
    Middlewares --> Routes
    AuthRouter --> Throttle --> AuthSvc
    UserRouter --> RBAC --> UserSvc
    TaskRouter --> RBAC --> TaskSvc
    SecRouter --> RBAC --> EvtSvc
    AuthSvc --> MemRepo
    UserSvc --> MemRepo
    TaskSvc --> MemRepo
```

---

## API Specification

Base URL: `http://localhost:8080/api/v1`

| # | Resource | Method | Endpoint | Allowed Roles | Success Status | Error Codes |
|---|---|---|---|---|---|---|
| 1 | **System** | `GET` | `/health` | Public | `200 OK` | `500` |
| 2 | **Auth** | `POST` | `/auth/signup` | Public (Throttled) | `201 Created` | `400`, `403`, `409`, `429` |
| 3 | **Auth** | `POST` | `/auth/signin` | Public (Throttled) | `200 OK` | `400`, `401`, `429` |
| 4 | **Auth** | `POST` | `/auth/signout` | Authenticated | `200 OK` | `401` |
| 5 | **Auth** | `GET` | `/auth/profile` | Authenticated | `200 OK` | `401` |
| 6 | **Users** | `GET` | `/users` | `manager`, `admin` | `200 OK` | `401`, `403` |
| 7 | **Users** | `GET` | `/users/:id` | Self / `manager` / `admin` | `200 OK` | `401`, `403`, `404` |
| 8 | **Users** | `POST` | `/users` | `admin` | `201 Created` | `400`, `401`, `403`, `409` |
| 9 | **Users** | `PUT` | `/users/:id` | Self / `manager` / `admin` | `200 OK` | `400`, `401`, `403`, `404` |
| 10 | **Users** | `PATCH` | `/users/:id/permissions` | `admin` | `200 OK` | `400`, `401`, `403`, `404` |
| 11 | **Users** | `DELETE` | `/users/:id` | `admin` | `204 No Content` | `401`, `403`, `404` |
| 12 | **Tasks** | `GET` | `/tasks` | `member`, `manager`, `admin` | `200 OK` | `401` |
| 13 | **Tasks** | `GET` | `/tasks/:id` | `member`, `manager`, `admin` | `200 OK` | `401`, `404` |
| 14 | **Tasks** | `POST` | `/tasks` | `manager`, `admin` | `201 Created` | `400`, `401`, `403`, `404` |
| 15 | **Tasks** | `PUT` | `/tasks/:id` | `manager`, `admin` | `200 OK` | `400`, `401`, `403`, `404` |
| 16 | **Tasks** | `PATCH` | `/tasks/:id/status` | Assignee / `manager` / `admin` | `200 OK` | `400`, `401`, `403`, `404` |
| 17 | **Tasks** | `DELETE` | `/tasks/:id` | `manager`, `admin` | `204 No Content` | `401`, `403`, `404` |
| 18 | **Activity** | `GET` | `/tasks/:id/activity` | `member`, `manager`, `admin` | `200 OK` | `401`, `404` |
| 19 | **Activity** | `POST` | `/tasks/:id/activity` | Assignee / `manager` / `admin` | `201 Created` | `400`, `401`, `403`, `404` |
| 20 | **Security** | `GET` | `/security/events` | `admin` | `200 OK` | `401`, `403` |
| 21 | **System** | `GET` | `/system/storage-health` | `admin` | `200 OK` | `401`, `403` |
| 22 | **AI** | `POST` | `/ai/triage` | `member`, `manager`, `admin` | `200 OK` | `400`, `401`, `429`, `502` |
| 23 | **AI** | `POST` | `/ai/summarize/:taskId` | `member`, `manager`, `admin` | `200 OK` | `401`, `404`, `429`, `502` |
| 24 | **AI** | `POST` | `/ai/triage/:triageId/review` | `manager`, `admin` | `200 OK` | `400`, `401`, `403`, `404` |
| 25 | **AI** | `GET` | `/ai/proposals` | `manager`, `admin` | `200 OK` | `401`, `403` |

> Full schemas and payload examples are documented in [`API_CONTRACT.md`](./API_CONTRACT.md).

---

## Security & RBAC Governance

- **Role Matrix (`member`, `manager`, `admin`):**
  - `member`: Self-registration/sign-in/sign-out, read tasks, transition status and append activity notes on assigned tasks only, and update own non-role profile attributes.
  - `manager`: Full sprint task CRUD (`POST`, `PUT`, `PATCH`, `DELETE`) and team member lookup/management (excluding admin accounts and role changes).
  - `admin`: Account provisioning, permission assignments (`PATCH /users/:id/permissions`), account deletion with session revocation, storage telemetry (`/system/storage-health`), and security events (`/security/events`).
- **Threat Review:** Detailed sensitive endpoints classification and five threat/mitigation analyses are maintained in [`docs/SECURITY_REVIEW.md`](./docs/SECURITY_REVIEW.md).

---

## Polyglot Data Architecture

Persistence is segmented across three dedicated storage tiers (defined in [`docker-compose.yml`](./docker-compose.yml) and [`db/migrations/001_init.sql`](./db/migrations/001_init.sql)):

- **Transactional Core (MySQL 8.4 InnoDB):** Stores relational `users`, `tasks`, `task_tags`, and `security_events` with ACID consistency and `FOREIGN KEY` constraints.
- **Bounded LRU Cache & Sessions (Redis 7):** Serves `GET /api/v1/tasks` via LRU/TTL caching (`X-Cache-Status: HIT | MISS | BYPASS` via `?fresh=true`), active session storage, and IP throttle counters.
- **Polymorphic Activity & Diagnostics (MongoDB 7):** Stores variable comments and runtime diagnostic snapshots via `/api/v1/tasks/:id/activity`.

> Complete data separation rules, technology selection reasoning, and read/write flow diagram are documented in [`docs/DATA_ARCHITECTURE.md`](./docs/DATA_ARCHITECTURE.md).

---

## QA Testing & GitLab CI/CD Pipeline

- **CI Pipeline (`.gitlab-ci.yml`):** Multi-stage workflow (`prepare` -> `test` -> `security_audit` -> `docker_package` -> `container_verify`).
- **Test Gate:** Configured with `allow_failure: false` — any failing unit, integration, or security check halts the pipeline and prevents Docker image packaging.
- **Test Blueprint:** Six structured QA test scenarios (`QA-101`–`QA-106`), Mermaid pipeline flow, and Docker linkage are documented in [`docs/QA_AND_DEVOPS.md`](./docs/QA_AND_DEVOPS.md).

---

## AI Triage, Summarizer & Workbench UI

The platform provides guarded LLM triage and thread summarization backed by an interactive web console (`public/`):

- **Server-Side LLM Client (`src/ai/llmClient.js`):** Keeps `LLM_API_KEY` exclusively on the server (never leaked to Front-End scripts) with an automatic offline deterministic engine fallback.
- **PII Scrubber (`src/ai/piiScrubber.js`):** Masks API keys, JWTs/session tokens, secret assignments, emails, IPv4 addresses, and phone numbers prior to outbound inference.
- **Strict Response Validator (`src/ai/responseValidator.js`):** Enforces exact enum, array, and integer bounds (`HTTP 502` on format errors).
- **Human-in-the-Loop Gate:** Proposals wait in `AWAITING_HUMAN_APPROVAL` until a `manager` or `admin` explicitly accepts, modifies, or dismisses them via `/api/v1/ai/triage/:triageId/review`.
- **Interactive Workbench & Demo Script:** Browse `http://localhost:8080/` or run `npm run demo` to execute the end-to-end showcase.

> Detailed AI prompt templates, validation schemas, risk mitigations, and full architecture brief are documented in [`docs/AI_FEATURE_DESIGN.md`](./docs/AI_FEATURE_DESIGN.md) and [`docs/ARCHITECTURE_PRESENTATION.md`](./docs/ARCHITECTURE_PRESENTATION.md).

---

## Containerization & Port Mapping

```bash
# 1. Build the Docker image
docker build -t issue-tracker-backend:latest .

# 2. Run the container with port mapping
docker run -d -p 8080:8080 --name issue-tracker-app issue-tracker-backend:latest

# 3. Check container status & logs
docker ps
docker logs issue-tracker-app

# 4. Verify health & signup
curl http://localhost:8080/api/v1/health
curl -X POST http://localhost:8080/api/v1/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"username":"demo_dev","fullName":"Demo Dev","email":"demo@company.internal","password":"Password123"}'

# 5. Stop and clean up
docker stop issue-tracker-app
docker rm issue-tracker-app
```

Run via Docker Compose:
```bash
docker compose up -d
```

---

## Git Workflow & Branching

- **`main`**: Production-ready release branch.
- **Feature Branches:** `feature/issue-tracking-core`, `feature/qa-pipeline-automation`, `feature/rbac-security-hardening`, `feature/polyglot-data-layer`, and `feature/ai-triage-and-summarizer` merged using Conventional Commits.

---

## Local Development & Testing

```bash
# Copy environment template
cp .env.example .env

# Install dependencies
npm install

# Run unit, integration & security tests
npm test

# Run tests with code coverage report
npm run test:coverage

# Run automated end-to-end AI triage & summarizer demo
npm run demo

# Launch in development mode
npm run dev
```
