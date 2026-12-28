// ══════════════════════════════════════════════════════════════
// §HEADER
// Worker: bosta-order-lookup-worker — EcomModa
// skills: worker-builder v4.6.1 · html-builder v7.0.0 · bosta-api-helper v1.1.0 · constants v6.5.0 · shopify-graphql-helper v3.4.0 — 28-12-2026
//
// WORKER_VERSION 3.7.0 — worker-builder v3.7.0 → v4.6.1. صفر تغيير في البحث أو الماليات أو `history`:
//   getAccessToken بـ retry/backoff (`OAUTH_MAX_ATTEMPTS = 3`) · shopifyGQL بيلتقط `extensions.cost`
//   (`_lastThrottle` · `_lastQueryCost` · `costLog` اختياري سادس) · diag فيه سطرين `تطبيق شوبيفاي (Custom App)`
//   و`شوبيفاي API version` (diagShopifyApp على `SHOPIFY_API_VERSION`) · orderByClause: `Object.hasOwn` +
//   كاسر تعادل `id` (الافتراضي `timestamp DESC, id DESC`) · check-log-values.mjs → v3.2.
//   سطور ℹ️ throttle/cost ما اتضافتش في diag: الواجهة بتعرض `c.ok ? ✅ : ❌`.
//
// WORKER_VERSION 3.6.0 — ترقية Shopify Admin API 2026-01 → 2026-10 (`SHOPIFY_API_VERSION` بس). مستند `findOrder` اتأكد على schema 2026-10 بلا تعديل.
//
// WORKER_VERSION 3.5.2 — 🔴 تصحيح: الصافي = total_amount + المبلغ الأونلاين (لو capturedStatus=SUCCEEDED) − bosta_fees.
// اتأكد من ملف التحصيل WEDCOD12AUG26 (عمود Net Value) على 3 أوردرات: 1350−133.95=1216.05 · 2700−137.94=2562.06 · 1350−119.13=1230.87.
// المبلغ الأونلاين بيتسوّى في نفس الـ cash-out. الأوردر الأونلاين `cod`=0 و`total_amount`=0 فالصافي القديم (−الرسوم) كان غلط.
//
// WORKER_VERSION 3.5.1 — `finance.onlinePayment` = `paymentInfo` (الدفع الأونلاين: amount · capturedStatus · provider · method · transactionId).
// الأوردر المدفوع أونلاين `cod` بتاعه 0 و`wallet.cashCycle.total_amount` 0 — المبلغ الأونلاين مش في أي منهم، وبيرجع في `paymentInfo` (موجود في search وGET).
// مقيس على شحنة واحدة (#50232: amount 1350 · SUCCEEDED · Flash) — قيم capturedStatus التانية مش معروفة فبتتعرض حرفيًا.
//
// WORKER_VERSION 3.5.0 — `lookup` بيرجّع لكل شحنة `finance` (الماديات والتحصيل): COD · قيمة البضاعة · رسوم بوسطة
// (شحن/فتح طرد/تأمين/FlexShip/VAT) · الصافي (= total_amount − bosta_fees، **مش** deposited_amt) · FlexShip · حالة التحصيل/الـ cash-out.
// 🔴 `POST /deliveries/search` مابيرجّعش الرسوم ولا الـ wallet (pricing:{} ) — فبننده `GET /deliveries/business/{tn}`
// لكل شحنة (بحد أقصى MAX_FINANCE_FETCH، بالتوازي). فشل النداء مابيفشّلش البحث: `finance.detailsOk=false` والواجهة تعرض اللي في search بس.
// قراية فقط — مفيش schema change. المصدر: bosta-api-helper Step 8.15.
//
// WORKER_VERSION 3.4.0 — `shapeDelivery` بيرجّع كمان: (١) `canceledAt` (state.canceled.time) و`whatsapp`
// (whatsAppLastMileActions + confirmationStatus) و`callsNumber`/`smsNumber` — تفاصيل الإلغاء ومحادثات واتساب.
// (٢) `location` = الموقع الحالي للشحنة (أول كتلة جوه `state` فيها `warehouse` — مثلًا receivedAtWarehouse للكود 24)،
// و`null` لو الحالة الحالية مالهاش كتلة مخزن. (٣) `exceptions[]` فيها `whatsAppVerification`/`botCallVerification` (تمرير بس).
// كله قراية من الرد — مفيش نداء جديد لبوسطة ولا schema change.
//
// WORKER_VERSION 3.3.0 — `action=history` بيرجّع كمان `exception_reason` (كان ناقص من الـ SELECT
// فالواجهة ماكانتش تقدر تعرض سبب فشل التوصيل في سجل التحديثات). عمود موجود أصلًا في الجدول — مفيش schema change.
//
// WORKER_VERSION 3.2.0 — (١) `shapeDelivery` بيرجّع `typeCode` (type.code الرقمي) و`oldType`
// (النوع الأصلي قبل التحويل لـ Return to Origin — bosta-api-helper Step 2). (٢) endpoint جديد
// `?action=history&tracking=<tn>`: قراءة فقط من جدول `bosta_webhook_events` في نفس D1
// (اللي بيكتبه Bosta-Webhook-Status-Receiver) — سجل تحديثات الشحنة. جدول ناقص = 503 صريح مش [].
//
// WORKER_VERSION 3.1.0 — رجوع شوبيفاي **للقراءة فقط**: `lookup` بيرجّع كمان `shopify`
// = { orderId, orderName, s1, s2 } (ميتافيلدز custom.manual_status / custom.status_2_r_e).
// فشل شوبيفاي مابيفشّلش البحث — بيرجع `shopify.ok=false` + سبب. مفيش أي كتابة.
// محتاج تاني: SHOP_DOMAIN (var) · CLIENT_ID · CLIENT_SECRET (Secrets) + Promote.
//
// WORKER_VERSION 3.0.0 — (كاسر) شيل المزامنة على شوبيفاي بالكامل (`action=sync`
// + كل كود شوبيفاي) — الأداة بقت قراءة من بوسطة بس. `lookup` بقى يقبل
// `tracking=` جنب `order=`، والشحنة بترجّع addressClarityScore/isAddressClear/
// isBadAddress + pickedUpTime + exceptions[]. قيم `sync`/`rejected` فضلت في
// LOG_REGISTRY عشان الصفوف القديمة في السجل.
//
// WORKER_VERSION 2.0.1 — إضافة الحارس الديناميكي لقيم اللوج (الطبقة ٥ ·
// worker-builder Step 7-ج): writeLog بقى بيعلّم extra._unregistered ويسجّل
// تنبيه في log_value_alerts لأي (tool,type) مش في LOG_REGISTRY — مفيش رفض
// كتابة أبدًا. متعملش check-log-values.mjs بقى بيمسك كل أشكال مفتاح type
// الشرعية (object shorthand ضمنها) بدل type: بنقطتين بس.
//
// WORKER_VERSION 2.0.0 — إعادة بناء كاملة على قواعد worker-builder v3.0.0.
// النسخة السابقة (1.0.0) كانت منقولة بايت-ببايت من الداشبورد وكانت:
//   • بلا WORKER_SECRET     → /sync مفتوح للعالم، وبيكتب ميتافيلدز من بيانات العميل
//   • بلا shopifyGQL        → خطأ GraphQL علوي كان بيترجع "نجاح"
//   • بلا تحقق من اسم الأوردر → البحث بالاسم ممكن يكتب على أوردر تاني
//   • businessReference بلا '#' → بحث بوسطة بيرجع صفر نتايج في صمت
//   • STATE_MAP ناقصة ٦ أكواد → حالة غلط بتتكتب على شوبيفاي
//
// Endpoints:
//   GET  ?action=lookup&order=<ref>      → بحث بالـ Business Reference
//   GET  ?action=lookup&tracking=<tn>    → بحث برقم التتبع
//   GET  ?action=history&tracking=<tn>   → سجل أحداث الشحنة (من جدول الويبهوك، قراءة فقط)
//   + §AUTH (٦ endpoints) · §LOG-ENDPOINTS (٣) · diag · get_config
//
// Secrets (Dashboard → Settings → Variables → Secret → ثم Promote):
//   WORKER_SECRET · BOSTA_API_KEY · CLIENT_ID · CLIENT_SECRET
// Vars: SHOP_DOMAIN
// Bindings:
//   DB → D1 (ecommoda-dev-logs)
// ══════════════════════════════════════════════════════════════

