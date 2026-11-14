import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type StaffRole =
  | 'admin'
  | 'manager'
  | 'sales_officer'
  | 'dispatch_officer'
  | 'accounts_officer'
  | 'customer_support'
  | 'unassigned';

export type StaffStatus =
  | 'pending_verification'
  | 'pending_approval'
  | 'active'
  | 'rejected'
  | 'suspended';

export interface StaffRow {
  id: number;
  full_name: string;
  email: string;
  password_hash?: string;
  role: StaffRole;
  requested_position: string | null;
  department: string | null;
  status: StaffStatus;
  avatar_url: string | null;
  verification_code?: string | null;
  verification_expires_at?: string | null;
  submitted_at: string;
  verified_at: string | null;
  approved_at: string | null;
  approved_by: string | null;
  rejection_reason: string | null;
  last_login_at: string | null;
  failed_logins?: number;
  locked_until?: string | null;
}

export interface ActorContext {
  id: number | null;
  name: string;
  email?: string;
  role: string;
  isSuperAdmin?: boolean;
  ip?: string;
  ua?: string;
  tokenHash?: string;
}

export const SUPER_ADMIN_EMAIL = 'jkiiru8251@gmail.com';
export const SUPER_ADMIN_DEFAULT_PASSWORD = '20@Kiiru00';
export const SUPER_ADMIN_ONLY_PERMS = [
  'audit:read',
  'audit:export',
  'backup:manage',
  'settings:manage',
  'staff:edit',
] as const;
export const LEGACY_DEFAULT_ADMIN_EMAILS = ['admin@lymbo.local', 'lymboventures0@gmail.com'];

export interface MombasaAreaRate {
  area: string;
  fee: number;
  etaHours: string;
}

export const MOMBASA_DELIVERY_AREAS: MombasaAreaRate[] = [
  { area: 'Mombasa Island', fee: 150, etaHours: '1 - 2 hrs' },
  { area: 'Tudor', fee: 250, etaHours: '1 - 2 hrs' },
  { area: 'Nyali', fee: 100, etaHours: '1 - 3 hrs' },
  { area: 'Kisauni', fee: 450, etaHours: '2 - 3 hrs' },
  { area: 'Bamburi', fee: 250, etaHours: '2 - 4 hrs' },
  { area: 'Kiembeni', fee: 350, etaHours: '2 - 4 hrs' },
  { area: 'Changamwe', fee: 450, etaHours: '2 - 4 hrs' },
  { area: 'Likoni', fee: 450, etaHours: '3 - 5 hrs' },
  { area: 'Shimo La Tewa', fee: 450, etaHours: '2 - 4 hrs' },
  { area: 'Mtwapa', fee: 500, etaHours: '3 - 5 hrs' },
];

export const VALID_ROLES: StaffRole[] = [
  'admin',
  'manager',
  'sales_officer',
  'dispatch_officer',
  'accounts_officer',
  'customer_support',
];

export const DEPARTMENT_FOR_ROLE: Record<string, string> = {
  admin: 'Executive Operations',
  manager: 'Operations Management',
  sales_officer: 'Commercial Sales',
  dispatch_officer: 'Logistics & Fleet',
  accounts_officer: 'Finance & Accounting',
  customer_support: 'Client Services',
  unassigned: 'Unassigned',
};

export const DEFAULT_ROLE_PERMISSIONS: Record<StaffRole, string[]> = {
  admin: [
    'orders:read', 'orders:create', 'orders:edit', 'orders:delete',
    'dispatch:read', 'dispatch:create', 'dispatch:edit', 'dispatch:delete',
    'accounts:read', 'accounts:create', 'accounts:edit', 'accounts:delete', 'accounts:approve',
    'support:read', 'support:create', 'support:edit', 'support:resolve',
    'staff:read', 'staff:edit', 'staff:approve',
    'audit:read', 'audit:export', 'settings:manage', 'backup:manage', 'ai:use',
  ],
  manager: [
    'orders:read', 'orders:create', 'orders:edit',
    'dispatch:read', 'dispatch:create', 'dispatch:edit',
    'accounts:read', 'accounts:create', 'accounts:edit',
    'support:read', 'support:create', 'support:edit',
    'staff:read', 'staff:approve', 'ai:use',
  ],
  sales_officer: ['orders:read', 'orders:create', 'orders:edit', 'ai:use'],
  dispatch_officer: ['dispatch:read', 'dispatch:create', 'dispatch:edit'],
  accounts_officer: ['accounts:read', 'accounts:create', 'accounts:edit', 'accounts:approve', 'ai:use'],
  customer_support: ['support:read', 'support:create', 'support:edit', 'support:resolve', 'ai:use'],
  unassigned: [],
};

export const ALL_PERMISSIONS: string[] = [...DEFAULT_ROLE_PERMISSIONS.admin].sort();

export const SESSION_MINUTES = 30;
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE staff (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name               TEXT NOT NULL,
    email                   TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash           TEXT NOT NULL,
    role                    TEXT NOT NULL DEFAULT 'unassigned'
                            CHECK (role IN ('admin','manager','sales_officer','dispatch_officer',
                                            'accounts_officer','customer_support','unassigned')),
    requested_position      TEXT,
    department              TEXT,
    status                  TEXT NOT NULL DEFAULT 'pending_verification'
                            CHECK (status IN ('pending_verification','pending_approval',
                                              'active','rejected','suspended')),
    avatar_url              TEXT,
    verification_code       TEXT,
    verification_expires_at TEXT,
    submitted_at            TEXT NOT NULL DEFAULT (datetime('now')),
    verified_at             TEXT,
    approved_at             TEXT,
    approved_by             TEXT,
    rejection_reason        TEXT,
    last_login_at           TEXT,
    failed_logins           INTEGER NOT NULL DEFAULT 0,
    locked_until            TEXT
);

CREATE TABLE role_permissions (
    role       TEXT NOT NULL,
    permission TEXT NOT NULL,
    PRIMARY KEY (role, permission)
);

