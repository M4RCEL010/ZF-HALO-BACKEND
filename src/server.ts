// src/server.ts (o donde esté tu API)
// EN: Main Express API for ZF Halo (Assets, Loans, Institutions, Audit, AI, Automation)
// ES: API principal Express para ZF Halo (Assets, Loans, Instituciones, Auditoría, AI, Automatización)

import express, { Request, Response } from "express";
import cors from "cors";

// EN: db-repo exposes "reactive proxies" (arrays backed by SQLite reads/writes)
// ES: db-repo expone "proxies reactivos" (arrays respaldados por lecturas/escrituras SQLite)
import {
  assets,
  loans,
  auditLogs,
  institutions,
  saveAsset,
  saveLoan,
} from "./data/db-repo";

// ---------------- Types ----------------
// EN: Local TS types (mirror your domain types). Helpful here but duplicated vs mock.ts.
// ES: Tipos TS locales (espejan tus tipos de dominio). Útiles aquí pero duplicados vs mock.ts.

type AssetStatus = "AVAILABLE" | "LOANED" | "MAINTENANCE" | "RETIRED";
type AssetCategory = "COMPUTING" | "MEASUREMENT" | "TOOLS" | "VEHICLES" | "OTHER";

type ApprovalStage =
  | "REQUESTED"
  | "MANAGER_APPROVAL"
  | "LOGISTICS_APPROVAL"
  | "SECURITY_APPROVAL"
  | "FINANCE_APPROVAL"
  | "READY_FOR_PICKUP"
  | "CHECKED_OUT"
  | "RETURN_REQUESTED"
  | "RETURNED"
  | "REJECTED"
  | "CANCELLED";

type ActionType =
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "CHECKOUT"
  | "RETURN"
  | "APPROVE"
  | "REJECT"
  | "REQUEST_LOAN"
  | "REQUEST_EXTENSION"
  | "APPROVE_EXTENSION"
  | "REJECT_EXTENSION"
  | "CANCEL"
  | "SYSTEM_REMINDER"
  | "SYSTEM_ESCALATION"
  | "SYSTEM_AUTOMATION_RUN"
  | "KIOSK_SCAN"
  | "SCHEDULE_MAINTENANCE"
  | "REPORT_ISSUE"
  | "AI_FORECAST"
  | "AI_TRACEABILITY_REPORT";

type EntityType = "ASSET" | "LOAN" | "USER" | "SYSTEM" | "INSTITUTION";

type ApprovalDecision = "APPROVED" | "REJECTED";

type ApprovalStep = {
  stage:
    | "MANAGER_APPROVAL"
    | "LOGISTICS_APPROVAL"
    | "SECURITY_APPROVAL"
    | "FINANCE_APPROVAL";
  decision: ApprovalDecision;
  approverId: string;
  at: string;
  comment?: string;
};

type ReturnEvidence = {
  photos?: string[];
  notes?: string;
  damageReported?: boolean;
  damageDescription?: string;
};

type MaintenancePlan = {
  id: string;
  scheduledAt: string;
  notes?: string;
  createdAt: string;
  createdById: string;
};

type IssueReport = {
  id: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  title: string;
  description: string;
  reportedAt: string;
  reportedById: string;
};

type ExtensionRequest = {
  id: string;
  requestedById: string;
  requestedAt: string;
  fromDueDate: string;
  toDueDate: string;
  reason?: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  resolvedById?: string;
  resolvedAt?: string;
  resolutionComment?: string;
};

type Asset = {
  id: string;
  name: string;
  brand: string;
  partNumber: string;
  description: string;
  model: string;
  serialNumber: string;
  qrCode: string;
  imageUrl: string;
  status: AssetStatus;
  category: AssetCategory;
  location: string;
  isCritical: boolean;
  updatedAt: string;

  // EN: These exist in your API objects, but note persistence caveat:
  //     saveAsset() only updates assets table (not maintenance_plans / issue_reports).
  // ES: Existen en objetos API, pero ojo persistencia:
  //     saveAsset() solo actualiza tabla assets (no maintenance_plans / issue_reports).
  maintenancePlans?: MaintenancePlan[];
  issueReports?: IssueReport[];
};

type InstitutionContact = {
  name: string;
  email: string;
  phone?: string;
  role?: string;
};

type Institution = {
  id: string;
  name: string;
  primaryContact: InstitutionContact;
  additionalContacts?: InstitutionContact[];
  notes?: string;
  createdAt: string;
};

type LoanSystemState = {
  remindersSent: Record<string, boolean>;
  escalationsSent: Record<string, boolean>;
  lastSystemCheckAt?: string;
};

type Loan = {
  notificationEmail?: string;
  id: string;
  assetId: string;
  userId: string;
  custodianId: string;
  checkoutDate: string;
  dueDate: string;
  returnDate: string | null;
  projectId?: string;
  institutionId?: string;
  institutionSite?: string;
  institutionDept?: string;
  purpose?: string;
  stage: ApprovalStage;
  approvals: ApprovalStep[];
  extensionRequests?: ExtensionRequest[];
  returnEvidence?: ReturnEvidence;
  system?: LoanSystemState;
};

// EN: AuditLog includes actorName for display / reporting.
// ES: AuditLog incluye actorName para display / reportes.
type AuditLog = {
  id: string;
  action: ActionType;
  entityId: string;
  entityType: EntityType;
  actorId: string;
  actorName?: string;
  timestamp: string;
  changes: Record<string, { old: any; new: any }>;
};

// ---------------- Helpers ----------------

// EN: ISO timestamp helper.
// ES: Helper de timestamp ISO.
const nowIso = () => new Date().toISOString();

// EN: Generate "unique-ish" ids. Good for demo; for production use UUID.
// ES: Genera ids “casi únicos”. Para demo ok; en prod usar UUID.
const safeId = (prefix: string) =>
  `${prefix}-${Math.random().toString(16).slice(2)}-${Date.now()}`;

// EN: Convert empty strings to undefined so optional fields don't become "" in DB.
// ES: Convierte strings vacíos a undefined para no guardar "" en DB.
function nonEmptyOrUndefined(v: any): string | undefined {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s : undefined;
}

