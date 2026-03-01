// src/data/database.ts
import Database from "better-sqlite3";
import path from "path";

const db = new Database(path.resolve("zf_halo.db"));

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("cache_size = -64000");

db.exec(`
  -- =========================================================
  -- INSTITUTIONS
  -- =========================================================
  CREATE TABLE IF NOT EXISTS institutions (
    id                TEXT PRIMARY KEY,
    name              TEXT NOT NULL,
    notes             TEXT DEFAULT '',
    created_at        TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS institution_contacts (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id  TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    email           TEXT NOT NULL,
    phone           TEXT DEFAULT '',
    role            TEXT DEFAULT '',
    is_primary      INTEGER NOT NULL DEFAULT 0
  );

  -- =========================================================
  -- ASSETS
  -- =========================================================
  CREATE TABLE IF NOT EXISTS assets (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    brand         TEXT NOT NULL DEFAULT '',
    part_number   TEXT NOT NULL DEFAULT '',
    description   TEXT NOT NULL DEFAULT '',
    model         TEXT NOT NULL DEFAULT '',
    serial_number TEXT NOT NULL DEFAULT '',
    qr_code       TEXT UNIQUE NOT NULL,
    image_url     TEXT DEFAULT '',
    status        TEXT NOT NULL DEFAULT 'AVAILABLE'
                  CHECK(status IN ('AVAILABLE','LOANED','MAINTENANCE','RETIRED')),
    category      TEXT NOT NULL DEFAULT 'OTHER',
    location      TEXT NOT NULL DEFAULT '',
    is_critical   INTEGER NOT NULL DEFAULT 0,
    updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS maintenance_plans (
    id              TEXT PRIMARY KEY,
    asset_id        TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    scheduled_at    TEXT NOT NULL,
    notes           TEXT DEFAULT '',
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    created_by_id   TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS issue_reports (
    id              TEXT PRIMARY KEY,
    asset_id        TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    severity        TEXT NOT NULL CHECK(severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
    title           TEXT NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    reported_at     TEXT NOT NULL DEFAULT (datetime('now')),
    reported_by_id  TEXT NOT NULL DEFAULT ''
  );

  -- =========================================================
  -- LOANS
  -- =========================================================
  CREATE TABLE IF NOT EXISTS loans (
    id                  TEXT PRIMARY KEY,
    asset_id            TEXT NOT NULL REFERENCES assets(id),
    user_id             TEXT NOT NULL DEFAULT '',
    custodian_id        TEXT NOT NULL DEFAULT '',
    checkout_date       TEXT NOT NULL DEFAULT '',
    due_date            TEXT NOT NULL,
    return_date         TEXT,
    project_id          TEXT DEFAULT '',
    institution_id      TEXT REFERENCES institutions(id),
    institution_site    TEXT DEFAULT '',
    institution_dept    TEXT DEFAULT '',
    purpose             TEXT DEFAULT '',
    notification_email  TEXT DEFAULT '',
    stage               TEXT NOT NULL DEFAULT 'REQUESTED',
    reminders_sent      TEXT NOT NULL DEFAULT '{}',
    escalations_sent    TEXT NOT NULL DEFAULT '{}',
    last_system_check   TEXT DEFAULT '',
    return_photos       TEXT DEFAULT '[]',
    return_notes        TEXT DEFAULT '',
    damage_reported     INTEGER NOT NULL DEFAULT 0,
    damage_description  TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS loan_approvals (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    loan_id     TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
    stage       TEXT NOT NULL,
    decision    TEXT NOT NULL CHECK(decision IN ('APPROVED','REJECTED')),
    approver_id TEXT NOT NULL DEFAULT '',
    at          TEXT NOT NULL DEFAULT (datetime('now')),
    comment     TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS extension_requests (
    id                  TEXT PRIMARY KEY,
    loan_id             TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
    requested_by_id     TEXT NOT NULL DEFAULT '',
    requested_at        TEXT NOT NULL DEFAULT (datetime('now')),
    from_due_date       TEXT NOT NULL,
    to_due_date         TEXT NOT NULL,
    reason              TEXT DEFAULT '',
    status              TEXT NOT NULL DEFAULT 'PENDING'
                        CHECK(status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
    resolved_by_id      TEXT DEFAULT '',
    resolved_at         TEXT DEFAULT '',
    resolution_comment  TEXT DEFAULT ''
  );

  -- =========================================================
  -- AUDIT LOGS
  -- =========================================================
  CREATE TABLE IF NOT EXISTS audit_logs (
    id          TEXT PRIMARY KEY,
    action      TEXT NOT NULL,
    entity_id   TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    actor_id    TEXT NOT NULL DEFAULT '',
    actor_name  TEXT NOT NULL DEFAULT '',
    timestamp   TEXT NOT NULL DEFAULT (datetime('now')),
    changes     TEXT NOT NULL DEFAULT '{}'
  );

  -- =========================================================
  -- ÍNDICES
  -- =========================================================
  CREATE INDEX IF NOT EXISTS idx_assets_status     ON assets(status);
  CREATE INDEX IF NOT EXISTS idx_assets_category   ON assets(category);
  CREATE INDEX IF NOT EXISTS idx_assets_qr         ON assets(qr_code);
  CREATE INDEX IF NOT EXISTS idx_loans_asset       ON loans(asset_id);
  CREATE INDEX IF NOT EXISTS idx_loans_user        ON loans(user_id);
  CREATE INDEX IF NOT EXISTS idx_loans_stage       ON loans(stage);
  CREATE INDEX IF NOT EXISTS idx_loans_due         ON loans(due_date);
  CREATE INDEX IF NOT EXISTS idx_approvals_loan    ON loan_approvals(loan_id);
  CREATE INDEX IF NOT EXISTS idx_extensions_loan   ON extension_requests(loan_id);
  CREATE INDEX IF NOT EXISTS idx_logs_entity       ON audit_logs(entity_id);
  CREATE INDEX IF NOT EXISTS idx_logs_actor        ON audit_logs(actor_id);
  CREATE INDEX IF NOT EXISTS idx_logs_timestamp    ON audit_logs(timestamp);
  CREATE INDEX IF NOT EXISTS idx_maint_asset       ON maintenance_plans(asset_id);
  CREATE INDEX IF NOT EXISTS idx_issues_asset      ON issue_reports(asset_id);
`);

// ✅ Migración segura: agrega actor_name si la BD ya existe sin esa columna
try {
  db.exec(`ALTER TABLE audit_logs ADD COLUMN actor_name TEXT NOT NULL DEFAULT ''`);
  console.log("✅ Migration: added actor_name to audit_logs");
} catch {
  // Columna ya existe — ignorar
}

export default db;