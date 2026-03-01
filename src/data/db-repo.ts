// src/data/db-repo.ts
import db from "./database";
import type {
  Asset, Loan, AuditLog, Institution,
  ApprovalStep, ExtensionRequest,
} from "./mock";

// EN: Local type representing a maintenance plan row (domain-friendly casing).
// ES: Tipo local que representa un plan de mantenimiento (casing amigable para el dominio).
type MaintenancePlan = {
  id: string;
  scheduledAt: string;
  notes?: string;
  createdAt: string;
  createdById: string;
};

// EN: Local type representing an issue report row.
// ES: Tipo local que representa un reporte de issue/incidente.
type IssueReport = {
  id: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  title: string;
  description: string;
  reportedAt: string;
  reportedById: string;
};

// ─────────────────────────────────────────────
// Helpers genéricos
// ─────────────────────────────────────────────

// EN: Safe JSON parser. If raw is empty/invalid JSON, return fallback.
// ES: Parser JSON seguro. Si raw viene vacío o inválido, regresa fallback.
function safeJson<T>(raw: any, fallback: T): T {
  try {
    if (!raw || raw === "") return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// EN: Convert empty string/undefined/null → null (useful for nullable FK columns in SQLite).
// ES: Convierte string vacío/undefined/null → null (útil para columnas FK opcionales en SQLite).
function nullIfEmpty(v: any): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "string" && v.trim() === "") return null;
  return v;
}

// EN: Group an array by a property key (used to build lookup maps for batch loading).
// ES: Agrupa un array por una clave (sirve para mapas lookup en batch loading).
function groupBy(arr: any[], key: string): Record<string, any[]> {
  return arr.reduce((acc, item) => {
    (acc[item[key]] ??= []).push(item);
    return acc;
  }, {} as Record<string, any[]>);
}

// ─────────────────────────────────────────────
// Mappers
// ─────────────────────────────────────────────

// EN: DB row → MaintenancePlan (snake_case → camelCase).
// ES: Fila DB → MaintenancePlan (snake_case → camelCase).
function mapMaintenancePlan(r: any): MaintenancePlan {
  return {
    id: r.id,
    scheduledAt: r.scheduled_at,
    notes: r.notes,
    createdAt: r.created_at,
    createdById: r.created_by_id,
  };
}

// EN: DB row → IssueReport.
// ES: Fila DB → IssueReport.
function mapIssueReport(r: any): IssueReport {
  return {
    id: r.id,
    severity: r.severity,
    title: r.title,
    description: r.description,
    reportedAt: r.reported_at,
    reportedById: r.reported_by_id,
  };
}

// EN: DB row → Asset, with children arrays preloaded (no internal queries).
// ES: Fila DB → Asset, con hijos precargados (sin queries internas).
function mapAsset(
  row: any,
  maintenancePlans: any[] = [],
  issueReports: any[] = []
): Asset {
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    partNumber: row.part_number,
    description: row.description,
    model: row.model,
    serialNumber: row.serial_number,
    qrCode: row.qr_code,
    imageUrl: row.image_url,
    status: row.status,
    category: row.category,
    location: row.location,
    isCritical: !!row.is_critical,
    updatedAt: row.updated_at,

    // EN: Attach preloaded related data (maintenance + issues).
    // ES: Adjunta data relacionada precargada (mantenimiento + issues).
    maintenancePlans: maintenancePlans.map(mapMaintenancePlan),
    issueReports: issueReports.map(mapIssueReport),
  } as Asset;
}

