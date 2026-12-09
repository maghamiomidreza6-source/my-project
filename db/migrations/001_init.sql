-- ==========================================================
-- MySQL 8.4 InnoDB Transactional Schema
-- Core Relational Tier: Users, Issues/Tasks, Tags & Events
-- ==========================================================

CREATE TABLE IF NOT EXISTS users (
    id            VARCHAR(64) PRIMARY KEY,
    username      VARCHAR(64) NOT NULL UNIQUE,
    full_name     VARCHAR(120) NOT NULL,
    email         VARCHAR(255) NOT NULL UNIQUE,
    department    VARCHAR(80) NOT NULL DEFAULT 'General Engineering',
    job_title     VARCHAR(80) NOT NULL DEFAULT 'Software Engineer',
    role          ENUM('member', 'manager', 'admin') NOT NULL DEFAULT 'member',
    password_hash VARCHAR(255) NOT NULL,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tasks (
    id              VARCHAR(64) PRIMARY KEY,
    title           VARCHAR(200) NOT NULL,
    description     TEXT,
    type            ENUM('BUG', 'FEATURE', 'TASK', 'DOCS') NOT NULL DEFAULT 'TASK',
    status          ENUM('BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE') NOT NULL DEFAULT 'TODO',
    priority        ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL DEFAULT 'MEDIUM',
    assignee_id     VARCHAR(64) NULL,
    estimated_hours DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_tasks_assignee FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS task_tags (
    task_id VARCHAR(64) NOT NULL,
    tag     VARCHAR(48) NOT NULL,
    PRIMARY KEY (task_id, tag),
    CONSTRAINT fk_tags_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS security_events (
    event_id    VARCHAR(64) PRIMARY KEY,
    occurred_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    event_type  VARCHAR(64) NOT NULL,
    actor_id    VARCHAR(64) NOT NULL,
    actor_role  VARCHAR(16) NOT NULL,
    resource    VARCHAR(255) NOT NULL,
    status      VARCHAR(32) NOT NULL,
    source_ip   VARCHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_tasks_status_priority ON tasks(status, priority);
CREATE INDEX idx_tasks_assignee ON tasks(assignee_id);
CREATE INDEX idx_events_occurred ON security_events(occurred_at);
