// src/data/seed.ts
import db from "./database";

console.log("🌱 Seeding ZF Halo database...");
const t0 = Date.now();

const nowIso = () => new Date().toISOString();
const pad = (n: number, w = 4) => n.toString().padStart(w, "0");
const pick = <T>(arr: T[], i: number) => arr[i % arr.length];
const addDays = (d: Date, days: number) => { const n = new Date(d); n.setDate(n.getDate() + days); return n.toISOString(); };
const addHours = (d: Date, h: number) => { const n = new Date(d); n.setHours(n.getHours() + h); return n.toISOString(); };
const safeId = (p: string) => `${p}-${Math.random().toString(16).slice(2)}-${Date.now()}`;

const seedAll = db.transaction(() => {
  // Limpiar todo primero
  db.prepare("DELETE FROM audit_logs").run();
  db.prepare("DELETE FROM extension_requests").run();
  db.prepare("DELETE FROM loan_approvals").run();
  db.prepare("DELETE FROM loans").run();
  db.prepare("DELETE FROM issue_reports").run();
  db.prepare("DELETE FROM maintenance_plans").run();
  db.prepare("DELETE FROM assets").run();
  db.prepare("DELETE FROM institution_contacts").run();
  db.prepare("DELETE FROM institutions").run();

  // ── Institutions ──
  const insInst = db.prepare(`INSERT INTO institutions (id, name, notes, created_at) VALUES (?,?,?,?)`);
  const insContact = db.prepare(`INSERT INTO institution_contacts (institution_id, name, email, phone, role, is_primary) VALUES (?,?,?,?,?,?)`);

  insInst.run("inst-zf-hq", "ZF Halo HQ", "Institución demo", nowIso());
  insContact.run("inst-zf-hq", "Laura Rivera", "laura@zf.com", "", "Coordinator", 1);
  insContact.run("inst-zf-hq", "Miguel Torres", "miguel@zf.com", "", "Operations", 0);

  insInst.run("inst-ext-1", "Partner Corp", "Cliente externo 1", nowIso());
  insContact.run("inst-ext-1", "Carlos López", "carlos@partner.com", "+52 555 0001", "Manager", 1);

  // ── Assets (10,000) ──
  const BRANDS = ["ZF","Fluke","Tektronix","Bosch","Dell","Lenovo","HP","Makita","Toyota","Ford"];
  const DESC = [
    "Asset tracked under ZF Halo control system.",
    "Calibrated and ready for operations.",
    "Assigned to lab usage and field deployment.",
    "Includes standard accessories in carrying case.",
  ];
  const CATEGORIES = ["MEASUREMENT","COMPUTING","TOOLS","VEHICLES","OTHER"];
  const NAMES: Record<string, string[]> = {
    MEASUREMENT: ["Fluke 87V Multimeter","Tektronix Oscilloscope","Thermal Camera","Signal Generator","Power Analyzer","LCR Meter"],
    COMPUTING:   ["MacBook Pro 16","Dell Precision","ThinkPad X1","HP ZBook","iPad Pro","Workstation Tower"],
    TOOLS:       ["Bosch Drill Kit","Impact Driver Set","Angle Grinder","Laser Level Kit","Torque Wrench","Soldering Station"],
    VEHICLES:    ["Ford Transit Van","Toyota Hilux","Mercedes Sprinter","DJI Mavic 3 Drone","Utility Trailer","Service Cart"],
    OTHER:       ["Accessory Case","Spare Battery Pack","Protective Pelican Case","Calibration Kit"],
  };
  const MODELS: Record<string, string[]> = {
    MEASUREMENT: ["87V","TBS1102B","FLIR E8-XT","33500B","PW3390","LCR-6002"],
    COMPUTING:   ["M3 Pro","5570","Carbon Gen 11","Studio G9","M2","Xeon"],
    TOOLS:       ["18V","XR","GA5020C","GLL 3-80","TW-250","SS-60"],
    VEHICLES:    ["2023","2022","2021","Mavic 3","TR-200","SC-10"],
    OTHER:       ["GEN"],
  };
  const LOCATIONS = ["Lab A","Lab B","Warehouse 1","Field Ops","IT Dept","Maintenance Bay","Security Cage"];

  const insAsset = db.prepare(`
    INSERT INTO assets (id, name, brand, part_number, description, model, serial_number,
      qr_code, image_url, status, category, location, is_critical, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);

  for (let i = 0; i < 10000; i++) {
    const cat = CATEGORIES[i % CATEGORIES.length];
    const idNum = 100 + i;
    const r = i % 20;
    const status = r < 13 ? "AVAILABLE" : r < 17 ? "LOANED" : "MAINTENANCE";

    insAsset.run(
      `asset-${idNum}`,
      pick(NAMES[cat], i),
      pick(BRANDS, i),
      `PN-${cat.slice(0,3)}-${pad(idNum)}`,
      pick(DESC, i),
      pick(MODELS[cat], i),
      `SN-${cat.slice(0,3)}-${pad(idNum)}`,
      `ZF-${pad(idNum)}`,
      `https://picsum.photos/seed/asset-${idNum}/600/400`,
      status, cat,
      pick(LOCATIONS, i),
      cat === "MEASUREMENT" ? (i % 2 === 0 ? 1 : 0) : (i % 7 === 0 ? 1 : 0),
      nowIso()
    );
  }

  // ── Loans (100) ──
  const insLoan = db.prepare(`
    INSERT INTO loans (id, asset_id, user_id, custodian_id, checkout_date, due_date,
      return_date, project_id, institution_id, institution_site, institution_dept,
      purpose, notification_email, stage, reminders_sent, escalations_sent,
      last_system_check, return_notes, damage_reported)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);
  const insApproval = db.prepare(`
    INSERT INTO loan_approvals (loan_id, stage, decision, approver_id, at, comment)
    VALUES (?,?,?,?,?,?)
  `);
  const insLog = db.prepare(`
    INSERT INTO audit_logs (id, action, entity_id, entity_type, actor_id, timestamp, changes)
    VALUES (?,?,?,?,?,?,?)
  `);

  const base = new Date();
  const STAGES = ["REQUESTED","MANAGER_APPROVAL","LOGISTICS_APPROVAL","READY_FOR_PICKUP","CHECKED_OUT","RETURN_REQUESTED","RETURNED","REJECTED"];

  for (let idx = 0; idx < 100; idx++) {
    const assetId = `asset-${100 + idx}`;
    let stage = "CHECKED_OUT";
    let checkoutDate = addDays(base, -5);
    let dueDate = addDays(base, 10);
    let returnDate: string | null = null;
    let returnNotes = "";
    let damageReported = 0;

    if (idx < 10) {
      stage = "CHECKED_OUT"; checkoutDate = addDays(base, -2); dueDate = addDays(base, 7 + (idx % 14));
    } else if (idx < 20) {
      stage = "CHECKED_OUT"; checkoutDate = addDays(base, -3); dueDate = addHours(base, 6 + (idx % 30));
    } else if (idx < 30) {
      stage = "CHECKED_OUT"; checkoutDate = addDays(base, -20); dueDate = addDays(base, -(2 + (idx % 9)));
    } else if (idx < 40) {
      stage = "RETURN_REQUESTED"; checkoutDate = addDays(base, -12); dueDate = addDays(base, -(1 + (idx % 4)));
      returnNotes = "Return requested; pending inspection"; damageReported = idx % 3 === 0 ? 1 : 0;
    } else if (idx < 50) {
      stage = "RETURNED"; checkoutDate = addDays(base, -18); dueDate = addDays(base, -12); returnDate = addDays(base, -10);
    } else {
      stage = STAGES[idx % STAGES.length];
      checkoutDate = stage === "CHECKED_OUT" ? addDays(base, -1) : "";
      dueDate = addDays(base, 10);
    }

    const loanId = `loan-${idx + 1}`;
    insLoan.run(
      loanId, assetId, "u-3", "u-2",
      checkoutDate, dueDate, returnDate,
      `PRJ-${pad(idx + 1, 3)}`, "inst-zf-hq", "HQ Campus", "R&D",
      "Generated demo loan", "ops@example.com",
      stage, "{}", "{}", nowIso(), returnNotes, damageReported
    );

    if (["LOGISTICS_APPROVAL","READY_FOR_PICKUP","CHECKED_OUT","RETURN_REQUESTED","RETURNED"].includes(stage)) {
      insApproval.run(loanId, "MANAGER_APPROVAL", "APPROVED", "u-4", addDays(base, -1), "Approved for operational use");
    }
    if (["READY_FOR_PICKUP","CHECKED_OUT","RETURN_REQUESTED","RETURNED"].includes(stage)) {
      insApproval.run(loanId, "LOGISTICS_APPROVAL", "APPROVED", "u-5", addHours(base, -12), "Availability confirmed");
    }

    const action = stage === "REQUESTED" ? "REQUEST_LOAN"
      : ["RETURNED","RETURN_REQUESTED"].includes(stage) ? "RETURN"
      : stage.includes("APPROVAL") || stage === "READY_FOR_PICKUP" ? "APPROVE"
      : "CHECKOUT";

    insLog.run(
      safeId("log"), action, loanId, "LOAN", "u-2", nowIso(),
      JSON.stringify({ stage: { old: "—", new: stage }, assetId: { old: null, new: assetId } })
    );
  }
});

seedAll();
console.log(`✅ Seed completado en ${Date.now() - t0}ms`);
console.log("   • 2 institutions");
console.log("   • 10,000 assets");
console.log("   • 100 loans con approvals y audit logs");