CREATE TABLE permission_overrides (
    staff_id   INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    permission TEXT NOT NULL,
    allowed    INTEGER NOT NULL,
    PRIMARY KEY (staff_id, permission)
);

CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    staff_id   INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
);

CREATE TABLE audit_logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    logged_at   TEXT NOT NULL DEFAULT (datetime('now')),
    actor_id    INTEGER,
    actor_name  TEXT,
    actor_role  TEXT,
    action      TEXT NOT NULL,
    target_id   TEXT,
    target_name TEXT,
    resource    TEXT,
    ip_address  TEXT,
    user_agent  TEXT,
    details     TEXT
);

CREATE TABLE email_outbox (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    to_email TEXT NOT NULL,
    subject  TEXT NOT NULL,
    type     TEXT NOT NULL,
    body     TEXT NOT NULL,
    sent_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE backups (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    filename      TEXT NOT NULL UNIQUE,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    created_by    TEXT,
    size_bytes    INTEGER NOT NULL,
    checksum      TEXT NOT NULL,
    record_counts TEXT
);

CREATE TABLE products (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    name   TEXT NOT NULL,
    unit   TEXT NOT NULL DEFAULT 'tray',
    active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE prices (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id     INTEGER NOT NULL REFERENCES products(id),
    customer_type  TEXT NOT NULL DEFAULT 'retail',
    price          REAL NOT NULL,
    effective_from TEXT NOT NULL DEFAULT (date('now'))
);

CREATE TABLE customers (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    type       TEXT NOT NULL DEFAULT 'retail',
    phone      TEXT,
    area       TEXT,
    address    TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE lpos (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id  INTEGER NOT NULL REFERENCES customers(id),
    lpo_number   TEXT NOT NULL UNIQUE,
    product_id   INTEGER NOT NULL REFERENCES products(id),
    agreed_price REAL NOT NULL,
    note         TEXT
);

CREATE TABLE lpo_allocations (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    lpo_id   INTEGER NOT NULL REFERENCES lpos(id),
    period   TEXT NOT NULL,
    quantity INTEGER NOT NULL
);

CREATE TABLE orders (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT UNIQUE,
    customer_id  INTEGER NOT NULL REFERENCES customers(id),
    lpo_id       INTEGER REFERENCES lpos(id),
    assigned_to  INTEGER REFERENCES staff(id),
    order_date   TEXT NOT NULL DEFAULT (date('now')),
    status       TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('draft','pending','confirmed','processing','delivered','cancelled')),
    source       TEXT
);

CREATE TABLE order_items (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id   INTEGER NOT NULL REFERENCES orders(id),
    product_id INTEGER NOT NULL REFERENCES products(id),
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    unit_price REAL NOT NULL
);

CREATE TABLE shipments (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    tracking_number TEXT NOT NULL UNIQUE,
    order_id        INTEGER REFERENCES orders(id),
    destination     TEXT NOT NULL,
    carrier         TEXT,
    status          TEXT NOT NULL DEFAULT 'Pending Dispatch'
                    CHECK (status IN ('Pending Dispatch','In Transit','Out for Delivery','Delivered')),
    vehicle_reg     TEXT,
    driver          TEXT,
    eta             TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE deliveries (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    delivery_note_no   TEXT NOT NULL UNIQUE,
    order_id           INTEGER NOT NULL REFERENCES orders(id),
    shipment_id        INTEGER REFERENCES shipments(id),
    delivery_date      TEXT NOT NULL DEFAULT (date('now')),
    vehicle_reg        TEXT,
    driver             TEXT,
    quantity_delivered INTEGER NOT NULL,
    received_by        TEXT,
    broken_trays       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE payments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id   INTEGER NOT NULL REFERENCES orders(id),
    amount     REAL NOT NULL,
    method     TEXT NOT NULL DEFAULT 'mpesa',
    mpesa_code TEXT UNIQUE,
    paid_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE invoices (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_number TEXT NOT NULL UNIQUE,
    customer_id    INTEGER NOT NULL REFERENCES customers(id),
    order_id       INTEGER REFERENCES orders(id),
    total          REAL NOT NULL,
    status         TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Paid','Pending','Overdue')),
    issue_date     TEXT NOT NULL DEFAULT (date('now')),
    due_date       TEXT NOT NULL,
    items_summary  TEXT
);

CREATE TABLE support_tickets (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_number           TEXT NOT NULL UNIQUE,
    customer_id             INTEGER REFERENCES customers(id),
    customer_name           TEXT,
    subject                 TEXT NOT NULL,
    priority                TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('High','Medium','Low')),
    status                  TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','In Progress','Resolved')),
    assigned_to             INTEGER REFERENCES staff(id),
    ai_suggested_resolution TEXT,
    created_at              TEXT NOT NULL DEFAULT (datetime('now')),
    resolved_at             TEXT
);

CREATE TABLE suppliers (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    name  TEXT NOT NULL,
    phone TEXT
);

CREATE TABLE stock_movements (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id  INTEGER NOT NULL REFERENCES products(id),
    movement    TEXT NOT NULL CHECK (movement IN ('purchase','sale','breakage','adjustment')),
    quantity    INTEGER NOT NULL,
    unit_cost   REAL,
    supplier_id INTEGER REFERENCES suppliers(id),
    moved_on    TEXT NOT NULL DEFAULT (date('now')),
    note        TEXT
);

CREATE TABLE expenses (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    amount   REAL NOT NULL,
    spent_on TEXT NOT NULL DEFAULT (date('now')),
    note     TEXT
);

CREATE INDEX idx_orders_customer  ON orders(customer_id);
CREATE INDEX idx_orders_date      ON orders(order_date);
CREATE INDEX idx_payments_order   ON payments(order_id);
CREATE INDEX idx_audit_time       ON audit_logs(logged_at);
CREATE INDEX idx_audit_action     ON audit_logs(action);
CREATE INDEX idx_sessions_staff   ON sessions(staff_id);
CREATE INDEX idx_invoices_order   ON invoices(order_id);
`;

export const SEED_SQL = `
INSERT INTO products (name, unit, active) VALUES ('Eggs (tray of 30)', 'tray', 1);
INSERT INTO prices (product_id, customer_type, price, effective_from)
    VALUES (1, 'retail', 500, '2026-10-01'), (1, 'institution', 650, '2026-10-01');

INSERT INTO customers (name, type, phone, area, address) VALUES
    ('Shimo La Tewa School', 'institution', '+254711220044', 'Shimo La Tewa', 'Malindi Road, Shimo La Tewa'),
    ('Fatma Hassan', 'retail', '+254722883311', 'Nyali', 'Links Road, Apartment 4B'),
    ('Bahari Beach Hotel', 'institution', '+254733445599', 'Bamburi', 'Mt. Kenya Road, Bamburi Beach');

INSERT INTO lpos (customer_id, lpo_number, product_id, agreed_price, note)
    VALUES (1, '2094', 1, 650, 'Term 3 Boarding Supply Contract');
INSERT INTO lpo_allocations (lpo_id, period, quantity)
    VALUES (1, '2026-10', 256), (1, '2026-11', 40);

INSERT INTO suppliers (name, phone) VALUES
    ('Kilifi Coastal Poultry Farm', '+254701552211'),
    ('Taveta Heritage Layers', '+254718993320');

INSERT INTO stock_movements (product_id, movement, quantity, unit_cost, supplier_id, moved_on, note)
    VALUES
    (1, 'purchase', 300, 420, 1, '2026-10-10', 'Batch #KLF-1010 Grade A'),
    (1, 'purchase', 180, 425, 2, date('now'), 'Fresh morning harvest stock');

INSERT INTO orders (order_number, customer_id, lpo_id, order_date, status, source) VALUES
    ('SO-2026-001', 1, 1, '2026-10-17', 'delivered', 'phone'),
    ('SO-2026-002', 2, NULL, date('now', '-1 day'), 'confirmed', 'web'),
    ('SO-2026-003', 3, NULL, date('now'), 'pending', 'whatsapp');

INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES
    (1, 1, 256, 650),
    (2, 1, 6, 500),
    (3, 1, 24, 650);

INSERT INTO shipments (tracking_number, order_id, destination, carrier, status, vehicle_reg, driver, eta, created_at) VALUES
    ('LV-TRK-0001', 1, 'Shimo La Tewa School', 'Lymbo Fleet', 'Delivered', 'KTWD 903U', 'Hassan Omar', 'Delivered', '2026-10-17 07:00:00'),
    ('LV-TRK-0002', 2, 'Nyali - Links Road', 'Lymbo Fleet', 'Out for Delivery', 'KDN 412B', 'Peter Kamau', 'Today 11:30 AM', datetime('now'));

INSERT INTO deliveries (delivery_note_no, order_id, shipment_id, delivery_date, vehicle_reg, driver, quantity_delivered, received_by, broken_trays)
    VALUES ('079', 1, 1, '2026-10-17', 'KTWD 903U', 'Hassan Omar', 256, 'Store keeper', 0);

INSERT INTO stock_movements (product_id, movement, quantity, moved_on, note)
    VALUES (1, 'sale', -256, '2026-10-17', 'Delivery note 079');

INSERT INTO payments (order_id, amount, method, mpesa_code, paid_at) VALUES
    (1, 100000, 'mpesa', 'UJK92817XP', '2026-10-30 10:00:00'),
    (2, 3000, 'mpesa', 'ULM44102AB', datetime('now'));

INSERT INTO invoices (invoice_number, customer_id, order_id, total, status, issue_date, due_date, items_summary) VALUES
    ('INV-2026-0001', 1, 1, 166400, 'Pending', '2026-10-17', '2026-11-16', '256 x Eggs (tray of 30)'),
    ('INV-2026-0002', 2, 2, 3000, 'Paid', date('now', '-1 day'), date('now', '+13 days'), '6 x Eggs (tray of 30)');

INSERT INTO support_tickets (ticket_number, customer_id, customer_name, subject, priority, status, ai_suggested_resolution) VALUES
    ('SUP-0001', 3, 'Bahari Beach Hotel', 'Confirm morning delivery window before 8:00 AM', 'High', 'Open', 'Assign Van KDN 412B early Nyali-Bamburi loop and confirm with Kitchen Stores on +254733445599.');

INSERT INTO expenses (category, amount, spent_on, note) VALUES
    ('Fuel & Van Servicing', 4500, date('now', '-2 days'), 'KTWD 903U Mombasa-Mtwapa run'),
    ('Packaging & Pulp Trays', 2200, date('now', '-1 day'), '300 replacement 30-cell trays');
`;

export const DB_PATH = process.env.LYMBO_DB || path.join(process.cwd(), 'data', 'lymbo_production.db');
export const BACKUP_DIR = process.env.LYMBO_BACKUP_DIR || path.join(process.cwd(), 'data', 'backups');
const LOAD_DEMO = process.env.LYMBO_DEMO !== '0';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (DB_PATH !== ':memory:') {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  }
  dbInstance = new DatabaseSync(DB_PATH);
  dbInstance.exec('PRAGMA foreign_keys = ON');
  setupDatabase(dbInstance);
  return dbInstance;
}

export function nowStr(offsetMinutes = 0, offsetDays = 0): string {
  const dt = new Date(Date.now() + offsetMinutes * 60_000 + offsetDays * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())} ${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:${pad(dt.getUTCSeconds())}`;
}

export function todayStr(offsetDays = 0): string {
  const dt = new Date(Date.now() + offsetDays * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const digest = crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${digest.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    if (!stored || !password) return false;
    const parts = stored.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    const calc = crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
    if (calc.length !== expected.length) return false;
    return crypto.timingSafeEqual(calc, expected);
  } catch {
    return false;
  }
}

const DUMMY_HASH = hashPassword('not-a-real-password-timing-guard');

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function queryAll<T = Record<string, any>>(sql: string, ...params: any[]): T[] {
  return getDb().prepare(sql).all(...params) as T[];
}

export function queryOne<T = Record<string, any>>(sql: string, ...params: any[]): T | null {
  const row = getDb().prepare(sql).get(...params);
  return (row as T) ?? null;
}

export function execRun(sql: string, ...params: any[]): { lastInsertRowid: number; changes: number } {
  const res = getDb().prepare(sql).run(...params);
  return {
    lastInsertRowid: Number(res.lastInsertRowid),
    changes: Number(res.changes),
  };
}

function setupDatabase(db: DatabaseSync): void {
  const prodExists = db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name = 'products'").get();
  const staffExists = db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name = 'staff'").get();
  if (prodExists && !staffExists) {
    throw new Error('This database file uses an incompatible schema. Use a new LYMBO_DB file path.');
  }
  if (!prodExists) {
    db.exec(SCHEMA_SQL);
    if (LOAD_DEMO) {
      db.exec(SEED_SQL);
    }
  }

  const hasPerms = db.prepare('SELECT 1 AS x FROM role_permissions LIMIT 1').get();
  if (!hasPerms) {
    const stmt = db.prepare('INSERT OR IGNORE INTO role_permissions (role, permission) VALUES (?, ?)');
    for (const [role, perms] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
      for (const perm of perms) {
        stmt.run(role, perm);
      }
    }
  }

  const hasStaff = db.prepare('SELECT 1 AS x FROM staff LIMIT 1').get();
  if (!hasStaff && LOAD_DEMO) {
    const stamp = nowStr();
    const demoStaff = [
      { name: 'Operations Manager', email: 'manager@lymbo.local', role: 'manager', pw: 'LymboStaff@2026' },
      { name: 'Wairimu Njeri', email: 'sales@lymbo.local', role: 'sales_officer', pw: 'LymboStaff@2026' },
      { name: 'Amina Ali Hassan', email: 'dispatch@lymbo.local', role: 'dispatch_officer', pw: 'LymboStaff@2026' },
      { name: 'Kennedy Omondi', email: 'accounts@lymbo.local', role: 'accounts_officer', pw: 'LymboStaff@2026' },
      { name: 'Salma Swaleh', email: 'support@lymbo.local', role: 'customer_support', pw: 'LymboStaff@2026' },
    ];
    for (const s of demoStaff) {
      db.prepare(
        `INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, verified_at, approved_at, approved_by)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, 'System')`
      ).run(s.name, s.email, hashPassword(s.pw), s.role, s.role, DEPARTMENT_FOR_ROLE[s.role], stamp, stamp);
    }
    db.prepare(
      `INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, verified_at)
       VALUES (?, ?, ?, 'unassigned', 'sales_officer', ?, 'pending_approval', ?)`
    ).run('Brian Mwangi', 'brian.mwangi@mombasacoast.co.ke', hashPassword('LymboApplicant@2026'), DEPARTMENT_FOR_ROLE.sales_officer, stamp);
  }

  // Run idempotent Super-Admin migration & legacy default admin replacement
  migrateSuperAdmin(db);
}

export const SUPER_ADMIN_LOCK_TRIGGERS_SQL = `
CREATE TRIGGER IF NOT EXISTS trg_staff_lock_super_admin_insert
BEFORE INSERT ON staff
WHEN NEW.role = 'admin' AND LOWER(NEW.email) != '${SUPER_ADMIN_EMAIL}'
BEGIN
  SELECT RAISE(ABORT, 'Super-admin role is strictly locked to ${SUPER_ADMIN_EMAIL}');
END;

CREATE TRIGGER IF NOT EXISTS trg_staff_lock_super_admin_update
BEFORE UPDATE ON staff
WHEN (NEW.role = 'admin' AND LOWER(NEW.email) != '${SUPER_ADMIN_EMAIL}')
  OR (LOWER(OLD.email) = '${SUPER_ADMIN_EMAIL}' AND (NEW.role != 'admin' OR NEW.status != 'active' OR LOWER(NEW.email) != '${SUPER_ADMIN_EMAIL}'))
BEGIN
  SELECT RAISE(ABORT, 'Super-admin account and role are strictly locked to ${SUPER_ADMIN_EMAIL}');
END;

CREATE TRIGGER IF NOT EXISTS trg_staff_lock_super_admin_delete
BEFORE DELETE ON staff
WHEN LOWER(OLD.email) = '${SUPER_ADMIN_EMAIL}'
BEGIN
  SELECT RAISE(ABORT, 'Cannot delete locked Super-Admin account ${SUPER_ADMIN_EMAIL}');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_immutable_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'Audit logs are strictly append-only and cannot be modified');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_immutable_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'Audit logs are strictly append-only and cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_role_perms_lock_super_admin
BEFORE INSERT ON role_permissions
WHEN NEW.role != 'admin' AND NEW.permission IN ('audit:read','audit:export','backup:manage','settings:manage','staff:edit')
BEGIN
  SELECT RAISE(ABORT, 'Super-admin system rights are reserved exclusively for admin');
END;

CREATE TRIGGER IF NOT EXISTS trg_perm_overrides_lock_super_admin
BEFORE INSERT ON permission_overrides
WHEN NEW.permission IN ('audit:read','audit:export','backup:manage','settings:manage','staff:edit')
  AND COALESCE((SELECT LOWER(email) FROM staff WHERE id = NEW.staff_id), '') != '${SUPER_ADMIN_EMAIL}'
BEGIN
  SELECT RAISE(ABORT, 'Super-admin system rights cannot be delegated to non-super-admin accounts');
END;
`;

export function migrateSuperAdmin(
  dbArg?: DatabaseSync,
  options?: { enforceLockedCredentials?: boolean }
): {
  superAdminEmail: string;
  removedLegacyEmails: string[];
  auditInitialized: boolean;
  triggersLocked: boolean;
  action: 'created' | 'updated' | 'verified';
} {
  const db = dbArg || getDb();
  const superEmail = SUPER_ADMIN_EMAIL;
  const superPassword = options?.enforceLockedCredentials
    ? SUPER_ADMIN_DEFAULT_PASSWORD
    : process.env.LYMBO_ADMIN_PASSWORD || SUPER_ADMIN_DEFAULT_PASSWORD;
  const superName = process.env.LYMBO_ADMIN_NAME || 'Lymbo Super Administrator';
  const stamp = nowStr();

  // Ensure role_permissions are seeded for admin
  const permStmt = db.prepare('INSERT OR IGNORE INTO role_permissions (role, permission) VALUES (?, ?)');
  for (const perm of DEFAULT_ROLE_PERMISSIONS.admin) {
    permStmt.run('admin', perm);
  }

  // Drop triggers temporarily during migration normalization so legacy rows can be cleaned safely
  for (const trg of [
    'trg_staff_lock_super_admin_insert',
    'trg_staff_lock_super_admin_update',
    'trg_staff_lock_super_admin_delete',
    'trg_role_perms_lock_super_admin',
    'trg_perm_overrides_lock_super_admin',
  ]) {
    db.exec(`DROP TRIGGER IF EXISTS ${trg}`);
  }

  let existingSuper = db
    .prepare('SELECT id, email, role, status, password_hash FROM staff WHERE LOWER(email) = LOWER(?)')
    .get(superEmail) as
    | { id: number; email: string; role: string; status: string; password_hash: string }
    | undefined;

  let action: 'created' | 'updated' | 'verified' = 'verified';

  if (!existingSuper) {
    const res = db
      .prepare(
        `INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, verified_at, approved_at, approved_by)
         VALUES (?, ?, ?, 'admin', 'admin', ?, 'active', ?, ?, 'System (Super-Admin Migration)')`
      )
      .run(superName, superEmail, hashPassword(superPassword), DEPARTMENT_FOR_ROLE.admin, stamp, stamp);
    existingSuper = {
      id: Number(res.lastInsertRowid),
      email: superEmail,
      role: 'admin',
      status: 'active',
      password_hash: '',
    };
    action = 'created';
  } else if (
    existingSuper.role !== 'admin' ||
    existingSuper.status !== 'active' ||
    !verifyPassword(superPassword, existingSuper.password_hash)
  ) {
    db.prepare(
      `UPDATE staff
       SET full_name = COALESCE(NULLIF(full_name, ''), ?),
           email = ?,
           password_hash = ?,
           role = 'admin',
           requested_position = 'admin',
           department = ?,
           status = 'active',
           verified_at = COALESCE(verified_at, ?),
           approved_at = COALESCE(approved_at, ?),
           approved_by = COALESCE(approved_by, 'System (Super-Admin Migration)'),
           failed_logins = 0,
           locked_until = NULL
       WHERE id = ?`
    ).run(superName, superEmail, hashPassword(superPassword), DEPARTMENT_FOR_ROLE.admin, stamp, stamp, existingSuper.id);
    action = 'updated';
  }

  // Remove any negative or custom permission overrides on the Super-Admin account
  db.prepare('DELETE FROM permission_overrides WHERE staff_id = ?').run(existingSuper.id);

  // Replace/remove legacy default admin accounts & reassign any references cleanly
  const removedLegacyEmails: string[] = [];
  for (const legacyEmail of LEGACY_DEFAULT_ADMIN_EMAILS) {
    if (legacyEmail.toLowerCase() === superEmail) continue;
    const legacyRow = db
      .prepare('SELECT id, email FROM staff WHERE LOWER(email) = LOWER(?)')
      .get(legacyEmail) as { id: number; email: string } | undefined;
    if (legacyRow) {
      db.prepare('UPDATE orders SET assigned_to = ? WHERE assigned_to = ?').run(existingSuper.id, legacyRow.id);
      db.prepare('UPDATE support_tickets SET assigned_to = ? WHERE assigned_to = ?').run(existingSuper.id, legacyRow.id);
      db.prepare('DELETE FROM sessions WHERE staff_id = ?').run(legacyRow.id);
      db.prepare('DELETE FROM permission_overrides WHERE staff_id = ?').run(legacyRow.id);
      db.prepare('DELETE FROM staff WHERE id = ?').run(legacyRow.id);
      removedLegacyEmails.push(legacyRow.email);
    }
  }

  // Demote any other accidental non-super-admin accounts holding 'admin' role to 'manager'
  const demoteRes = db
    .prepare(`UPDATE staff SET role = 'manager', department = ? WHERE role = 'admin' AND LOWER(email) != LOWER(?)`)
    .run(DEPARTMENT_FOR_ROLE.manager, superEmail);

  // Reserve super-admin governance & audit permissions exclusively for 'admin'
  db.prepare(
    `DELETE FROM role_permissions
     WHERE role != 'admin' AND permission IN ('audit:read', 'audit:export', 'backup:manage', 'settings:manage', 'staff:edit')`
  ).run();
  db.prepare(
    `DELETE FROM permission_overrides
     WHERE staff_id != ? AND permission IN ('audit:read', 'audit:export', 'backup:manage', 'settings:manage', 'staff:edit')`
  ).run(existingSuper.id);

  // Install database-level SQLite lock triggers
  db.exec(SUPER_ADMIN_LOCK_TRIGGERS_SQL);

  // Initialize immutable audit log baseline locked to Super-Admin if not yet initialized
  const hasAuditInit = db
    .prepare(`SELECT id FROM audit_logs WHERE action = 'AUDIT_LOG_INITIALIZED' LIMIT 1`)
    .get();
  let auditInitialized = false;
  if (!hasAuditInit) {
    db.prepare(
      `INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, target_id, target_name, resource, details)
       VALUES (?, ?, 'super_admin', 'AUDIT_LOG_INITIALIZED', ?, ?, 'audit_logs', ?)`
    ).run(
      existingSuper.id,
      superName,
      String(existingSuper.id),
      superEmail,
      JSON.stringify({
        superAdminEmail: superEmail,
        appendOnlyTriggers: true,
        reservedPermissions: SUPER_ADMIN_ONLY_PERMS,
        locked: true,
      })
    );
    auditInitialized = true;
  }

  // Record immutable audit event for the super-admin migration/enforcement if changes occurred
  if (action !== 'verified' || removedLegacyEmails.length > 0 || Number(demoteRes.changes) > 0) {
    db.prepare(
      `INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, target_id, target_name, resource, details)
       VALUES (?, ?, 'super_admin', 'SUPER_ADMIN_MIGRATED', ?, ?, 'staff', ?)`
    ).run(
      existingSuper.id,
      superName,
      String(existingSuper.id),
      superEmail,
      JSON.stringify({
        action,
        superAdminEmail: superEmail,
        removedLegacyAdmins: removedLegacyEmails,
        demotedNonSuperAdmins: Number(demoteRes.changes),
        reservedSuperAdminRights: true,
      })
    );
  }

  return {
    superAdminEmail: superEmail,
    removedLegacyEmails,
    auditInitialized,
    triggersLocked: true,
    action,
  };
}

export function isSuperAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === SUPER_ADMIN_EMAIL);
}

export function isSuperAdminActor(actor?: Partial<ActorContext> | null): boolean {
  if (!actor) return false;
  if (actor.id === null && actor.name === 'API key') return true;
  return isSuperAdminEmail(actor.email) && actor.role === 'admin';
}

export interface SuperAdminSessionVerification {
  verified: boolean;
  reason: string | null;
  sessionEmail: string | null;
  sessionRole: string;
  expectedSuperAdminEmail: string;
}

export function verifySessionSuperAdmin(actor?: Partial<ActorContext> | null): SuperAdminSessionVerification {
  if (!actor) {
    return {
      verified: false,
      reason: 'missing_authenticated_session',
      sessionEmail: null,
      sessionRole: 'anonymous',
      expectedSuperAdminEmail: SUPER_ADMIN_EMAIL,
    };
  }
  if (actor.id === null && actor.name === 'API key') {
    return {
      verified: true,
      reason: null,
      sessionEmail: SUPER_ADMIN_EMAIL,
      sessionRole: 'admin',
      expectedSuperAdminEmail: SUPER_ADMIN_EMAIL,
    };
  }
  const sessionEmail = actor.email ? actor.email.trim().toLowerCase() : null;
  const sessionRole = actor.role || 'anonymous';
  if (!sessionEmail) {
    return {
      verified: false,
      reason: 'session_email_missing',
      sessionEmail: null,
      sessionRole,
      expectedSuperAdminEmail: SUPER_ADMIN_EMAIL,
    };
  }
  if (!isSuperAdminEmail(sessionEmail)) {
    return {
      verified: false,
      reason: 'session_email_mismatch',
      sessionEmail,
      sessionRole,
      expectedSuperAdminEmail: SUPER_ADMIN_EMAIL,
    };
  }
  if (sessionRole !== 'admin') {
    return {
      verified: false,
      reason: 'session_role_not_admin',
      sessionEmail,
      sessionRole,
      expectedSuperAdminEmail: SUPER_ADMIN_EMAIL,
    };
  }
  return {
    verified: true,
    reason: null,
    sessionEmail,
    sessionRole,
    expectedSuperAdminEmail: SUPER_ADMIN_EMAIL,
  };
}

export function auditSecurityAlert(
  action: 'SECURITY_ALERT_PRIVILEGE_ESCALATION' | 'SECURITY_ALERT_ADMIN_SCREEN_ACCESS',
  targetId: string | number | null,
  targetName: string | null,
  resource: string | null,
  details: Record<string, unknown>,
  actor?: Partial<ActorContext> | null
): void {
  const verification = verifySessionSuperAdmin(actor);
  audit(
    action,
    targetId,
    targetName,
    resource || 'security',
    {
      securityAlert: true,
      severity: details.severity || 'HIGH',
      superAdminVerified: verification.verified,
      expectedSuperAdminEmail: verification.expectedSuperAdminEmail,
      sessionEmail: verification.sessionEmail,
      sessionRole: verification.sessionRole,
      verificationReason: verification.reason,
      ...details,
    },
    actor
  );
}

export const STAFF_PUBLIC_COLS =
  'id, full_name, email, role, requested_position, department, status, avatar_url, submitted_at, verified_at, approved_at, approved_by, rejection_reason, last_login_at';

export function staffPublic(sid: number): StaffRow | null {
  return queryOne<StaffRow>(`SELECT ${STAFF_PUBLIC_COLS} FROM staff WHERE id = ?`, sid);
}

export function hasPerm(
  user: { id?: number | null; role?: string; email?: string | null } | null,
  perm: string
): boolean {
  if (!user) return false;
  const resolvedEmail =
    user.email ??
    (user.id != null ? queryOne<{ email: string }>('SELECT email FROM staff WHERE id = ?', user.id)?.email : null);
  const isRootApiKey = user.id === null && user.role === 'admin';
  const isLockedSuper = isRootApiKey || (user.role === 'admin' && isSuperAdminEmail(resolvedEmail));

  if ((SUPER_ADMIN_ONLY_PERMS as readonly string[]).includes(perm) && !isLockedSuper) {
    return false;
  }
  if (isLockedSuper) return true;
  if (user.role === 'admin') return false;

  if (user.id != null) {
    const override = queryOne<{ allowed: number }>(
      'SELECT allowed FROM permission_overrides WHERE staff_id = ? AND permission = ?',
      user.id,
      perm
    );
    if (override !== null) {
      return Boolean(override.allowed);
    }
  }
  const rp = queryOne<{ x: number }>(
    'SELECT 1 AS x FROM role_permissions WHERE role = ? AND permission = ?',
    user.role || 'unassigned',
    perm
  );
  return rp !== null;
}

export function effectivePermissions(
  user: { id?: number | null; role?: string; email?: string | null } | null
): string[] {
  if (!user) return [];
  return ALL_PERMISSIONS.filter((p) => hasPerm(user, p));
}

export function mapAllowedTabs(perms: string[], role?: string, status?: string, isSuperAdmin = false): string[] {
  if (status && status !== 'active') return [];
  if (role === 'admin' && isSuperAdmin) {
    return ['orders', 'dispatch', 'accounts', 'support', 'staff', 'audit', 'backups', 'outbox'];
  }
  const tabs: string[] = [];
  if (perms.includes('orders:read')) tabs.push('orders');
  if (perms.includes('dispatch:read')) tabs.push('dispatch');
  if (perms.includes('accounts:read')) tabs.push('accounts');
  if (perms.includes('support:read')) tabs.push('support');
  if (perms.includes('staff:read')) tabs.push('staff');
  if (isSuperAdmin && perms.includes('audit:read')) tabs.push('audit');
  if (isSuperAdmin && perms.includes('backup:manage')) tabs.push('backups');
  if (isSuperAdmin && perms.includes('settings:manage')) tabs.push('outbox');
  return tabs;
}

export function mapCompatibilityPermissions(perms: string[]): Record<string, boolean> {
  return {
    canManageOrders: perms.includes('orders:read'),
    canCreateOrders: perms.includes('orders:create'),
    canEditOrders: perms.includes('orders:edit'),
    canDeleteOrders: perms.includes('orders:delete'),
    canEditPrices: perms.includes('orders:edit'),
    canUpdateDeliveryStatus: perms.includes('dispatch:edit') || perms.includes('dispatch:create'),
    canReceiveStock: perms.includes('dispatch:create'),
    canViewManifest: perms.includes('dispatch:read'),
    canReconcileAccounts: perms.includes('accounts:read'),
    canViewReports: perms.includes('accounts:read') || perms.includes('orders:read'),
    canViewSupport: perms.includes('support:read'),
    canResolveSupport: perms.includes('support:resolve'),
    canManageStaff: perms.includes('staff:approve') || perms.includes('staff:edit'),
    canViewStaff: perms.includes('staff:read'),
    canViewAuditLogs: perms.includes('audit:read'),
    canManageBackups: perms.includes('backup:manage'),
    canManageSettings: perms.includes('settings:manage'),
  };
}

export function buildFrontendUserPayload(user: StaffRow | { id: null; full_name: string; email?: string; role: string; status: string }) {
  const perms = effectivePermissions(user);
  const isApproved = user.status === 'active' && user.role !== 'unassigned';
  const email = 'email' in user && user.email ? user.email : 'api@lymbo.local';
  const superAdmin = (user.id === null || isSuperAdminEmail(email)) && user.role === 'admin' && user.status === 'active';
  const allowedTabs = mapAllowedTabs(perms, user.role, user.status, superAdmin);
  const defaultTab = allowedTabs[0] || '';
  return {
    id: user.id !== null ? String(user.id) : 'api_key',
    numericId: user.id,
    email,
    name: user.full_name,
    full_name: user.full_name,
    role: user.role,
    status: user.status,
    department: 'department' in user ? user.department : 'Executive Operations',
    requested_position: 'requested_position' in user ? user.requested_position : null,
    isApproved,
    isSuperAdmin: superAdmin,
    allowedTabs,
    defaultTab,
    permissionStrings: perms,
    permissions: mapCompatibilityPermissions(perms),
  };
}

export function audit(
  action: string,
  targetId: string | number | null,
  targetName: string | null,
  resource: string | null,
  details?: Record<string, unknown> | null,
  actor?: Partial<ActorContext> | null
): void {
  const a: Partial<ActorContext> = actor || { id: null, name: 'System', role: 'system' };
  const superFlag = isSuperAdminActor(a);
  const recordedRole = superFlag ? 'super_admin' : (a.role ?? 'system');
  const mergedDetails = superFlag ? { ...(details || {}), superAdmin: true } : (details || null);
  execRun(
    `INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, target_id, target_name, resource, ip_address, user_agent, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    a.id ?? null,
    a.name ?? 'System',
    recordedRole,
    action,
    targetId == null ? null : String(targetId),
    targetName ?? null,
    resource ?? null,
    a.ip ?? null,
    a.ua ?? null,
    mergedDetails ? JSON.stringify(mergedDetails) : null
  );
}

export function sendOutboxEmail(toEmail: string, subject: string, type: string, body: string): void {
  execRun(
    'INSERT INTO email_outbox (to_email, subject, type, body) VALUES (?, ?, ?, ?)',
    toEmail,
    subject,
    type,
    body
  );
}

export function authenticateRequest(
  authHeader: string | undefined,
  cookieToken: string | undefined,
  apiKeyHeader: string | undefined
): ActorContext | null {
  const configuredApiKey = process.env.LYMBO_API_KEY;
  if (configuredApiKey && apiKeyHeader) {
    const a = Buffer.from(apiKeyHeader);
    const b = Buffer.from(configuredApiKey);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { id: null, name: 'API key', email: SUPER_ADMIN_EMAIL, role: 'admin', isSuperAdmin: true };
    }
  }

  let rawToken: string | null = null;
  if (authHeader && authHeader.slice(0, 7).toLowerCase() === 'bearer ') {
    rawToken = authHeader.slice(7).trim();
  } else if (cookieToken) {
    rawToken = cookieToken.trim();
  }
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  const row = queryOne<{
    id: number;
    full_name: string;
    email: string;
    role: string;
    status: string;
    expires_at: string;
  }>(
    `SELECT st.id, st.full_name, st.email, st.role, st.status, s.expires_at
     FROM sessions s JOIN staff st ON st.id = s.staff_id
     WHERE s.token_hash = ?`,
    tokenHash
  );
  if (!row) return null;

  if (row.expires_at <= nowStr()) {
    audit('SESSION_TIMEOUT_LOGOUT', row.id, row.full_name, 'auth', null, {
      id: row.id,
      name: row.full_name,
      email: row.email,
      role: row.role,
      isSuperAdmin: isSuperAdminEmail(row.email) && row.role === 'admin',
    });
    execRun('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
    return null;
  }

  if (row.status !== 'active') {
    return null;
  }

  execRun('UPDATE sessions SET expires_at = ? WHERE token_hash = ?', nowStr(SESSION_MINUTES), tokenHash);
  return {
    id: row.id,
    name: row.full_name,
    email: row.email,
    role: row.role,
    isSuperAdmin: isSuperAdminEmail(row.email) && row.role === 'admin',
    tokenHash,
  };
}

export function syncInvoices(): void {
  execRun(
    `UPDATE invoices SET status = 'Paid'
     WHERE order_id IS NOT NULL AND total > 0 AND
     COALESCE((SELECT SUM(amount) FROM payments WHERE payments.order_id = invoices.order_id), 0) >= total`
  );
  execRun(`UPDATE invoices SET status = 'Overdue' WHERE status = 'Pending' AND due_date < date('now')`);
}

export function nextNumber(table: string, column: string, prefix: string, width: number): string {
  const row = queryOne<{ m: number | null }>(
    `SELECT MAX(CAST(SUBSTR(${column}, ?) AS INTEGER)) AS m FROM ${table} WHERE ${column} LIKE ?`,
    prefix.length + 1,
    `${prefix}%`
  );
  const nextVal = (row?.m || 0) + 1;
  return `${prefix}${String(nextVal).padStart(width, '0')}`;
}

export function nextDeliveryNoteNo(): string {
  const row = queryOne<{ m: number | null }>('SELECT MAX(CAST(delivery_note_no AS INTEGER)) AS m FROM deliveries');
  const nextVal = (row?.m || 0) + 1;
  return String(nextVal).padStart(3, '0');
}

export function currentPrice(productId: number, customerType: string): number | null {
  const row = queryOne<{ price: number }>(
    'SELECT price FROM prices WHERE product_id = ? AND customer_type = ? ORDER BY effective_from DESC, id DESC LIMIT 1',
    productId,
    customerType
  );
  return row ? Number(row.price) : null;
}

export function orderDetail(orderId: number) {
  const o = queryOne<Record<string, any>>(
    `SELECT o.*, c.name AS customer, c.phone AS customer_phone, c.area AS customer_area, c.address AS customer_address,
            c.type AS customer_type, s.full_name AS sales_rep
     FROM orders o
     JOIN customers c ON c.id = o.customer_id
     LEFT JOIN staff s ON s.id = o.assigned_to
     WHERE o.id = ?`,
    orderId
  );
  if (!o) return null;
  const items = queryAll<Record<string, any>>(
    `SELECT oi.*, p.name AS product FROM order_items oi
     JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?`,
    orderId
  );
  const total = items.reduce((acc, i) => acc + Number(i.quantity) * Number(i.unit_price), 0);
  const payments = queryAll<Record<string, any>>('SELECT * FROM payments WHERE order_id = ?', orderId);
  const paid = payments.reduce((acc, p) => acc + Number(p.amount), 0);
  o.items = items;
  o.total = total;
  o.trays = items.reduce((acc, i) => acc + Number(i.quantity), 0);
  o.payments = payments;
  o.paid = paid;
  o.balance = total - paid;
  o.deliveries = queryAll('SELECT * FROM deliveries WHERE order_id = ?', orderId);
  o.shipments = queryAll('SELECT * FROM shipments WHERE order_id = ?', orderId);
  o.invoices = queryAll('SELECT * FROM invoices WHERE order_id = ?', orderId);
  return o;
}

export function ordersList(filters: Record<string, string | undefined>) {
  const where: string[] = [];
  const params: any[] = [];
  for (const key of ['customer_id', 'status', 'lpo_id', 'source', 'assigned_to']) {
    if (filters[key]) {
      where.push(`o.${key} = ?`);
      params.push(filters[key]);
    }
  }
  const sql = `
    SELECT o.id, o.order_number, o.order_date, o.status, o.source, o.customer_id, o.lpo_id, o.assigned_to,
           c.name AS customer, c.phone AS customer_phone, c.area AS customer_area, c.address AS customer_address, c.type AS customer_type,
           s.full_name AS sales_rep,
           COALESCE((SELECT SUM(quantity) FROM order_items WHERE order_id = o.id), 0) AS trays,
           COALESCE((SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = o.id), 0) AS total,
           COALESCE((SELECT SUM(amount) FROM payments WHERE order_id = o.id), 0) AS paid,
           (SELECT invoice_number FROM invoices WHERE order_id = o.id LIMIT 1) AS invoice_number,
           (SELECT delivery_note_no FROM deliveries WHERE order_id = o.id LIMIT 1) AS delivery_note_no
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
    LEFT JOIN staff s ON s.id = o.assigned_to
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY o.id DESC
  `;
  const rows = queryAll<Record<string, any>>(sql, ...params);
  return rows.map((r) => ({
    ...r,
    balance: Number(r.total) - Number(r.paid),
  }));
}

export function stockOnHand() {
  return queryAll<{ product_id: number; name: string; unit: string; in_stock: number }>(
    `SELECT p.id AS product_id, p.name, p.unit, COALESCE(SUM(m.quantity), 0) AS in_stock
     FROM products p LEFT JOIN stock_movements m ON m.product_id = p.id
     GROUP BY p.id`
  );
}

export function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== 'string' || pw.length < 8) {
    return 'Password must be at least 8 characters';
  }
  return null;
}

export { DUMMY_HASH };