// EN: DB row → Loan, with approvals + extensions preloaded (no internal queries).
// ES: Fila DB → Loan, con approvals + extensions precargadas (sin queries internas).
function mapLoan(
  row: any,
  approvalsRows: any[] = [],
  extRows: any[] = []
): Loan {
  try {
    return {
      id: row.id,
      assetId: row.asset_id,
      userId: row.user_id,
      custodianId: row.custodian_id,
      checkoutDate: row.checkout_date ?? "",
      dueDate: row.due_date,
      returnDate: row.return_date ?? null,

      // EN: Optional metadata fields (defaulting to empty strings).
      // ES: Campos metadata opcionales (default a strings vacíos).
      projectId: row.project_id ?? "",
      institutionId: row.institution_id ?? "",
      institutionSite: row.institution_site ?? "",
      institutionDept: row.institution_dept ?? "",
      purpose: row.purpose ?? "",
      notificationEmail: row.notification_email ?? "",
      stage: row.stage,

      // EN: Map approvals trail into typed ApprovalStep objects.
      // ES: Mapea el historial de approvals a objetos tipados ApprovalStep.
      approvals: approvalsRows.map((a: any): ApprovalStep => ({
        stage: a.stage,
        decision: a.decision,
        approverId: a.approver_id,
        at: a.at,
        comment: a.comment ?? "",
      })),

      // EN: Map extension requests into typed ExtensionRequest objects.
      // ES: Mapea solicitudes de extensión a objetos tipados ExtensionRequest.
      extensionRequests: extRows.map((e: any): ExtensionRequest => ({
        id: e.id,
        requestedById: e.requested_by_id,
        requestedAt: e.requested_at,
        fromDueDate: e.from_due_date,
        toDueDate: e.to_due_date,
        reason: e.reason ?? "",
        status: e.status,
        resolvedById: e.resolved_by_id ?? "",
        resolvedAt: e.resolved_at ?? "",
        resolutionComment: e.resolution_comment ?? "",
      })),

      // EN: Return evidence is stored as JSON strings in DB; parse safely.
      // ES: Evidencia de retorno se guarda como JSON en DB; parsea de forma segura.
      returnEvidence: {
        photos: safeJson<string[]>(row.return_photos, []),
        notes: row.return_notes ?? "",
        damageReported: !!row.damage_reported,
        damageDescription: row.damage_description ?? "",
      },

      // EN: System fields stored as JSON for tracking reminders/escalations.
      // ES: Campos de sistema guardados como JSON para recordar recordatorios/escalaciones.
      system: {
        remindersSent: safeJson<Record<string, boolean>>(row.reminders_sent, {}),
        escalationsSent: safeJson<Record<string, boolean>>(row.escalations_sent, {}),
        lastSystemCheckAt: row.last_system_check ?? "",
      },
    };
  } catch (err) {
    // EN: Defensive mapping: if something breaks, log it and return a safe minimal object.
    // ES: Mapeo defensivo: si truena algo, loguea y regresa un objeto mínimo seguro.
    console.error(`[mapLoan] Failed to map loan row id=${row?.id}:`, err);
    return {
      id: row.id ?? "unknown",
      assetId: row.asset_id ?? "",
      userId: row.user_id ?? "",
      custodianId: row.custodian_id ?? "",
      checkoutDate: row.checkout_date ?? "",
      dueDate: row.due_date ?? "",
      returnDate: row.return_date ?? null,
      projectId: "", institutionId: "", institutionSite: "",
      institutionDept: "", purpose: "", notificationEmail: "",
      stage: row.stage ?? "REQUESTED",
      approvals: [], extensionRequests: [],
      returnEvidence: { photos: [], notes: "", damageReported: false, damageDescription: "" },
      system: { remindersSent: {}, escalationsSent: {}, lastSystemCheckAt: "" },
    } as Loan;
  }
}

// EN: DB row + contacts → Institution domain object with primary + additional contacts.
// ES: Fila DB + contactos → Institution con contacto primario + contactos adicionales.
function mapInstitution(row: any, contacts: any[] = []): Institution {
  const primary    = (contacts.find((c: any) => c.is_primary) ?? contacts[0]) as any;
  const additional = contacts.filter((c: any) => !c.is_primary) as any[];
  return {
    id: row.id,
    name: row.name,
    notes: row.notes ?? "",
    createdAt: row.created_at,
    primaryContact: {
      name: primary?.name ?? "",
      email: primary?.email ?? "",
      phone: primary?.phone,
      role: primary?.role,
    },
    additionalContacts: additional.map((c: any) => ({
      name: c.name, email: c.email, phone: c.phone, role: c.role,
    })),
  };
}

// EN: DB row → AuditLog object, parsing `changes` JSON safely.
// ES: Fila DB → AuditLog, parseando `changes` (JSON) de forma segura.
function mapLog(row: any): AuditLog {
  return {
    id: row.id,
    action: row.action,
    entityId: row.entity_id,
    entityType: row.entity_type,
    actorId: row.actor_id,
    actorName: row.actor_name ?? "",
    timestamp: row.timestamp,
    changes: safeJson(row.changes, {}),
  };
}

// ─────────────────────────────────────────────
// Lecturas con batch loading (problema N+1 eliminado)
// ─────────────────────────────────────────────