// EN: Push an audit entry into the auditLogs proxy (which persists to DB via db-repo).
// ES: Inserta un log en el proxy auditLogs (se persiste en DB vía db-repo).
function pushLog(
  entry: Omit<AuditLog, "id" | "timestamp"> &
    Partial<Pick<AuditLog, "id" | "timestamp">>
) {
  const built: AuditLog = {
    id: entry.id ?? safeId("log"),
    timestamp: entry.timestamp ?? nowIso(),
    action: entry.action,
    entityId: entry.entityId,
    entityType: entry.entityType,
    actorId: entry.actorId,
    actorName: entry.actorName,
    changes: entry.changes ?? {},
  };

  // EN: auditLogs is a Proxy; unshift triggers insert/replace into SQLite.
  // ES: auditLogs es Proxy; unshift dispara insert/replace en SQLite.
  (auditLogs as unknown as AuditLog[]).unshift(built);
  return built;
}

// EN: Constants for time computations.
// ES: Constantes para cálculos de tiempo.
const DAY_MS = 1000 * 60 * 60 * 24;
const HOUR_MS = 1000 * 60 * 60;

// EN: Clamp negative numbers to 0.
// ES: Limita números negativos a 0.
const clamp0 = (n: number) => (n < 0 ? 0 : n);

// EN: Find institution by id (from proxy snapshot).
// ES: Encuentra institución por id (desde snapshot del proxy).
function getInstitutionById(id?: string) {
  if (!id) return null;
  return (
    (institutions as unknown as Institution[]).find((i) => i.id === id) || null
  );
}

// EN: Collect notification recipients for a loan (loan.notificationEmail + institution contacts).
// ES: Construye lista de recipients (loan.notificationEmail + contactos de institución).
function getNotificationRecipients(loan: Loan): string[] {
  const inst = getInstitutionById(loan.institutionId);
  const emails = new Set<string>();

  if (loan.notificationEmail) emails.add(loan.notificationEmail);
  if (inst?.primaryContact?.email) emails.add(inst.primaryContact.email);
  (inst?.additionalContacts ?? []).forEach((c) => c?.email && emails.add(c.email));

  // EN: Fallback if nothing defined.
  // ES: Fallback si no hay destinatarios.
  if (emails.size === 0) emails.add("ops@example.com");

  return Array.from(emails);
}

// EN: Email sender stub (logs to console). Replace with real provider (SES, Sendgrid, etc.).
// ES: Stub de envío email (solo consola). Reemplazar por proveedor real.
async function sendEmail(to: string[], subject: string, body: string) {
  console.log("📧 Sending email", {
    to,
    subject,
    bodyPreview: body.slice(0, 120) + "...",
  });
  return { ok: true };
}

// EN: Build reminder email.
// ES: Construye email de recordatorio.
function buildReminderEmail(loan: Loan, windowKey: "48h" | "24h") {
  const inst = getInstitutionById(loan.institutionId);
  const instName = inst?.name || "Institution";

  const subject = `[ZF Halo] Reminder: Loan due in ${windowKey.toUpperCase()} (${loan.id})`;

  const body = [
    `Hello,`,
    ``,
    `Loan: ${loan.id}`,
    `Due date: ${loan.dueDate}`,
    `Institution: ${instName}`,
    ``,
    `— ZF Halo (Automation Engine)`,
  ].join("\n");

  return { subject, body };
}

// EN: Build escalation email.
// ES: Construye email de escalación.
function buildEscalationEmail(
  loan: Loan,
  overdueDay: 1 | 3 | 7,
  overdueDays: number
) {
  const inst = getInstitutionById(loan.institutionId);
  const instName = inst?.name || "Institution";

  const subject = `[ZF Halo] Escalation: Overdue loan (Day ${overdueDay}) (${loan.id})`;

  const body = [
    `Hello,`,
    ``,
    `Loan: ${loan.id}`,
    `Due date: ${loan.dueDate}`,
    `Days overdue: ${overdueDays}`,
    `Institution: ${instName}`,
    ``,
    `— ZF Halo (Automation Engine)`,
  ].join("\n");

  return { subject, body };
}

// EN: Auth extraction from headers/body. Allows kiosk/service calls to pass identity.
// ES: Extrae auth de headers/body. Permite que UI/kiosk mande identidad.
function getAuth(req: Request) {
  const headerActor = String(req.header("x-user-id") ?? "").trim();
  const headerRole = String(req.header("x-user-role") ?? "").trim();
  const headerName = String(req.header("x-user-name") ?? "").trim();

  const bodyActor = (req.body as any)?.actorId
    ? String((req.body as any).actorId)
    : "";
  const bodyRole = (req.body as any)?.role ? String((req.body as any).role) : "";
  const bodyName = (req.body as any)?.actorName
    ? String((req.body as any).actorName)
    : "";

  // EN: Prefer headers, fallback to body, then "unknown".
  // ES: Prioriza headers, fallback body, luego "unknown".
  const actorId = headerActor || bodyActor || "unknown";
  const actorName = headerName || bodyName || actorId;

  // EN: Normalize role.
  // ES: Normaliza rol.
  let role = (headerRole || bodyRole || "").toUpperCase();
  if (role === "ADMIN_PATRIMONIAL") role = "ADMIN";

  return { actorId, actorName, role };
}

// EN: Find asset by QR code (linear scan).
// ES: Encuentra asset por QR (scan lineal).
function findAssetByQr(qrCode: string) {
  const list = assets as unknown as Asset[];
  const q = String(qrCode || "").trim();
  if (!q) return null;
  return list.find((a) => a.qrCode === q) || null;
}

// EN: Find active loan for a given assetId (only CHECKED_OUT/RETURN_REQUESTED and not returned).
// ES: Encuentra loan activo para assetId (solo CHECKED_OUT/RETURN_REQUESTED y no devuelto).
function findActiveLoanByAssetId(assetId: string) {
  const list = loans as unknown as Loan[];
  return (
    list.find(
      (l) =>
        l.assetId === assetId &&
        !l.returnDate &&
        ["CHECKED_OUT", "RETURN_REQUESTED"].includes(l.stage)
    ) || null
  );
}

// ---------------- Server ----------------

// EN: Initialize Express app, enable CORS + JSON body parsing.
// ES: Inicializa Express, habilita CORS + parsing JSON.
const app = express();
app.use(cors());
app.use(express.json());

