# System Architecture & Technical Presentation

---

## 1. System Purpose & Goals

`issue-tracker-backend` provides a multi-tiered sprint issue tracking platform combining structured team workflows, defense-in-depth security, polyglot persistence, automated QA/CI pipelines, and guarded AI triage & summarization.

---

## 2. Full-Stack Architecture

```text
Front-End Workbench ──► Versioned REST API ──► Security & RBAC Guards ──► 3-Tier Services ──► Polyglot Data Layer ──► Docker & GitLab CI ──► AI Triage & Summarizer
```

| Layer | Implementation & Artifacts | Responsibility |
|---|---|---|
| **Front-End Workbench** | `public/index.html`, `public/client.js`, `public/theme.css` | Self-contained web console served under strict `Content-Security-Policy: default-src 'self'` with zero embedded secrets. |
| **REST API** | `src/routes/`, `src/controllers/`, `API_CONTRACT.md` | Versioned `/api/v1/*` routes for Auth, Users, Tasks, Polymorphic Activity, Security Telemetry, System Health, and AI Triage. |
| **Security & Sessions** | `PBKDF2-SHA512`, Stateful `SessionManager`, `rbacGuard`, `throttle` | Revocable HMAC-signed sessions, `member`/`manager`/`admin` RBAC, fixed-window throttling (`429`), and prototype-pollution guards. |
| **Polyglot Data Layer** | MySQL DDL (`db/migrations/001_init.sql`), Redis LRU (`redisCacheAdapter.js`), MongoDB Activity (`mongoActivityStore.js`) | Isolates ACID transactional entities, capacity-bounded LRU/TTL caching (`HIT \| MISS \| BYPASS`), and schema-flexible diagnostic feeds. |
| **Containerization & CI/CD** | `Dockerfile`, `docker-compose.yml`, `.gitlab-ci.yml` | Multi-container stack (`issue-tracker-api`, `mysql`, `redis`, `mongo`) gated by `allow_failure: false` test checks and live container smoke probes. |
| **AI Workbench** | `src/ai/`, `docs/AI_FEATURE_DESIGN.md` | PII-scrubbed triage & thread summarization with strict JSON schema validation and mandatory Human-in-the-Loop approval. |

---

## 3. Git Development Workflow

All capabilities were developed on isolated feature branches and merged via `--no-ff` commits into `main`:
1. `feature/issue-tracking-core` — 3-tier core API, contract specification, and containerization.
2. `feature/qa-pipeline-automation` — Repository/service unit tests, QA matrix, and GitLab CI/CD pipeline.
3. `feature/rbac-security-hardening` — PBKDF2 hashing, revocable sessions, RBAC, IP throttling, and security review.
4. `feature/polyglot-data-layer` — MySQL 8.4 DDL, bounded Redis LRU cache, and MongoDB polymorphic activity store.
5. `feature/ai-triage-and-summarizer` — PII-scrubbed AI triage & thread summarizer, Human-in-the-Loop review gate, and Workbench UI.

---

## 4. Verification & Security Highlights

- **Automated Test Suite (`npm run test:coverage`):** Covers unit tests (`repository`, `taskService`, `userService`, `passwordHasher`, `sessionManager`, `redisCacheAdapter`, `mongoActivityStore`, `piiScrubber`, `responseValidator`, `llmClient`) and end-to-end HTTP security/AI/storage integration scenarios.
- **Zero-Trust Boundaries:** Client inputs and LLM outputs are both treated as untrusted, sanitized/validated server-side, and never persisted without explicit human confirmation.

---

## 5. Future Evolution

1. **Managed Persistence Drivers:** Bind `mysql2`, `redis`, and `mongodb` connection pools directly into the repository/storage adapters for horizontal multi-instance deployments.
2. **Webhook & Notification Dispatchers:** Trigger asynchronous Slack/email alerts when AI triage classifies incoming issues as `CRITICAL`.
3. **Evaluation Telemetry:** Track human acceptance vs. override rates across AI triage proposals to refine prompt templates over time.