// EN: Loads all assets and their child rows using 3 total queries:
//     1) assets, 2) maintenance_plans, 3) issue_reports.
// ES: Carga todos los assets y sus hijos con 3 queries totales:
//     1) assets, 2) maintenance_plans, 3) issue_reports.
function getAllAssets(): Asset[] {
  const rows = db.prepare("SELECT * FROM assets").all();
  if (rows.length === 0) return [];

  // EN: Batch load children in one go (no per-asset queries).
  // ES: Carga batch de hijos (sin queries por asset).
  const allPlans  = db.prepare("SELECT * FROM maintenance_plans ORDER BY scheduled_at DESC").all();
  const allIssues = db.prepare("SELECT * FROM issue_reports ORDER BY reported_at DESC").all();

  // EN: Build lookup maps by asset_id.
  // ES: Construye mapas lookup por asset_id.
  const plansByAsset  = groupBy(allPlans, "asset_id");
  const issuesByAsset = groupBy(allIssues, "asset_id");

  // EN: Map each asset row + its grouped children.
  // ES: Mapea cada asset + sus hijos agrupados.
  return rows.map((row: any) =>
    mapAsset(row, plansByAsset[row.id] ?? [], issuesByAsset[row.id] ?? [])
  );
}

// EN: Loads all loans and their child rows using 3 total queries:
//     1) loans, 2) loan_approvals, 3) extension_requests.
// ES: Carga todos los loans y sus hijos con 3 queries totales:
//     1) loans, 2) loan_approvals, 3) extension_requests.
function getAllLoans(): Loan[] {
  const rows = db.prepare("SELECT * FROM loans").all();
  if (rows.length === 0) return [];

  const allApprovals  = db.prepare("SELECT * FROM loan_approvals ORDER BY id").all();
  const allExtensions = db.prepare("SELECT * FROM extension_requests ORDER BY requested_at").all();

  const approvalsByLoan  = groupBy(allApprovals, "loan_id");
  const extensionsByLoan = groupBy(allExtensions, "loan_id");

  return rows.map((row: any) =>
    mapLoan(row, approvalsByLoan[row.id] ?? [], extensionsByLoan[row.id] ?? [])
  );
}

// EN: Load latest 500 audit logs.
// ES: Carga los 500 logs más recientes.
function getAllLogs(): AuditLog[] {
  return db.prepare(
    "SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 500"
  ).all().map(mapLog);
}

// EN: Load institutions + all their contacts in one extra query (avoids N+1).
// ES: Carga instituciones + todos sus contactos con una sola query extra (evita N+1).
function getAllInstitutions(): Institution[] {
  const rows = db.prepare("SELECT * FROM institutions").all();
  if (rows.length === 0) return [];

  const allContacts    = db.prepare("SELECT * FROM institution_contacts").all();
  const contactsByInst = groupBy(allContacts, "institution_id");

  return rows.map((row: any) =>
    mapInstitution(row, contactsByInst[row.id] ?? [])
  );
}

// ─────────────────────────────────────────────
// Helpers de escritura
// ─────────────────────────────────────────────

// EN: Update an existing asset row (no insert/upsert here — assumes asset exists).
// ES: Actualiza un asset existente (no hace insert/upsert — asume que ya existe).
export function saveAsset(a: Asset) {
  db.prepare(`
    UPDATE assets SET name=?, brand=?, part_number=?, description=?, model=?,
      serial_number=?, qr_code=?, image_url=?, status=?, category=?,
      location=?, is_critical=?, updated_at=?
    WHERE id=?
  `).run(
    a.name, a.brand, a.partNumber, a.description, a.model,
    a.serialNumber, a.qrCode, a.imageUrl ?? "",
    a.status, a.category, a.location, a.isCritical ? 1 : 0,
    a.updatedAt, a.id
  );
}

