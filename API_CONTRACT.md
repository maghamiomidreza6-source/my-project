# Technical Specification & API Contract
## Issue & Sprint Task Tracking System

---

## 1. Domain Entities & Resources

The platform models four core business resources:
1. **Authentication (`Auth`)**: Stateful session management (`signup`, `signin`, `signout`, `profile`).
2. **Users (`User`)**: Team members governed by RBAC roles (`member`, `manager`, `admin`) alongside organizational attributes (`department`, `jobTitle`).
3. **Tasks (`Task`)**: Work items (bugs, features, chores, docs) with 5-stage workflow states and assignee associations.
4. **Security Events (`SecurityEvent`)**: Audit telemetry stream accessible exclusively to administrators.

### Schemas

#### User Entity
| Field | Type | Required | Description | Example |
|---|---|---|---|---|
| `id` | `string` | Auto | Unique identifier | `"usr-201"` |
| `username` | `string` | Yes | Unique login handle | `"omid_admin"` |
| `fullName` | `string` | Yes | Full display name | `"Omid Reza Maghami"` |
| `email` | `string` | Yes | Unique corporate email address | `"omid@company.internal"` |
| `department` | `string` | Yes | Engineering department | `"Core Infrastructure"` |
| `jobTitle` | `string` | No | Organizational title | `"Platform Admin"` |
| `role` | `string` | Yes | RBAC tier (`member`, `manager`, `admin`) | `"admin"` |
| `createdAt` | `string` | Auto | ISO 8601 timestamp | `"2026-11-19T08:00:00.000Z"` |

*(Credentials are stored as PBKDF2-SHA512 salted hashes and stripped from all API responses.)*

#### Task Entity
| Field | Type | Required | Description | Example |
|---|---|---|---|---|
| `id` | `string` | Auto | Unique task identifier | `"TSK-101"` |
| `title` | `string` | Yes | Concise task summary | `"Optimize connection pool"` |
| `description` | `string` | No | In-depth technical context | `"Reduce latency under peak load"` |
| `type` | `string` | Yes | Enum: `BUG`, `FEATURE`, `TASK`, `DOCS` | `"FEATURE"` |
| `status` | `string` | Yes | Enum: `BACKLOG`, `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE` | `"IN_PROGRESS"` |
| `priority` | `string` | Yes | Enum: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` | `"HIGH"` |
| `assigneeId` | `string` | No | Foreign key referencing `User.id` | `"usr-203"` |
| `estimatedHours` | `number` | No | Estimated effort in hours | `12` |
| `tags` | `array[string]` | No | Categorical tags | `["performance", "db"]` |
| `createdAt` | `string` | Auto | ISO 8601 timestamp | `"2026-11-19T08:30:00.000Z"` |
| `updatedAt` | `string` | Auto | Last modification timestamp | `"2026-11-19T09:15:00.000Z"` |

---

## 2. API Contract Specification

Base Endpoint: `http://localhost:8080/api/v1`

| # | Domain | Method | Route | Allowed Roles | Description | Success | Error Statuses |
|---|---|---|---|---|---|---|---|
| 1 | **Health** | `GET` | `/health` | Public | Service uptime & liveness probe | `200 OK` | `500` |
| 2 | **Auth** | `POST` | `/auth/signup` | Public (Throttled) | Register new `member` account | `201 Created` | `400`, `403`, `409`, `429` |
| 3 | **Auth** | `POST` | `/auth/signin` | Public (Throttled) | Authenticate & issue session token | `200 OK` | `400`, `401`, `429` |
| 4 | **Auth** | `POST` | `/auth/signout` | Authenticated | Revoke current session token | `200 OK` | `401` |
| 5 | **Auth** | `GET` | `/auth/profile` | Authenticated | Return active user session DTO | `200 OK` | `401` |
| 6 | **Users** | `GET` | `/users` | `manager`, `admin` | List all team members | `200 OK` | `401`, `403` |
| 7 | **Users** | `GET` | `/users/:id` | Self / `manager` / `admin` | Fetch specific user by ID | `200 OK` | `401`, `403`, `404` |
| 8 | **Users** | `POST` | `/users` | `admin` | Provision new user with role | `201 Created` | `400`, `401`, `403`, `409` |
| 9 | **Users** | `PUT` | `/users/:id` | Self / `manager` / `admin` | Update profile attributes | `200 OK` | `400`, `401`, `403`, `404` |
| 10 | **Users** | `PATCH` | `/users/:id/permissions` | `admin` | Update RBAC role (`member`/`manager`/`admin`) | `200 OK` | `400`, `401`, `403`, `404` |
| 11 | **Users** | `DELETE` | `/users/:id` | `admin` | Remove user, revoke sessions & dissociate tasks | `204 No Content` | `401`, `403`, `404` |
| 12 | **Tasks** | `GET` | `/tasks` | `member`, `manager`, `admin` | Query tasks (type, status, priority, assignee) | `200 OK` | `401` |
| 13 | **Tasks** | `GET` | `/tasks/:id` | `member`, `manager`, `admin` | Fetch single task details | `200 OK` | `401`, `404` |
| 14 | **Tasks** | `POST` | `/tasks` | `manager`, `admin` | Create new task item | `201 Created` | `400`, `401`, `403`, `404` |
| 15 | **Tasks** | `PUT` | `/tasks/:id` | `manager`, `admin` | Comprehensive task update | `200 OK` | `400`, `401`, `403`, `404` |
| 16 | **Tasks** | `PATCH` | `/tasks/:id/status` | Assignee / `manager` / `admin` | Lifecycle status progression | `200 OK` | `400`, `401`, `403`, `404` |
| 17 | **Tasks** | `DELETE` | `/tasks/:id` | `manager`, `admin` | Remove task item | `204 No Content` | `401`, `403`, `404` |
| 18 | **Activity** | `GET` | `/tasks/:id/activity` | `member`, `manager`, `admin` | Fetch polymorphic issue comments & diagnostics | `200 OK` | `401`, `404` |
| 19 | **Activity** | `POST` | `/tasks/:id/activity` | Assignee / `manager` / `admin` | Append polymorphic comment or diagnostic entry | `201 Created` | `400`, `401`, `403`, `404` |
| 20 | **Security** | `GET` | `/security/events` | `admin` | Inspect security telemetry events | `200 OK` | `401`, `403` |
| 21 | **System** | `GET` | `/system/storage-health` | `admin` | View MySQL, Redis LRU cache, and MongoDB metrics | `200 OK` | `401`, `403` |
| 22 | **AI** | `POST` | `/ai/triage` | `member`, `manager`, `admin` (Throttled) | Classify raw issue report (PII-scrubbed) | `200 OK` | `400`, `401`, `429`, `502` |
| 23 | **AI** | `POST` | `/ai/summarize/:taskId` | `member`, `manager`, `admin` (Throttled) | Summarize issue & MongoDB activity thread | `200 OK` | `401`, `404`, `429`, `502` |
| 24 | **AI** | `POST` | `/ai/triage/:triageId/review` | `manager`, `admin` | Human-in-the-Loop accept/modify/dismiss gate | `200 OK` | `400`, `401`, `403`, `404` |
| 25 | **AI** | `GET` | `/ai/proposals` | `manager`, `admin` | Inspect AI triage proposals & review status | `200 OK` | `401`, `403` |

