// ✅ BACKEND — src/data/mock.ts

export type Role =
  | "ADMIN" | "CUSTODIAN" | "LOANEE" | "MANAGER"
  | "LOGISTICS" | "SECURITY" | "FINANCE" | "AUDITOR";

export type AssetStatus   = "AVAILABLE" | "LOANED" | "MAINTENANCE" | "RETIRED";
export type AssetCategory = "COMPUTING" | "MEASUREMENT" | "TOOLS" | "VEHICLES" | "OTHER";

export type ApprovalStage =
  | "REQUESTED" | "MANAGER_APPROVAL" | "LOGISTICS_APPROVAL"
  | "SECURITY_APPROVAL" | "FINANCE_APPROVAL" | "READY_FOR_PICKUP"
  | "CHECKED_OUT" | "RETURN_REQUESTED" | "RETURNED" | "REJECTED" | "CANCELLED";

export type ApprovalDecision = "APPROVED" | "REJECTED";

export type ApprovalStep = {
  stage: "MANAGER_APPROVAL" | "LOGISTICS_APPROVAL" | "SECURITY_APPROVAL" | "FINANCE_APPROVAL";
  decision: ApprovalDecision;
  approverId: string;
  at: string;
  comment?: string;
};

export type ExtensionStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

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

export type ReturnEvidence = {
  photos?: string[];
  notes?: string;
  damageReported?: boolean;
  damageDescription?: string;
};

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

export type InstitutionContact = {
  name: string;
  email: string;
  phone?: string;
  role?: string;
};

export type Institution = {
  id: string;
  name: string;
  primaryContact: InstitutionContact;
  additionalContacts?: InstitutionContact[];
  notes?: string;
  createdAt: string;
};

export type LoanSystemState = {
  remindersSent: Record<string, boolean>;
  escalationsSent: Record<string, boolean>;
  lastSystemCheckAt?: string;
};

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

export type ActionType =
  | "CREATE" | "UPDATE" | "DELETE" | "CHECKOUT" | "RETURN"
  | "APPROVE" | "REJECT" | "REQUEST_LOAN" | "REQUEST_EXTENSION"
  | "APPROVE_EXTENSION" | "REJECT_EXTENSION" | "CANCEL"
  | "SYSTEM_REMINDER" | "SYSTEM_ESCALATION" | "SYSTEM_AUTOMATION_RUN"
  | "KIOSK_SCAN" | "SCHEDULE_MAINTENANCE" | "REPORT_ISSUE"
  | "AI_FORECAST" | "AI_TRACEABILITY_REPORT";

export type EntityType = "ASSET" | "LOAN" | "USER" | "SYSTEM" | "INSTITUTION";

export type AuditLog = {
  id: string;
  action: ActionType;
  entityId: string;
  entityType: EntityType;
  actorId: string;
  actorName?: string;  // ✅ NUEVO
  timestamp: string;
  changes: Record<string, { old: any; new: any }>;
};

// ---------- helpers ----------
const nowIso  = () => new Date().toISOString();
const pad     = (n: number, w = 4) => n.toString().padStart(w, "0");
const pick    = <T,>(arr: T[], i: number) => arr[i % arr.length];

const addDays = (d: Date, days: number) => {
  const n = new Date(d); n.setDate(n.getDate() + days); return n.toISOString();
};
const addHours = (d: Date, hours: number) => {
  const n = new Date(d); n.setHours(n.getHours() + hours); return n.toISOString();
};

// ---------- Institutions seed ----------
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
const BRANDS     = ["ZF", "Fluke", "Tektronix", "Bosch", "Dell", "Lenovo", "HP", "Makita", "Toyota", "Ford"];
const DESC       = [
  "Asset tracked under ZF Halo control system.",
  "Calibrated and ready for operations.",
  "Assigned to lab usage and field deployment.",
  "Includes standard accessories in carrying case.",
];
const CATEGORIES: AssetCategory[] = ["MEASUREMENT", "COMPUTING", "TOOLS", "VEHICLES", "OTHER"];

const NAMES: Record<AssetCategory, string[]> = {
  MEASUREMENT: ["Fluke 87V Multimeter","Tektronix Oscilloscope","Thermal Camera","Signal Generator","Power Analyzer","LCR Meter"],
  COMPUTING:   ["MacBook Pro 16","Dell Precision","ThinkPad X1","HP ZBook","iPad Pro","Workstation Tower"],
  TOOLS:       ["Bosch Drill Kit","Impact Driver Set","Angle Grinder","Laser Level Kit","Torque Wrench","Soldering Station"],
  VEHICLES:    ["Ford Transit Van","Toyota Hilux","Mercedes Sprinter","DJI Mavic 3 Drone","Utility Trailer","Service Cart"],
  OTHER:       ["Accessory Case","Spare Battery Pack","Protective Pelican Case","Calibration Kit"],
};

const MODELS: Record<AssetCategory, string[]> = {
  MEASUREMENT: ["87V","TBS1102B","FLIR E8-XT","33500B","PW3390","LCR-6002"],
  COMPUTING:   ["M3 Pro","5570","Carbon Gen 11","Studio G9","M2","Xeon"],
  TOOLS:       ["18V","XR","GA5020C","GLL 3-80","TW-250","SS-60"],
  VEHICLES:    ["2023","2022","2021","Mavic 3","TR-200","SC-10"],
  OTHER:       ["GEN"],
};