// EN: Transactional loan upsert + child table rebuild (approvals + extensions).
// ES: UPSERT transaccional del loan + reconstrucción de tablas hijas (approvals + extensions).
const saveLoanTx = db.transaction((l: Loan) => {
  // EN: Safe defaults for nested objects.
  // ES: Defaults seguros para objetos anidados.
  const sys = l.system ?? { remindersSent: {}, escalationsSent: {} };
  const ev  = l.returnEvidence ?? { photos: [] };

  // EN: UPSERT into loans, ensuring FK-like fields are stored as NULL instead of empty strings.
  // ES: UPSERT en loans, asegurando que campos tipo FK se guarden como NULL en lugar de "".
  db.prepare(`
    INSERT INTO loans (
      id, asset_id, user_id, custodian_id, checkout_date, due_date,
      return_date, project_id, institution_id, institution_site, institution_dept, purpose,
      notification_email, stage, reminders_sent, escalations_sent, last_system_check,
      return_photos, return_notes, damage_reported, damage_description
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      asset_id=excluded.asset_id,
      user_id=excluded.user_id,
      custodian_id=excluded.custodian_id,
      checkout_date=excluded.checkout_date,
      due_date=excluded.due_date,
      return_date=excluded.return_date,
      project_id=excluded.project_id,
      institution_id=excluded.institution_id,
      institution_site=excluded.institution_site,
      institution_dept=excluded.institution_dept,
      purpose=excluded.purpose,
      notification_email=excluded.notification_email,
      stage=excluded.stage,
      reminders_sent=excluded.reminders_sent,
      escalations_sent=excluded.escalations_sent,
      last_system_check=excluded.last_system_check,
      return_photos=excluded.return_photos,
      return_notes=excluded.return_notes,
      damage_reported=excluded.damage_reported,
      damage_description=excluded.damage_description
  `).run(
    l.id,
    l.assetId,
    l.userId,
    l.custodianId,
    l.checkoutDate ?? "",
    l.dueDate,
    nullIfEmpty(l.returnDate),       // EN: null if no return date | ES: null si no hay retorno
    nullIfEmpty(l.projectId),        // EN: null if no project   | ES: null si no hay proyecto
    nullIfEmpty(l.institutionId),    // EN: FK fix (null not "") | ES: fix FK (null, no "")
    nullIfEmpty(l.institutionSite),  // EN: optional            | ES: opcional
    nullIfEmpty(l.institutionDept),  // EN: optional            | ES: opcional
    l.purpose ?? "",
    l.notificationEmail ?? "",
    l.stage,
    JSON.stringify(sys.remindersSent ?? {}),
    JSON.stringify(sys.escalationsSent ?? {}),
    sys.lastSystemCheckAt ?? "",
    JSON.stringify(ev.photos ?? []),
    ev.notes ?? "",
    ev.damageReported ? 1 : 0,
    ev.damageDescription ?? ""
  );

  // EN: Child tables strategy: delete all children then re-insert current state.
  // ES: Estrategia en tablas hijas: borrar todo y reinsertar el estado actual.

  // EN: Rebuild loan approvals for this loan.
  // ES: Reconstruye approvals del loan.
  db.prepare("DELETE FROM loan_approvals WHERE loan_id = ?").run(l.id);
  const insApp = db.prepare(
    "INSERT INTO loan_approvals (loan_id, stage, decision, approver_id, at, comment) VALUES (?,?,?,?,?,?)"
  );
  for (const a of l.approvals ?? []) {
    insApp.run(l.id, a.stage, a.decision, a.approverId, a.at, a.comment ?? "");
  }

  // EN: Rebuild extension requests for this loan.
  // ES: Reconstruye extension requests del loan.
  db.prepare("DELETE FROM extension_requests WHERE loan_id = ?").run(l.id);
  const insExt = db.prepare(`
    INSERT INTO extension_requests (
      id, loan_id, requested_by_id, requested_at, from_due_date, to_due_date,
      reason, status, resolved_by_id, resolved_at, resolution_comment
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
  `);
  for (const e of l.extensionRequests ?? []) {
    insExt.run(
      e.id, l.id, e.requestedById, e.requestedAt, e.fromDueDate, e.toDueDate,
      e.reason ?? "", e.status, e.resolvedById ?? "", e.resolvedAt ?? "", e.resolutionComment ?? ""
    );
  }
});

// EN: Public wrapper that executes the transaction and surfaces errors.
// ES: Wrapper público que ejecuta la transacción y expone errores.
export function saveLoan(l: Loan) {
  try {
    saveLoanTx(l);
  } catch (err) {
    console.error(`[saveLoan] Failed to save loan id=${l?.id}:`, err);
    throw err;
  }
}

// EN: Insert a maintenance plan row for a given asset.
// ES: Inserta un plan de mantenimiento para un asset.
export function insertMaintenancePlan(assetId: string, p: MaintenancePlan) {
  db.prepare(
    "INSERT INTO maintenance_plans (id, asset_id, scheduled_at, notes, created_at, created_by_id) VALUES (?,?,?,?,?,?)"
  ).run(p.id, assetId, p.scheduledAt, p.notes ?? "", p.createdAt, p.createdById);
}

// EN: Insert an issue report row for a given asset.
// ES: Inserta un issue report para un asset.
export function insertIssueReport(assetId: string, r: IssueReport) {
  db.prepare(
    "INSERT INTO issue_reports (id, asset_id, severity, title, description, reported_at, reported_by_id) VALUES (?,?,?,?,?,?,?)"
  ).run(r.id, assetId, r.severity, r.title, r.description, r.reportedAt, r.reportedById);
}