// EN: Simple health check endpoint.
// ES: Endpoint simple de salud.
app.get("/health", (_req: Request, res: Response) => res.json({ ok: true }));

// ---------- Assets ----------

// EN: List assets with optional search/status, and pagination (limit/offset).
// ES: Lista assets con search/status opcional y paginación (limit/offset).
app.get("/api/assets", (req: Request, res: Response) => {
  const start = Date.now();

  const { limit = "50", offset = "0", search = "", status = "ALL" } =
    req.query as {
      limit?: string;
      offset?: string;
      search?: string;
      status?: string;
    };

  // EN: Snapshot all assets (proxy triggers DB read + joins in db-repo).
  // ES: Snapshot de todos los assets (proxy dispara lectura DB + joins en db-repo).
  let result = Array.from(assets as unknown as Asset[]);

  // EN: Client-side search across multiple fields (demo-friendly).
  // ES: Búsqueda del lado servidor en memoria (demo).
  if (search) {
    const q = search.toLowerCase();
    result = result.filter((a) =>
      [
        a.name,
        a.brand,
        a.partNumber,
        a.description,
        a.model,
        a.serialNumber,
        a.qrCode,
        a.location,
        a.category,
        a.status,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }

  // EN: Filter by status if provided.
  // ES: Filtra por status si viene.
  if (status && status !== "ALL") result = result.filter((a) => a.status === status);

  const total = result.length;

  // EN: Page slice based on offset/limit.
  // ES: Slice de página basado en offset/limit.
  const page = result.slice(Number(offset), Number(offset) + Number(limit));

  res.json({ data: page, total, durationMs: Date.now() - start });
});

// EN: Stats endpoint for dashboard counts.
// ES: Endpoint de stats para dashboard.
app.get("/api/assets/stats", (_req: Request, res: Response) => {
  const list = assets as unknown as Asset[];
  const counts = { AVAILABLE: 0, LOANED: 0, MAINTENANCE: 0, RETIRED: 0 };

  // EN: Iterate all assets and count by status.
  // ES: Itera todos y cuenta por status.
  for (const a of Array.from(list)) {
    if (a.status === "AVAILABLE") counts.AVAILABLE++;
    else if (a.status === "LOANED") counts.LOANED++;
    else if (a.status === "MAINTENANCE") counts.MAINTENANCE++;
    else if (a.status === "RETIRED") counts.RETIRED++;
  }

  res.json({ total: list.length, counts, updatedAt: nowIso() });
});

// EN: Batch fetch assets by comma-separated ids.
// ES: Batch fetch de assets por ids separados por coma.
app.get("/api/assets/batch", (req: Request, res: Response) => {
  const idsRaw = String((req.query as any)?.ids ?? "").trim();
  if (!idsRaw) return res.json({ data: [] });

  const ids = idsRaw.split(",").map((s) => s.trim()).filter(Boolean);

  const list = assets as unknown as Asset[];
  const found = ids
    .map((id) => list.find((a) => a.id === id))
    .filter(Boolean) as Asset[];

  res.json({ data: found });
});

// EN: Get a single asset by id.
// ES: Obtener asset por id.
app.get("/api/assets/:id", (req: Request, res: Response) => {
  const { id } = req.params;
  const asset = (assets as unknown as Asset[]).find((a) => a.id === id);
  if (!asset) return res.status(404).json({ error: "Asset not found" });
  res.json(asset);
});

// EN: Get a single asset by QR code.
// ES: Obtener asset por QR code.
app.get("/api/assets/qr/:qrCode", (req: Request, res: Response) => {
  const { qrCode } = req.params;
  const asset = findAssetByQr(String(qrCode));
  if (!asset) return res.status(404).json({ error: "Asset not found for QR" });
  res.json(asset);
});

// ---------- Read lists ----------

// EN: Return full loans list.
// ES: Regresa lista completa de loans.
app.get("/api/loans", (_req: Request, res: Response) =>
  res.json(Array.from(loans))
);

// EN: Return audit logs list.
// ES: Regresa audit logs.
app.get("/api/audit-logs", (_req: Request, res: Response) =>
  res.json(Array.from(auditLogs))
);

// EN: Return institutions list.
// ES: Regresa instituciones.
app.get("/api/institutions", (_req: Request, res: Response) =>
  res.json(Array.from(institutions))
);

// ---------- Institutions ----------

// EN: Create a new institution.
// ES: Crear una nueva institución.
app.post("/api/institutions", (req: Request, res: Response) => {
  const { actorId, actorName } = getAuth(req);
  const { institution } = req.body as { institution?: Partial<Institution> };

  // EN: Validate required fields.
  // ES: Validación de campos requeridos.
  if (!institution?.name)
    return res.status(400).json({ error: "Missing required field: name" });

  if (!institution?.primaryContact?.name || !institution?.primaryContact?.email) {
    return res
      .status(400)
      .json({ error: "Missing required primaryContact fields: name, email" });
  }

  // EN: Build institution object.
  // ES: Construye institución.
  const built: Institution = {
    id: institution.id ?? safeId("inst"),
    name: institution.name,
    primaryContact: institution.primaryContact as InstitutionContact,
    additionalContacts: Array.isArray(institution.additionalContacts)
      ? institution.additionalContacts
      : [],
    notes: institution.notes ?? "",
    createdAt: nowIso(),
  };

  // EN: Insert into proxy array (persist via db-repo).
  // ES: Inserta al proxy (persistencia vía db-repo).
  (institutions as unknown as Institution[]).unshift(built);

  // EN: Audit trail.
  // ES: Auditoría.
  pushLog({
    action: "CREATE",
    entityId: built.id,
    entityType: "INSTITUTION",
    actorId,
    actorName,
    changes: { name: { old: null, new: built.name } },
  });

  res.json({ ok: true, institution: built });
});

// ---------- Loans ----------

// EN: Create a loan request (stage REQUESTED).
// ES: Crea solicitud de loan (stage REQUESTED).
app.post("/api/loans", (req: Request, res: Response) => {
  const { actorId, actorName } = getAuth(req);
  const { loan } = req.body as { loan: Partial<Loan> };

  // EN: Validate required fields.
  // ES: Valida requeridos.
  if (!loan?.assetId || !loan?.userId || !loan?.dueDate) {
    return res
      .status(400)
      .json({ error: "Missing required fields: assetId, userId, dueDate" });
  }

  // EN: Validate asset exists and is AVAILABLE.
  // ES: Valida que el asset exista y esté AVAILABLE.
  const asset = (assets as unknown as Asset[]).find((a) => a.id === loan.assetId);
  if (!asset) return res.status(404).json({ error: "Asset not found" });
  if (asset.status !== "AVAILABLE")
    return res.status(409).json({ error: "Asset not AVAILABLE" });

  // EN: Validate institution if provided.
  // ES: Valida institución si viene.
  const institutionId = nonEmptyOrUndefined(loan.institutionId);
  if (institutionId) {
    const inst = (institutions as unknown as Institution[]).find(
      (i) => i.id === institutionId
    );
    if (!inst) return res.status(404).json({ error: "Institution not found" });
  }

  // EN: Build loan object; normalize optional strings to undefined.
  // ES: Construye loan; normaliza opcionales a undefined.
  const built: Loan = {
    id: (loan.id as string) ?? safeId("loan"),
    assetId: loan.assetId,
    userId: loan.userId,

    // EN: Custodian defaults to actor (avoid "unassigned").
    // ES: Custodian default = actor (evita "unassigned").
    custodianId: nonEmptyOrUndefined(loan.custodianId) ?? actorId,

    checkoutDate: "",
    dueDate: loan.dueDate,
    returnDate: null,

    // EN: Optional metadata (avoid empty strings).
    // ES: Metadata opcional (evitar strings vacíos).
    projectId: nonEmptyOrUndefined(loan.projectId),
    institutionId,
    institutionSite: nonEmptyOrUndefined(loan.institutionSite),
    institutionDept: nonEmptyOrUndefined(loan.institutionDept),

    purpose: loan.purpose ?? "",
    notificationEmail: loan.notificationEmail ?? "",
    stage: "REQUESTED",
    approvals: Array.isArray(loan.approvals) ? loan.approvals : [],
    extensionRequests: Array.isArray(loan.extensionRequests)
      ? loan.extensionRequests
      : [],
    returnEvidence: loan.returnEvidence,
    system: { remindersSent: {}, escalationsSent: {}, lastSystemCheckAt: nowIso() },
  };

  try {
    // EN: Persist immediately (FK errors show up here).
    // ES: Persistir de inmediato (errores FK salen aquí).
    saveLoan(built);

    // EN: Insert into in-memory list (proxy).
    // ES: Inserta a la lista (proxy).
    (loans as unknown as Loan[]).unshift(built);

    // EN: Log request event.
    // ES: Log del request.
    pushLog({
      action: "REQUEST_LOAN",
      entityId: built.id,
      entityType: "LOAN",
      actorId,
      actorName,
      changes: {
        stage: { old: null, new: "REQUESTED" },
        assetId: { old: null, new: built.assetId },
      },
    });

    res.json({ ok: true, loan: built });
  } catch (e: any) {
    return res
      .status(400)
      .json({ ok: false, error: e?.message ?? "Failed to save loan" });
  }
});

// EN: Approve a loan (workflow transitions).
// ES: Aprobar un loan (transiciones del flujo).
app.post("/api/loans/:id/approve", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName, role } = getAuth(req);
  const { comment } = req.body as { comment?: string };

  const loan = (loans as unknown as Loan[]).find((l) => l.id === id);
  if (!loan) return res.status(404).json({ error: "Loan not found" });

  const oldStage = loan.stage;

  // EN: Stage transitions:
  //   REQUESTED -> LOGISTICS_APPROVAL  (Manager/Admin)
  //   LOGISTICS_APPROVAL -> READY_FOR_PICKUP (Admin)
  // ES: Transiciones:
  //   REQUESTED -> LOGISTICS_APPROVAL (Manager/Admin)
  //   LOGISTICS_APPROVAL -> READY_FOR_PICKUP (Admin)
  if (loan.stage === "REQUESTED") {
    if (role !== "MANAGER" && role !== "ADMIN")
      return res.status(403).json({ error: "Manager role required" });

    loan.stage = "LOGISTICS_APPROVAL";
    loan.approvals = [
      ...(loan.approvals ?? []),
      {
        stage: "MANAGER_APPROVAL",
        decision: "APPROVED",
        approverId: actorId,
        at: nowIso(),
        comment,
      },
    ];
  } else if (loan.stage === "LOGISTICS_APPROVAL") {
    if (role !== "ADMIN")
      return res
        .status(403)
        .json({ error: "Admin role required for second approval" });

    loan.stage = "READY_FOR_PICKUP";
    loan.approvals = [
      ...(loan.approvals ?? []),
      {
        stage: "LOGISTICS_APPROVAL",
        decision: "APPROVED",
        approverId: actorId,
        at: nowIso(),
        comment,
      },
    ];
  } else {
    return res.status(409).json({
      error: "Loan cannot be approved at this stage",
      debug: { loanStage: loan.stage },
    });
  }

  // EN: Audit.
  // ES: Auditoría.
  pushLog({
    action: "APPROVE",
    entityId: loan.id,
    entityType: "LOAN",
    actorId,
    actorName,
    changes: { stage: { old: oldStage, new: loan.stage } },
  });

  try {
    // EN: Persist loan updates.
    // ES: Persistir cambios del loan.
    saveLoan(loan);
    res.json({ ok: true, loan });
  } catch (e: any) {
    res.status(400).json({ ok: false, error: e?.message ?? "Failed to save loan" });
  }
});