const LOCATIONS = ["Lab A","Lab B","Warehouse 1","Field Ops","IT Dept","Maintenance Bay","Security Cage"];

const makeAsset = (i: number): Asset => {
  const category = CATEGORIES[i % CATEGORIES.length];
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
    isCritical: category === "MEASUREMENT" ? i % 2 === 0 : i % 7 === 0,
    updatedAt: nowIso(),
  };
};

export const assets: Asset[] = Array.from({ length: 10000 }, (_, i) => makeAsset(i));

// ---------- Loans seed (50 pedidos) ----------
const base = new Date();
const seededAssetsForLoans = assets.slice(0, 50);

export const loans: Loan[] = seededAssetsForLoans.map((a, idx) => {
  let stage: ApprovalStage = "CHECKED_OUT";
  let checkoutDate = addDays(base, -5);
  let dueDate      = addDays(base, 10);
  let returnDate: string | null = null;
  const approvals: ApprovalStep[] = [];

  const loaneeId    = "u-3";
  const custodianId = "u-2";
  const managerId   = "u-4";
  const logisticsId = "u-5";

  if (idx < 10) {
    stage = "CHECKED_OUT";
    checkoutDate = addDays(base, -2);
    dueDate = addDays(base, 7 + (idx % 14));
  } else if (idx < 20) {
    stage = "CHECKED_OUT";
    checkoutDate = addDays(base, -3);
    dueDate = addHours(base, 6 + (idx % 30));
  } else if (idx < 30) {
    stage = "CHECKED_OUT";
    checkoutDate = addDays(base, -20);
    dueDate = addDays(base, -(2 + (idx % 9)));
  } else if (idx < 40) {
    stage = "RETURN_REQUESTED";
    checkoutDate = addDays(base, -12);
    dueDate = addDays(base, -(1 + (idx % 4)));
  } else if (idx < 45) {
    stage = "RETURNED";
    checkoutDate = addDays(base, -18);
    dueDate = addDays(base, -12);
    returnDate = addDays(base, -10);
  } else {
    const m = idx - 45;
    if (m === 0) stage = "REQUESTED";
    if (m === 1) stage = "MANAGER_APPROVAL";
    if (m === 2) stage = "LOGISTICS_APPROVAL";
    if (m === 3) stage = "READY_FOR_PICKUP";
    if (m === 4) stage = "READY_FOR_PICKUP";
    checkoutDate = addDays(base, 0);
    dueDate = addDays(base, 10);

    if (stage === "LOGISTICS_APPROVAL" || stage === "READY_FOR_PICKUP") {
      approvals.push({ stage: "MANAGER_APPROVAL", decision: "APPROVED", approverId: managerId, at: addDays(base, -1), comment: "Approved for operational use" });
    }
    if (stage === "READY_FOR_PICKUP") {
      approvals.push({ stage: "LOGISTICS_APPROVAL", decision: "APPROVED", approverId: logisticsId, at: addHours(base, -12), comment: "Availability confirmed" });
    }
  }

  return {
    id: `loan-${idx + 1}`,
    assetId: a.id,
    userId: loaneeId,
    custodianId,
    checkoutDate, dueDate, returnDate,
    institutionId: "inst-zf-hq",
    institutionSite: "HQ Campus",
    institutionDept: "R&D",
    purpose: "Generated demo loan",
    notificationEmail: "ops@example.com",
    projectId: `PRJ-${pad(idx + 1, 3)}`,
    stage, approvals,
    extensionRequests: [],
    returnEvidence: stage === "RETURN_REQUESTED"
      ? { notes: "Return requested; pending inspection", damageReported: idx % 3 === 0 }
      : undefined,
    system: { remindersSent: {}, escalationsSent: {}, lastSystemCheckAt: nowIso() },
  };
});

// ---------- Audit Logs seed ----------
// ✅ Nombres de actores para el seed
const ACTOR_NAMES: Record<string, string> = {
  "u-2": "Custodian User",
  "u-3": "Loanee User",
  "u-4": "Manager User",
  "u-5": "Logistics User",
  "unknown": "System",
};

export const auditLogs: AuditLog[] = loans.map((l, i) => {
  const action: ActionType =
    l.stage === "REQUESTED"                                          ? "REQUEST_LOAN" :
    l.stage === "RETURN_REQUESTED" || l.stage === "RETURNED"        ? "RETURN"       :
    l.stage.includes("APPROVAL") || l.stage === "READY_FOR_PICKUP"  ? "APPROVE"      :
    "CHECKOUT";

  const actorId   = l.stage.includes("APPROVAL") ? "u-4" : l.custodianId || "unknown";
  const actorName = ACTOR_NAMES[actorId] ?? actorId; // ✅ NUEVO

  return {
    id: `log-${Date.now() + i}`,
    action,
    entityId: l.id,
    entityType: "LOAN",
    actorId,
    actorName,  // ✅ NUEVO
    timestamp: nowIso(),
    changes: {
      stage:             { old: "—",  new: l.stage },
      assetId:           { old: null, new: l.assetId },
      dueDate:           { old: null, new: l.dueDate },
      notificationEmail: { old: null, new: l.notificationEmail },
      projectId:         { old: null, new: l.projectId },
    },
  };
});