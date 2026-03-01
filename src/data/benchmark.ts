// src/data/benchmark.ts
import db from "./database";

const LIMIT_MS = 2000;

function medir(nombre: string, fn: () => any) {
  const t0 = performance.now();
  const r = fn();
  const ms = (performance.now() - t0).toFixed(2);
  const filas = Array.isArray(r) ? r.length : 1;
  const ok = Number(ms) < LIMIT_MS;
  console.log(`${ok ? "✅" : "❌"} ${nombre}`);
  console.log(`   Tiempo: ${ms}ms  |  Filas: ${filas}`);
  console.log("");
  return { nombre, ms: Number(ms), filas, ok };
}

console.log("═".repeat(60));
console.log("  ZF HALO — Benchmark (10,000 assets · 100 loans)");
console.log("═".repeat(60));
console.log("");

const resultados = [

  medir("Paginado: assets activos p.1 (50 por página)", () =>
    db.prepare(`
      SELECT id, name, brand, status, category, location, qr_code
      FROM assets WHERE status = 'AVAILABLE'
      ORDER BY id LIMIT 50 OFFSET 0
    `).all()
  ),

  medir("Búsqueda full-text por nombre (LIKE sobre 10,000)", () =>
    db.prepare(`
      SELECT id, name, brand, serial_number, status
      FROM assets WHERE name LIKE '%Multimeter%' LIMIT 50
    `).all()
  ),

  medir("Buscar asset por QR code", () =>
    db.prepare(`SELECT * FROM assets WHERE qr_code = 'ZF-5000'`).get()
  ),

  medir("Assets por categoría con JOIN (stats dashboard)", () =>
    db.prepare(`
      SELECT category, status, COUNT(*) as total
      FROM assets
      GROUP BY category, status
      ORDER BY category
    `).all()
  ),

  medir("Assets críticos en MAINTENANCE", () =>
    db.prepare(`
      SELECT id, name, brand, location
      FROM assets WHERE is_critical = 1 AND status = 'MAINTENANCE'
    `).all()
  ),

  medir("Loans activos con asset JOIN", () =>
    db.prepare(`
      SELECT l.id, l.stage, l.due_date, l.checkout_date,
             a.name as asset_name, a.qr_code
      FROM loans l
      JOIN assets a ON a.id = l.asset_id
      WHERE l.return_date IS NULL
      ORDER BY l.due_date ASC
    `).all()
  ),

  medir("Loans vencidos (overdue)", () =>
    db.prepare(`
      SELECT l.id, l.stage, l.due_date,
             a.name as asset_name
      FROM loans l
      JOIN assets a ON a.id = l.asset_id
      WHERE l.return_date IS NULL
        AND l.due_date < datetime('now')
        AND l.stage IN ('CHECKED_OUT','RETURN_REQUESTED')
    `).all()
  ),

  medir("Aprobaciones de un loan (detail view)", () =>
    db.prepare(`
      SELECT la.*, l.stage, a.name as asset_name
      FROM loan_approvals la
      JOIN loans l ON l.id = la.loan_id
      JOIN assets a ON a.id = l.asset_id
      WHERE la.loan_id = 'loan-10'
    `).all()
  ),

  medir("Audit logs recientes (últimos 100)", () =>
    db.prepare(`
      SELECT id, action, entity_type, actor_id, timestamp
      FROM audit_logs
      ORDER BY timestamp DESC
      LIMIT 100
    `).all()
  ),

  medir("Dashboard stats (counts por estado)", () =>
    db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM assets WHERE status = 'AVAILABLE')   AS available,
        (SELECT COUNT(*) FROM assets WHERE status = 'LOANED')      AS loaned,
        (SELECT COUNT(*) FROM assets WHERE status = 'MAINTENANCE') AS maintenance,
        (SELECT COUNT(*) FROM assets WHERE status = 'RETIRED')     AS retired,
        (SELECT COUNT(*) FROM loans  WHERE return_date IS NULL)    AS active_loans,
        (SELECT COUNT(*) FROM institutions)                        AS institutions
    `).get()
  ),

];

console.log("═".repeat(60));
const aprobadas = resultados.filter(r => r.ok).length;
const promedio = (resultados.reduce((s, r) => s + r.ms, 0) / resultados.length).toFixed(2);
const maximo = Math.max(...resultados.map(r => r.ms)).toFixed(2);

console.log(`  Pruebas:           ${resultados.length}`);
console.log(`  Aprobadas (< 2s):  ${aprobadas}/${resultados.length}`);
console.log(`  Tiempo promedio:   ${promedio}ms`);
console.log(`  Tiempo máximo:     ${maximo}ms`);
console.log(`  ${aprobadas === resultados.length ? "✅ TODAS las consultas resuelven en < 2s" : "❌ Revisar consultas lentas"}`);