// EN: Reject a loan at REQUESTED stage.
// ES: Rechazar un loan en stage REQUESTED.
app.post("/api/loans/:id/reject", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName, role } = getAuth(req);
  const { comment } = req.body as { comment?: string };

  const loan = (loans as unknown as Loan[]).find((l) => l.id === id);
  if (!loan) return res.status(404).json({ error: "Loan not found" });
  if (loan.stage !== "REQUESTED")
    return res.status(409).json({ error: "Loan is not REQUESTED" });

  if (role !== "MANAGER" && role !== "ADMIN")
    return res.status(403).json({ error: "Manager role required" });

  const oldStage = loan.stage;
  loan.stage = "REJECTED";
  loan.approvals = [
    ...(loan.approvals ?? []),
    {
      stage: "MANAGER_APPROVAL",
      decision: "REJECTED",
      approverId: actorId,
      at: nowIso(),
      comment,
    },
  ];

  pushLog({
    action: "REJECT",
    entityId: loan.id,
    entityType: "LOAN",
    actorId,
    actorName,
    changes: { stage: { old: oldStage, new: loan.stage } },
  });

  try {
    saveLoan(loan);
    res.json({ ok: true, loan });
  } catch (e: any) {
    res.status(400).json({ ok: false, error: e?.message ?? "Failed to save loan" });
  }
});