// ══════════════════════════════════════════════════════════════
// §CONSTANTS
// ══════════════════════════════════════════════════════════════
const WORKER_VERSION = '3.7.0';

// قيمة `tool` في جدول logs — ecommoda-constants §7
const TOOL_NAME = 'bosta_lookup';

// الـ Worker ده بيخدم واجهة واحدة بس. القايمة البيضاء **مقفولة** — `appId`
// جاي من العميل وجدول `logs` مشترك بين كل أدوات الستاك.
const AUTH_APPS = new Set([TOOL_NAME]);
function resolveAuthTool(appId) { return AUTH_APPS.has(appId) ? appId : TOOL_NAME; }

// Bosta — EcomModa عندها **حساب واحد** (constants §3 · bosta-api-helper Step 0a).
// ممنوع أي مفتاح بلاحقة 1ry/2ry هنا — ده بتاع Khiam Store.
const BOSTA_API_BASE = 'https://app.bosta.co/api/v2';
const SHOPIFY_API_VERSION = '2026-10';   // صريح دايمًا، أبدًا "latest"


// ══════════════════════════════════════════════════════════════
// §CORS — Option B (أداة بتكتب على شوبيفاي → قائمة مصادر صارمة)
// النسخة القديمة كانت wildcard '*' على endpoint كتابة بلا أي مصادقة.
// ══════════════════════════════════════════════════════════════
const ALLOWED_ORIGINS = [
  'https://ecommoda-dev.github.io',
];
function getCORS(request) {
  const origin  = request.headers.get('Origin') || '';
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin':  allowed,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
  };
}

// ══════════════════════════════════════════════════════════════
// §HELPERS
// ══════════════════════════════════════════════════════════════
function json(data, status = 200, request = null) {
  const headers = { 'Content-Type': 'application/json' };
  Object.assign(headers, request ? getCORS(request) : { 'Access-Control-Allow-Origin': ALLOWED_ORIGINS[0] });
  return new Response(JSON.stringify(data), { status, headers });
}

// ─── §HELPERS::time — توقيت القاهرة يتحسب، مايتكتبش ثابت ───
// ⚠️ نفس الدوال بالحرف في الواجهة — ecommoda-constants §13 هي المصدر.
//    ممنوع أي ثابت إزاحة مكتوب بالأرقام في أي مكان.
const CAIRO_TZ = 'Africa/Cairo';
const _cairoFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CAIRO_TZ, hourCycle: 'h23',
  year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit' });
function cairoParts(d) {
  const o = {};
  for (const p of _cairoFmt.formatToParts(d)) if (p.type !== 'literal') o[p.type] = p.value;
  if (o.hour === '24') o.hour = '00';        // حارس: بعض المحركات بترجّع 24
  return o;
}
function cairoDate() { const p = cairoParts(new Date()); return `${p.year}-${p.month}-${p.day}`; }

// ─── §HELPERS::assertEnv ───
// متغير ناقص لازم يوقف العملية برسالة **باسمه** — مش رسالة غامضة مالهاش علاقة بالسبب.
const ENV_REQUIRED = {
  bosta:   ['BOSTA_API_KEY'],
  shopify: ['SHOP_DOMAIN', 'CLIENT_ID', 'CLIENT_SECRET'],
};

function assertEnv(env, ...groups) {
  const missing = [];
  for (const g of groups) {
    for (const key of (ENV_REQUIRED[g] || [])) {
      if (env[key] === undefined || env[key] === null || String(env[key]).trim() === '') missing.push(key);
    }
  }
  if (!env.DB) missing.push('DB (D1 binding)');
  if (missing.length) {
    throw new Error(
      `متغيرات ناقصة في الـ Worker: ${missing.join('، ')} — ضِفها من ` +
      `Dashboard → Settings → Variables ثم Promote النسخة. (شغّل ?action=diag)`
    );
  }
}

// ══════════════════════════════════════════════════════════════
// §SHARED — copy verbatim from ecommoda-worker-builder
//           references/shared-functions.md — never modify
// ══════════════════════════════════════════════════════════════

/**
 * Verify employee and return display_name if correct.
 * Updates last_login automatically.
 * Returns: string (display_name) or null if wrong PIN.
 * Throws: Error if account is suspended.
 */
async function verifyEmployee(db, username, pin) {
  const row = await db.prepare(
    'SELECT display_name, is_active FROM employees WHERE username = ? AND pin = ?'
  ).bind(username, pin).first();

  if (!row) return null;

  if (!row.is_active) {
    throw new Error('الحساب موقوف — تواصل مع المسؤول');
  }

  db.prepare('UPDATE employees SET last_login = ? WHERE username = ?')
    .bind(new Date().toISOString(), username)
    .run()
    .catch(() => {});

  return row.display_name;
}

/**
 * Check if employee exists and has a PIN registered.
 * Used in Login screen to decide: normal login vs first-time PIN setup.
 */
async function checkEmployee(db, username) {
  const row = await db.prepare(
    'SELECT is_active, pin FROM employees WHERE username = ?'
  ).bind(username).first();

  if (!row) return { exists: false, hasPin: false, isActive: false };
  return {
    exists:   true,
    hasPin:   !!row.pin,
    isActive: !!row.is_active,
  };
}

/**
 * Register PIN for the first time.
 * Throws if: user not found / suspended / already has PIN.
 */
async function registerPin(db, username, pin) {
  const row = await db.prepare(
    'SELECT pin, is_active FROM employees WHERE username = ?'
  ).bind(username).first();

  if (!row)           throw new Error('اسم المستخدم غير موجود');
  if (!row.is_active) throw new Error('الحساب موقوف — تواصل مع المسؤول');
  if (row.pin)        throw new Error('هذا المستخدم مسجّل بالفعل — تواصل مع المسؤول لإعادة الضبط');

  await db.prepare('UPDATE employees SET pin = ? WHERE username = ?')
    .bind(pin, username)
    .run();

  return true;
}

