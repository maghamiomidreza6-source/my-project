# Security Architecture & Threat Review

This security review establishes the Role-Based Access Control (RBAC) policy across **`Member`**, **`Manager`**, and **`Admin`** roles, classifies sensitive endpoints, and documents the five principal security risks with their concrete technical mitigations.

---

## 1. Access Control Policy (Member, Manager, Admin)

Authorization is enforced in two stages via `requireAuth` (stateful HMAC-bound session verification) and `requireRole` (`src/middlewares/rbacGuard.js`), combined with domain-level ownership validation inside `UserService` and `TaskService`.

| Operation | Endpoint | Member | Manager | Admin |
|---|---|---|---|---|
| Register Account (`member` tier) | `POST /api/v1/auth/signup` | Public | Public | Public |
| Sign In & Obtain Session Token | `POST /api/v1/auth/signin` | Public | Public | Public |
| Sign Out & Revoke Active Token | `POST /api/v1/auth/signout` | Yes | Yes | Yes |
| Read Authenticated User Profile | `GET /api/v1/auth/profile` | Yes | Yes | Yes |
| Browse Sprint Issues & Details | `GET /api/v1/tasks`, `GET /api/v1/tasks/:id` | Yes | Yes | Yes |
| Transition Status of Assigned Issue | `PATCH /api/v1/tasks/:id/status` | Assigned issues only | Any issue | Any issue |
| Create, Edit, Reassign, Delete Issues | `POST/PUT/DELETE /api/v1/tasks` | Denied (`403`) | Yes | Yes |
| Read & Append Issue Activity Feed | `GET/POST /api/v1/tasks/:id/activity` | Read all / Post own | Yes | Yes |
| List Team Directory | `GET /api/v1/users` | Denied (`403`) | Yes | Yes |
| View Specific User Profile | `GET /api/v1/users/:id` | Own profile only | Yes | Yes |
| Update Profile (`fullName`, `department`, `jobTitle`) | `PUT /api/v1/users/:id` | Own profile only | Non-admin profiles | Any profile |
| Provision Users Directly | `POST /api/v1/users` | Denied (`403`) | Denied (`403`) | Yes |
| Modify User Role Permissions | `PATCH /api/v1/users/:id/permissions` | Denied (`403`) | Denied (`403`) | Yes |
| Delete Accounts & Revoke Sessions | `DELETE /api/v1/users/:id` | Denied (`403`) | Denied (`403`) | Yes |
| Inspect Security Telemetry Events | `GET /api/v1/security/events` | Denied (`403`) | Denied (`403`) | Yes |
| Inspect Polyglot Storage Health | `GET /api/v1/system/storage-health` | Denied (`403`) | Denied (`403`) | Yes |
| Run AI Issue Triage & Thread Summary | `POST /api/v1/ai/triage`, `/ai/summarize/:taskId` | Yes | Yes | Yes |
| Review & Commit AI Triage Proposals | `POST /api/v1/ai/triage/:triageId/review` | Denied (`403`) | Yes | Yes |
| Audit AI Proposals | `GET /api/v1/ai/proposals` | Denied (`403`) | Yes | Yes |

---

## 2. Sensitive Endpoints Inventory

| Endpoint | Sensitivity | Primary Threat Vectors | Implemented Defenses |
|---|---|---|---|
| `POST /api/v1/auth/signin`<br>`POST /api/v1/auth/signup` | **Critical** | Automated brute-force, credential stuffing, account enumeration, and role self-elevation. | Fixed-window IP throttling (`429`), PBKDF2-SHA512 salted hashing (100,000 iterations), password policy enforcement, generic failure message (`"Invalid credentials"`), and `403` rejection on non-`member` signup roles. |
| `PATCH /api/v1/users/:id/permissions` | **Critical** | Vertical privilege escalation to `admin` by lower-tier users. | Stateful token verification, `admin`-only role guard, and security event logging (`PERMISSION_UPDATED`). |
| `DELETE /api/v1/users/:id` | **High** | Account hijacking cleanup or malicious deletion of team members. | Restricted to `admin`, triggers `sessionManager.revokeUserSessions(id)`, dissociates tasks safely, and logs `USER_REMOVED`. |
| `GET /api/v1/security/events` | **High** | Exposure of actor IDs, client source IPs, and blocked intrusion telemetry. | Locked to `admin` tier only; bounded ring retention with zero stored passwords or tokens. |
| `POST / PUT / DELETE /api/v1/tasks` | **Medium** | Unauthorized issue injection, sprint manipulation, or accidental deletion. | Restricted to `manager` and `admin`; enforces foreign-key assignee validation and payload sanitization. |
| `PATCH /api/v1/tasks/:id/status` | **Medium** | Horizontal tampering with issues assigned to other engineers. | Enforces strict assignee match (`task.assigneeId === req.authUser.id`) whenever actor role is `member`. |

---

## 3. Five Key Security Risks & Mitigations

| # | Security Risk | Impact Scenario | Technical Mitigation |
|---|---|---|---|
| **1** | **Horizontal & Vertical Privilege Escalation (Broken Object/Function Auth)** | A `member` attempts to alter sprint issues owned by peers, elevate their role during signup/update, or delete accounts. | Implemented `requireAuth` + `requireRole` middleware, object ownership validation in `TaskService.updateStatus` and `UserService.getUser`/`modifyUser`, and blocked `role` parameter tampering for non-admin accounts. |
| **2** | **Weak Credential Storage & Session Hijacking** | Plaintext or fast-hashed passwords allow offline cracking if storage leaks; stale tokens remain usable after logout or account deletion. | Stored passwords using `PBKDF2-HMAC-SHA512` (100,000 iterations + 16-byte random salt) compared via `crypto.timingSafeEqual`; issued HMAC-bound stateful sessions with explicit revocation on `/auth/signout` and user deletion. |
| **3** | **Brute-Force Attacks & Payload Denial of Service (DoS)** | Attackers flood `/auth/signin` to guess passwords or send multi-megabyte JSON bodies to exhaust memory. | Applied fixed-window IP throttling (`src/middlewares/throttle.js`) returning `429` + `Retry-After` after 8 attempts per minute, and enforced a strict `64kb` JSON payload cap in Express. |
| **4** | **Input Tampering, Prototype Pollution & Injection** | Crafted JSON keys (`__proto__`, `constructor`) or invalid query filters corrupt object prototypes or exploit downstream data layers. | Built `payloadSanitizer` (`src/middlewares/inputGuard.js`) stripping prototype-chain keys recursively, paired with server-side type/enum validation (`BUG|FEATURE|TASK|DOCS`, `BACKLOG|TODO|IN_PROGRESS|IN_REVIEW|DONE`) and parameterized data access patterns. |
| **5** | **Sensitive Information & Diagnostic Leakage** | Unhandled stack traces, `X-Powered-By` headers, hardcoded secrets, or unmasked `passwordHash` fields expose internal attack surfaces. | Externalized `AUTH_SECRET` via environment config (`.env.example`), removed `passwordHash` via `stripSecrets()`, suppressed `x-powered-by`, added HSTS/CSP/NOSNIFF headers, and masked 5xx error details in production responses. |