// EN: Checkout a loan (ADMIN only) from READY_FOR_PICKUP -> CHECKED_OUT,
//     and set asset status AVAILABLE -> LOANED.
// ES: Hacer checkout (solo ADMIN) de READY_FOR_PICKUP -> CHECKED_OUT,
//     y asset de AVAILABLE -> LOANED.
app.post("/api/loans/:id/checkout", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName, role } = getAuth(req);

  if (role !== "ADMIN")
    return res.status(403).json({ error: "Admin role required for checkout" });

  const loan = (loans as unknown as Loan[]).find((l) => l.id === id);
  if (!loan) return res.status(404).json({ error: "Loan not found" });

  const asset = (assets as unknown as Asset[]).find((a) => a.id === loan.assetId);
  if (!asset) return res.status(404).json({ error: "Asset not found" });

  if (loan.stage !== "READY_FOR_PICKUP") {
    return res.status(409).json({
      error: "Loan must be READY_FOR_PICKUP",
      debug: { loanStage: loan.stage },
    });
  }

  if (asset.status !== "AVAILABLE") {
    return res.status(409).json({
      error: "Asset not AVAILABLE",
      debug: { assetStatus: asset.status },
    });
  }

  const oldStage = loan.stage;
  loan.stage = "CHECKED_OUT";
  loan.checkoutDate = nowIso();

  // EN: Custodian is the actor performing checkout.
  // ES: Custodian es el actor que hace checkout.
  loan.custodianId = actorId;

  // EN: Ensure system state exists.
  // ES: Asegura que exista system state.
  loan.system = loan.system ?? {
    remindersSent: {},
    escalationsSent: {},
    lastSystemCheckAt: nowIso(),
  };

  // EN: Update asset.
  // ES: Actualiza asset.
  const oldAssetStatus = asset.status;
  asset.status = "LOANED";
  asset.updatedAt = nowIso();
  saveAsset(asset);

  pushLog({
    action: "CHECKOUT",
    entityId: loan.id,
    entityType: "LOAN",
    actorId,
    actorName,
    changes: {
      stage: { old: oldStage, new: loan.stage },
      assetStatus: { old: oldAssetStatus, new: asset.status },
    },
  });

  try {
    saveLoan(loan);
    res.json({ ok: true, loan });
  } catch (e: any) {
    res.status(400).json({ ok: false, error: e?.message ?? "Failed to save loan" });
  }
});

// EN: Request return (CHECKED_OUT -> RETURN_REQUESTED).
// ES: Solicitar devolución (CHECKED_OUT -> RETURN_REQUESTED).
app.post("/api/loans/:id/request-return", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName } = getAuth(req);
  const { notes } = req.body as { notes?: string };

  const loan = (loans as unknown as Loan[]).find((l) => l.id === id);
  if (!loan) return res.status(404).json({ error: "Loan not found" });
  if (loan.stage !== "CHECKED_OUT")
    return res.status(409).json({ error: "Loan must be CHECKED_OUT" });

  const oldStage = loan.stage;
  loan.stage = "RETURN_REQUESTED";

  // EN: Merge notes into returnEvidence.
  // ES: Mezcla notas en returnEvidence.
  loan.returnEvidence = { ...(loan.returnEvidence ?? {}), notes };

  pushLog({
    action: "RETURN",
    entityId: loan.id,
    entityType: "LOAN",
    actorId,
    actorName,
    changes: { stage: { old: oldStage, new: loan.stage } },
  });

  try {
    saveLoan(loan);
    res.json({ ok: true, loan });
  } catch (e: any) {
    res.status(400).json({ ok: false, error: e?.message ?? "Failed to save loan" });
  }
});

// EN: Complete return (RETURN_REQUESTED -> RETURNED) and update asset status.
// ES: Completar devolución (RETURN_REQUESTED -> RETURNED) y actualizar asset.
app.post("/api/loans/:id/return", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName } = getAuth(req);
  const { evidence } = req.body as { evidence?: ReturnEvidence };

  const loan = (loans as unknown as Loan[]).find((l) => l.id === id);
  if (!loan) return res.status(404).json({ error: "Loan not found" });
  if (loan.stage !== "RETURN_REQUESTED")
    return res.status(409).json({ error: "Loan must be RETURN_REQUESTED" });

  const asset = (assets as unknown as Asset[]).find((a) => a.id === loan.assetId);
  if (!asset) return res.status(404).json({ error: "Asset not found" });

  const oldStage = loan.stage;
  loan.stage = "RETURNED";
  loan.returnDate = nowIso();

  // EN: Store return evidence (photos/notes/damage flags).
  // ES: Guarda evidencia de retorno.
  loan.returnEvidence = evidence ?? loan.returnEvidence;

  // EN: Update asset status based on damageReported.
  // ES: Actualiza asset según damageReported.
  const oldAssetStatus = asset.status;
  const damage = !!loan.returnEvidence?.damageReported;
  asset.status = damage ? "MAINTENANCE" : "AVAILABLE";
  asset.updatedAt = nowIso();
  saveAsset(asset);

  pushLog({
    action: "RETURN",
    entityId: loan.id,
    entityType: "LOAN",
    actorId,
    actorName,
    changes: {
      stage: { old: oldStage, new: loan.stage },
      assetStatus: { old: oldAssetStatus, new: asset.status },
      damageReported: { old: null, new: damage },
    },
  });

  try {
    saveLoan(loan);
    res.json({ ok: true, loan, asset });
  } catch (e: any) {
    res.status(400).json({ ok: false, error: e?.message ?? "Failed to save loan" });
  }
});

// ---------- Maintenance / Issues ----------

