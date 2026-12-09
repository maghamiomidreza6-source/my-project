# Data Architecture & Polyglot Persistence Blueprint

`issue-tracker-backend` separates storage responsibilities across three purpose-built engines—**MySQL 8.4**, **Redis 7**, and **MongoDB 7**—matching each workload to its relational integrity, latency, and schema-flexibility requirements.

---

## 1. Separation of Storage Responsibilities

| Tier | Stored Data | Engine | Rationale & Guarantees |
|---|---|---|---|
| **Transactional Core (Primary Data)** | `users`, `tasks`, `task_tags`, `security_events`, RBAC role assignments, foreign-key references | **SQL (MySQL 8.4 InnoDB)** | Strict `ENUM` validation, `UNIQUE` username/email keys, cascading referential rules (`ON DELETE SET NULL`), and durable ACID transactions. |
| **Ephemeral & Cache Tier** | Filtered issue query caches (`issues:list:*`, `issues:item:*`), active revocable user sessions, fixed-window IP throttle buckets | **Key-Value (Redis 7)** | Sub-millisecond reads with bounded LRU capacity (`maxEntries=250`), `TTL` expiry (`45s`), and `?fresh=true` bypass; **never replaces durable database backups**. |
| **Polymorphic / Variable Tier** | Issue comments, diagnostic snapshots (`COMMENT`, `DIAGNOSTIC`, `SYSTEM_NOTE`), arbitrary stack/runtime payload objects | **Document DB (MongoDB 7)** | Schema-less nested documents stored per `taskId`, supporting varying diagnostic shapes between `BUG`, `FEATURE`, `TASK`, and `DOCS` issues. |

---

## 2. Technology Selection Reasoning

### 1. Why MySQL 8.4 for Primary Transactional Entities
- **Entity Relationships & Constraints:** Sprint issues link directly to team members (`tasks.assignee_id -> users.id`) and normalized tags (`task_tags.task_id -> tasks.id`). MySQL InnoDB guarantees referential integrity and prevents orphaned references (`db/migrations/001_init.sql`).
- **ACID Consistency:** Role permission updates (`PATCH /users/:id/permissions`), account deletion with task dissociation, and issue workflow transitions require strong transactional guarantees.
- **Composite Indexing:** Sprint queries filter heavily by `(status, priority)` and `assignee_id`, matching composite B-tree indexes cleanly.

### 2. Why Redis 7 for Caching, Sessions & Throttling
- **Read Acceleration with Bounded Memory:** `TaskService.listTasksCached` and `getTaskCached` inspect Redis first (`X-Cache-Status: HIT | MISS | BYPASS`) and cap memory growth via LRU eviction + TTL expiration, preventing unbounded RAM exhaustion.
- **Revocable Sessions & Throttles:** Unlike stateless tokens, stateful sessions (`/auth/signin`, `/auth/signout`) and IP throttle windows naturally leverage Redis atomic key-value lookups and automatic TTL expiry.
- **Persistence Boundary:** Redis is treated strictly as an ephemeral accelerator; all task mutations (`POST`, `PUT`, `PATCH`, `DELETE`) invalidate `issues:*` keys immediately, while MySQL remains the single source of truth.

### 3. Why MongoDB 7 for Variable Activity & Diagnostic Payloads
- **Dynamic Payload Shapes:** A `BUG` diagnostic entry may include `{ browser, os, stackTrace, memoryMb }`, whereas a `FEATURE` review comment may contain `{ reviewerChecklist, figmaLink }`. MongoDB stores these polymorphic structures cleanly via `/api/v1/tasks/:id/activity` without polluting relational schemas.

---

## 3. Polyglot Read/Write & Cache Flow Diagram

```mermaid
flowchart LR
    Client(["Client / SPA / CLI"]) --> API["Express 3-Tier API (:8080)"]

    API -->|"GET /tasks (unless ?fresh=true)"| Redis["Redis 7 Tier<br/>(LRU Cache + Sessions + Throttles)"]
    Redis -->|"X-Cache-Status: HIT"| API
    Redis -.->|"X-Cache-Status: MISS"| MySQL["MySQL 8.4 Core Tier<br/>(Users, Tasks, Tags, Events)"]
    MySQL -->|"Populate Cache (LRU + 45s TTL)"| Redis

    API -->|"Write / Status Mutation"| MySQL
    API -->|"Invalidate Pattern (issues:*)"| Redis

    API -->|"GET/POST /tasks/:id/activity"| Mongo["MongoDB 7 Document Tier<br/>(Comments & Variable Diagnostics)"]
    API -->|"Auth Signin / Signout / Throttle"| Redis
```

---

## 4. Decision Matrix & Operational Tradeoffs

| Criterion | MySQL 8.4 (Primary) | Redis 7 (Cache / State) | MongoDB 7 (Variable Docs) |
|---|---|---|---|
| **Schema Rigidity** | Fixed relational DDL (`ENUM`, FKs) | Schemaless Key-Value | Flexible JSON/BSON documents |
| **Durability** | Full ACID + disk redo logs | In-memory (AOF optional, volatile) | Durable document journaling |
| **Access Pattern** | Multi-column filtered queries & joins | Exact key lookups & atomic counters | Append-heavy timelines per `taskId` |
| **Operational Overhead** | Low–Moderate (migrations via SQL) | Low (single cache cluster) | Moderate (adds secondary DB engine) |

> **Scaling Tradeoff:** Standalone containers (`docker run -p 8080:8080`) run cleanly out-of-the-box with built-in storage adapters for local testing, whereas [`docker-compose.yml`](../docker-compose.yml) provisions dedicated `mysql`, `redis`, and `mongo` containers with persistent volumes (`mysql_data`, `redis_sessions`, `mongo_docs`) for multi-service environments.
