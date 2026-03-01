// src/data/seed.ts
import db from "./database";

// EN: Seed script entrypoint: fills the SQLite DB with demo data.
// ES: Punto de entrada del seed: llena la BD SQLite con datos demo.
console.log("🌱 Seeding ZF Halo database...");

// EN: Start timer (ms).
// ES: Inicio del cronómetro (ms).
const t0 = Date.now();

// EN: Small helpers for deterministic-ish seeding.
// ES: Helpers pequeños para seeding.
const nowIso = () => new Date().toISOString(); // EN: current ISO timestamp | ES: timestamp ISO actual
const pad = (n: number, w = 4) => n.toString().padStart(w, "0"); // EN: zero-pad number | ES: relleno con ceros
const pick = <T>(arr: T[], i: number) => arr[i % arr.length]; // EN: wrap-around pick | ES: pick con wrap-around
const addDays = (d: Date, days: number) => { const n = new Date(d); n.setDate(n.getDate() + days); return n.toISOString(); }; // EN: add days | ES: suma días
const addHours = (d: Date, h: number) => { const n = new Date(d); n.setHours(n.getHours() + h); return n.toISOString(); }; // EN: add hours | ES: suma horas

// EN: Generate a "safe-ish" unique id using random + time.
// ES: Genera un id “casi único” usando random + tiempo.
const safeId = (p: string) => `${p}-${Math.random().toString(16).slice(2)}-${Date.now()}`;