// EN: Schedule maintenance (ADMIN).
// ES: Agendar mantenimiento (ADMIN).
app.post("/api/assets/:id/schedule-maintenance", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName, role } = getAuth(req);
  const { scheduledAt, notes } = req.body as { scheduledAt?: string; notes?: string };

  if (role !== "ADMIN") return res.status(403).json({ error: "Admin role required" });

  const asset = (assets as unknown as Asset[]).find((a) => a.id === id);
  if (!asset) return res.status(404).json({ error: "Asset not found" });
  if (!scheduledAt) return res.status(400).json({ error: "Missing scheduledAt" });

  // EN: Plan object saved into asset.maintenancePlans (in-memory).
  // ES: Plan guardado en asset.maintenancePlans (en memoria).
  const plan: MaintenancePlan = {
    id: safeId("mnt"),
    scheduledAt: String(scheduledAt),
    notes: notes ?? "",
    createdAt: nowIso(),
    createdById: actorId,
  };

  asset.maintenancePlans = Array.isArray(asset.maintenancePlans) ? asset.maintenancePlans : [];
  asset.maintenancePlans.unshift(plan);

  asset.updatedAt = nowIso();

  // EN: WARNING: saveAsset only updates assets table, not maintenance_plans table.
  // ES: OJO: saveAsset solo actualiza assets, no persiste en maintenance_plans.
  saveAsset(asset);

  pushLog({
    action: "SCHEDULE_MAINTENANCE",
    entityId: asset.id,
    entityType: "ASSET",
    actorId,
    actorName,
    changes: {
      scheduledAt: { old: null, new: plan.scheduledAt },
      notes: { old: null, new: plan.notes },
    },
  });

  res.json({ ok: true, asset, plan });
});

// EN: Report an issue (sets asset to MAINTENANCE).
// ES: Reportar issue (pone asset en MAINTENANCE).
app.post("/api/assets/:id/report-issue", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName } = getAuth(req);
  const { severity, title, description } = req.body as {
    severity?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    title?: string;
    description?: string;
  };

  const asset = (assets as unknown as Asset[]).find((a) => a.id === id);
  if (!asset) return res.status(404).json({ error: "Asset not found" });

  // EN: Validate required issue fields.
  // ES: Valida requeridos.
  if (!severity || !title || !description) {
    return res.status(400).json({ error: "Missing fields: severity, title, description" });
  }

  const issue: IssueReport = {
    id: safeId("issue"),
    severity,
    title,
    description,
    reportedAt: nowIso(),
    reportedById: actorId,
  };

  asset.issueReports = Array.isArray(asset.issueReports) ? asset.issueReports : [];
  asset.issueReports.unshift(issue);

  const oldAssetStatus = asset.status;

  // EN: Reporting an issue moves asset into maintenance.
  // ES: Reportar issue manda asset a mantenimiento.
  asset.status = "MAINTENANCE";
  asset.updatedAt = nowIso();

  // EN: WARNING: saveAsset does not persist issue_reports table.
  // ES: OJO: saveAsset no persiste issue_reports.
  saveAsset(asset);

  pushLog({
    action: "REPORT_ISSUE",
    entityId: asset.id,
    entityType: "ASSET",
    actorId,
    actorName,
    changes: {
      severity: { old: null, new: severity },
      title: { old: null, new: title },
      assetStatus: { old: oldAssetStatus, new: asset.status },
    },
  });

  res.json({ ok: true, asset, issue });
});

// ---------- Kiosk ----------

