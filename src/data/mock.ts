// ✅ BACKEND — src/data/mock.ts

// EN: User roles supported by the system.
// ES: Roles de usuario soportados por el sistema.
export type Role =
  | "ADMIN" | "CUSTODIAN" | "LOANEE" | "MANAGER"
  | "LOGISTICS" | "SECURITY" | "FINANCE" | "AUDITOR";

// EN: Allowed statuses for assets.
// ES: Estados permitidos para assets.
export type AssetStatus   = "AVAILABLE" | "LOANED" | "MAINTENANCE" | "RETIRED";

// EN: Allowed categories for assets.
// ES: Categorías permitidas para assets.
export type AssetCategory = "COMPUTING" | "MEASUREMENT" | "TOOLS" | "VEHICLES" | "OTHER";

// EN: Stages that define the loan approval / lifecycle workflow.
// ES: Etapas que definen el flujo de aprobación / ciclo de vida del préstamo.
export type ApprovalStage =
  | "REQUESTED" | "MANAGER_APPROVAL" | "LOGISTICS_APPROVAL"
  | "SECURITY_APPROVAL" | "FINANCE_APPROVAL" | "READY_FOR_PICKUP"
  | "CHECKED_OUT" | "RETURN_REQUESTED" | "RETURNED" | "REJECTED" | "CANCELLED";

// EN: Decision values for approval steps.
// ES: Valores posibles para decisiones de aprobación.
export type ApprovalDecision = "APPROVED" | "REJECTED";

// EN: One approval step record (who approved/rejected at which stage).
// ES: Un paso de aprobación (quién aprobó/rechazó y en qué etapa).
export type ApprovalStep = {
  stage: "MANAGER_APPROVAL" | "LOGISTICS_APPROVAL" | "SECURITY_APPROVAL" | "FINANCE_APPROVAL";
  decision: ApprovalDecision;
  approverId: string;
  at: string;
  comment?: string;
};

// EN: Status values for due-date extension requests.
// ES: Estados para solicitudes de extensión de fecha.
export type ExtensionStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

// EN: Represents a request to extend a loan (from_due_date → to_due_date).
// ES: Representa una solicitud para extender un préstamo (from_due_date → to_due_date).
export type ExtensionRequest = {
  id: string;
  requestedById: string;
  requestedAt: string;
  fromDueDate: string;
  toDueDate: string;
  reason?: string;
  status: ExtensionStatus;
  resolvedById?: string;
  resolvedAt?: string;
  resolutionComment?: string;
};

// EN: Evidence collected during return/inspection (photos, notes, damage).
// ES: Evidencia durante devolución/inspección (fotos, notas, daño).
export type ReturnEvidence = {
  photos?: string[];
  notes?: string;
  damageReported?: boolean;
  damageDescription?: string;
};

// EN: Core asset domain model (used by backend + UI).
// ES: Modelo base de asset (usado por backend + UI).
export type Asset = {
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
};

// EN: Contact info for institutions.
// ES: Información de contacto para instituciones.
export type InstitutionContact = {
  name: string;
  email: string;
  phone?: string;
  role?: string;
};

// EN: Institution domain model, with a primary contact and optional additional contacts.
// ES: Modelo de institución, con contacto primario y contactos adicionales opcionales.
export type Institution = {
  id: string;
  name: string;
  primaryContact: InstitutionContact;
  additionalContacts?: InstitutionContact[];
  notes?: string;
  createdAt: string;
};

// EN: System metadata stored per loan (reminders/escalations bookkeeping).
// ES: Metadatos del sistema por loan (registro de recordatorios/escalaciones).
export type LoanSystemState = {
  remindersSent: Record<string, boolean>;
  escalationsSent: Record<string, boolean>;
  lastSystemCheckAt?: string;
};