// EN: Wrap everything inside a single DB transaction:
//     - Faster (one commit)
//     - Atomic (all-or-nothing)
// ES: Encapsula todo en una sola transacción:
//     - Más rápido (un commit)
//     - Atómico (todo o nada)
const seedAll = db.transaction(() => {
  // EN: Clean all tables first (reset seed).
  // ES: Limpia todas las tablas primero (reset del seed).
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
  // EN: Prepared statements for institutions + contacts insert.
  // ES: Statements preparados para insertar instituciones + contactos.
  const insInst = db.prepare(`INSERT INTO institutions (id, name, notes, created_at) VALUES (?,?,?,?)`);
  const insContact = db.prepare(`INSERT INTO institution_contacts (institution_id, name, email, phone, role, is_primary) VALUES (?,?,?,?,?,?)`);

  // EN: Insert demo internal institution (HQ) with two contacts.
  // ES: Inserta institución demo interna (HQ) con dos contactos.
  insInst.run("inst-zf-hq", "ZF Halo HQ", "Institución demo", nowIso());
  insContact.run("inst-zf-hq", "Laura Rivera", "laura@zf.com", "", "Coordinator", 1);
  insContact.run("inst-zf-hq", "Miguel Torres", "miguel@zf.com", "", "Operations", 0);

  // EN: Insert an external partner institution with one primary contact.
  // ES: Inserta institución externa con un contacto primario.
  insInst.run("inst-ext-1", "Partner Corp", "Cliente externo 1", nowIso());
  insContact.run("inst-ext-1", "Carlos López", "carlos@partner.com", "+52 555 0001", "Manager", 1);

  // ── Assets (10,000) ──
  // EN: Dictionaries used to generate realistic assets.
  // ES: Diccionarios para generar assets realistas.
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

  // EN: Prepared statement for inserting an asset row (fast inside loop).
  // ES: Statement preparado para insertar assets (rápido dentro del loop).
  const insAsset = db.prepare(`
    INSERT INTO assets (id, name, brand, part_number, description, model, serial_number,
      qr_code, image_url, status, category, location, is_critical, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);

  // EN: Insert 10,000 assets with deterministic distribution of categories/statuses.
  // ES: Inserta 10,000 assets con distribución determinista de categorías/status.
  for (let i = 0; i < 10000; i++) {
    const cat = CATEGORIES[i % CATEGORIES.length];
    const idNum = 100 + i;

    // EN: Status distribution: most AVAILABLE, some LOANED, some MAINTENANCE.
    // ES: Distribución de status: mayoría AVAILABLE, algunos LOANED, algunos MAINTENANCE.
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
      `ZF-${pad(idNum)}`, // EN: qr_code | ES: código QR
      `https://picsum.photos/seed/asset-${idNum}/600/400`,
      status,
      cat,
      pick(LOCATIONS, i),

      // EN: critical flag (1/0) based on category/index.
      // ES: bandera de crítico (1/0) según categoría/índice.
      cat === "MEASUREMENT" ? (i % 2 === 0 ? 1 : 0) : (i % 7 === 0 ? 1 : 0),

      nowIso()
    );
  }

  // ── Loans (100) ──
  // EN: Prepared statements for loans, approvals, and audit logs.
  // ES: Statements preparados para loans, approvals y audit logs.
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

  // EN: Base date used to generate checkout/due/return timelines.
  // ES: Fecha base para generar timelines de checkout/due/return.
  const base = new Date();

  // EN: Used for later "random-ish" stage assignment for idx >= 50.
  // ES: Usado para asignar stages “random-ish” cuando idx >= 50.
  const STAGES = ["REQUESTED","MANAGER_APPROVAL","LOGISTICS_APPROVAL","READY_FOR_PICKUP","CHECKED_OUT","RETURN_REQUESTED","RETURNED","REJECTED"];

  // EN: Insert 100 loans tied to first 100 assets (asset-100..asset-199).
  // ES: Inserta 100 loans ligados a los primeros 100 assets (asset-100..asset-199).
  for (let idx = 0; idx < 100; idx++) {
    const assetId = `asset-${100 + idx}`;

    // EN: Defaults.
    // ES: Defaults.
    let stage = "CHECKED_OUT";
    let checkoutDate = addDays(base, -5);
    let dueDate = addDays(base, 10);
    let returnDate: string | null = null;
    let returnNotes = "";
    let damageReported = 0;

    // EN: Create varied scenarios by index ranges.
    // ES: Crea escenarios variados por rangos de índice.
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
      // EN: For remaining loans, cycle through stages array.
      // ES: Para los restantes, cicla stages.
      stage = STAGES[idx % STAGES.length];

      // EN: Only set checkoutDate if the stage is CHECKED_OUT; otherwise blank.
      // ES: Solo setea checkoutDate si está CHECKED_OUT; si no, vacío.
      checkoutDate = stage === "CHECKED_OUT" ? addDays(base, -1) : "";

      dueDate = addDays(base, 10);
    }

    const loanId = `loan-${idx + 1}`;

    // EN: Insert loan row (note: reminders/escalations are JSON strings).
    // ES: Inserta loan (reminders/escalations son JSON string).
    insLoan.run(
      loanId, assetId, "u-3", "u-2",
      checkoutDate, dueDate, returnDate,
      `PRJ-${pad(idx + 1, 3)}`, "inst-zf-hq", "HQ Campus", "R&D",
      "Generated demo loan", "ops@example.com",
      stage, "{}", "{}", nowIso(), returnNotes, damageReported
    );

    // EN: Seed manager approval for stages at/after logistics/ready/checked out/return.
    // ES: Seed de aprobación manager para etapas a partir de logística/ready/checkout/return.
    if (["LOGISTICS_APPROVAL","READY_FOR_PICKUP","CHECKED_OUT","RETURN_REQUESTED","RETURNED"].includes(stage)) {
      insApproval.run(loanId, "MANAGER_APPROVAL", "APPROVED", "u-4", addDays(base, -1), "Approved for operational use");
    }

    // EN: Seed logistics approval for stages at/after ready/checked out/return.
    // ES: Seed de aprobación logística para ready/checkout/return.
    if (["READY_FOR_PICKUP","CHECKED_OUT","RETURN_REQUESTED","RETURNED"].includes(stage)) {
      insApproval.run(loanId, "LOGISTICS_APPROVAL", "APPROVED", "u-5", addHours(base, -12), "Availability confirmed");
    }

    // EN: Derive audit action from stage.
    // ES: Determina la acción de auditoría según stage.
    const action = stage === "REQUESTED" ? "REQUEST_LOAN"
      : ["RETURNED","RETURN_REQUESTED"].includes(stage) ? "RETURN"
      : stage.includes("APPROVAL") || stage === "READY_FOR_PICKUP" ? "APPROVE"
      : "CHECKOUT";

    // EN: Insert audit log record with minimal changes payload.
    // ES: Inserta audit log con payload mínimo de cambios.
    insLog.run(
      safeId("log"),
      action,
      loanId,
      "LOAN",
      "u-2",
      nowIso(),
      JSON.stringify({ stage: { old: "—", new: stage }, assetId: { old: null, new: assetId } })
    );
  }
});

// EN: Execute the seeding transaction.
// ES: Ejecuta la transacción de seeding.
seedAll();

// EN: Print summary.
// ES: Imprime resumen.
console.log(`✅ Seed completado en ${Date.now() - t0}ms`);
console.log("   • 2 institutions");
console.log("   • 10,000 assets");
console.log("   • 100 loans con approvals y audit logs");