// EN: Kiosk scan endpoint that can auto-checkout or auto-return based on asset status.
// ES: Endpoint kiosk scan que auto-checkout o auto-return según status del asset.
app.post("/api/kiosk/scan", async (req: Request, res: Response) => {
  const { actorId, actorName, role } = getAuth(req);

  if (role !== "ADMIN")
    return res.status(403).json({ error: "Admin role required for kiosk scan" });

  const { qrCode, userId, dueDate, evidence } = req.body as {
    qrCode?: string;
    userId?: string;
    dueDate?: string;
    evidence?: ReturnEvidence;
  };

  if (!qrCode) return res.status(400).json({ error: "Missing qrCode" });

  const asset = findAssetByQr(String(qrCode));
  if (!asset) return res.status(404).json({ error: "Asset not found for QR" });

  // EN: Log the scan.
  // ES: Log del escaneo.
  pushLog({
    action: "KIOSK_SCAN",
    entityId: asset.id,
    entityType: "ASSET",
    actorId,
    actorName,
    changes: { qrCode: { old: null, new: qrCode } },
  });

  // ---------------- Auto checkout flow ----------------
  // EN: If asset is available, create a loan and immediately checkout.
  // ES: Si el asset está available, crea loan y hace checkout inmediato.
  if (asset.status === "AVAILABLE") {
    if (!userId || !dueDate)
      return res
        .status(400)
        .json({ error: "For checkout, missing userId or dueDate" });

    const built: Loan = {
      id: safeId("loan"),
      assetId: asset.id,
      userId,
      custodianId: actorId,
      checkoutDate: "",
      dueDate,
      returnDate: null,
      projectId: undefined,
      institutionId: undefined,
      institutionSite: undefined,
      institutionDept: undefined,
      purpose: "KIOSK_SCAN",
      notificationEmail: "",
      stage: "READY_FOR_PICKUP",

      // EN: Auto approvals (both stages) for kiosk.
      // ES: Auto-aprobaciones para kiosk.
      approvals: [
        {
          stage: "MANAGER_APPROVAL",
          decision: "APPROVED",
          approverId: actorId,
          at: nowIso(),
          comment: "KIOSK AUTO",
        },
        {
          stage: "LOGISTICS_APPROVAL",
          decision: "APPROVED",
          approverId: actorId,
          at: nowIso(),
          comment: "KIOSK AUTO",
        },
      ],

      extensionRequests: [],
      system: { remindersSent: {}, escalationsSent: {}, lastSystemCheckAt: nowIso() },
    };

    // EN: Immediately set to checked out.
    // ES: Pasa directo a checked out.
    built.stage = "CHECKED_OUT";
    built.checkoutDate = nowIso();

    const oldAssetStatus = asset.status;
    asset.status = "LOANED";
    asset.updatedAt = nowIso();
    saveAsset(asset);

    try {
      // EN: Persist loan + push into list.
      // ES: Persistir loan + insertarlo al listado.
      saveLoan(built);
      (loans as unknown as Loan[]).unshift(built);

      pushLog({
        action: "CHECKOUT",
        entityId: built.id,
        entityType: "LOAN",
        actorId,
        actorName,
        changes: {
          via: { old: null, new: "KIOSK_SCAN" },
          stage: { old: "READY_FOR_PICKUP", new: "CHECKED_OUT" },
          assetStatus: { old: oldAssetStatus, new: asset.status },
        },
      });

      return res.json({ ok: true, mode: "AUTO_CHECKOUT", asset, loan: built });
    } catch (e: any) {
      return res.status(400).json({ ok: false, error: e?.message ?? "Failed to save loan" });
    }
  }

  // ---------------- Auto return flow ----------------
  // EN: If asset is loaned, find active loan and progress return flow automatically.
  // ES: Si el asset está LOANED, encuentra loan activo y completa devolución.
  if (asset.status === "LOANED") {
    const active = findActiveLoanByAssetId(asset.id);
    if (!active)
      return res.status(409).json({ error: "Asset is LOANED but no active loan found" });

    // EN: If still checked out, request return first.
    // ES: Si aún está checked out, primero request return.
    if (active.stage === "CHECKED_OUT") {
      active.stage = "RETURN_REQUESTED";
      active.returnEvidence = {
        ...(active.returnEvidence ?? {}),
        notes: "KIOSK AUTO RETURN",
      };
    }

    // EN: If in return requested, finalize return now.
    // ES: Si está en return requested, finaliza retorno.
    if (active.stage === "RETURN_REQUESTED") {
      const oldAssetStatus = asset.status;

      active.stage = "RETURNED";
      active.returnDate = nowIso();
      active.returnEvidence = evidence ?? active.returnEvidence;

      const damage = !!active.returnEvidence?.damageReported;
      asset.status = damage ? "MAINTENANCE" : "AVAILABLE";
      asset.updatedAt = nowIso();
      saveAsset(asset);

      try {
        saveLoan(active);

        pushLog({
          action: "RETURN",
          entityId: active.id,
          entityType: "LOAN",
          actorId,
          actorName,
          changes: {
            via: { old: null, new: "KIOSK_SCAN" },
            stage: { old: "RETURN_REQUESTED", new: "RETURNED" },
            assetStatus: { old: oldAssetStatus, new: asset.status },
          },
        });

        return res.json({ ok: true, mode: "AUTO_RETURN", asset, loan: active });
      } catch (e: any) {
        return res.status(400).json({ ok: false, error: e?.message ?? "Failed to save loan" });
      }
    }

    // EN: Not returnable if in other stages.
    // ES: No retornable si está en otras etapas.
    return res.status(409).json({
      error: "Loan not in returnable stage",
      debug: { loanStage: active.stage },
    });
  }

  // EN: Asset statuses other than AVAILABLE/LOANED not eligible for kiosk flow.
  // ES: Otros statuses no son elegibles para kiosk.
  return res.status(409).json({
    error: "Asset not eligible for kiosk flow",
    debug: { assetStatus: asset.status },
  });
});

// ---------- AI ----------

// EN: Simple "demand forecast" based on checkout frequency in last N days.
// ES: "Forecast" simple basado en frecuencia de checkouts en N días.
app.get("/api/ai/demand-forecast", (req: Request, res: Response) => {
  const { actorId, actorName } = getAuth(req);

  const days = Number((req.query as any)?.days ?? 14);
  const windowMs = Math.max(1, days) * DAY_MS;

  const now = Date.now();
  const start = now - windowMs;

  const listLoans = loans as unknown as Loan[];
  const listAssets = assets as unknown as Asset[];

  // EN: Count checkouts by assetId within the window (based on checkoutDate).
  // ES: Cuenta checkouts por assetId en la ventana (por checkoutDate).
  const counts: Record<string, number> = {};
  for (const l of Array.from(listLoans)) {
    const t = new Date(l.checkoutDate || "").getTime();
    if (!Number.isFinite(t)) continue;
    if (t >= start && t <= now) counts[l.assetId] = (counts[l.assetId] ?? 0) + 1;
  }

  // EN: Rank top 5 assets by checkout count.
  // ES: Ordena top 5 por número de préstamos.
  const ranked = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([assetId, c]) => {
      const asset = listAssets.find((a) => a.id === assetId);

      // EN: Convert count into an approximate weekly demand suggestion.
      // ES: Convierte count en “demanda semanal” aproximada.
      const demandExpected = Math.max(1, Math.round(c / Math.max(1, days / 7)));

      return {
        assetId,
        assetName: asset?.name ?? "Asset",
        lastNDaysLoans: c,
        expectedWeeklyDemand: demandExpected,
        suggestion:
          demandExpected >= 2
            ? "Consider additional units / prioritize availability"
            : "Normal demand",
      };
    });

  // EN: Log AI usage.
  // ES: Log de uso de AI.
  pushLog({
    action: "AI_FORECAST",
    entityId: safeId("ai"),
    entityType: "SYSTEM",
    actorId: actorId || "system",
    actorName: actorName || "System",
    changes: { days: { old: null, new: days }, topCount: { old: null, new: ranked.length } },
  });

  res.json({ ok: true, days, generatedAt: nowIso(), forecast: ranked });
});