// EN: Loan domain model (ties an asset to a user with workflow data).
// ES: Modelo de préstamo (vincula asset con usuario + flujo).
export type Loan = {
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

// EN: All action/event names that can be written to audit logs.
// ES: Todos los nombres de acciones/eventos que se pueden registrar en auditoría.
export type ActionType =
  | "CREATE" | "UPDATE" | "DELETE" | "CHECKOUT" | "RETURN"
  | "APPROVE" | "REJECT" | "REQUEST_LOAN" | "REQUEST_EXTENSION"
  | "APPROVE_EXTENSION" | "REJECT_EXTENSION" | "CANCEL"
  | "SYSTEM_REMINDER" | "SYSTEM_ESCALATION" | "SYSTEM_AUTOMATION_RUN"
  | "KIOSK_SCAN" | "SCHEDULE_MAINTENANCE" | "REPORT_ISSUE"
  | "AI_FORECAST" | "AI_TRACEABILITY_REPORT";

// EN: Entity types that an audit log can refer to.
// ES: Tipos de entidad a los que puede referirse un audit log.
export type EntityType = "ASSET" | "LOAN" | "USER" | "SYSTEM" | "INSTITUTION";

// EN: Audit log record, capturing what changed and who did it.
// ES: Registro de auditoría, capturando cambios y quién los hizo.
export type AuditLog = {
  id: string;
  action: ActionType;
  entityId: string;
  entityType: EntityType;
  actorId: string;
  actorName?: string;  // EN: Optional display name for actor | ES: Nombre opcional del actor
  timestamp: string;
  changes: Record<string, { old: any; new: any }>;
};

// ---------- helpers ----------

// EN: Current time as ISO string.
// ES: Hora actual en formato ISO.
const nowIso  = () => new Date().toISOString();

// EN: Left-pad a number with zeros to width w (default 4).
// ES: Rellena con ceros a la izquierda hasta ancho w (default 4).
const pad     = (n: number, w = 4) => n.toString().padStart(w, "0");

// EN: Picks an item from array in a wrap-around manner (deterministic "random").
// ES: Elige un elemento del array con wrap-around (pseudo-aleatorio determinista).
const pick    = <T,>(arr: T[], i: number) => arr[i % arr.length];

// EN: Add days/hours to a date and return ISO string.
// ES: Suma días/horas a una fecha y regresa ISO string.
const addDays = (d: Date, days: number) => {
  const n = new Date(d); n.setDate(n.getDate() + days); return n.toISOString();
};
const addHours = (d: Date, hours: number) => {
  const n = new Date(d); n.setHours(n.getHours() + hours); return n.toISOString();
};

// ---------- Institutions seed ----------

// EN: Seed data for institutions (demo institution with contacts).
// ES: Datos seed de instituciones (institución demo con contactos).
export const institutions: Institution[] = [
  {
    id: "inst-zf-hq",
    name: "ZF Halo HQ",
    primaryContact: { name: "Laura Rivera", email: "laura@zf.com", role: "Coordinator" },
    additionalContacts: [{ name: "Miguel Torres", email: "miguel@zf.com", role: "Operations" }],
    notes: "Institución demo",
    createdAt: nowIso(),
  },
];

// ---------- Assets seed ----------

// EN: Reference arrays used to generate 10,000 assets deterministically.
// ES: Listas base para generar 10,000 assets de forma determinista.
const BRANDS     = ["ZF", "Fluke", "Tektronix", "Bosch", "Dell", "Lenovo", "HP", "Makita", "Toyota", "Ford"];
const DESC       = [
  "Asset tracked under ZF Halo control system.",
  "Calibrated and ready for operations.",
  "Assigned to lab usage and field deployment.",
  "Includes standard accessories in carrying case.",
];
const CATEGORIES: AssetCategory[] = ["MEASUREMENT", "COMPUTING", "TOOLS", "VEHICLES", "OTHER"];

// EN: Names by category (used for seeding realistic inventory).
// ES: Nombres por categoría (para simular inventario realista).
const NAMES: Record<AssetCategory, string[]> = {
  MEASUREMENT: ["Fluke 87V Multimeter","Tektronix Oscilloscope","Thermal Camera","Signal Generator","Power Analyzer","LCR Meter"],
  COMPUTING:   ["MacBook Pro 16","Dell Precision","ThinkPad X1","HP ZBook","iPad Pro","Workstation Tower"],
  TOOLS:       ["Bosch Drill Kit","Impact Driver Set","Angle Grinder","Laser Level Kit","Torque Wrench","Soldering Station"],
  VEHICLES:    ["Ford Transit Van","Toyota Hilux","Mercedes Sprinter","DJI Mavic 3 Drone","Utility Trailer","Service Cart"],
  OTHER:       ["Accessory Case","Spare Battery Pack","Protective Pelican Case","Calibration Kit"],
};

// EN: Models by category.
// ES: Modelos por categoría.
const MODELS: Record<AssetCategory, string[]> = {
  MEASUREMENT: ["87V","TBS1102B","FLIR E8-XT","33500B","PW3390","LCR-6002"],
  COMPUTING:   ["M3 Pro","5570","Carbon Gen 11","Studio G9","M2","Xeon"],
  TOOLS:       ["18V","XR","GA5020C","GLL 3-80","TW-250","SS-60"],
  VEHICLES:    ["2023","2022","2021","Mavic 3","TR-200","SC-10"],
  OTHER:       ["GEN"],
};

// EN: Example physical locations.
// ES: Ubicaciones ejemplo.
const LOCATIONS = ["Lab A","Lab B","Warehouse 1","Field Ops","IT Dept","Maintenance Bay","Security Cage"];

// EN: Factory function to generate one Asset given index i.
// ES: Función fábrica para generar un Asset dado el índice i.
const makeAsset = (i: number): Asset => {
  const category = CATEGORIES[i % CATEGORIES.length];

  // EN: Derive status distribution by using modulo.
  // ES: Distribución de status usando módulo.
  const r = i % 20;
  const status: AssetStatus = r < 13 ? "AVAILABLE" : r < 17 ? "LOANED" : "MAINTENANCE";

  const idNum = 100 + i;

  return {
    id: `asset-${idNum}`,
    name: pick(NAMES[category], i),
    brand: pick(BRANDS, i),
    partNumber: `PN-${category.slice(0, 3)}-${pad(idNum)}`,
    description: pick(DESC, i),
    model: pick(MODELS[category], i),
    serialNumber: `SN-${category.slice(0, 3)}-${pad(idNum)}`,
    qrCode: `ZF-${pad(idNum)}`,
    imageUrl: `https://picsum.photos/seed/asset-${idNum}/600/400`,

    status,
    category,
    location: pick(LOCATIONS, i),

    // EN: Mark some items as critical depending on category/index.
    // ES: Marca algunos como críticos según categoría/índice.
    isCritical: category === "MEASUREMENT" ? i % 2 === 0 : i % 7 === 0,

    updatedAt: nowIso(),
  };
};

// EN: Generate 10,000 assets.
// ES: Genera 10,000 assets.
export const assets: Asset[] = Array.from({ length: 10000 }, (_, i) => makeAsset(i));

// ---------- Loans seed (50 pedidos) ----------

// EN: Seed loans linked to first 50 assets.
// ES: Seed de loans ligados a los primeros 50 assets.
const base = new Date();
const seededAssetsForLoans = assets.slice(0, 50);

// EN: Create demo loans with varied stages and due dates to simulate real scenarios:
//     - normal checked out
//     - due soon (hours)
//     - overdue
//     - return requested
//     - returned
//     - pipeline stages (requested/approvals/ready)
// ES: Crea loans demo con etapas y fechas variadas para simular escenarios reales:
//     - checked out normal
//     - vence pronto (horas)
//     - vencidos
//     - devolución solicitada
//     - devueltos
//     - pipeline (requested/approvals/ready)
export const loans: Loan[] = seededAssetsForLoans.map((a, idx) => {
  let stage: ApprovalStage = "CHECKED_OUT";
  let checkoutDate = addDays(base, -5);
  let dueDate      = addDays(base, 10);
  let returnDate: string | null = null;
  const approvals: ApprovalStep[] = [];

  // EN: Fixed demo user IDs used across all seeded loans.
  // ES: IDs demo fijos para usuarios en los loans.
  const loaneeId    = "u-3";
  const custodianId = "u-2";
  const managerId   = "u-4";
  const logisticsId = "u-5";

  // EN: Split loans by index range to generate different states.
  // ES: Divide por rangos de índice para generar distintos estados.
  if (idx < 10) {
    // EN: Normal checked-out loans due in ~1–3 weeks.
    // ES: Loans normales en CHECKED_OUT con vencimiento ~1–3 semanas.
    stage = "CHECKED_OUT";
    checkoutDate = addDays(base, -2);
    dueDate = addDays(base, 7 + (idx % 14));

  } else if (idx < 20) {
    // EN: Checked-out loans due within hours (near-term).
    // ES: Loans CHECKED_OUT que vencen en horas (corto plazo).
    stage = "CHECKED_OUT";
    checkoutDate = addDays(base, -3);
    dueDate = addHours(base, 6 + (idx % 30));

  } else if (idx < 30) {
    // EN: Overdue loans (due date already in the past).
    // ES: Loans vencidos (due_date ya pasó).
    stage = "CHECKED_OUT";
    checkoutDate = addDays(base, -20);
    dueDate = addDays(base, -(2 + (idx % 9)));

  } else if (idx < 40) {
    // EN: Return requested on overdue-ish loans.
    // ES: Devolución solicitada.
    stage = "RETURN_REQUESTED";
    checkoutDate = addDays(base, -12);
    dueDate = addDays(base, -(1 + (idx % 4)));

  } else if (idx < 45) {
    // EN: Returned loans (with return date).
    // ES: Loans devueltos (con returnDate).
    stage = "RETURNED";
    checkoutDate = addDays(base, -18);
    dueDate = addDays(base, -12);
    returnDate = addDays(base, -10);

  } else {
    // EN: Pipeline/demo states before checkout (request + approvals + ready).
    // ES: Estados previos al checkout (solicitud + aprobaciones + listo).
    const m = idx - 45;
    if (m === 0) stage = "REQUESTED";
    if (m === 1) stage = "MANAGER_APPROVAL";
    if (m === 2) stage = "LOGISTICS_APPROVAL";
    if (m === 3) stage = "READY_FOR_PICKUP";
    if (m === 4) stage = "READY_FOR_PICKUP";

    checkoutDate = addDays(base, 0);
    dueDate = addDays(base, 10);

    // EN: If already past manager stage, seed manager approval record.
    // ES: Si ya pasó por manager, agrega registro de aprobación manager.
    if (stage === "LOGISTICS_APPROVAL" || stage === "READY_FOR_PICKUP") {
      approvals.push({
        stage: "MANAGER_APPROVAL",
        decision: "APPROVED",
        approverId: managerId,
        at: addDays(base, -1),
        comment: "Approved for operational use",
      });
    }

    // EN: If ready for pickup, seed logistics approval as well.
    // ES: Si está READY_FOR_PICKUP, agrega aprobación de logística.
    if (stage === "READY_FOR_PICKUP") {
      approvals.push({
        stage: "LOGISTICS_APPROVAL",
        decision: "APPROVED",
        approverId: logisticsId,
        at: addHours(base, -12),
        comment: "Availability confirmed",
      });
    }
  }

  // EN: Final loan object for this seeded asset.
  // ES: Objeto final del loan para este asset.
  return {
    id: `loan-${idx + 1}`,
    assetId: a.id,
    userId: loaneeId,
    custodianId,
    checkoutDate, dueDate, returnDate,

    // EN: Institution metadata.
    // ES: Metadata de institución.
    institutionId: "inst-zf-hq",
    institutionSite: "HQ Campus",
    institutionDept: "R&D",

    // EN: Misc business metadata.
    // ES: Metadata de negocio.
    purpose: "Generated demo loan",
    notificationEmail: "ops@example.com",
    projectId: `PRJ-${pad(idx + 1, 3)}`,

    stage,
    approvals,

    // EN: Seed empty extension requests.
    // ES: Inicializa solicitudes de extensión vacías.
    extensionRequests: [],

    // EN: Only attach returnEvidence for return-requested items.
    // ES: Solo agrega returnEvidence si está en RETURN_REQUESTED.
    returnEvidence: stage === "RETURN_REQUESTED"
      ? { notes: "Return requested; pending inspection", damageReported: idx % 3 === 0 }
      : undefined,

    // EN: System bookkeeping defaults.
    // ES: Defaults del sistema.
    system: { remindersSent: {}, escalationsSent: {}, lastSystemCheckAt: nowIso() },
  };
});

// ---------- Audit Logs seed ----------

// EN: Human-readable names for actor IDs (used in seeded audit logs).
// ES: Nombres legibles por actorId (para audit logs seed).
const ACTOR_NAMES: Record<string, string> = {
  "u-2": "Custodian User",
  "u-3": "Loanee User",
  "u-4": "Manager User",
  "u-5": "Logistics User",
  "unknown": "System",
};

// EN: Create audit logs from each loan to simulate event history.
// ES: Crea audit logs a partir de cada loan para simular historial de eventos.
export const auditLogs: AuditLog[] = loans.map((l, i) => {
  // EN: Derive action from the loan stage (simple heuristic).
  // ES: Determina la acción según el stage (heurística simple).
  const action: ActionType =
    l.stage === "REQUESTED"                                          ? "REQUEST_LOAN" :
    l.stage === "RETURN_REQUESTED" || l.stage === "RETURNED"        ? "RETURN"       :
    l.stage.includes("APPROVAL") || l.stage === "READY_FOR_PICKUP"  ? "APPROVE"      :
    "CHECKOUT";

  // EN: Choose actorId: approvals attributed to manager; otherwise custodian/system.
  // ES: actorId: aprobaciones al manager; si no, custodian/sistema.
  const actorId   = l.stage.includes("APPROVAL") ? "u-4" : l.custodianId || "unknown";

  // EN: Resolve display name for actor.
  // ES: Resuelve nombre visible del actor.
  const actorName = ACTOR_NAMES[actorId] ?? actorId;

  return {
    // EN: Unique-ish log ID using timestamp + index.
    // ES: ID “único” usando timestamp + índice.
    id: `log-${Date.now() + i}`,

    action,
    entityId: l.id,
    entityType: "LOAN",
    actorId,
    actorName,

    // EN: Timestamp of the log event.
    // ES: Timestamp del evento.
    timestamp: nowIso(),

    // EN: Changes payload: what fields changed (old/new).
    // ES: Payload de cambios: qué cambió (old/new).
    changes: {
      stage:             { old: "—",  new: l.stage },
      assetId:           { old: null, new: l.assetId },
      dueDate:           { old: null, new: l.dueDate },
      notificationEmail: { old: null, new: l.notificationEmail },
      projectId:         { old: null, new: l.projectId },
    },
  };
});