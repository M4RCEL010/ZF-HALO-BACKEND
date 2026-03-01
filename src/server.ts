import express, { Request, Response } from "express";
import cors from "cors";
import { assets, loans, auditLogs, institutions, saveAsset, saveLoan } from "./data/db-repo";

// ---------------- Types ----------------
type AssetStatus = "AVAILABLE" | "LOANED" | "MAINTENANCE" | "RETIRED";
type AssetCategory = "COMPUTING" | "MEASUREMENT" | "TOOLS" | "VEHICLES" | "OTHER";

type ApprovalStage =
  | "REQUESTED" | "MANAGER_APPROVAL" | "LOGISTICS_APPROVAL"
  | "SECURITY_APPROVAL" | "FINANCE_APPROVAL" | "READY_FOR_PICKUP"
  | "CHECKED_OUT" | "RETURN_REQUESTED" | "RETURNED" | "REJECTED" | "CANCELLED";

type ActionType =
  | "CREATE" | "UPDATE" | "DELETE" | "CHECKOUT" | "RETURN" | "APPROVE" | "REJECT"
  | "REQUEST_LOAN" | "REQUEST_EXTENSION" | "APPROVE_EXTENSION" | "REJECT_EXTENSION"
  | "CANCEL" | "SYSTEM_REMINDER" | "SYSTEM_ESCALATION" | "SYSTEM_AUTOMATION_RUN"
  | "KIOSK_SCAN" | "SCHEDULE_MAINTENANCE" | "REPORT_ISSUE"
  | "AI_FORECAST" | "AI_TRACEABILITY_REPORT";

type EntityType = "ASSET" | "LOAN" | "USER" | "SYSTEM" | "INSTITUTION";
type ApprovalDecision = "APPROVED" | "REJECTED";