// ════════════════════════════════════════════════════════════
// §LOG-REG — الحارس الديناميكي لقيم اللوج (الطبقة ٥)
// ════════════════════════════════════════════════════════════
// قطعة الأداة دي بس من log-values.json اللي جنبها — بتتحدّث معاه في
// نفس الـ commit. ممنوع شحن السجل الكامل بتاع كل الأدوات هنا.
const LOG_REGISTRY = {
  bosta_lookup: new Set(['login', 'logout', 'rejected', 'sync']),
};

const isRegisteredLogValue = (tool, type) => !!LOG_REGISTRY[tool]?.has(type);

// UPSERT على (source_tool, tool, type) — صف واحد لكل قيمة، hits بيعدّ.
// الحدث الكامل مش بيضيع: الصف الأصلي موجود في logs وعليه _unregistered،
// والجدول ده فهرس مش سجل تاني — عشان كده dedupe مش صف لكل حدث.
const LOG_ALERT_SQL = `
  INSERT INTO log_value_alerts
    (source_tool, tool, type, first_seen, last_seen, hits,
     worker_version, sample_order_name, sample_employee, sample_notes)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(source_tool, tool, type) DO UPDATE SET
    last_seen         = excluded.last_seen,
    hits              = log_value_alerts.hits + excluded.hits,
    worker_version    = excluded.worker_version,
    sample_order_name = excluded.sample_order_name,
    sample_employee   = excluded.sample_employee,
    sample_notes      = excluded.sample_notes,
    status            = CASE WHEN log_value_alerts.status = 'ignored'
                             THEN 'ignored' ELSE 'open' END
`;

// فشل التنبيه ممنوع يأثر على أي حاجة — try/catch صامت. بتجمّع التكرار
// جوّه نفس الدفعة في صف واحد (hits) قبل ما تكتب.
async function noteUnregisteredLogValues(db, entries) {
  const byPair = new Map();
  for (const e of entries) {
    const key = `${e.tool}\u0000${e.type}`;
    const acc = byPair.get(key);
    if (acc) { acc.hits++; continue; }
    byPair.set(key, { entry: e, hits: 1 });
  }
  const now = new Date().toISOString();
  for (const { entry, hits } of byPair.values()) {
    try {
      await db.prepare(LOG_ALERT_SQL).bind(
        TOOL_NAME, entry.tool ?? '(بدون tool)', entry.type ?? '(بدون type)',
        now, now, hits, WORKER_VERSION ?? null,
        entry.orderName ?? null, entry.employee ?? null,
        entry.notes ? String(entry.notes).slice(0, 200) : null,
      ).run();
    } catch (e) { /* متعمّد: التنبيه فهرس، وفشله أهون من تعطيل الأداة */ }
  }
}

/**
 * Write a log entry to D1.
 * Only tool and type are required. All other fields optional (null if not provided).
 */