// ─────────────────────────────────────────────
// Proxy reactivo
// ─────────────────────────────────────────────

// EN: Creates a Proxy that "looks like an array" but actually reads from DB on access.
//     - Iteration (for..of) triggers getAll()
//     - length/index access triggers getAll()
//     - unshift(index assignment) triggers insert()
// ES: Crea un Proxy que "se comporta como arreglo" pero en realidad lee de DB al acceder.
//     - Iterar (for..of) dispara getAll()
//     - length/index dispara getAll()
//     - unshift/asignación por índice dispara insert()
function makeProxy<T>(getAll: () => T[], insert: (item: T) => void): T[] {
  return new Proxy([] as T[], {
    get(_, prop) {
      // EN: Make `for..of` work by returning the iterator of a fresh snapshot.
      // ES: Permite `for..of` regresando el iterador de un snapshot actual.
      if (prop === Symbol.iterator) {
        const arr = getAll();
        return () => arr[Symbol.iterator]();
      }

      // EN: Ignore other symbols.
      // ES: Ignora otros símbolos.
      if (typeof prop === "symbol") return undefined;

      // EN: Always fetch a fresh snapshot on any property access.
      // ES: Siempre trae un snapshot nuevo en cada acceso.
      const arr = getAll();

      // EN: Support `length`.
      // ES: Soporta `length`.
      if (prop === "length") return arr.length;

      // EN: Support numeric index access like assets[0].
      // ES: Soporta acceso por índice numérico como assets[0].
      if (typeof prop === "string" && !isNaN(Number(prop))) return arr[Number(prop)];

      // EN: Intercept `unshift` to treat it as an insert operation (writes to DB).
      // ES: Intercepta `unshift` para tratarlo como insert (escritura a DB).
      if (prop === "unshift") return (item: T) => { insert(item); return 1; };

      // EN: Forward any array method (map/filter/etc.) by binding it to the snapshot array.
      // ES: Reenvía métodos de array (map/filter/etc.) bindeándolos al snapshot.
      if (typeof (arr as any)[prop] === "function") return (arr as any)[prop].bind(arr);

      return undefined;
    },
    set(_, prop, value) {
      // EN: Writing by numeric index triggers insert(value).
      // ES: Escribir por índice numérico dispara insert(value).
      if (typeof prop === "string" && !isNaN(Number(prop))) insert(value);
      return true;
    },
  });
}

// EN: "Reactive" collections: read like arrays, write via unshift or index assignment.
// ES: Colecciones "reactivas": se leen como arrays, se escriben con unshift o asignación por índice.
export const assets: Asset[] = makeProxy<Asset>(getAllAssets, (a) => saveAsset(a));
export const loans: Loan[] = makeProxy<Loan>(getAllLoans, (l) => saveLoan(l));

// EN: Audit logs proxy: insert/update via INSERT OR REPLACE.
// ES: Proxy de audit logs: inserta/actualiza con INSERT OR REPLACE.
export const auditLogs: AuditLog[] = makeProxy<AuditLog>(
  getAllLogs,
  (log) => db.prepare(`
    INSERT OR REPLACE INTO audit_logs (id, action, entity_id, entity_type, actor_id, actor_name, timestamp, changes)
    VALUES (?,?,?,?,?,?,?,?)
  `).run(
    log.id, log.action, log.entityId, log.entityType,
    log.actorId,
    (log as any).actorName ?? "",
    log.timestamp,
    JSON.stringify(log.changes)
  )
);

// EN: Institutions proxy: upserts institution and inserts contacts.
// ES: Proxy de instituciones: upsert de institución e inserción de contactos.
export const institutions: Institution[] = makeProxy<Institution>(
  getAllInstitutions,
  (inst) => {
    db.prepare(
      "INSERT OR REPLACE INTO institutions (id, name, notes, created_at) VALUES (?,?,?,?)"
    ).run(inst.id, inst.name, inst.notes ?? "", inst.createdAt);

    // EN: Insert contacts (primary first, then additional).
    // ES: Inserta contactos (primario primero, luego adicionales).
    const insC = db.prepare(
      "INSERT INTO institution_contacts (institution_id, name, email, phone, role, is_primary) VALUES (?,?,?,?,?,?)"
    );

    insC.run(
      inst.id,
      inst.primaryContact.name,
      inst.primaryContact.email,
      inst.primaryContact.phone ?? "",
      inst.primaryContact.role ?? "",
      1
    );

    for (const c of inst.additionalContacts ?? []) {
      insC.run(inst.id, c.name, c.email, c.phone ?? "", c.role ?? "", 0);
    }
  }
);