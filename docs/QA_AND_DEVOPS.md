# Quality Assurance & DevOps CI/CD Blueprint

This blueprint specifies the automated QA test cases, CI/CD delivery pipeline architecture, test-failure halt conditions, and Docker container verification workflow for `issue-tracker-backend`.

---

## 1. Automated Test Cases Specification

| ID | Scenario | Layer | Preconditions | Execution Steps | Expected Outcome |
|---|---|---|---|---|---|
| **QA-101** | Liveness & Uptime Probe Verification | Integration | Service listening on port `8080` | Issue `GET /api/v1/health` without authentication | Status `200 OK`; returns `status: "HEALTHY"`, `uptimeSeconds >= 0`, and `service: "issue-tracker-backend"`. |
| **QA-102** | Signup Credential Hashing & Secret Isolation | Integration | Public signup endpoint enabled | Issue `POST /api/v1/auth/signup` with valid `username`, `email`, and strong `password` | Status `201 Created`; assigns default `member` role; returns opaque session token; `passwordHash` omitted from response. |
| **QA-103** | Sprint Issue Creation & State Transition | Unit / Integration | Valid `manager` session and existing `assigneeId` | Create `FEATURE` issue via `POST /api/v1/tasks`, then transition via `PATCH /api/v1/tasks/:id/status` to `IN_REVIEW` | Creation returns `201 Created`; transition returns `200 OK`; invalid status values yield `400 Bad Request`. |
| **QA-104** | Assignee Foreign Key & Dissociation Check | Unit | Repository seeded with user `usr-201` owning `TSK-101` | Delete user `usr-201` via `repo.removeUser('usr-201')` | `TSK-101.assigneeId` becomes `null` cleanly; attempting to create a task with nonexistent `assigneeId` throws `404`. |
| **QA-105** | RBAC Tier Enforcement (`Member` vs `Manager` vs `Admin`) | Security | Active sessions for `member`, `manager`, and `admin` | `member` calls `DELETE /api/v1/tasks/TSK-101`; `manager` calls `DELETE /api/v1/users/usr-202` | Both requests rejected with `403 Forbidden`; security event recorded in `/api/v1/security/events`. |
| **QA-106** | Auth Throttle & Session Revocation | Security | Fixed-window rate throttle active; signed-in user token | Exceed 8 requests on `/auth/signin`, or call `/auth/signout` then reuse token | Excess attempts receive `429 Too Many Requests` (`Retry-After`); reused signed-out token returns `401 Unauthorized`. |

---

## 2. Conceptual CI/CD Pipeline Flow

Every commit pushed to a feature branch or merged into `main` triggers an automated pipeline structured as follows:

```mermaid
flowchart LR
    Commit(["Git Push / MR"]) --> Prepare["Stage 1: Prepare<br/>(Checkout & npm ci)"]
    Prepare --> Audit["Stage 2: Security Audit<br/>(npm audit & Env Check)"]
    Audit --> QA["Stage 3: Automated Tests<br/>(Unit + Integration + Security)"]
    QA --> Gate{"Test Gate:<br/>All Suites Green?"}

    Gate -- "FAIL (Exit != 0)" --> Abort["PIPELINE ABORTED<br/>Block Image Packaging & Emit Test Failure Report"]
    Gate -- "PASS (Exit == 0)" --> BuildImg["Stage 4: Docker Build<br/>(docker build -t issue-tracker-backend:$CI_COMMIT_SHORT_SHA .)"]
    BuildImg --> VerifyContainer["Stage 5: Container Smoke Verify<br/>(docker run -p 8080:8080 & curl /api/v1/health)"]
    VerifyContainer --> Publish(["Stage 6: Ready for Registry Push & Deploy"])
```

---

## 3. Handling the Test Failure Stage

When any test case inside **Stage 3 (`Automated Tests`)** fails:
- **Immediate Pipeline Halt:** The CI runner executes with `allow_failure: false`, terminating the job immediately upon a non-zero exit code.
- **Artifact Quarantine:** **Stage 4 (`Docker Build`)** and **Stage 5 (`Container Smoke Verify`)** are skipped entirely. Faulty application code is never packaged into a Docker image.
- **Diagnostic Traceability:** The pipeline outputs the exact failing test name, expected vs. actual HTTP status code, and line coverage summary in the job log so engineers can resolve regressions on their feature branch.

---

## 4. How the Pipeline Connects to Docker

1. **Pre-Build Verification:** Docker builds are gated behind `npm test` and `npm audit`. Docker only packages code that has passed unit, integration, and security assertions.
2. **Optimized Layer Packaging:** The CI `docker build` step leverages `.dockerignore` to exclude `node_modules`, test files, markdown docs, and `.gitlab-ci.yml`, keeping the Alpine image slim and reproducible.
3. **Runtime Port-Mapping Validation:** In Stage 5, the CI runner launches the freshly built container using port mapping (`-p 8080:8080`) in detached mode, probes `http://localhost:8080/api/v1/health`, confirms a `200 HEALTHY` payload, and shuts down the ephemeral container before promoting the image tag.