// EN: "Traceability report" summarizing active loans + overdue + top institutions.
// ES: Reporte de trazabilidad: activos + vencidos + top instituciones.
app.get("/api/ai/traceability-report", (req: Request, res: Response) => {
  const { actorId, actorName } = getAuth(req);

  const now = new Date();
  const listLoans = loans as unknown as Loan[];

  // EN: Active = not returned.
  // ES: Activos = no devueltos.
  const active = listLoans.filter((l) => !l.returnDate);

  // EN: Overdue = dueDate < now.
  // ES: Vencidos = dueDate < ahora.
  const overdue = active.filter((l) => new Date(l.dueDate) < now);

  // EN: Group active loans by institutionId.
  // ES: Agrupa activos por institutionId.
  const byInstitution: Record<string, number> = {};
  for (const l of active) {
    const key = l.institutionId || "NO_INSTITUTION";
    byInstitution[key] = (byInstitution[key] ?? 0) + 1;
  }

  // EN: Top 5 institutions by active loans.
  // ES: Top 5 instituciones por loans activos.
  const topInstitutions = Object.entries(byInstitution)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([instId, count]) => ({
      institutionId: instId,
      institutionName: getInstitutionById(instId)?.name ?? "Institution",
      activeLoans: count,
    }));

  pushLog({
    action: "AI_TRACEABILITY_REPORT",
    entityId: safeId("ai-report"),
    entityType: "SYSTEM",
    actorId: actorId || "system",
    actorName: actorName || "System",
    changes: {
      activeLoans: { old: null, new: active.length },
      overdueLoans: { old: null, new: overdue.length },
    },
  });

  res.json({
    ok: true,
    generatedAt: nowIso(),
    summary: { activeLoans: active.length, overdueLoans: overdue.length, topInstitutions },
  });
});

// ---------- Automation ----------

// EN: Runs reminder/escalation automation for due/overdue loans.
//     mode="count" = dry-run stats only; mode="apply" = actually send + mark flags.
// ES: Ejecuta automatización de recordatorios/escalaciones.
//     mode="count" = solo conteo; mode="apply" = envía y marca flags.
app.post("/api/system/run-automation", async (req: Request, res: Response) => {
  const { actorId, actorName } = getAuth(req);
  const { mode = "count" } = req.body as { mode?: "count" | "apply" };

  const isApply = mode === "apply";
  const now = new Date();

  let remindersCreated = 0;
  let escalationsCreated = 0;

  const list = loans as unknown as Loan[];

  // EN: Eligible loans = active and in stages that represent possession/return flow.
  // ES: Elegibles = activos y en etapas de posesión/devolución.
  const eligible = list.filter(
    (l) => !l.returnDate && ["CHECKED_OUT", "RETURN_REQUESTED"].includes(l.stage)
  );

  // EN: Log automation run.
  // ES: Log del run.
  pushLog({
    action: "SYSTEM_AUTOMATION_RUN",
    entityId: safeId("automation"),
    entityType: "SYSTEM",
    actorId: actorId || "system",
    actorName: actorName || "System",
    changes: {
      runAt: { old: null, new: nowIso() },
      mode: { old: null, new: mode },
      eligibleLoans: { old: null, new: eligible.length },
    },
  });

  for (const loan of eligible) {
    const due = new Date(loan.dueDate);
    if (Number.isNaN(due.getTime())) continue;

    // EN: Snapshot of system state (or defaults).
    // ES: Snapshot de system state (o defaults).
    const snapshot =
      loan.system ?? { remindersSent: {}, escalationsSent: {}, lastSystemCheckAt: nowIso() };

    const msToDue = due.getTime() - now.getTime();
    const hoursToDue = msToDue / HOUR_MS;

    const recipients = getNotificationRecipients(loan);

    // ---------- Reminders ----------
    // EN: 48h window.
    // ES: Ventana 48h.
    if (hoursToDue <= 48 && hoursToDue > 24) {
      remindersCreated += 1;

      if (isApply && !snapshot.remindersSent["48h"]) {
        loan.system = loan.system ?? snapshot;
        loan.system.remindersSent["48h"] = true;
        loan.system.lastSystemCheckAt = nowIso();

        const email = buildReminderEmail(loan, "48h");
        await sendEmail(recipients, email.subject, email.body);

        saveLoan(loan);

        pushLog({
          action: "SYSTEM_REMINDER",
          entityId: loan.id,
          entityType: "LOAN",
          actorId: "system",
          actorName: "System",
          changes: {
            reason: { old: null, new: "DUE_IN_48H" },
            dueDate: { old: null, new: loan.dueDate },
          },
        });
      }
    }

    // EN: 24h window.
    // ES: Ventana 24h.
    if (hoursToDue <= 24 && hoursToDue > 0) {
      remindersCreated += 1;

      if (isApply && !snapshot.remindersSent["24h"]) {
        loan.system = loan.system ?? snapshot;
        loan.system.remindersSent["24h"] = true;
        loan.system.lastSystemCheckAt = nowIso();

        const email = buildReminderEmail(loan, "24h");
        await sendEmail(recipients, email.subject, email.body);

        saveLoan(loan);

        pushLog({
          action: "SYSTEM_REMINDER",
          entityId: loan.id,
          entityType: "LOAN",
          actorId: "system",
          actorName: "System",
          changes: {
            reason: { old: null, new: "DUE_IN_24H" },
            dueDate: { old: null, new: loan.dueDate },
          },
        });
      }
    }

    // ---------- Escalations ----------
    // EN: Overdue escalations at day 1, 3, 7.
    // ES: Escalaciones por vencimiento en día 1, 3, 7.
    if (now.getTime() > due.getTime()) {
      const overdueDays = clamp0(Math.floor((now.getTime() - due.getTime()) / DAY_MS));

      const checkEsc = async (day: 1 | 3 | 7) => {
        const key = `day${day}`;
        if (overdueDays >= day) {
          escalationsCreated += 1;

          if (isApply && !snapshot.escalationsSent[key]) {
            loan.system = loan.system ?? snapshot;
            loan.system.escalationsSent[key] = true;
            loan.system.lastSystemCheckAt = nowIso();

            const email = buildEscalationEmail(loan, day, overdueDays);
            await sendEmail(recipients, email.subject, email.body);

            saveLoan(loan);

            pushLog({
              action: "SYSTEM_ESCALATION",
              entityId: loan.id,
              entityType: "LOAN",
              actorId: "system",
              actorName: "System",
              changes: {
                reason: { old: null, new: `OVERDUE_DAY_${day}` },
                daysOverdue: { old: null, new: overdueDays },
              },
            });
          }
        }
      };

      await checkEsc(1);
      await checkEsc(3);
      await checkEsc(7);
    }
  }

  res.json({
    mode,
    remindersCreated,
    escalationsCreated,
    eligibleLoans: eligible.length,
    ranAt: nowIso(),
  });
});

// ---------------- Start ----------------

// EN: Start server on port 4000.
// ES: Inicia servidor en el puerto 4000.
const PORT = 4000;
app.listen(PORT, () => console.log(`✅ API running on http://localhost:${PORT}`));