type ApprovalStep = {
  stage: "MANAGER_APPROVAL" | "LOGISTICS_APPROVAL" | "SECURITY_APPROVAL" | "FINANCE_APPROVAL";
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

// ✅ actorName agregado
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
const nowIso = () => new Date().toISOString();
const safeId = (prefix: string) => `${prefix}-${Math.random().toString(16).slice(2)}-${Date.now()}`;

function nonEmptyOrUndefined(v: any): string | undefined {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s : undefined;
}

function pushLog(
  entry: Omit<AuditLog, "id" | "timestamp"> & Partial<Pick<AuditLog, "id" | "timestamp">>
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
  (auditLogs as unknown as AuditLog[]).unshift(built);
  return built;
}

const DAY_MS = 1000 * 60 * 60 * 24;
const HOUR_MS = 1000 * 60 * 60;
const clamp0 = (n: number) => (n < 0 ? 0 : n);

function getInstitutionById(id?: string) {
  if (!id) return null;
  return (institutions as unknown as Institution[]).find((i) => i.id === id) || null;
}

function getNotificationRecipients(loan: Loan): string[] {
  const inst = getInstitutionById(loan.institutionId);
  const emails = new Set<string>();
  if (loan.notificationEmail) emails.add(loan.notificationEmail);
  if (inst?.primaryContact?.email) emails.add(inst.primaryContact.email);
  (inst?.additionalContacts ?? []).forEach((c) => c?.email && emails.add(c.email));
  if (emails.size === 0) emails.add("ops@example.com");
  return Array.from(emails);
}

async function sendEmail(to: string[], subject: string, body: string) {
  console.log("📧 Sending email", { to, subject, bodyPreview: body.slice(0, 120) + "..." });
  return { ok: true };
}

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

function buildEscalationEmail(loan: Loan, overdueDay: 1 | 3 | 7, overdueDays: number) {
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

function getAuth(req: Request) {
  const headerActor = String(req.header("x-user-id") ?? "").trim();
  const headerRole = String(req.header("x-user-role") ?? "").trim();
  const headerName = String(req.header("x-user-name") ?? "").trim();

  const bodyActor = (req.body as any)?.actorId ? String((req.body as any).actorId) : "";
  const bodyRole = (req.body as any)?.role ? String((req.body as any).role) : "";
  const bodyName = (req.body as any)?.actorName ? String((req.body as any).actorName) : "";

  const actorId = headerActor || bodyActor || "unknown";
  const actorName = headerName || bodyName || actorId;

  let role = (headerRole || bodyRole || "").toUpperCase();
  if (role === "ADMIN_PATRIMONIAL") role = "ADMIN";
  return { actorId, actorName, role };
}

function findAssetByQr(qrCode: string) {
  const list = assets as unknown as Asset[];
  const q = String(qrCode || "").trim();
  if (!q) return null;
  return list.find((a) => a.qrCode === q) || null;
}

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
const app = express();
app.use(cors());
app.use(express.json());

app.get("/health", (_req: Request, res: Response) => res.json({ ok: true }));

// ---------- Assets ----------
app.get("/api/assets", (req: Request, res: Response) => {
  const start = Date.now();
  const { limit = "50", offset = "0", search = "", status = "ALL" } = req.query as {
    limit?: string;
    offset?: string;
    search?: string;
    status?: string;
  };

  let result = Array.from(assets as unknown as Asset[]);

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

  if (status && status !== "ALL") result = result.filter((a) => a.status === status);

  const total = result.length;
  const page = result.slice(Number(offset), Number(offset) + Number(limit));
  res.json({ data: page, total, durationMs: Date.now() - start });
});

app.get("/api/assets/stats", (_req: Request, res: Response) => {
  const list = assets as unknown as Asset[];
  const counts = { AVAILABLE: 0, LOANED: 0, MAINTENANCE: 0, RETIRED: 0 };
  for (const a of Array.from(list)) {
    if (a.status === "AVAILABLE") counts.AVAILABLE++;
    else if (a.status === "LOANED") counts.LOANED++;
    else if (a.status === "MAINTENANCE") counts.MAINTENANCE++;
    else if (a.status === "RETIRED") counts.RETIRED++;
  }
  res.json({ total: list.length, counts, updatedAt: nowIso() });
});

app.get("/api/assets/batch", (req: Request, res: Response) => {
  const idsRaw = String((req.query as any)?.ids ?? "").trim();
  if (!idsRaw) return res.json({ data: [] });
  const ids = idsRaw.split(",").map((s) => s.trim()).filter(Boolean);
  const list = assets as unknown as Asset[];
  const found = ids.map((id) => list.find((a) => a.id === id)).filter(Boolean) as Asset[];
  res.json({ data: found });
});

app.get("/api/assets/:id", (req: Request, res: Response) => {
  const { id } = req.params;
  const asset = (assets as unknown as Asset[]).find((a) => a.id === id);
  if (!asset) return res.status(404).json({ error: "Asset not found" });
  res.json(asset);
});

app.get("/api/assets/qr/:qrCode", (req: Request, res: Response) => {
  const { qrCode } = req.params;
  const asset = findAssetByQr(String(qrCode));
  if (!asset) return res.status(404).json({ error: "Asset not found for QR" });
  res.json(asset);
});

// ---------- Read lists ----------
app.get("/api/loans", (_req: Request, res: Response) => res.json(Array.from(loans)));
app.get("/api/audit-logs", (_req: Request, res: Response) => res.json(Array.from(auditLogs)));
app.get("/api/institutions", (_req: Request, res: Response) => res.json(Array.from(institutions)));

// ---------- Institutions ----------
app.post("/api/institutions", (req: Request, res: Response) => {
  const { actorId, actorName } = getAuth(req);
  const { institution } = req.body as { institution?: Partial<Institution> };

  if (!institution?.name) return res.status(400).json({ error: "Missing required field: name" });
  if (!institution?.primaryContact?.name || !institution?.primaryContact?.email) {
    return res.status(400).json({ error: "Missing required primaryContact fields: name, email" });
  }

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

  (institutions as unknown as Institution[]).unshift(built);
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
app.post("/api/loans", (req: Request, res: Response) => {
  const { actorId, actorName } = getAuth(req);
  const { loan } = req.body as { loan: Partial<Loan> };

  if (!loan?.assetId || !loan?.userId || !loan?.dueDate) {
    return res.status(400).json({ error: "Missing required fields: assetId, userId, dueDate" });
  }

  const asset = (assets as unknown as Asset[]).find((a) => a.id === loan.assetId);
  if (!asset) return res.status(404).json({ error: "Asset not found" });
  if (asset.status !== "AVAILABLE") return res.status(409).json({ error: "Asset not AVAILABLE" });

  const institutionId = nonEmptyOrUndefined(loan.institutionId);
  if (institutionId) {
    const inst = (institutions as unknown as Institution[]).find((i) => i.id === institutionId);
    if (!inst) return res.status(404).json({ error: "Institution not found" });
  }

  const built: Loan = {
    id: (loan.id as string) ?? safeId("loan"),
    assetId: loan.assetId,
    userId: loan.userId,

    // ✅ NO "unassigned"
    custodianId: nonEmptyOrUndefined(loan.custodianId) ?? actorId,

    checkoutDate: "",
    dueDate: loan.dueDate,
    returnDate: null,

    // ✅ no mandar "" en opcionales (evita FK + datos sucios)
    projectId: nonEmptyOrUndefined(loan.projectId),
    institutionId,
    institutionSite: nonEmptyOrUndefined(loan.institutionSite),
    institutionDept: nonEmptyOrUndefined(loan.institutionDept),

    purpose: loan.purpose ?? "",
    notificationEmail: loan.notificationEmail ?? "",
    stage: "REQUESTED",
    approvals: Array.isArray(loan.approvals) ? loan.approvals : [],
    extensionRequests: Array.isArray(loan.extensionRequests) ? loan.extensionRequests : [],
    returnEvidence: loan.returnEvidence,
    system: { remindersSent: {}, escalationsSent: {}, lastSystemCheckAt: nowIso() },
  };

  try {
    // ✅ Persistir de inmediato (así FK falla aquí y lo ves clarito)
    saveLoan(built);

    (loans as unknown as Loan[]).unshift(built);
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
    return res.status(400).json({ ok: false, error: e?.message ?? "Failed to save loan" });
  }
});

app.post("/api/loans/:id/approve", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName, role } = getAuth(req);
  const { comment } = req.body as { comment?: string };

  const loan = (loans as unknown as Loan[]).find((l) => l.id === id);
  if (!loan) return res.status(404).json({ error: "Loan not found" });

  const oldStage = loan.stage;

  if (loan.stage === "REQUESTED") {
    if (role !== "MANAGER" && role !== "ADMIN") return res.status(403).json({ error: "Manager role required" });
    loan.stage = "LOGISTICS_APPROVAL";
    loan.approvals = [
      ...(loan.approvals ?? []),
      { stage: "MANAGER_APPROVAL", decision: "APPROVED", approverId: actorId, at: nowIso(), comment },
    ];
  } else if (loan.stage === "LOGISTICS_APPROVAL") {
    if (role !== "ADMIN") return res.status(403).json({ error: "Admin role required for second approval" });
    loan.stage = "READY_FOR_PICKUP";
    loan.approvals = [
      ...(loan.approvals ?? []),
      { stage: "LOGISTICS_APPROVAL", decision: "APPROVED", approverId: actorId, at: nowIso(), comment },
    ];
  } else {
    return res.status(409).json({ error: "Loan cannot be approved at this stage", debug: { loanStage: loan.stage } });
  }

  pushLog({
    action: "APPROVE",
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

app.post("/api/loans/:id/reject", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName, role } = getAuth(req);
  const { comment } = req.body as { comment?: string };

  const loan = (loans as unknown as Loan[]).find((l) => l.id === id);
  if (!loan) return res.status(404).json({ error: "Loan not found" });
  if (loan.stage !== "REQUESTED") return res.status(409).json({ error: "Loan is not REQUESTED" });
  if (role !== "MANAGER" && role !== "ADMIN") return res.status(403).json({ error: "Manager role required" });

  const oldStage = loan.stage;
  loan.stage = "REJECTED";
  loan.approvals = [
    ...(loan.approvals ?? []),
    { stage: "MANAGER_APPROVAL", decision: "REJECTED", approverId: actorId, at: nowIso(), comment },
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

app.post("/api/loans/:id/checkout", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName, role } = getAuth(req);

  if (role !== "ADMIN") return res.status(403).json({ error: "Admin role required for checkout" });

  const loan = (loans as unknown as Loan[]).find((l) => l.id === id);
  if (!loan) return res.status(404).json({ error: "Loan not found" });

  const asset = (assets as unknown as Asset[]).find((a) => a.id === loan.assetId);
  if (!asset) return res.status(404).json({ error: "Asset not found" });

  if (loan.stage !== "READY_FOR_PICKUP") {
    return res.status(409).json({ error: "Loan must be READY_FOR_PICKUP", debug: { loanStage: loan.stage } });
  }
  if (asset.status !== "AVAILABLE") {
    return res.status(409).json({ error: "Asset not AVAILABLE", debug: { assetStatus: asset.status } });
  }

  const oldStage = loan.stage;
  loan.stage = "CHECKED_OUT";
  loan.checkoutDate = nowIso();

  // ✅ custodianId real
  loan.custodianId = actorId;

  loan.system = loan.system ?? { remindersSent: {}, escalationsSent: {}, lastSystemCheckAt: nowIso() };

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

app.post("/api/loans/:id/request-return", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName } = getAuth(req);
  const { notes } = req.body as { notes?: string };

  const loan = (loans as unknown as Loan[]).find((l) => l.id === id);
  if (!loan) return res.status(404).json({ error: "Loan not found" });
  if (loan.stage !== "CHECKED_OUT") return res.status(409).json({ error: "Loan must be CHECKED_OUT" });

  const oldStage = loan.stage;
  loan.stage = "RETURN_REQUESTED";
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

app.post("/api/loans/:id/return", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName } = getAuth(req);
  const { evidence } = req.body as { evidence?: ReturnEvidence };

  const loan = (loans as unknown as Loan[]).find((l) => l.id === id);
  if (!loan) return res.status(404).json({ error: "Loan not found" });
  if (loan.stage !== "RETURN_REQUESTED") return res.status(409).json({ error: "Loan must be RETURN_REQUESTED" });

  const asset = (assets as unknown as Asset[]).find((a) => a.id === loan.assetId);
  if (!asset) return res.status(404).json({ error: "Asset not found" });

  const oldStage = loan.stage;
  loan.stage = "RETURNED";
  loan.returnDate = nowIso();
  loan.returnEvidence = evidence ?? loan.returnEvidence;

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
app.post("/api/assets/:id/schedule-maintenance", (req: Request, res: Response) => {
  const { id } = req.params;
  const { actorId, actorName, role } = getAuth(req);
  const { scheduledAt, notes } = req.body as { scheduledAt?: string; notes?: string };

  if (role !== "ADMIN") return res.status(403).json({ error: "Admin role required" });

  const asset = (assets as unknown as Asset[]).find((a) => a.id === id);
  if (!asset) return res.status(404).json({ error: "Asset not found" });
  if (!scheduledAt) return res.status(400).json({ error: "Missing scheduledAt" });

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
  asset.status = "MAINTENANCE";
  asset.updatedAt = nowIso();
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
app.post("/api/kiosk/scan", async (req: Request, res: Response) => {
  const { actorId, actorName, role } = getAuth(req);
  if (role !== "ADMIN") return res.status(403).json({ error: "Admin role required for kiosk scan" });

  const { qrCode, userId, dueDate, evidence } = req.body as {
    qrCode?: string;
    userId?: string;
    dueDate?: string;
    evidence?: ReturnEvidence;
  };

  if (!qrCode) return res.status(400).json({ error: "Missing qrCode" });

  const asset = findAssetByQr(String(qrCode));
  if (!asset) return res.status(404).json({ error: "Asset not found for QR" });

  pushLog({
    action: "KIOSK_SCAN",
    entityId: asset.id,
    entityType: "ASSET",
    actorId,
    actorName,
    changes: { qrCode: { old: null, new: qrCode } },
  });

  // Auto checkout
  if (asset.status === "AVAILABLE") {
    if (!userId || !dueDate) return res.status(400).json({ error: "For checkout, missing userId or dueDate" });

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
      approvals: [
        { stage: "MANAGER_APPROVAL", decision: "APPROVED", approverId: actorId, at: nowIso(), comment: "KIOSK AUTO" },
        { stage: "LOGISTICS_APPROVAL", decision: "APPROVED", approverId: actorId, at: nowIso(), comment: "KIOSK AUTO" },
      ],
      extensionRequests: [],
      system: { remindersSent: {}, escalationsSent: {}, lastSystemCheckAt: nowIso() },
    };

    built.stage = "CHECKED_OUT";
    built.checkoutDate = nowIso();

    const oldAssetStatus = asset.status;
    asset.status = "LOANED";
    asset.updatedAt = nowIso();
    saveAsset(asset);

    try {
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

  // Auto return
  if (asset.status === "LOANED") {
    const active = findActiveLoanByAssetId(asset.id);
    if (!active) return res.status(409).json({ error: "Asset is LOANED but no active loan found" });

    if (active.stage === "CHECKED_OUT") {
      active.stage = "RETURN_REQUESTED";
      active.returnEvidence = { ...(active.returnEvidence ?? {}), notes: "KIOSK AUTO RETURN" };
    }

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

    return res.status(409).json({ error: "Loan not in returnable stage", debug: { loanStage: active.stage } });
  }

  return res.status(409).json({ error: "Asset not eligible for kiosk flow", debug: { assetStatus: asset.status } });
});

// ---------- AI ----------
app.get("/api/ai/demand-forecast", (req: Request, res: Response) => {
  const { actorId, actorName } = getAuth(req);
  const days = Number((req.query as any)?.days ?? 14);
  const windowMs = Math.max(1, days) * DAY_MS;
  const now = Date.now();
  const start = now - windowMs;

  const listLoans = loans as unknown as Loan[];
  const listAssets = assets as unknown as Asset[];

  const counts: Record<string, number> = {};
  for (const l of Array.from(listLoans)) {
    const t = new Date(l.checkoutDate || "").getTime();
    if (!Number.isFinite(t)) continue;
    if (t >= start && t <= now) counts[l.assetId] = (counts[l.assetId] ?? 0) + 1;
  }

  const ranked = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([assetId, c]) => {
      const asset = listAssets.find((a) => a.id === assetId);
      const demandExpected = Math.max(1, Math.round(c / Math.max(1, days / 7)));
      return {
        assetId,
        assetName: asset?.name ?? "Asset",
        lastNDaysLoans: c,
        expectedWeeklyDemand: demandExpected,
        suggestion:
          demandExpected >= 2 ? "Consider additional units / prioritize availability" : "Normal demand",
      };
    });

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

app.get("/api/ai/traceability-report", (req: Request, res: Response) => {
  const { actorId, actorName } = getAuth(req);
  const now = new Date();
  const listLoans = loans as unknown as Loan[];
  const active = listLoans.filter((l) => !l.returnDate);
  const overdue = active.filter((l) => new Date(l.dueDate) < now);

  const byInstitution: Record<string, number> = {};
  for (const l of active) {
    const key = l.institutionId || "NO_INSTITUTION";
    byInstitution[key] = (byInstitution[key] ?? 0) + 1;
  }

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
    changes: { activeLoans: { old: null, new: active.length }, overdueLoans: { old: null, new: overdue.length } },
  });

  res.json({
    ok: true,
    generatedAt: nowIso(),
    summary: { activeLoans: active.length, overdueLoans: overdue.length, topInstitutions },
  });
});

// ---------- Automation ----------
app.post("/api/system/run-automation", async (req: Request, res: Response) => {
  const { actorId, actorName } = getAuth(req);
  const { mode = "count" } = req.body as { mode?: "count" | "apply" };
  const isApply = mode === "apply";
  const now = new Date();
  let remindersCreated = 0;
  let escalationsCreated = 0;

  const list = loans as unknown as Loan[];
  const eligible = list.filter(
    (l) => !l.returnDate && ["CHECKED_OUT", "RETURN_REQUESTED"].includes(l.stage)
  );

  pushLog({
    action: "SYSTEM_AUTOMATION_RUN",
    entityId: safeId("automation"),
    entityType: "SYSTEM",
    actorId: actorId || "system",
    actorName: actorName || "System",
    changes: { runAt: { old: null, new: nowIso() }, mode: { old: null, new: mode }, eligibleLoans: { old: null, new: eligible.length } },
  });

  for (const loan of eligible) {
    const due = new Date(loan.dueDate);
    if (Number.isNaN(due.getTime())) continue;

    const snapshot = loan.system ?? { remindersSent: {}, escalationsSent: {}, lastSystemCheckAt: nowIso() };
    const msToDue = due.getTime() - now.getTime();
    const hoursToDue = msToDue / HOUR_MS;
    const recipients = getNotificationRecipients(loan);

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
          changes: { reason: { old: null, new: "DUE_IN_48H" }, dueDate: { old: null, new: loan.dueDate } },
        });
      }
    }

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
          changes: { reason: { old: null, new: "DUE_IN_24H" }, dueDate: { old: null, new: loan.dueDate } },
        });
      }
    }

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

  res.json({ mode, remindersCreated, escalationsCreated, eligibleLoans: eligible.length, ranAt: nowIso() });
});

// ---------------- Start ----------------
const PORT = 4000;
app.listen(PORT, () => console.log(`✅ API running on http://localhost:${PORT}`));