async function writeLog(db, entry) {
  const unregistered = !isRegisteredLogValue(entry.tool, entry.type);
  const extra = unregistered
    ? { ...(entry.extra || {}), _unregistered: true }
    : entry.extra;

  await db.prepare(`
    INSERT INTO logs
      (timestamp, tool, type, employee, order_id, order_name,
       sku, product_title, delta, value_before, value_after, notes, extra)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    entry.timestamp    ?? new Date().toISOString(),
    entry.tool,
    entry.type,
    entry.employee     ?? null,
    entry.orderId      ?? null,
    entry.orderName    ?? null,
    entry.sku          ?? null,
    entry.productTitle ?? null,
    entry.delta        ?? null,
    entry.valueBefore  ?? null,
    entry.valueAfter   ?? null,
    entry.notes        ?? null,
    extra ? JSON.stringify(extra) : null
  ).run();

  if (unregistered) await noteUnregisteredLogValues(db, [entry]);   // بعد الكتابة، مش قبلها
}

const LOG_EXPORT_MAX = 2000;   // سقف التصدير — بيرجع للواجهة كـ `cap`

/**
 * بنّاء شرط الفلترة الموحّد للسجل — التلات دوال تحته بتستخدمه، فمفيش SQL
 * مكرر يتعتّق في واحدة منهم ويسيب التانية.
 */
function buildLogFilterSQL(select, {
  tool      = null,
  employee  = null, employees = null,
  type      = null, types     = null,
  search    = null,
  dateFrom  = null, dateTo    = null,
} = {}) {
  let sql = `${select} FROM logs WHERE type NOT IN ('login','logout')`;
  const b = [];

  const emps = Array.isArray(employees) && employees.length ? employees : (employee ? [employee] : []);
  const typs = Array.isArray(types)     && types.length     ? types     : (type     ? [type]     : []);

  if (tool) { sql += ' AND tool = ?'; b.push(tool); }
  if (emps.length) {
    sql += ` AND employee IN (${emps.map(() => '?').join(',')})`; b.push(...emps);
  }
  if (typs.length) {
    sql += ` AND type IN (${typs.map(() => '?').join(',')})`; b.push(...typs);
  }
  if (search) {
    sql += ' AND (order_name LIKE ? OR notes LIKE ?)';
    b.push(`%${search}%`, `%${search}%`);
  }
  if (dateFrom) { sql += ' AND substr(timestamp, 1, 10) >= ?'; b.push(dateFrom); }
  if (dateTo)   { sql += ' AND substr(timestamp, 1, 10) <= ?'; b.push(dateTo); }

  return { sql, b };
}

/**
 * Fetch logs from D1 with server-side filtering + pagination.
 * Max limit per page: 100 (enforced server-side).
 */
async function getLogs(db, { limit = 100, offset = 0, sortBy, sortDir, ...filters } = {}) {
  const { sql, b } = buildLogFilterSQL('SELECT *', filters);
  const q = sql + orderByClause(sortBy, sortDir) + ' LIMIT ? OFFSET ?';
  return (await db.prepare(q)
    .bind(...b, Math.min(limit, 100), Math.max(offset, 0)).all()).results;
}

// ⚠️ قائمة **مقفولة** — القيمة جاية من العميل وبتتلزق في نص SQL مباشرةً
//    (ORDER BY مابيقبلش bind). أي قيمة بره القايمة بترجع للافتراضي بدون خطأ.
// ⚠️ المفاتيح لازم تطابق `data-sort-key` في الواجهة **حرفيًا**.
const LOG_SORT_COLUMNS = {
  date: 'timestamp', time: 'timestamp', employee: 'employee', orderName: 'order_name',
  machine: `json_extract(extra, '$.machine')`, result: `json_extract(extra, '$.result')`,
};

function orderByClause(sortBy, sortDir) {
  // `Object.hasOwn` — مفتاح زي `constructor` كان بيرجّع دالة بتتلزق في الـ SQL (3.7.0)
  const key = String(sortBy || '');
  const col = Object.hasOwn(LOG_SORT_COLUMNS, key) ? LOG_SORT_COLUMNS[key] : 'timestamp';
  const dir = String(sortDir || '').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  // 🔴 كاسر تعادل إلزامي: من غيره صفوف نفس القيمة بترتيب عشوائي بين الصفحات.
  //    3.7.0: `id` كاسر التعادل الأخير — الافتراضي `timestamp DESC, id DESC`.
  return col === 'timestamp' ? ` ORDER BY timestamp ${dir}, id ${dir}`
                             : ` ORDER BY ${col} ${dir}, timestamp DESC, id DESC`;
}

/**
 * Count total matching log rows.
 */
async function getLogsCount(db, filters = {}) {
  const { sql, b } = buildLogFilterSQL('SELECT COUNT(*) as total', filters);
  const row = await db.prepare(sql).bind(...b).first();
  return row?.total ?? 0;
}

/**
 * Fetch all matching logs for XLSX export — up to LOG_EXPORT_MAX rows.
 * ⚠️ بتقص في السكوت — الـ endpoint لازم يرجّع cap/total/truncated كمان.
 */
async function getLogsExport(db, filters = {}) {
  const { sql, b } = buildLogFilterSQL('SELECT *', filters);
  const q = sql + ' ORDER BY timestamp DESC LIMIT ?';
  return (await db.prepare(q).bind(...b, LOG_EXPORT_MAX).all()).results;
}

/**
 * بيقرا فلاتر السجل من الـ query string — CSV للقوايم.
 */
function logParamsFrom(url, tool) {
  const csv = (k) => (url.searchParams.get(k) || '')
    .split(',').map(s => s.trim()).filter(Boolean);
  const employees = csv('employees'), types = csv('types');
  return {
    tool,
    employees: employees.length ? employees : null,
    employee:  url.searchParams.get('employee') || null,
    types:     types.length ? types : null,
    type:      url.searchParams.get('type')     || null,
    search:    url.searchParams.get('search')   || null,
    dateFrom:  url.searchParams.get('dateFrom') || null,
    dateTo:    url.searchParams.get('dateTo')   || null,
  };
}

// ══════════════════════════════════════════════════════════════
// END SHARED BLOCK
// ══════════════════════════════════════════════════════════════

// ══════════════════════════════════════════════════════════════
// §BOSTA
// ══════════════════════════════════════════════════════════════

// ⚠️ STATE_MAP كاملة — bosta-api-helper Step 3.
//    `state.value` بيرجّع "Delivered" لكود ٤٥ **و٤٦** الاتنين، فالاعتماد عليه
//    بيخلط "اتسلّمت" بـ"رجعت للتاجر". أي كود ناقص هنا بيقع على نفس الـ fallback.
const STATE_MAP = {
  10:  'Pickup requested',
  11:  'Waiting for route',
  20:  'Route Assigned',
  21:  'Picked up from business',
  22:  'Picking up from consignee',
  23:  'Picked up from consignee',
  24:  'Received at warehouse',
  25:  'Fulfilled',
  30:  'In transit between Hubs',
  40:  'Picking up',
  41:  'Picked up',
  45:  'Delivered',
  46:  'Returned to business',   // ⚠️ state.value بتاعته كمان "Delivered"
  47:  'Exception',
  48:  'Terminated',
  49:  'Canceled',
  60:  'Returned to stock',
  100: 'Lost',
  101: 'Damaged',
  102: 'Investigation',
  103: 'Awaiting your action',
  104: 'Archived',
  105: 'On hold',
};

function stateLabel(delivery) {
  const code = delivery?.state?.code;
  return STATE_MAP[code] || delivery?.state?.value || 'Unknown';
}

// الـ ٤ أشكال المختلفة لرد بوسطة — bosta-api-helper Step 4
function extractDeliveries(raw) {
  if (!raw) return [];
  if (Array.isArray(raw?.data?.deliveries)) return raw.data.deliveries;
  if (Array.isArray(raw?.data))             return raw.data;
  if (Array.isArray(raw?.deliveries))       return raw.deliveries;
  if (raw?.trackingNumber)                  return [raw];
  return [];
}

// ─── §BOSTA::searchByReference ───
// 🔴 الهاش إلزامي — `businessReference: '4066'` بترجع صفر نتايج **بلا أي خطأ**.
//    النسخة القديمة كانت بتبعت الرقم زي ما الموظف كتبه بالظبط.
// ⚠️ الفشل بيترمي — تخطّي الرد الفاشل أو ابتلاعه في catch فاضي بيحوّلوا
//    "مفتاح غلط / بوسطة واقعة" لـ "الشحنة غير موجودة"، وهي رسالة كاذبة.
async function searchByReference(env, orderNumber) {
  const clean = String(orderNumber).replace(/^#/, '').trim();
  return bostaSearch(env, { businessReference: `#${clean}`, limit: 50, page: 1 });
}

// ─── §BOSTA::searchByTracking ───
// `trackingNumbers` مصفوفة نصوص (bosta-api-helper Step 2).
async function searchByTracking(env, trackingNumber) {
  return bostaSearch(env, { trackingNumbers: [String(trackingNumber).trim()], limit: 50, page: 1 });
}

async function bostaSearch(env, body) {
  let resp, text;
  try {
    resp = await fetch(`${BOSTA_API_BASE}/deliveries/search`, {
      method: 'POST',
      // ⚠️ مفتاح خام بدون "Bearer" — ده بوسطة مش شوبيفاي
      headers: { 'Authorization': env.BOSTA_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    text = await resp.text();
  } catch (e) {
    throw new Error(`بوسطة: فشل الاتصال — ${e.message}`);
  }
  if (!resp.ok) {
    throw new Error(`بوسطة ردّت HTTP ${resp.status} — ${text.slice(0, 180)}`);
  }
  let raw;
  try { raw = JSON.parse(text); }
  catch { throw new Error(`بوسطة: رد مش JSON صالح — ${text.slice(0, 180)}`); }

  return extractDeliveries(raw);
}

// الموقع الحالي: بوسطة بتحط بيانات المخزن جوه كتلة اسمها بحسب الحالة (receivedAtWarehouse للكود 24).
// بندوّر على أول كتلة جوه `state` فيها `warehouse` بدل ما نربط الكود باسم كتلة واحدة.
// مفيش كتلة = null (الواجهة بتقول «الموقع غير متاح لهذه الحالة») — متخمّنش موقع من `holder`.
function shapeLocation(state) {
  if (!state || typeof state !== 'object') return null;
  for (const [key, blk] of Object.entries(state)) {
    const w = blk && typeof blk === 'object' ? blk.warehouse : null;
    if (w && typeof w === 'object' && (w.name || w.nameAr)) {
      return {
        stateKey: key,
        name:     w.name ?? null,
        nameAr:   w.nameAr ?? null,
        type:     w.type ?? null,
        time:     blk.time ?? null,
      };
    }
  }
  return null;
}

// الحقول اللي الواجهة بتعرضها — بنرجّع شكل مستقر بدل الـ raw الكامل،
// ومعاه الـ raw عشان تاب "Raw Payload".
function shapeDelivery(d) {
  return {
    trackingNumber:    d.trackingNumber ?? null,
    businessReference: d.businessReference ?? null,
    stateCode:         d.state?.code ?? null,
    stateLabel:        stateLabel(d),
    maskedState:       d.maskedState ?? null,
    type:              d.type?.value ?? d.type ?? null,
    // 🔴 الفلترة/المنطق على الكود الرقمي مش على النص (Step 2). 20 = Return to Origin.
    typeCode:          d.type?.code ?? null,
    // النوع الأصلي قبل التحويل لـ 20 — نص مسطّح بحروف كبيرة ("SEND"/"EXCHANGE").
    // غايب على الشحنات اللي ما اتحوّلتش. type_before احتياطي (طلع مطابق له في العينتين المقاستين).
    oldType:           d.oldType ?? d.type_before ?? null,
    cod:               d.cod ?? null,
    attempts:          d.numberOfAttempts ?? d.noOfAttempts ?? null,
    createdAt:         d.createdAt ?? null,
    updatedAt:         d.updatedAt ?? null,
    scheduledAt:       d.scheduledAt ?? null,
    promiseDate:       d.deliveryPromiseDate ?? null,
    notes:             d.notes ?? null,
    exceptionReason:   d.exceptionReason ?? null,
    exceptionCode:     d.exceptionCode ?? null,
    receiverName:      d.receiver?.fullName
                       || [d.receiver?.firstName, d.receiver?.lastName].filter(Boolean).join(' ')
                       || null,
    receiverPhone:     d.receiver?.phone ?? null,
    address:           d.dropOffAddress?.firstLine ?? null,
    city:              d.dropOffAddress?.city?.name ?? null,
    zone:              d.dropOffAddress?.zone?.name ?? null,
    district:          d.dropOffAddress?.district?.name ?? d.dropOffAddress?.district ?? null,
    addressClarityScore: d.dropOffAddress?.addressClarityScore ?? null,
    isAddressClear:      d.dropOffAddress?.isAddressClear ?? null,
    isBadAddress:        d.dropOffAddress?.isBadAddress ?? null,
    pickedUpTime:        d.state?.pickedUpTime ?? null,
    // 🔴 الإلغاء مش مربوط بكود الحالة (الشحنة ممكن تبقى 24 وهي ملغية) — الواجهة بتحكم بوجود أي إشارة.
    canceledAt:          d.state?.canceled?.time ?? null,
    whatsapp: {
      orderStatus:        d.whatsAppLastMileActions?.orderStatus ?? null,
      isCancelled:        d.whatsAppLastMileActions?.cancel?.isCancelled ?? null,
      confirmationSource: d.confirmationStatus?.latestSource ?? null,
      confirmationValue:  d.confirmationStatus?.value ?? null,
      confirmationAt:     d.confirmationStatus?.updatedAt ?? null,
    },
    callsNumber:         d.callsNumber ?? null,
    smsNumber:           d.smsNumber ?? null,
    location:            shapeLocation(d.state),
    exceptions:          Array.isArray(d.state?.exception)
      ? d.state.exception.map(x => ({
          reason: x?.reason ?? null,
          code:   x?.code ?? null,
          time:   x?.time ?? null,
          userName:  x?.user?.name?.trim() ?? null,
          userPhone: x?.user?.phone ?? null,
          // شكلهم غير موثّق (bosta-api-helper Step 3) — تمرير بس، والواجهة بتعرضهم لو موجودين.
          whatsAppVerification: x?.whatsAppVerification ?? null,
          botCallVerification:  x?.botCallVerification ?? null,
        }))
      : [],
    raw:               d,
  };
}

// ─── §BOSTA::finance — الماديات والتحصيل (bosta-api-helper Step 8.15) ───
// 🔴 search مابيرجّعش pricing/wallet — الرسوم والصافي من `GET /deliveries/business/{tn}` بس.
const MAX_FINANCE_FETCH = 5;
const num = v => (v === null || v === undefined || v === '' || !isFinite(Number(v))) ? null : Number(v);
const round2 = v => v === null ? null : Math.round(v * 100) / 100;

async function fetchDeliveryFull(env, trackingNumber) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const resp = await fetch(`${BOSTA_API_BASE}/deliveries/business/${encodeURIComponent(trackingNumber)}`, {
      headers: { 'Authorization': env.BOSTA_API_KEY, 'Content-Type': 'application/json' },
      signal: ctl.signal,
    });
    const text = await resp.text();
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const raw = JSON.parse(text);
    const d = (raw?.data && typeof raw.data === 'object' && !Array.isArray(raw.data)) ? raw.data : raw;
    if (!d || typeof d !== 'object') throw new Error('رد فاضي');
    return d;
  } finally { clearTimeout(timer); }
}

// d = رد search · full = رد GET (أو null لو فشل) · err = سبب الفشل
function shapeFinance(d, full, err) {
  const src   = full || d;
  const cycle = full?.wallet?.cashCycle || null;
  const cashout = full?.wallet?.cashout || null;
  const fx    = src.flexShippingInfo || d.flexShippingInfo || null;
  const totalAmount = num(cycle?.total_amount);
  const boFees   = num(cycle?.bosta_fees);
  // 🔴 الصافي = total_amount − bosta_fees. deposited_amt بيغلط بقيمة الـ FlexShip المحصّل على الراجع المدفوع (8.15 ③).
  const pi = src.paymentInfo || d.paymentInfo;
  const onlineOk = !!pi && typeof pi === 'object' && num(pi.amount) !== null
    && String(pi.capturedStatus || '').toUpperCase() === 'SUCCEEDED';
  const onlineAmt = onlineOk ? num(pi.amount) : 0;
  const net = (totalAmount !== null && boFees !== null) ? round2(totalAmount + onlineAmt - boFees) : null;
  const txId = cashout?.transaction_id ?? d.cashoutInfo?.oracleTransactionId ?? null;
  let collection; // cashed_out · awaiting_cashout · no_cycle · unknown
  if (!full) collection = 'unknown';
  else if (!cycle) collection = 'no_cycle';
  else collection = txId ? 'cashed_out' : 'awaiting_cashout';
  return {
    detailsOk: !!full,
    detailsError: full ? null : (err || null),
    cod: num(src.cod ?? d.cod),
    goodsAmount: num(src.goodsInfo?.amount ?? d.goodsInfo?.amount),
    shipmentFees: num(src.shipmentFees ?? d.shipmentFees),
    insuranceFee: num(full?.pricing?.insuranceFee?.amount),
    insurancePct: num(full?.pricing?.insuranceFee?.percentage),
    allowToOpenPackage: src.allowToOpenPackage ?? d.allowToOpenPackage ?? null,
    cycle: cycle ? {
      shipping: num(cycle.shipping_fees), openingPackage: num(cycle.opening_package_fees),
      insurance: num(cycle.insurance_fees), flexShip: num(cycle.flex_ship_fees),
      vat: num(cycle.vat), boFees, cod: num(cycle.cod), totalAmount,
      flexShipAmount: num(cycle.flex_ship_amount), depositedAmt: num(cycle.deposited_amt),
      depositedAt: cycle.deposited_at ?? null,
    } : null,
    net,
    flex: fx ? {
      status: fx.status ?? null, isAmountCollected: fx.isAmountCollected ?? null,
      isCustomerRejectedToPay: fx.isCustomerRejectedToPay ?? null,
      amountToBeCollected: num(fx.amountToBeCollected), collectedAmount: num(fx.collectedAmount),
      paymentMethod: fx.paymentMethod ?? null,
    } : null,
    // 🔴 الدفع الأونلاين: cod=0 وtotal_amount=0 — المبلغ في paymentInfo بس. مقيس على شحنة واحدة.
    onlinePayment: (() => {
      const p = src.paymentInfo || d.paymentInfo;
      if (!p || typeof p !== 'object') return null;
      return {
        amount: num(p.amount), status: p.capturedStatus ?? null, provider: p.provider ?? null,
        method: p.method ?? p.paymentType ?? null, transactionId: p.transactionId ?? null,
      };
    })(),
    collection,
    cashoutTransactionId: txId,
    cashoutDate: cashout?.transaction_date ?? null,
    expectedCashoutDate: d.cashoutInfo?.expectedCashoutDate ?? cashout?.next_cashout_date ?? null,
  };
}

// بيجيب الماديات لكل شحنة بالتوازي (حد أقصى) — فشل شحنة واحدة مابيأثرش على الباقي ولا على البحث.
async function shapeAll(env, deliveries) {
  return Promise.all(deliveries.map(async (d, i) => {
    const shaped = shapeDelivery(d);
    let full = null, err = null;
    if (i >= MAX_FINANCE_FETCH) err = `تفاصيل الرسوم متجلبتش (أكتر من ${MAX_FINANCE_FETCH} شحنات)`;
    else if (!d.trackingNumber) err = 'مفيش رقم تتبع';
    else {
      try { full = await fetchDeliveryFull(env, d.trackingNumber); }
      catch (e) { err = e.name === 'AbortError' ? 'انتهت المهلة' : e.message; }
    }
    shaped.finance = shapeFinance(d, full, err);
    return shaped;
  }));
}

// ══════════════════════════════════════════════════════════════
// §SHOPIFY — قراءة فقط (ميتافيلدز S1/S2 + رقم الأوردر الداخلي للرابط)
// ══════════════════════════════════════════════════════════════
// ⚠️ التوكن مشترك بين كل Workers الستاك (نفس الـ Custom App) — فشل OAuth عابر لازم يتعافى
//    (worker-builder ⑯ ②). الاسم `OAUTH_MAX_ATTEMPTS` مقصود (وصفة الجرد بتدوّر عليه).
const OAUTH_MAX_ATTEMPTS = 3;

async function getAccessToken(env) {
  let lastErr = null;
  for (let attempt = 1; attempt <= OAUTH_MAX_ATTEMPTS; attempt++) {
    try {
      const resp = await fetch(`https://${env.SHOP_DOMAIN}/admin/oauth/access_token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET, grant_type: 'client_credentials',
        }),
      });
      if (!resp.ok) {
        const retriable = resp.status === 429 || resp.status >= 500;
        lastErr = new Error(`OAuth failed: ${resp.status}`);
        if (retriable && attempt < OAUTH_MAX_ATTEMPTS) { await new Promise(r => setTimeout(r, 700 * attempt)); continue; }
        throw lastErr;
      }
      const data = await resp.json();
      if (!data.access_token) throw new Error('No access_token in response');
      return data.access_token;
    } catch (e) {
      lastErr = e;
      if (attempt < OAUTH_MAX_ATTEMPTS) { await new Promise(r => setTimeout(r, 400 * attempt)); continue; }
      throw lastErr;
    }
  }
  throw lastErr || new Error('OAuth: unknown failure');
}

// أي فشل بيترمي: شبكة · HTTP · مش JSON · data.errors · data فاضية.
// ⚠️ تكلفة الاستعلام (worker-builder ⑮): `throttleStatus` و`actualQueryCost` بيتلقطوا من كل رد —
//    للقياس بس، صفر اعتماد من الواجهة. `costLog` اختياري (3.7.0).
let _lastThrottle = null, _lastQueryCost = null;

async function shopifyGQL(env, token, query, variables = {}, opName = 'shopify', costLog = null) {
  let resp, text;
  try {
    resp = await fetch(`https://${env.SHOP_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body:    JSON.stringify({ query, variables }),
    });
    text = await resp.text();
  } catch (e) {
    throw new Error(`${opName}: فشل الاتصال بشوبيفاي — ${e.message}`);
  }
  if (!resp.ok) throw new Error(`${opName}: شوبيفاي ردّت HTTP ${resp.status} — ${text.slice(0, 180)}`);
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error(`${opName}: رد شوبيفاي مش JSON صالح — ${text.slice(0, 180)}`); }
  if (Array.isArray(data.errors) && data.errors.length)
    throw new Error(`${opName}: ${data.errors.map(e => e.message).join(' | ')}`);
  if (!data.data) throw new Error(`${opName}: رد شوبيفاي بدون data — ${text.slice(0, 180)}`);
  if (data.extensions?.cost) {
    const c = data.extensions.cost;
    if (c.throttleStatus) _lastThrottle = c.throttleStatus;
    _lastQueryCost = { op: opName, requested: c.requestedQueryCost ?? null, actual: c.actualQueryCost ?? null };
    if (costLog) costLog.push({ op: opName, requested: c.requestedQueryCost ?? null, actual: c.actualQueryCost ?? null });
  }
  return data;
}

// ─── §DIAG::shopifyApp — سطرين إلزاميين في `?action=diag` (worker-builder ⑨ · 3.7.0) ───
// ① أنهي Custom App الـ Worker واخد منه صلاحياته ② الإصدار المطلوب ↔ اللي شوبيفاي نفّذت بيه فعلًا.
// مستقلة بنداءها، ومابترميش — الفشل سطر أحمر لوحده. (منسوخة كما هي من templates/worker-skeleton.js)
async function diagShopifyApp(env, token, apiVersion) {
  const A = 'تطبيق شوبيفاي (Custom App)', V = 'شوبيفاي API version';
  try {
    const resp = await fetch(`https://${env.SHOP_DOMAIN}/admin/api/${apiVersion}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body: JSON.stringify({ query: '{ currentAppInstallation { app { title apiKey } } }' }),
    });
    const served = resp.headers.get('X-Shopify-API-Version');
    const version = {
      ok: served === apiVersion, label: V,
      detail: served
        ? `المطلوب ${apiVersion} · الفعلي ${served}` + (served === apiVersion ? '' : ' — الأداة شغّالة على إصدار غير المكتوب في الكود')
        : `المطلوب ${apiVersion} · شوبيفاي ما رجّعتش الهيدر X-Shopify-API-Version`,
    };
    const data = await resp.json().catch(() => null);
    const app = data?.data?.currentAppInstallation?.app;
    const why = data?.errors?.map?.(e => e.message).join(' | ') || `HTTP ${resp.status}`;
    return [
      { ok: !!app?.title, label: A, detail: app?.title ? `${app.title} · Client ID ${app.apiKey}` : `تعذّر — ${why}` },
      version,
    ];
  } catch (e) {
    return [{ ok: false, label: A, detail: e.message }, { ok: false, label: V, detail: `المطلوب ${apiVersion} · ${e.message}` }];
  }
}

// 🔴 البحث بالاسم **بحث، مش lookup** — تطابق حرفي على الاسم قبل ما نثق في النتيجة.
// S1 = custom.manual_status · S2 = custom.status_2_r_e (ecommoda-order-lifecycle)
// ⚠️ بدون read_all_orders الأوردرات الأقدم من ٦٠ يوم مابتظهرش → found:false.
async function shopifyOrderInfo(env, orderNumber) {
  const wanted = `#${String(orderNumber).replace(/^#/, '').trim()}`;
  const token  = await getAccessToken(env);
  const query = `
    query findOrder($q: String!) {
      orders(first: 5, query: $q) {
        nodes {
          id legacyResourceId name
          s1: metafield(namespace: "custom", key: "manual_status")  { value }
          s2: metafield(namespace: "custom", key: "status_2_r_e")   { value }
        }
      }
    }`;
  const data  = await shopifyGQL(env, token, query, { q: `name:${wanted}` }, 'findOrder');
  const exact = (data.data?.orders?.nodes || []).filter(n => n.name === wanted);
  if (exact.length !== 1) return { ok: true, found: false, orderName: wanted };
  const n = exact[0];
  return {
    ok: true, found: true,
    orderId:   n.legacyResourceId ?? null,
    orderName: n.name,
    s1: n.s1?.value ?? null,
    s2: n.s2?.value ?? null,
  };
}

// فشل شوبيفاي ماينفعش يوقّع بحث بوسطة اللي نجح.
async function safeShopifyInfo(env, orderNumber) {
  if (!orderNumber) return { ok: true, found: false, orderName: null };
  try {
    assertEnv(env, 'shopify');
    return await shopifyOrderInfo(env, orderNumber);
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ══════════════════════════════════════════════════════════════
// §HANDLER
// ══════════════════════════════════════════════════════════════
export default {
  async fetch(request, env) {
    // ALWAYS first: CORS preflight
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: getCORS(request) });

    // 🔴 حارس السر الغايب — **قبل** فحص الـ auth بالظبط.
    //    من غيره القالب بينتج السلسلة الحرفية "Bearer undefined"، يعني أي طلب
    //    معاه الهيدر ده **بيعدّي**. والحالة مش نظرية: سر اتضاف من غير Promote.
    if (typeof env.WORKER_SECRET !== 'string' || !env.WORKER_SECRET.trim())
      return json({ ok: false, error: 'WORKER_SECRET غير مضبوط على الـ Worker', step: 'env' }, 500, request);

    // ALWAYS second: WORKER_SECRET check
    const auth = request.headers.get('Authorization');
    if (!auth || auth !== `Bearer ${env.WORKER_SECRET}`)
      return json({ error: 'Unauthorized' }, 401, request);

    const url    = new URL(request.url);
    const action = url.searchParams.get('action') || '';

    try {

      // ─── §AUTH ────────────────────────────────────────────────────
      if (action === 'check_employee') {
        const username = url.searchParams.get('username');
        if (!username) return json({ ok: false, error: 'username مطلوب' }, 400, request);
        const result = await checkEmployee(env.DB, username);
        return json({ ok: true, ...result }, 200, request);
      }

      if (action === 'register_pin') {
        if (request.method !== 'POST') return json({ error: 'POST required' }, 405, request);
        const { username, pin } = await request.json().catch(() => ({}));
        if (!username || !pin) return json({ ok: false, error: 'username و pin مطلوبان' }, 400, request);
        await registerPin(env.DB, username, pin);
        return json({ ok: true }, 200, request);
      }

      if (action === 'verify_employee') {
        if (request.method !== 'POST') return json({ error: 'POST required' }, 405, request);
        const { username, pin, appId } = await request.json().catch(() => ({}));
        if (!username || !pin) return json({ ok: false, error: 'username و pin مطلوبان' }, 400, request);

        const displayName = await verifyEmployee(env.DB, username, pin);
        if (!displayName) return json({ ok: false, error: 'PIN خطأ أو المستخدم غير موجود' }, 401, request);

        // ⚠️ الدخول نفسه نجح فعلاً هنا. فشل D1 بعد كده بيترجع كـ logged:false
        // مش بيسقّط الرد كله على 500 لدخول حصل فعلاً (Step 5A ⑦).
        let logged = true;
        try {
          await writeLog(env.DB, {
            tool:     resolveAuthTool(appId),
            type:     'login',
            employee: username,
            notes:    `دخول: ${displayName}`,
          });
        } catch (e) {
          logged = false;
        }
        return json({ ok: true, displayName, logged }, 200, request);
      }

      if (action === 'log_logout') {
        const username = url.searchParams.get('username');
        const appId    = url.searchParams.get('appId');
        let logged = true;
        if (username) {
          try {
            await writeLog(env.DB, {
              tool:     resolveAuthTool(appId),
              type:     'logout',
              employee: username,
              notes:    `خروج: ${username.replace(/_/g, ' ')}`,
            });
          } catch (e) {
            logged = false;
          }
        }
        return json({ ok: true, logged }, 200, request);
      }

      if (action === 'get_employees') {
        const { results } = await env.DB.prepare(
          'SELECT username, display_name FROM employees WHERE is_active = 1 ORDER BY display_name'
        ).all();
        return json({ ok: true, employees: results }, 200, request);
      }
      // ──────────────────────────────────────────────────────────────

      // ─── §LOOKUP ──────────────────────────────────────────────────
      // GET ?action=lookup&order=<ref>       → بحث بالـ Business Reference
      // GET ?action=lookup&tracking=<tn>     → بحث برقم التتبع (Tracking Number)
      if (action === 'lookup') {
        assertEnv(env, 'bosta');
        const tracking = (url.searchParams.get('tracking') || '').trim();
        if (tracking) {
          if (!/^\d+$/.test(tracking))
            return json({ ok: false, error: 'رقم التتبع لازم يكون أرقام بس' }, 400, request);
          const deliveries = await searchByTracking(env, tracking);
          const ref = deliveries[0]?.businessReference ?? null;
          return json({
            ok: true, by: 'tracking', query: tracking,
            orderNumber: ref,
            shopify:     await safeShopifyInfo(env, ref),
            count:       deliveries.length,
            deliveries:  await shapeAll(env, deliveries),
          }, 200, request);
        }

        const order = url.searchParams.get('order');
        if (!order || !String(order).trim())
          return json({ ok: false, error: 'رقم الأوردر أو رقم التتبع مطلوب' }, 400, request);

        const deliveries = await searchByReference(env, order);
        const orderNumber = `#${String(order).replace(/^#/, '').trim()}`;
        return json({
          ok: true, by: 'order',
          orderNumber,
          shopify:     deliveries.length ? await safeShopifyInfo(env, orderNumber) : null,
          count:       deliveries.length,
          deliveries:  await shapeAll(env, deliveries),
        }, 200, request);
      }
      // ──────────────────────────────────────────────────────────────

      // ─── §HISTORY ─────────────────────────────────────────────────
      // GET ?action=history&tracking=<tn> → أحداث الشحنة من bosta_webhook_events (نفس D1).
      // قراءة فقط. 🔴 صفر صفوف مش دليل: جدول ناقص = 503 صريح، مش [].
      // الشحنات الأقدم من تسجيل رابط الويبهوك (20-09-2026) عمرها ما بعتت حدث — الواجهة بتوضّح ده.
      if (action === 'history') {
        const tracking = (url.searchParams.get('tracking') || '').trim();
        if (!/^\d+$/.test(tracking))
          return json({ ok: false, error: 'رقم التتبع لازم يكون أرقام بس' }, 400, request);
        if (!env.DB) return json({ ok: false, error: 'DB (D1 binding) غير مضبوط' }, 500, request);
        try {
          const { results } = await env.DB.prepare(
            `SELECT id, state, description, number_of_attempts, exception_reason, bosta_timestamp, received_at, write_status
               FROM bosta_webhook_events WHERE tracking_number = ?
              ORDER BY bosta_timestamp DESC, received_at DESC, id DESC LIMIT 500`
          ).bind(tracking).all();
          return json({ ok: true, tracking, count: results.length, events: results }, 200, request);
        } catch (e) {
          if (/no such table/i.test(e.message)) {
            return json({
              ok: false, errorCode: 'events_table_missing',
              error: 'جدول bosta_webhook_events مش موجود في D1 — سجل التحديثات مش متاح. راجع Bosta-Webhook-Status-Receiver.',
            }, 503, request);
          }
          throw e;
        }
      }
      // ──────────────────────────────────────────────────────────────

      // ─── §LOG-ENDPOINTS ───────────────────────────────────────────
      if (action === 'get_logs') {
        const p = logParamsFrom(url, TOOL_NAME);
        // 🔴 parseInt('abc') → NaN → بيوصل لـ D1 كـ bind ويرجّع خطأ غامض.
        const limitRaw  = parseInt(url.searchParams.get('limit')  || '100', 10);
        const offsetRaw = parseInt(url.searchParams.get('offset') || '0',   10);
        const limit  = Number.isFinite(limitRaw)  ? Math.min(Math.max(limitRaw, 1), 100) : 100;
        const offset = Number.isFinite(offsetRaw) ? Math.max(offsetRaw, 0) : 0;

        const sortBy  = url.searchParams.get('sortBy');
        const sortDir = url.searchParams.get('sortDir');
        const entries = await getLogs(env.DB, { ...p, limit, offset, sortBy, sortDir });
        return json({ ok: true, entries }, 200, request);
      }

      if (action === 'get_logs_count') {
        const total = await getLogsCount(env.DB, logParamsFrom(url, TOOL_NAME));
        return json({ ok: true, total }, 200, request);
      }

      if (action === 'get_logs_export') {
        const p = logParamsFrom(url, TOOL_NAME);
        const [entries, total] = await Promise.all([
          getLogsExport(env.DB, p),
          getLogsCount(env.DB, p),
        ]);
        return json({ ok: true, entries, cap: LOG_EXPORT_MAX, total,
                      truncated: total > LOG_EXPORT_MAX }, 200, request);
      }
      // ──────────────────────────────────────────────────────────────

      // ─── §DIAG ────────────────────────────────────────────────────
      // ⚠️ ممنوع يرجّع قيمة أي سر — الأسماء والأطوال بس.
      // الشكل المعتمد لأي Worker جديد: مصفوفة [{ ok, label, detail }]
      if (action === 'get_config') {
        return json({ ok: true, version: WORKER_VERSION, tool: TOOL_NAME }, 200, request);
      }

      if (action === 'diag') {
        const checks = [];

        // ① المتغيرات — الأسماء والأطوال بس (بيكشف المسافة المخفية في الاسم)
        const envKeys = ['WORKER_SECRET', 'BOSTA_API_KEY', 'CLIENT_ID', 'CLIENT_SECRET', 'SHOP_DOMAIN'];
        for (const k of envKeys) {
          const v = env[k];
          const present = typeof v === 'string' && v.trim().length > 0;
          checks.push({
            ok: present,
            label: `المتغيّر ${k}`,
            detail: present ? `موجود — الطول ${String(v).length}` : 'ناقص أو فاضي',
          });
        }

        // ② D1
        try {
          const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM employees WHERE is_active = 1').first();
          checks.push({ ok: true, label: 'D1 (DB)', detail: `متصل — ${row?.n ?? 0} موظف نشط` });
        } catch (e) {
          checks.push({ ok: false, label: 'D1 (DB)', detail: `فشل: ${e.message}` });
        }

        // ③ بوسطة — نداء حقيقي بمرجع مش موجود: المهم إن المفتاح مقبول
        try {
          // مرجع بشكل صالح مش موجود — الهدف إن المفتاح يتقبل، مش إن فيه نتيجة
          await searchByReference(env, '0');
          checks.push({ ok: true, label: 'بوسطة API', detail: 'المفتاح مقبول والبحث اشتغل' });
        } catch (e) {
          checks.push({ ok: false, label: 'بوسطة API', detail: `فشل: ${e.message}` });
        }

        // ③-ب شوبيفاي — OAuth بس (قراءة)
        let diagToken = null;
        try {
          assertEnv(env, 'shopify');
          diagToken = await getAccessToken(env);
          checks.push({ ok: true, label: 'شوبيفاي OAuth', detail: 'التوكن اتجاب بنجاح' });
        } catch (e) {
          checks.push({ ok: false, label: 'شوبيفاي OAuth', detail: `فشل: ${e.message}` });
        }

        // ③-ج التطبيق والإصدار (worker-builder ⑨ · 3.7.0) — استعلام قراءة واحد. من غير توكن
        //      السطرين بيتعرضوا فشل بالسبب، مش بيختفوا.
        checks.push(...(diagToken
          ? await diagShopifyApp(env, diagToken, SHOPIFY_API_VERSION)
          : [{ ok: false, label: 'تطبيق شوبيفاي (Custom App)', detail: 'تعذّر — مفيش توكن (راجع سطر شوبيفاي OAuth)' },
             { ok: false, label: 'شوبيفاي API version', detail: `المطلوب ${SHOPIFY_API_VERSION} · تعذّر — مفيش توكن` }]));

        // ④ الـ Origin
        const origin = request.headers.get('Origin') || '(بدون Origin)';
        checks.push({
          ok: ALLOWED_ORIGINS.includes(origin),
          label: 'الـ Origin',
          detail: `${origin} — المسموح: ${ALLOWED_ORIGINS.join(', ')}`,
        });

        return json({ ok: true, version: WORKER_VERSION, tool: TOOL_NAME,
                      cairoDate: cairoDate(), checks }, 200, request);
      }
      // ──────────────────────────────────────────────────────────────

      return json({ error: 'Unknown action' }, 404, request);
    } catch (err) {
      console.error(err);
      return json({ ok: false, error: err.message }, 500, request);
    }
  },
};