---

## 3. Sample Payloads

### `POST /api/v1/auth/signin`
**Request:**
```json
{
  "username": "omid_admin",
  "password": "YourStrongPassword123"
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "message": "Signed in successfully",
  "token": "b4e1f8...<hmac_session_token>",
  "data": {
    "id": "usr-201",
    "username": "omid_admin",
    "fullName": "Omid Reza Maghami",
    "email": "omid@company.internal",
    "department": "Core Infrastructure",
    "jobTitle": "Platform Admin",
    "role": "admin",
    "createdAt": "2026-11-19T08:00:00.000Z"
  }
}
```

### `POST /api/v1/tasks`
**Headers:** `Authorization: Bearer <manager_or_admin_session_token>`  
**Request:**
```json
{
  "title": "Implement Redis Caching Layer",
  "description": "Cache frequent task queries to reduce repository lookups",
  "type": "FEATURE",
  "status": "TODO",
  "priority": "HIGH",
  "assigneeId": "usr-203",
  "estimatedHours": 8,
  "tags": ["redis", "backend", "cache"]
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "message": "Task created successfully",
  "data": {
    "id": "TSK-1732000000002-512",
    "title": "Implement Redis Caching Layer",
    "description": "Cache frequent task queries to reduce repository lookups",
    "type": "FEATURE",
    "status": "TODO",
    "priority": "HIGH",
    "assigneeId": "usr-203",
    "estimatedHours": 8,
    "tags": ["redis", "backend", "cache"],
    "createdAt": "2026-12-05T13:45:00.000Z",
    "updatedAt": "2026-12-05T13:45:00.000Z"
  }
}
```

---

## 4. System Architecture Diagram

```mermaid
flowchart LR
    subgraph Clients["Front-End / Client Environment"]
        Web[Single Page Application]
        Postman[API Test Suite]
        CLI[cURL Client]
    end

    subgraph Host["Host Network"]
        Forwarder["Port Mapping: 8080:8080"]
    end

    subgraph Container["Containerized Backend (issue-tracker-backend)"]
        subgraph Pipeline["Security & HTTP Middleware Pipeline"]
            SecGuard["Security Headers & No-Fingerprint"]
            BodyJson["JSON Parser (64kb) & Input Sanitizer"]
            Throttle["Auth IP Throttle (429)"]
            RBAC["Session Auth & RBAC Guard"]
        end

        subgraph Dispatch["REST API Routing"]
            RouterHealth["/api/v1/health (Public)"]
            RouterAuth["/api/v1/auth"]
            RouterUsers["/api/v1/users"]
            RouterTasks["/api/v1/tasks"]
            RouterSec["/api/v1/security/events"]
        end

        subgraph Core["3-Tier Business Logic"]
            Controllers["Auth / User / Task / Security Controllers"]
            Services["AuthService / UserService / TaskService"]
        end

        subgraph SecurityCore["Security Modules"]
            PBKDF2["PBKDF2-SHA512 Hasher"]
            SessMgr["Stateful Session Store"]
            EvtTracker["Security Event Tracker"]
        end

        subgraph Persistence["Database / Repository Layer"]
            MemRepo["MemoryRepository (Users & Tasks FK Integrity)"]
        end
    end

    Web -->|HTTPS / JSON| Forwarder
    Postman -->|HTTP / JSON| Forwarder
    CLI -->|HTTP / JSON| Forwarder

    Forwarder --> Pipeline
    Pipeline --> Dispatch
    RouterHealth -->|200 Liveness| Pipeline
    RouterAuth --> Throttle --> Controllers
    RouterUsers --> RBAC --> Controllers
    RouterTasks --> RBAC --> Controllers
    RouterSec --> RBAC --> Controllers
    Controllers --> Services
    Services --> SecurityCore
    Services --> MemRepo
```
