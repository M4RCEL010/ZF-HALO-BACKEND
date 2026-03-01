// src/data/benchmark.ts
import db from "./database";

// EN: Maximum allowed time (in milliseconds) for a query/test to be considered "passing".
// ES: Tiempo máximo permitido (en milisegundos) para que una consulta/prueba se considere "aprobada".
const LIMIT_MS = 2000;

// EN: Runs a function, measures execution time, prints a small report, and returns metrics.
// ES: Ejecuta una función, mide el tiempo, imprime un reporte y regresa métricas.
function medir(nombre: string, fn: () => any) {
  // EN: Start timestamp (high-resolution timer).
  // ES: Tiempo inicial (timer de alta resolución).
  const t0 = performance.now();

  // EN: Execute the query/test function.
  // ES: Ejecuta la función de prueba/consulta.
  const r = fn();

  // EN: Compute elapsed time and keep 2 decimals as a string (then we cast to number later).
  // ES: Calcula el tiempo transcurrido y deja 2 decimales como string (luego se convierte a número).
  const ms = (performance.now() - t0).toFixed(2);

  // EN: Estimate "rows returned": if result is array => length, otherwise assume 1 row/object.
  // ES: Estima "filas devueltas": si el resultado es array => length, si no => asume 1 fila/objeto.
  const filas = Array.isArray(r) ? r.length : 1;

  // EN: Pass/fail check against LIMIT_MS.
  // ES: Validación de aprobado/reprobado contra LIMIT_MS.
  const ok = Number(ms) < LIMIT_MS;

  // EN: Console output with a green check or red cross.
  // ES: Output en consola con check verde o cruz roja.
  console.log(`${ok ? "✅" : "❌"} ${nombre}`);
  console.log(`   Tiempo: ${ms}ms  |  Filas: ${filas}`);
  console.log("");

  // EN: Return structured metrics for later summary.
  // ES: Regresa métricas estructuradas para el resumen final.
  return { nombre, ms: Number(ms), filas, ok };
}

// EN: Pretty header lines for console readability.
// ES: Encabezado “bonito” para que se lea bien en consola.
console.log("═".repeat(60));
console.log("  ZF HALO — Benchmark (10,000 assets · 100 loans)");
console.log("═".repeat(60));
console.log("");

// EN: Execute a list of benchmark tests, each one is a measured DB query.
// ES: Ejecuta una lista de pruebas; cada prueba es una consulta a DB medida.
const resultados = [

  // EN: Pagination test: fetch first page of AVAILABLE assets (50 per page).
  // ES: Prueba de paginado: trae la página 1 de assets AVAILABLE (50 por página).
  medir("Paginado: assets activos p.1 (50 por página)", () =>
    db.prepare(`
      SELECT id, name, brand, status, category, location, qr_code
      FROM assets WHERE status = 'AVAILABLE'
      ORDER BY id LIMIT 50 OFFSET 0
    `).all()
  ),

  // EN: Full-text-ish search test using LIKE over name on a 10,000-row table.
  // ES: Prueba de búsqueda tipo “full-text” usando LIKE sobre name en una tabla de 10,000 filas.
  medir("Búsqueda full-text por nombre (LIKE sobre 10,000)", () =>
    db.prepare(`
      SELECT id, name, brand, serial_number, status
      FROM assets WHERE name LIKE '%Multimeter%' LIMIT 50
    `).all()
  ),

  // EN: Direct lookup test by QR code (should be fast with an index / unique constraint).
  // ES: Búsqueda directa por QR code (debería ser rápida con índice / constraint unique).
  medir("Buscar asset por QR code", () =>
    db.prepare(`SELECT * FROM assets WHERE qr_code = 'ZF-5000'`).get()
  ),

  // EN: Aggregation for dashboard: counts by category and status.
  // ES: Agregación para dashboard: conteos por categoría y estado.
  medir("Assets por categoría con JOIN (stats dashboard)", () =>
    db.prepare(`
      SELECT category, status, COUNT(*) as total
      FROM assets
      GROUP BY category, status
      ORDER BY category
    `).all()
  ),

  // EN: Critical assets currently under maintenance.
  // ES: Assets críticos actualmente en mantenimiento.
  medir("Assets críticos en MAINTENANCE", () =>
    db.prepare(`
      SELECT id, name, brand, location
      FROM assets WHERE is_critical = 1 AND status = 'MAINTENANCE'
    `).all()
  ),

  // EN: Active loans + asset details via JOIN; ordered by due date.
  // ES: Préstamos activos + detalle del asset con JOIN; ordenado por fecha de vencimiento.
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

  // EN: Overdue loans: active (no return_date), due_date earlier than now,
  //     and only in specific stages.
  // ES: Loans vencidos: activos (sin return_date), con due_date menor a "ahora",
  //     y solo en ciertos stages.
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

  // EN: Loan approvals detail: approvals rows + loan stage + asset name.
  // ES: Detalle de aprobaciones de un loan: filas de approvals + stage del loan + nombre del asset.
  medir("Aprobaciones de un loan (detail view)", () =>
    db.prepare(`
      SELECT la.*, l.stage, a.name as asset_name
      FROM loan_approvals la
      JOIN loans l ON l.id = la.loan_id
      JOIN assets a ON a.id = l.asset_id
      WHERE la.loan_id = 'loan-10'
    `).all()
  ),

  // EN: Recent audit logs (latest 100), ordered by timestamp descending.
  // ES: Logs de auditoría recientes (últimos 100), ordenados por timestamp desc.
  medir("Audit logs recientes (últimos 100)", () =>
    db.prepare(`
      SELECT id, action, entity_type, actor_id, timestamp
      FROM audit_logs
      ORDER BY timestamp DESC
      LIMIT 100
    `).all()
  ),

  // EN: Dashboard stats using scalar subqueries:
  //     counts by asset status + active loans + institutions count.
  // ES: Estadísticas de dashboard usando subconsultas escalares:
  //     conteos por status de assets + loans activos + total de instituciones.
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

// EN: Summary section.
// ES: Sección de resumen.
console.log("═".repeat(60));

// EN: Number of passing tests.
// ES: Número de pruebas aprobadas.
const aprobadas = resultados.filter(r => r.ok).length;

// EN: Average time across all tests.
// ES: Tiempo promedio de todas las pruebas.
const promedio = (resultados.reduce((s, r) => s + r.ms, 0) / resultados.length).toFixed(2);

// EN: Maximum time among the tests.
// ES: Tiempo máximo entre las pruebas.
const maximo = Math.max(...resultados.map(r => r.ms)).toFixed(2);

// EN: Print final report.
// ES: Imprime el reporte final.
console.log(`  Pruebas:           ${resultados.length}`);
console.log(`  Aprobadas (< 2s):  ${aprobadas}/${resultados.length}`);
console.log(`  Tiempo promedio:   ${promedio}ms`);
console.log(`  Tiempo máximo:     ${maximo}ms`);
console.log(`  ${aprobadas === resultados.length ? "✅ TODAS las consultas resuelven en < 2s" : "❌ Revisar consultas lentas"}`);