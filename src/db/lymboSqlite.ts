import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  migrateCreateEmailLogs,
  type EmailLogStatus,
  type EmailLogTableRow,
  type NewEmailLogRow,
} from './migrations/001_create_email_logs.ts';
import {
  decryptEmailSecret,
  DEFAULT_SENDER_EMAIL,
  DEFAULT_SENDER_NAME,
  encryptEmailSecret,
  migrateCreateEmailSettings,
  type EmailSettingsPublic,
  type EmailSettingsRow,
} from './migrations/002_create_email_settings.ts';
import {
  lookupTransportFeeByArea,
  migrateOrderTransportAndMpesa,
} from './migrations/003_order_transport_and_mpesa.ts';
import {
  migrateCreateDailySummarySettings,
  type DailySummarySettingsRow,
} from './migrations/004_daily_summary_settings.ts';

export type { DailySummarySettingsRow, EmailLogStatus, EmailLogTableRow, EmailSettingsPublic, NewEmailLogRow };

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

export interface PushSubscriptionRecord {
  id: number;
  client_token: string;
  egg_grades_json: string;
  alert_types_json: string;
  permission_state: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface PushNotificationRecord {
  id: number;
  event_type: 'restock' | 'flash_sale';
  product_id: string;
  product_name: string;
  title: string;
  body: string;
  promo_code: string | null;
  discount_note: string | null;
  stock_trays: number | null;
  triggered_by: string | null;
  created_at: string;
}

export interface CatalogSkuPriceRecord {
  sku_id: string;
  label: string;
  unit_label: string;
  price_kes: number;
  updated_by: string | null;
  updated_at: string;
}

export interface EmailLogRecord extends EmailLogTableRow {
  order_number?: string | null;
}

export const SUPER_ADMIN_EMAIL = 'jkiiru8251@gmail.com';
export const SUPER_ADMIN_ONLY_PERMS = [
  'audit:read',
  'audit:export',
  'backup:manage',
  'settings:manage',
  'staff:edit',
] as const;
export const LEGACY_DEFAULT_ADMIN_EMAILS = ['admin@lymbo.local'];

export interface MombasaAreaRate {
  area: string;
  fee: number;
  etaHours: string;
}

export const MOMBASA_DELIVERY_AREAS: MombasaAreaRate[] = [
  { area: 'Mombasa Island', fee: 150, etaHours: '1 - 2 hrs' },
  { area: 'Tudor', fee: 250, etaHours: '1 - 2 hrs' },
  { area: 'Nyali', fee: 100, etaHours: '1 - 3 hrs' },
  { area: 'Kisauni', fee: 200, etaHours: '2 - 3 hrs' },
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
export const CUSTOMER_SESSION_MINUTES = 60 * 24;
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

export interface CustomerAccountContext {
  accountId: number;
  customerId: number;
  name: string;
  email: string;
  phone: string;
  type: 'retail' | 'institution';
  area: string;
  address: string;
  whatsappOptIn?: boolean;
  whatsappStages?: string[];
  referralCode?: string;
  referralBonusPoints?: number;
  referredByCode?: string | null;
  tokenHash?: string;
}

export interface TestimonialRecord {
  id: number;
  name: string;
  role: string;
  organization: string;
  zone: string;
  segment: 'hospitality' | 'schools' | 'retail';
  weekly_volume: string;
  rating: number;
  outcome_metric: string;
  quote: string;
  verified_since: string;
  photo_url: string | null;
  created_by: string | null;
  created_at: string;
}

export interface SeasonalOfferRecord {
  id: number;
  title: string;
  subtitle: string;
  promo_code: string | null;
  discount_note: string;
  mombasa_scope: string;
  valid_until: string | null;
  is_active: number;
  updated_by: string | null;
  updated_at: string;
}

export function sanitizeTestimonialPhotoUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 2_500_000) return null;

  // Allow safe raster data URIs (exclude SVG to prevent embedded scripts)
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  // Allow clean relative paths inside app without path traversal
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.includes('..')) {
    return trimmed;
  }

  // Allow only http(s) URLs
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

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
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id      INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    to_email      TEXT NOT NULL,
    subject       TEXT NOT NULL,
    type          TEXT NOT NULL,
    body          TEXT NOT NULL,
    metadata_json TEXT,
    sent_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE email_audit_logs (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id        INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    order_number    TEXT,
    outbox_email_id INTEGER REFERENCES email_outbox(id) ON DELETE SET NULL,
    email_type      TEXT NOT NULL DEFAULT 'order_approval_payment',
    recipient_email TEXT NOT NULL,
    subject         TEXT NOT NULL,
    status          TEXT NOT NULL CHECK (status IN ('sent', 'duplicate_blocked', 'failed')),
    paybill_number  TEXT,
    account_number  TEXT,
    amount_kes      REAL,
    actor_name      TEXT,
    actor_role      TEXT,
    reason          TEXT,
    attempted_at    TEXT NOT NULL DEFAULT (datetime('now')),
    sent_at         TEXT,
    failed_at       TEXT
);
CREATE INDEX idx_email_audit_logs_order ON email_audit_logs(order_id, id DESC);
CREATE INDEX idx_email_audit_logs_status ON email_audit_logs(status, id DESC);

CREATE TABLE email_logs (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id        INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    recipient_email TEXT NOT NULL,
    status          TEXT NOT NULL CHECK (status IN ('Success', 'Failed')),
    error_message   TEXT,
    sent_at         TEXT NOT NULL,
    email_type      TEXT NOT NULL DEFAULT 'paybill_confirmation'
);
CREATE INDEX idx_email_logs_sent_at ON email_logs(sent_at DESC, id DESC);
CREATE INDEX idx_email_logs_order ON email_logs(order_id, id DESC);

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
    email      TEXT,
    area       TEXT,
    address    TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE customer_accounts (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id   INTEGER NOT NULL UNIQUE REFERENCES customers(id) ON DELETE CASCADE,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    phone         TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    last_login_at TEXT
);

CREATE TABLE customer_sessions (
    token_hash          TEXT PRIMARY KEY,
    customer_account_id INTEGER NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
    created_at          TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at          TEXT NOT NULL
);
CREATE INDEX idx_customer_sessions_account ON customer_sessions(customer_account_id);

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
    id                     INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number           TEXT UNIQUE,
    customer_id            INTEGER NOT NULL REFERENCES customers(id),
    lpo_id                 INTEGER REFERENCES lpos(id),
    assigned_to            INTEGER REFERENCES staff(id),
    order_date             TEXT NOT NULL DEFAULT (date('now')),
    status                 TEXT NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('draft','pending','approved','confirmed','processing','delivered','cancelled')),
    source                 TEXT,
    customer_email         TEXT,
    approved_at            TEXT,
    approved_by            TEXT,
    approval_email_sent_at TEXT,
    approval_email_id      INTEGER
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

function recoverCorruptSqliteFile(dbPath: string): void {
  const broken = new DatabaseSync(dbPath, { readOnly: true });
  const tempPath = `${dbPath}.recover.${process.pid}`;
  try {
    const clean = new DatabaseSync(tempPath);
    try {
      clean.exec('PRAGMA foreign_keys = OFF;');
      const tables = broken
        .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .all() as Array<{ name: string; sql: string }>;
      for (const t of tables) {
        clean.exec(t.sql);
      }
      for (const t of tables) {
        const rows = broken.prepare(`SELECT * FROM "${t.name}"`).all() as Array<Record<string, any>>;
        if (rows.length === 0) continue;
        const cols = Object.keys(rows[0]);
        const placeholders = cols.map(() => '?').join(', ');
        const colList = cols.map((c) => `"${c}"`).join(', ');
        const insertStmt = clean.prepare(`INSERT INTO "${t.name}" (${colList}) VALUES (${placeholders})`);
        clean.exec('BEGIN');
        for (const r of rows) {
          insertStmt.run(...cols.map((c) => r[c]));
        }
        clean.exec('COMMIT');
      }
      const seqRows = broken
        .prepare('SELECT name, seq FROM sqlite_sequence')
        .all() as Array<{ name: string; seq: number }>;
      for (const s of seqRows) {
        clean
          .prepare('INSERT OR REPLACE INTO sqlite_sequence(name, seq) VALUES (?, ?)')
          .run(s.name, s.seq);
      }
      const objs = broken
        .prepare("SELECT sql FROM sqlite_master WHERE type IN ('index', 'trigger') AND sql IS NOT NULL")
        .all() as Array<{ sql: string }>;
      for (const obj of objs) {
        clean.exec(obj.sql);
      }
      clean.exec('PRAGMA foreign_keys = ON;');
      clean.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } finally {
      clean.close();
    }
  } finally {
    broken.close();
  }
  for (const suffix of ['', '-wal', '-shm']) {
    const p = `${dbPath}${suffix}`;
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  fs.renameSync(tempPath, dbPath);
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (DB_PATH !== ':memory:') {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  }
  dbInstance = new DatabaseSync(DB_PATH);
  dbInstance.exec('PRAGMA busy_timeout = 5000');
  if (DB_PATH !== ':memory:') {
    dbInstance.exec('PRAGMA journal_mode = WAL');
    dbInstance.exec('PRAGMA synchronous = FULL');
    dbInstance.exec('PRAGMA wal_autocheckpoint = 100');
    try {
      const chk = dbInstance.prepare('PRAGMA quick_check').get() as { quick_check?: string } | undefined;
      if (chk?.quick_check !== 'ok') {
        throw new Error(`quick_check returned ${chk?.quick_check || 'unknown'}`);
      }
    } catch {
      dbInstance.close();
      dbInstance = null;
      recoverCorruptSqliteFile(DB_PATH);
      dbInstance = new DatabaseSync(DB_PATH);
      dbInstance.exec('PRAGMA busy_timeout = 5000');
      dbInstance.exec('PRAGMA journal_mode = WAL');
      dbInstance.exec('PRAGMA synchronous = FULL');
      dbInstance.exec('PRAGMA wal_autocheckpoint = 100');
    }
  }
  dbInstance.exec('PRAGMA foreign_keys = ON');
  setupDatabase(dbInstance);
  return dbInstance;
}

export function closeDb(): void {
  if (!dbInstance) return;
  try {
    if (DB_PATH !== ':memory:') {
      dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    }
    dbInstance.close();
  } catch {
    // ignore close errors during shutdown
  } finally {
    dbInstance = null;
  }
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

const DUMMY_HASH =
  'scrypt$00112233445566778899aabbccddeeff$0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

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
    const configuredSeedPassword = (process.env.LYMBO_SEED_STAFF_PASSWORD || '').trim();
    const demoStaff = [
      { name: 'Operations Manager', email: 'manager@lymbo.local', role: 'manager' as const },
      { name: 'Wairimu Njeri', email: 'sales@lymbo.local', role: 'sales_officer' as const },
      { name: 'Amina Ali Hassan', email: 'dispatch@lymbo.local', role: 'dispatch_officer' as const },
      { name: 'Kennedy Omondi', email: 'accounts@lymbo.local', role: 'accounts_officer' as const },
      { name: 'Salma Swaleh', email: 'support@lymbo.local', role: 'customer_support' as const },
    ];
    for (const s of demoStaff) {
      const seedPw = configuredSeedPassword || crypto.randomBytes(24).toString('base64url');
      db.prepare(
        `INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, verified_at, approved_at, approved_by)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, 'System')`
      ).run(s.name, s.email, hashPassword(seedPw), s.role, s.role, DEPARTMENT_FOR_ROLE[s.role], stamp, stamp);
    }
    const applicantPw = configuredSeedPassword || crypto.randomBytes(24).toString('base64url');
    db.prepare(
      `INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, verified_at)
       VALUES (?, ?, ?, 'unassigned', 'sales_officer', ?, 'pending_approval', ?)`
    ).run('Brian Mwangi', 'brian.mwangi@mombasacoast.co.ke', hashPassword(applicantPw), DEPARTMENT_FOR_ROLE.sales_officer, stamp);
  }

  // Ensure customer authentication & notification preference columns/tables exist on pre-existing databases
  db.exec(`
    CREATE TABLE IF NOT EXISTS customer_accounts (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id     INTEGER NOT NULL UNIQUE REFERENCES customers(id) ON DELETE CASCADE,
      email           TEXT NOT NULL UNIQUE COLLATE NOCASE,
      phone           TEXT NOT NULL,
      password_hash   TEXT NOT NULL,
      whatsapp_opt_in INTEGER NOT NULL DEFAULT 0,
      whatsapp_stages TEXT NOT NULL DEFAULT '["Dispatched","Delivered"]',
      created_at      TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at   TEXT
    );
    CREATE TABLE IF NOT EXISTS customer_sessions (
      token_hash          TEXT PRIMARY KEY,
      customer_account_id INTEGER NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
      created_at          TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at          TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_customer_sessions_account ON customer_sessions(customer_account_id);

    CREATE TABLE IF NOT EXISTS system_flags (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS testimonials (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      client_key     TEXT UNIQUE,
      name           TEXT NOT NULL,
      role           TEXT NOT NULL,
      organization   TEXT NOT NULL,
      zone           TEXT NOT NULL,
      segment        TEXT NOT NULL DEFAULT 'hospitality' CHECK (segment IN ('hospitality','schools','retail')),
      weekly_volume  TEXT NOT NULL DEFAULT '20 trays / week',
      rating         INTEGER NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
      outcome_metric TEXT NOT NULL,
      quote          TEXT NOT NULL,
      verified_since TEXT NOT NULL DEFAULT 'Verified Client',
      photo_url      TEXT,
      created_by     TEXT,
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS smart_order_subscriptions (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT,
      phone        TEXT NOT NULL,
      opt_in       INTEGER NOT NULL DEFAULT 1,
      stages_json  TEXT NOT NULL DEFAULT '["Dispatched","Delivered"]',
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_smart_subs_phone ON smart_order_subscriptions(phone);

    CREATE TABLE IF NOT EXISTS stock_alerts (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id   TEXT NOT NULL,
      product_name TEXT NOT NULL,
      contact      TEXT NOT NULL,
      channel      TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'email')),
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(product_id, contact)
    );
    CREATE INDEX IF NOT EXISTS idx_stock_alerts_product ON stock_alerts(product_id);

    CREATE TABLE IF NOT EXISTS seasonal_offers (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      title         TEXT NOT NULL,
      subtitle      TEXT NOT NULL,
      promo_code    TEXT,
      discount_note TEXT NOT NULL,
      mombasa_scope TEXT NOT NULL DEFAULT 'All Mombasa County Zones',
      valid_until   TEXT,
      is_active     INTEGER NOT NULL DEFAULT 1,
      updated_by    TEXT,
      updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      client_token     TEXT NOT NULL UNIQUE,
      egg_grades_json  TEXT NOT NULL DEFAULT '["grade-a-retail-tray"]',
      alert_types_json TEXT NOT NULL DEFAULT '["restock","flash_sale"]',
      permission_state TEXT NOT NULL DEFAULT 'default',
      is_active        INTEGER NOT NULL DEFAULT 1,
      created_at       TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_push_subs_active ON push_subscriptions(is_active);

    CREATE TABLE IF NOT EXISTS push_notifications (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type    TEXT NOT NULL CHECK (event_type IN ('restock', 'flash_sale')),
      product_id    TEXT NOT NULL,
      product_name  TEXT NOT NULL,
      title         TEXT NOT NULL,
      body          TEXT NOT NULL,
      promo_code    TEXT,
      discount_note TEXT,
      stock_trays   INTEGER,
      triggered_by  TEXT,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_push_notifs_created ON push_notifications(id DESC);

    CREATE TABLE IF NOT EXISTS catalog_sku_prices (
      sku_id     TEXT PRIMARY KEY,
      label      TEXT NOT NULL,
      unit_label TEXT NOT NULL,
      price_kes  REAL NOT NULL CHECK (price_kes > 0),
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const seedRetailRow = db
    .prepare(
      "SELECT price FROM prices WHERE product_id = 1 AND customer_type = 'retail' ORDER BY effective_from DESC, id DESC LIMIT 1"
    )
    .get() as { price?: number } | undefined;
  const seedInstRow = db
    .prepare(
      "SELECT price FROM prices WHERE product_id = 1 AND customer_type = 'institution' ORDER BY effective_from DESC, id DESC LIMIT 1"
    )
    .get() as { price?: number } | undefined;
  const baseRetail = Number(seedRetailRow?.price || 500);
  const baseInst = Number(seedInstRow?.price || 650);

  const insertDefaultSkuPrice = db.prepare(
    `INSERT OR IGNORE INTO catalog_sku_prices (sku_id, label, unit_label, price_kes, updated_by)
     VALUES (?, ?, ?, ?, 'System Seed')`
  );
  const skuSeedRows: Array<[string, string, string, number]> = [
    ['grade-a-retail-tray', 'Grade A Farm Egg Tray (30 Eggs)', 'per tray', baseRetail],
    ['jumbo-lpo-tray', 'Extra-Large Hotel & School Tray (30s)', 'per tray', baseInst],
    ['kienyeji-free-range', 'Kienyeji Free-Range Egg Tray (30s)', 'per tray', Math.round(baseRetail * 1.4)],
    ['bulk-12-tray-crate', '12-Tray Cushioned Fleet Pack (360 Eggs)', 'per crate pack', baseRetail * 12],
    ['plastic-empty-trays-60', 'Plastic Empty 30-Egg Trays (Bundle of 60)', 'per 60-tray bundle', 6000],
    ['pulp-carrier-trays', 'Molded Pulp 30-Egg Carrier Trays (Bundle of 60)', 'per 60-tray bundle', 3000],
    ['corrugated-egg-cartons', 'Double-Wall Egg Transit Cartons (10s)', 'per 10-pack', 1850],
  ];
  for (const [skuId, label, unitLabel, priceKes] of skuSeedRows) {
    insertDefaultSkuPrice.run(skuId, label, unitLabel, priceKes);
  }

  const custCols = db.prepare('PRAGMA table_info(customer_accounts)').all() as { name: string }[];
  const custColNames = new Set(custCols.map((c) => c.name));
  if (!custColNames.has('whatsapp_opt_in')) {
    db.exec('ALTER TABLE customer_accounts ADD COLUMN whatsapp_opt_in INTEGER NOT NULL DEFAULT 0');
  }
  if (!custColNames.has('whatsapp_stages')) {
    db.exec(
      `ALTER TABLE customer_accounts ADD COLUMN whatsapp_stages TEXT NOT NULL DEFAULT '["Dispatched","Delivered"]'`
    );
  }
  if (!custColNames.has('referral_code')) {
    db.exec('ALTER TABLE customer_accounts ADD COLUMN referral_code TEXT');
  }
  if (!custColNames.has('referred_by_account_id')) {
    db.exec('ALTER TABLE customer_accounts ADD COLUMN referred_by_account_id INTEGER');
  }
  if (!custColNames.has('referred_by_code')) {
    db.exec('ALTER TABLE customer_accounts ADD COLUMN referred_by_code TEXT');
  }
  if (!custColNames.has('referral_bonus_points')) {
    db.exec('ALTER TABLE customer_accounts ADD COLUMN referral_bonus_points INTEGER NOT NULL DEFAULT 0');
  }

  // Ensure customer email column exists on pre-existing databases
  const customerCols = db.prepare('PRAGMA table_info(customers)').all() as { name: string }[];
  if (!customerCols.some((c) => c.name === 'email')) {
    db.exec('ALTER TABLE customers ADD COLUMN email TEXT');
  }

  // Ensure email_outbox has order_id and metadata_json + unique duplicate-email guard index
  const outboxCols = db.prepare('PRAGMA table_info(email_outbox)').all() as { name: string }[];
  const outboxColNames = new Set(outboxCols.map((c) => c.name));
  if (!outboxColNames.has('order_id')) {
    db.exec('ALTER TABLE email_outbox ADD COLUMN order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL');
  }
  if (!outboxColNames.has('metadata_json')) {
    db.exec('ALTER TABLE email_outbox ADD COLUMN metadata_json TEXT');
  }

  // Migrate pre-existing orders table if 'approved' status CHECK constraint or email columns are missing
  const ordersTableSql = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name = 'orders'")
    .get() as { sql?: string } | undefined;
  const existingOrderCols = new Set(
    (db.prepare('PRAGMA table_info(orders)').all() as { name: string }[]).map((c) => c.name)
  );
  if (ordersTableSql?.sql && !ordersTableSql.sql.includes("'approved'")) {
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    try {
      db.exec(`
        CREATE TABLE orders_migrated (
          id                     INTEGER PRIMARY KEY AUTOINCREMENT,
          order_number           TEXT UNIQUE,
          customer_id            INTEGER NOT NULL REFERENCES customers(id),
          lpo_id                 INTEGER REFERENCES lpos(id),
          assigned_to            INTEGER REFERENCES staff(id),
          order_date             TEXT NOT NULL DEFAULT (date('now')),
          status                 TEXT NOT NULL DEFAULT 'pending'
                                 CHECK (status IN ('draft','pending','approved','confirmed','processing','delivered','cancelled')),
          source                 TEXT,
          customer_email         TEXT,
          approved_at            TEXT,
          approved_by            TEXT,
          approval_email_sent_at TEXT,
          approval_email_id      INTEGER
        );
        INSERT INTO orders_migrated (
          id, order_number, customer_id, lpo_id, assigned_to, order_date, status, source,
          customer_email, approved_at, approved_by, approval_email_sent_at, approval_email_id
        )
        SELECT
          id, order_number, customer_id, lpo_id, assigned_to, order_date, status, source,
          ${existingOrderCols.has('customer_email') ? 'customer_email' : 'NULL'},
          ${existingOrderCols.has('approved_at') ? 'approved_at' : 'NULL'},
          ${existingOrderCols.has('approved_by') ? 'approved_by' : 'NULL'},
          ${existingOrderCols.has('approval_email_sent_at') ? 'approval_email_sent_at' : 'NULL'},
          ${existingOrderCols.has('approval_email_id') ? 'approval_email_id' : 'NULL'}
        FROM orders;
        DROP TABLE orders;
        ALTER TABLE orders_migrated RENAME TO orders;
        CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
        CREATE INDEX IF NOT EXISTS idx_orders_date ON orders(order_date);
      `);
      db.exec('COMMIT');
    } catch (migrationErr) {
      db.exec('ROLLBACK');
      throw migrationErr;
    } finally {
      db.exec('PRAGMA foreign_keys = ON');
    }
  } else {
    if (!existingOrderCols.has('customer_email')) db.exec('ALTER TABLE orders ADD COLUMN customer_email TEXT');
    if (!existingOrderCols.has('approved_at')) db.exec('ALTER TABLE orders ADD COLUMN approved_at TEXT');
    if (!existingOrderCols.has('approved_by')) db.exec('ALTER TABLE orders ADD COLUMN approved_by TEXT');
    if (!existingOrderCols.has('approval_email_sent_at')) db.exec('ALTER TABLE orders ADD COLUMN approval_email_sent_at TEXT');
    if (!existingOrderCols.has('approval_email_id')) db.exec('ALTER TABLE orders ADD COLUMN approval_email_id INTEGER');
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_outbox_order_approval_once
      ON email_outbox(order_id, type)
      WHERE order_id IS NOT NULL AND type = 'order_approval_payment';

    CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_accounts_referral_code
      ON customer_accounts(referral_code) WHERE referral_code IS NOT NULL;

    CREATE TABLE IF NOT EXISTS customer_referrals (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_account_id INTEGER NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
      referrer_code       TEXT NOT NULL,
      referred_account_id INTEGER REFERENCES customer_accounts(id) ON DELETE SET NULL,
      friend_name         TEXT NOT NULL,
      friend_contact      TEXT NOT NULL,
      friend_area         TEXT NOT NULL DEFAULT 'Mombasa',
      status              TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','joined','ordered')),
      points_awarded      INTEGER NOT NULL DEFAULT 0,
      invited_at          TEXT NOT NULL DEFAULT (datetime('now')),
      converted_at        TEXT,
      UNIQUE(referrer_account_id, friend_contact)
    );
    CREATE INDEX IF NOT EXISTS idx_customer_referrals_referrer
      ON customer_referrals(referrer_account_id, id DESC);

    CREATE TABLE IF NOT EXISTS price_drop_alerts (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      phone               TEXT NOT NULL,
      normalized_phone    TEXT NOT NULL,
      sku_id              TEXT NOT NULL DEFAULT 'all-eggs',
      min_drop_kes        REAL NOT NULL DEFAULT 20,
      is_active           INTEGER NOT NULL DEFAULT 1,
      last_notified_price REAL,
      created_at          TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(normalized_phone, sku_id)
    );
    CREATE INDEX IF NOT EXISTS idx_price_drop_alerts_sku ON price_drop_alerts(sku_id, is_active);

    CREATE TABLE IF NOT EXISTS price_drop_dispatches (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      sku_id           TEXT NOT NULL,
      sku_label        TEXT NOT NULL,
      old_price        REAL NOT NULL,
      new_price        REAL NOT NULL,
      drop_kes         REAL NOT NULL,
      drop_pct         REAL NOT NULL,
      subscriber_count INTEGER NOT NULL DEFAULT 0,
      triggered_by     TEXT,
      created_at       TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS email_audit_logs (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id        INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      order_number    TEXT,
      outbox_email_id INTEGER REFERENCES email_outbox(id) ON DELETE SET NULL,
      email_type      TEXT NOT NULL DEFAULT 'order_approval_payment',
      recipient_email TEXT NOT NULL,
      subject         TEXT NOT NULL,
      status          TEXT NOT NULL CHECK (status IN ('sent', 'duplicate_blocked', 'failed')),
      paybill_number  TEXT,
      account_number  TEXT,
      amount_kes      REAL,
      actor_name      TEXT,
      actor_role      TEXT,
      reason          TEXT,
      attempted_at    TEXT NOT NULL DEFAULT (datetime('now')),
      sent_at         TEXT,
      failed_at       TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_email_audit_logs_order ON email_audit_logs(order_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_email_audit_logs_status ON email_audit_logs(status, id DESC);
  `);

  migrateCreateEmailLogs(db);
  migrateCreateEmailSettings(db);
  migrateOrderTransportAndMpesa(db);
  migrateCreateDailySummarySettings(db, SUPER_ADMIN_EMAIL);

  const testimonialsSeeded = db
    .prepare("SELECT value FROM system_flags WHERE key = 'testimonials_seeded'")
    .get() as { value: string } | undefined;
  if (!testimonialsSeeded) {
    const hasExistingTestimonials = db.prepare('SELECT 1 AS x FROM testimonials LIMIT 1').get();
    if (!hasExistingTestimonials) {
      const insertTestimonial = db.prepare(`
        INSERT OR IGNORE INTO testimonials
          (client_key, name, role, organization, zone, segment, weekly_volume, rating, outcome_metric, quote, verified_since, photo_url, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const seedTestimonials = [
        [
          'tm-nyali-coastal-pearl',
          'Fatma Hassan',
          'Procurement Lead',
          'Coastal Pearl Hotel',
          'Nyali',
          'hospitality',
          '45 trays / week',
          5,
          'Breakage cut from 6% to <0.5%',
          'Before switching, morning buffet prep suffered from uneven shell grading and late crossings over Nyali Bridge. Lymbo now arrives before 7:30 AM every Monday and Thursday with signed LPO delivery notes and near-zero cracked eggs.',
          'Client since 2024',
          null,
          'System',
        ],
        [
          'tm-tudor-academy',
          'David Ochieng',
          'Catering Bursar',
          'Tudor High Boarding Kitchen',
          'Tudor',
          'schools',
          '120 trays / week',
          5,
          '4 hrs saved weekly on audit paperwork',
          'Feeding 680 boarding students demands predictable tray counts and clean tax invoices for school audits. Pre-counted crates reach Tudor on schedule with instant M-Pesa Paybill reconciliation.',
          'Client since 2023',
          null,
          'System',
        ],
        [
          'tm-island-bakery',
          'Amina Said',
          'Head Baker & Owner',
          'Old Town Swahili Bakery',
          'Mombasa Island',
          'retail',
          '25 trays / week',
          5,
          '100% same-day cold-room dispatch',
          'In coastal humidity, firm yolks make all the difference for sponge cakes and mahamri glazes. Same-day cold-room delivery straight to Mombasa Island keeps every batch uniform in size and weight.',
          'Client since 2024',
          null,
          'System',
        ],
        [
          'tm-changamwe-marine',
          'Capt. Samuel Mwangi',
          'Galley Supply Coordinator',
          'Kilindini Marine Catering',
          'Changamwe',
          'hospitality',
          '80 trays / week',
          5,
          'Zero missed berth windows in 14 months',
          'Vessel victualling runs on strict port gate deadlines where delays stall crew provisioning. Lymbo shares tracking IDs ahead of arrival and delivers double-cushioned crates cleanly to Changamwe.',
          'Client since 2024',
          null,
          'System',
        ],
        [
          'tm-bamburi-bistro',
          'Zainab Omar',
          'Founder',
          'Bamburi Fresh Bistro & Residence',
          'Bamburi',
          'retail',
          '18 trays / week',
          5,
          'Flat KES 250 Bamburi zone delivery',
          'Juggling multiple small farms used to leave us short during busy weekend brunches in Bamburi. Reordering directly from our account history takes seconds and every tray passes candling inspection.',
          'Client since 2025',
          null,
          'System',
        ],
        [
          'tm-mtwapa-academy',
          'Peter Kimani',
          'School Administrator',
          'Mtwapa Bridge Academy',
          'Mtwapa',
          'schools',
          '75 trays / week',
          5,
          '99.4% intact trays across creek transit',
          'Consistent deliveries across Mtwapa Creek without rough-road breakage used to be our biggest kitchen bottleneck. Lymbo cushions every stack cleanly within the promised delivery window.',
          'Client since 2025',
          null,
          'System',
        ],
      ];
      for (const row of seedTestimonials) {
        insertTestimonial.run(...row);
      }
    }
    db.prepare("INSERT OR IGNORE INTO system_flags (key, value) VALUES ('testimonials_seeded', '1')").run();
  }

  const offersSeeded = db
    .prepare("SELECT value FROM system_flags WHERE key = 'seasonal_offers_seeded'")
    .get() as { value: string } | undefined;
  if (!offersSeeded) {
    const hasExistingOffers = db.prepare('SELECT 1 AS x FROM seasonal_offers LIMIT 1').get();
    if (!hasExistingOffers) {
      db.prepare(
        `INSERT INTO seasonal_offers (title, subtitle, promo_code, discount_note, mombasa_scope, valid_until, is_active, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, 1, 'System')`
      ).run(
        'Mombasa Monthly Crate & Holiday Offer',
        'Save KES 30 per tray on orders of 10+ Grade A farm egg trays plus waived delivery in Nyali and Mombasa Island.',
        'MOMBASA30',
        'KES 30 OFF / tray (10+ trays)',
        'Nyali, Mombasa Island, Tudor & Bamburi',
        'This Month'
      );
    }
    db.prepare("INSERT OR IGNORE INTO system_flags (key, value) VALUES ('seasonal_offers_seeded', '1')").run();
  }

  const hasCustomerAccounts = db.prepare('SELECT 1 AS x FROM customer_accounts LIMIT 1').get();
  if (!hasCustomerAccounts && LOAD_DEMO) {
    const fatma = db
      .prepare("SELECT id, phone FROM customers WHERE phone = '+254722883311' OR LOWER(name) LIKE '%fatma hassan%' LIMIT 1")
      .get() as { id: number; phone: string } | undefined;
    if (fatma) {
      const demoCustomerPass =
        process.env.LYMBO_DEMO_CUSTOMER_PASSWORD?.trim() || crypto.randomBytes(24).toString('base64url');
      db.prepare(
        `INSERT OR IGNORE INTO customer_accounts (customer_id, email, phone, password_hash, referral_code, referral_bonus_points)
         VALUES (?, ?, ?, ?, 'LYMBO-FATMA26', 150)`
      ).run(fatma.id, 'fatma@coastal.ke', fatma.phone || '+254722883311', hashPassword(demoCustomerPass));
    }
  }

  // Backfill unique referral_code for any existing customer account without one
  const accountsNeedingCodes = db
    .prepare(
      `SELECT ca.id, COALESCE(c.name, 'CLIENT') AS name
       FROM customer_accounts ca
       LEFT JOIN customers c ON c.id = ca.customer_id
       WHERE ca.referral_code IS NULL OR ca.referral_code = ''`
    )
    .all() as { id: number; name: string }[];
  for (const acc of accountsNeedingCodes) {
    const code = generateUniqueCustomerReferralCode(db, acc.name, acc.id);
    db.prepare('UPDATE customer_accounts SET referral_code = ? WHERE id = ?').run(code, acc.id);
  }

  const referralsSeeded = db
    .prepare("SELECT value FROM system_flags WHERE key = 'referrals_seeded'")
    .get() as { value: string } | undefined;
  if (!referralsSeeded && LOAD_DEMO) {
    const fatmaAcc = db
      .prepare("SELECT id, referral_code FROM customer_accounts WHERE LOWER(email) = 'fatma@coastal.ke' LIMIT 1")
      .get() as { id: number; referral_code: string } | undefined;
    if (fatmaAcc && fatmaAcc.referral_code) {
      const hasRefs = db
        .prepare('SELECT 1 AS x FROM customer_referrals WHERE referrer_account_id = ? LIMIT 1')
        .get(fatmaAcc.id);
      if (!hasRefs) {
        db.prepare(
          `INSERT OR IGNORE INTO customer_referrals
             (referrer_account_id, referrer_code, friend_name, friend_contact, friend_area, status, points_awarded, invited_at, converted_at)
           VALUES (?, ?, ?, ?, ?, 'ordered', 150, datetime('now', '-5 days'), datetime('now', '-3 days'))`
        ).run(fatmaAcc.id, fatmaAcc.referral_code, 'Amina Bakari', '+254723441122', 'Nyali');
        db.prepare(
          'UPDATE customer_accounts SET referral_bonus_points = MAX(referral_bonus_points, 150) WHERE id = ?'
        ).run(fatmaAcc.id);
      }
    }
    db.prepare("INSERT OR IGNORE INTO system_flags (key, value) VALUES ('referrals_seeded', '1')").run();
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

CREATE TRIGGER IF NOT EXISTS trg_role_perms_lock_super_admin_update
BEFORE UPDATE ON role_permissions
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

CREATE TRIGGER IF NOT EXISTS trg_perm_overrides_lock_super_admin_update
BEFORE UPDATE ON permission_overrides
WHEN NEW.permission IN ('audit:read','audit:export','backup:manage','settings:manage','staff:edit')
  AND COALESCE((SELECT LOWER(email) FROM staff WHERE id = NEW.staff_id), '') != '${SUPER_ADMIN_EMAIL}'
BEGIN
  SELECT RAISE(ABORT, 'Super-admin system rights cannot be delegated to non-super-admin accounts');
END;
`;

export function migrateSuperAdmin(
  dbArg?: DatabaseSync,
  _options?: { enforceLockedCredentials?: boolean }
): {
  superAdminEmail: string;
  removedLegacyEmails: string[];
  demotedNonSuperAdmins: number;
  revokedDelegatedPrivileges: number;
  auditInitialized: boolean;
  triggersLocked: boolean;
  action: 'created' | 'updated' | 'verified';
} {
  const db = dbArg || getDb();
  const superEmail = SUPER_ADMIN_EMAIL;
  const envAdminPassword = (process.env.LYMBO_ADMIN_PASSWORD || '').trim();
  const superName = process.env.LYMBO_ADMIN_NAME || 'Lymbo Super Administrator';
  const stamp = nowStr();

  // Drop triggers temporarily during migration normalization so default/legacy settings transition cleanly
  for (const trg of [
    'trg_staff_lock_super_admin_insert',
    'trg_staff_lock_super_admin_update',
    'trg_staff_lock_super_admin_delete',
    'trg_role_perms_lock_super_admin',
    'trg_role_perms_lock_super_admin_update',
    'trg_perm_overrides_lock_super_admin',
    'trg_perm_overrides_lock_super_admin_update',
  ]) {
    db.exec(`DROP TRIGGER IF EXISTS ${trg}`);
  }

  // Ensure baseline role_permissions are seeded across all standard roles
  const permStmt = db.prepare('INSERT OR IGNORE INTO role_permissions (role, permission) VALUES (?, ?)');
  for (const [role, perms] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    for (const perm of perms) {
      permStmt.run(role, perm);
    }
  }

  let existingSuper = db
    .prepare('SELECT id, email, role, status, password_hash FROM staff WHERE LOWER(email) = LOWER(?)')
    .get(superEmail) as
    | { id: number; email: string; role: string; status: string; password_hash: string }
    | undefined;

  let action: 'created' | 'updated' | 'verified' = 'verified';

  if (!existingSuper) {
    if (!envAdminPassword) {
      throw new Error(
        'Missing required environment variable LYMBO_ADMIN_PASSWORD when creating the initial super-admin account.'
      );
    }
    const initialHash = hashPassword(envAdminPassword);
    const res = db
      .prepare(
        `INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, verified_at, approved_at, approved_by)
         VALUES (?, ?, ?, 'admin', 'admin', ?, 'active', ?, ?, 'System (Super-Admin Migration)')`
      )
      .run(superName, superEmail, initialHash, DEPARTMENT_FOR_ROLE.admin, stamp, stamp);
    existingSuper = {
      id: Number(res.lastInsertRowid),
      email: superEmail,
      role: 'admin',
      status: 'active',
      password_hash: initialHash,
    };
    action = 'created';
  } else {
    const hasValidHash = Boolean(existingSuper.password_hash && existingSuper.password_hash.startsWith('scrypt$'));
    const needsPasswordRotation = envAdminPassword
      ? !verifyPassword(envAdminPassword, existingSuper.password_hash)
      : !hasValidHash;
    const needsRoleFix = existingSuper.role !== 'admin' || existingSuper.status !== 'active';

    if (needsRoleFix || needsPasswordRotation) {
      if (needsPasswordRotation && !envAdminPassword) {
        throw new Error(
          'Missing required environment variable LYMBO_ADMIN_PASSWORD to initialize or repair super-admin credentials.'
        );
      }
      const nextHash = needsPasswordRotation
        ? hashPassword(envAdminPassword)
        : existingSuper.password_hash;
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
             verification_code = NULL,
             verification_expires_at = NULL,
             rejection_reason = NULL,
             failed_logins = 0,
             locked_until = NULL
         WHERE id = ?`
      ).run(superName, superEmail, nextHash, DEPARTMENT_FOR_ROLE.admin, stamp, stamp, existingSuper.id);
      action = 'updated';
    }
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
  const revokedRolePermsRes = db
    .prepare(
      `DELETE FROM role_permissions
       WHERE role != 'admin' AND permission IN ('audit:read', 'audit:export', 'backup:manage', 'settings:manage', 'staff:edit')`
    )
    .run();
  const revokedOverridesRes = db
    .prepare(
      `DELETE FROM permission_overrides
       WHERE staff_id != ? AND permission IN ('audit:read', 'audit:export', 'backup:manage', 'settings:manage', 'staff:edit')`
    )
    .run(existingSuper.id);
  const revokedDelegatedPrivileges = Number(revokedRolePermsRes.changes) + Number(revokedOverridesRes.changes);

  // Install database-level SQLite lock triggers
  db.exec(SUPER_ADMIN_LOCK_TRIGGERS_SQL);

  // Allow official company email (lymboventures0@gmail.com) in staff DB if runtime credential env is present
  ensureCompanyEmailStaffAccount(db, stamp);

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
  if (
    action !== 'verified' ||
    removedLegacyEmails.length > 0 ||
    Number(demoteRes.changes) > 0 ||
    revokedDelegatedPrivileges > 0
  ) {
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
        revokedDelegatedPrivileges,
        reservedSuperAdminRights: true,
      })
    );
  }

  return {
    superAdminEmail: superEmail,
    removedLegacyEmails,
    demotedNonSuperAdmins: Number(demoteRes.changes),
    revokedDelegatedPrivileges,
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
    return ['orders', 'analytics', 'daily-summary', 'dispatch', 'accounts', 'support', 'staff', 'email-audit', 'audit', 'backups', 'outbox'];
  }
  const tabs: string[] = [];
  if (perms.includes('orders:read')) tabs.push('orders');
  if (perms.includes('orders:read') || perms.includes('accounts:read') || perms.includes('dispatch:read')) {
    tabs.push('analytics', 'daily-summary');
  }
  if (perms.includes('dispatch:read')) tabs.push('dispatch');
  if (perms.includes('accounts:read')) tabs.push('accounts');
  if (perms.includes('support:read')) tabs.push('support');
  if (perms.includes('staff:read')) tabs.push('staff');
  if (perms.includes('orders:read')) tabs.push('email-audit');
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
    canViewReports: perms.includes('accounts:read') || perms.includes('orders:read') || perms.includes('dispatch:read'),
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

export function sendOutboxEmail(
  toEmail: string,
  subject: string,
  type: string,
  body: string,
  options?: { orderId?: number | null; metadata?: Record<string, unknown> | null }
): number {
  const res = execRun(
    'INSERT INTO email_outbox (order_id, to_email, subject, type, body, metadata_json) VALUES (?, ?, ?, ?, ?, ?)',
    options?.orderId ?? null,
    toEmail,
    subject,
    type,
    body,
    options?.metadata ? JSON.stringify(options.metadata) : null
  );
  return res.lastInsertRowid;
}

export function recordEmailAuditLog(entry: {
  orderId?: number | null;
  orderNumber?: string | null;
  outboxEmailId?: number | null;
  emailType?: string;
  recipientEmail: string;
  subject: string;
  status: 'sent' | 'duplicate_blocked' | 'failed';
  paybillNumber?: string | null;
  accountNumber?: string | null;
  amountKes?: number | null;
  actorName?: string | null;
  actorRole?: string | null;
  reason?: string | null;
  attemptedAt?: string | null;
  sentAt?: string | null;
  failedAt?: string | null;
}): number {
  const stamp = entry.attemptedAt || new Date().toISOString().replace('T', ' ').slice(0, 19);
  const res = execRun(
    `INSERT INTO email_audit_logs (
      order_id, order_number, outbox_email_id, email_type, recipient_email, subject, status,
      paybill_number, account_number, amount_kes, actor_name, actor_role, reason,
      attempted_at, sent_at, failed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    entry.orderId ?? null,
    entry.orderNumber ?? null,
    entry.outboxEmailId ?? null,
    entry.emailType || 'order_approval_payment',
    entry.recipientEmail,
    entry.subject,
    entry.status,
    entry.paybillNumber ?? null,
    entry.accountNumber ?? null,
    entry.amountKes ?? null,
    entry.actorName ?? null,
    entry.actorRole ?? null,
    entry.reason ?? null,
    stamp,
    entry.sentAt ?? null,
    entry.failedAt ?? null
  );
  return res.lastInsertRowid;
}

export function recordEmailLog(entry: {
  orderId?: number | null;
  recipientEmail: string;
  status: EmailLogStatus;
  errorMessage?: string | null;
  sentAt?: string;
  emailType?: string;
}): number {
  const row: NewEmailLogRow = {
    order_id: entry.orderId ?? null,
    recipient_email: entry.recipientEmail,
    status: entry.status,
    error_message:
      entry.status === 'Failed' ? (entry.errorMessage ?? 'Unknown email dispatch error') : null,
    sent_at: entry.sentAt || new Date().toISOString(),
    email_type: entry.emailType || 'paybill_confirmation',
  };
  const res = execRun(
    `INSERT INTO email_logs (order_id, recipient_email, status, error_message, sent_at, email_type)
     VALUES (?, ?, ?, ?, ?, ?)`,
    row.order_id ?? null,
    row.recipient_email,
    row.status,
    row.error_message ?? null,
    row.sent_at!,
    row.email_type!
  );
  return res.lastInsertRowid;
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

export function resolveOrderTransportFee(
  explicitTransportFee: number | null | undefined,
  area: string | null | undefined
): number {
  if (explicitTransportFee !== null && explicitTransportFee !== undefined && Number.isFinite(Number(explicitTransportFee))) {
    return Math.max(0, Number(explicitTransportFee));
  }
  const areaMeta = MOMBASA_DELIVERY_AREAS.find(
    (a) => a.area.toLowerCase() === String(area || '').trim().toLowerCase()
  );
  return areaMeta ? areaMeta.fee : lookupTransportFeeByArea(area);
}

export function normalizeMpesaTransactionCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z0-9]{8,16}$/.test(cleaned)) return null;
  return cleaned;
}

export interface DispatchClearanceResult {
  found: boolean;
  allowed: boolean;
  orderId: number;
  orderNumber: string;
  orderStatus: string;
  eggsSubtotal: number;
  transportFee: number;
  totalBill: number;
  paidAmount: number;
  balance: number;
  mpesaTransactionCode: string | null;
  mpesaCodeSharedVia: string | null;
  mpesaCodeSubmittedAt: string | null;
  paymentVerifiedAt: string | null;
  paymentVerifiedBy: string | null;
  reason: string | null;
}

export function checkOrderDispatchClearance(orderId: number): DispatchClearanceResult {
  const row = queryOne<{
    id: number;
    order_number: string;
    status: string;
    approved_at: string | null;
    transport_fee: number | null;
    mpesa_transaction_code: string | null;
    mpesa_code_shared_via: string | null;
    mpesa_code_submitted_at: string | null;
    payment_verified_at: string | null;
    payment_verified_by: string | null;
    customer_area: string | null;
    eggs_subtotal: number;
    paid_amount: number;
    payment_mpesa_code: string | null;
  }>(
    `SELECT o.id, o.order_number, o.status, o.approved_at, o.transport_fee,
            o.mpesa_transaction_code, o.mpesa_code_shared_via, o.mpesa_code_submitted_at,
            o.payment_verified_at, o.payment_verified_by,
            c.area AS customer_area,
            COALESCE((SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = o.id), 0) AS eggs_subtotal,
            COALESCE((SELECT SUM(amount) FROM payments WHERE order_id = o.id), 0) AS paid_amount,
            (SELECT mpesa_code FROM payments WHERE order_id = o.id AND mpesa_code IS NOT NULL AND TRIM(mpesa_code) != '' ORDER BY id DESC LIMIT 1) AS payment_mpesa_code
     FROM orders o
     JOIN customers c ON c.id = o.customer_id
     WHERE o.id = ?`,
    orderId
  );

  if (!row) {
    return {
      found: false,
      allowed: false,
      orderId,
      orderNumber: '',
      orderStatus: '',
      eggsSubtotal: 0,
      transportFee: 0,
      totalBill: 0,
      paidAmount: 0,
      balance: 0,
      mpesaTransactionCode: null,
      mpesaCodeSharedVia: null,
      mpesaCodeSubmittedAt: null,
      paymentVerifiedAt: null,
      paymentVerifiedBy: null,
      reason: 'Order not found',
    };
  }

  const eggsSubtotal = Number(row.eggs_subtotal || 0);
  const transportFee = resolveOrderTransportFee(row.transport_fee, row.customer_area);
  const totalBill = eggsSubtotal + transportFee;
  const paidAmount = Number(row.paid_amount || 0);
  const balance = Math.max(0, totalBill - paidAmount);
  const resolvedCode =
    (row.mpesa_transaction_code && row.mpesa_transaction_code.trim()) ||
    (row.payment_mpesa_code && row.payment_mpesa_code.trim()) ||
    null;

  const statusLower = String(row.status || '').toLowerCase();
  const isApproved =
    Boolean(row.approved_at) ||
    ['approved', 'confirmed', 'processing', 'delivered'].includes(statusLower);

  const hasTransactionProof = Boolean(resolvedCode) || Boolean(row.payment_verified_at);

  let reason: string | null = null;
  if (statusLower === 'cancelled') {
    reason = `Order ${row.order_number} is cancelled and cannot be dispatched.`;
  } else if (!isApproved) {
    reason = `Dispatch blocked for ${row.order_number}: Admin must approve the order first before payment & dispatch.`;
  } else if (!hasTransactionProof) {
    reason = `Dispatch blocked for ${row.order_number}: Client must share their M-Pesa transaction code (in the portal or via WhatsApp) before any admin or dispatch officer can dispatch this order.`;
  }

  return {
    found: true,
    allowed: isApproved && statusLower !== 'cancelled' && hasTransactionProof,
    orderId: row.id,
    orderNumber: row.order_number,
    orderStatus: row.status,
    eggsSubtotal,
    transportFee,
    totalBill,
    paidAmount,
    balance,
    mpesaTransactionCode: resolvedCode,
    mpesaCodeSharedVia: row.mpesa_code_shared_via ?? (row.payment_mpesa_code ? 'staff' : null),
    mpesaCodeSubmittedAt: row.mpesa_code_submitted_at ?? null,
    paymentVerifiedAt: row.payment_verified_at ?? null,
    paymentVerifiedBy: row.payment_verified_by ?? null,
    reason,
  };
}

export function orderDetail(orderId: number) {
  const o = queryOne<Record<string, any>>(
    `SELECT o.*, c.name AS customer, c.phone AS customer_phone, c.area AS customer_area, c.address AS customer_address,
            c.type AS customer_type,
            COALESCE(NULLIF(o.customer_email, ''), NULLIF(c.email, ''), (SELECT ca.email FROM customer_accounts ca WHERE ca.customer_id = c.id LIMIT 1)) AS resolved_customer_email,
            s.full_name AS sales_rep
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
  const eggsSubtotal = items.reduce((acc, i) => acc + Number(i.quantity) * Number(i.unit_price), 0);
  const transportFee = resolveOrderTransportFee(o.transport_fee, o.customer_area);
  const total = eggsSubtotal + transportFee;
  const payments = queryAll<Record<string, any>>('SELECT * FROM payments WHERE order_id = ?', orderId);
  const paid = payments.reduce((acc, p) => acc + Number(p.amount), 0);
  const clearance = checkOrderDispatchClearance(orderId);
  o.items = items;
  o.eggs_subtotal = eggsSubtotal;
  o.transport_fee = transportFee;
  o.delivery_fee = transportFee;
  o.total = total;
  o.trays = items.reduce((acc, i) => acc + Number(i.quantity), 0);
  o.payments = payments;
  o.paid = paid;
  o.balance = total - paid;
  o.mpesa_transaction_code = clearance.mpesaTransactionCode;
  o.mpesa_code_shared_via = clearance.mpesaCodeSharedVia;
  o.dispatch_cleared = clearance.allowed;
  o.dispatch_block_reason = clearance.reason;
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
           o.customer_email, o.approved_at, o.approved_by, o.approval_email_sent_at, o.approval_email_id,
           o.transport_fee, o.mpesa_transaction_code, o.mpesa_code_shared_via, o.mpesa_code_submitted_at,
           o.payment_verified_at, o.payment_verified_by,
           c.name AS customer, c.phone AS customer_phone, c.area AS customer_area, c.address AS customer_address, c.type AS customer_type,
           COALESCE(NULLIF(o.customer_email, ''), NULLIF(c.email, ''), (SELECT ca.email FROM customer_accounts ca WHERE ca.customer_id = c.id LIMIT 1)) AS resolved_customer_email,
           s.full_name AS sales_rep,
           COALESCE((SELECT SUM(quantity) FROM order_items WHERE order_id = o.id), 0) AS trays,
           COALESCE((SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = o.id), 0) AS eggs_subtotal,
           COALESCE((SELECT SUM(amount) FROM payments WHERE order_id = o.id), 0) AS paid,
           (SELECT mpesa_code FROM payments WHERE order_id = o.id AND mpesa_code IS NOT NULL AND TRIM(mpesa_code) != '' ORDER BY id DESC LIMIT 1) AS payment_mpesa_code,
           (SELECT invoice_number FROM invoices WHERE order_id = o.id LIMIT 1) AS invoice_number,
           (SELECT delivery_note_no FROM deliveries WHERE order_id = o.id LIMIT 1) AS delivery_note_no
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
    LEFT JOIN staff s ON s.id = o.assigned_to
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY o.id DESC
  `;
  const rows = queryAll<Record<string, any>>(sql, ...params);
  return rows.map((r) => {
    const eggsSubtotal = Number(r.eggs_subtotal || 0);
    const transportFee = resolveOrderTransportFee(r.transport_fee, r.customer_area);
    const total = eggsSubtotal + transportFee;
    const resolvedMpesa =
      (r.mpesa_transaction_code && String(r.mpesa_transaction_code).trim()) ||
      (r.payment_mpesa_code && String(r.payment_mpesa_code).trim()) ||
      null;
    const statusLower = String(r.status || '').toLowerCase();
    const isApproved =
      Boolean(r.approved_at) ||
      ['approved', 'confirmed', 'processing', 'delivered'].includes(statusLower);
    const dispatchCleared =
      isApproved &&
      statusLower !== 'cancelled' &&
      (Boolean(resolvedMpesa) || Boolean(r.payment_verified_at));

    return {
      ...r,
      eggs_subtotal: eggsSubtotal,
      transport_fee: transportFee,
      delivery_fee: transportFee,
      total,
      balance: total - Number(r.paid || 0),
      mpesa_transaction_code: resolvedMpesa,
      dispatch_cleared: dispatchCleared,
    };
  });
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

export function generateUniqueCustomerReferralCode(
  db: DatabaseSync,
  fullName: string,
  accountHint = 0
): string {
  const letters = String(fullName || 'MOMBASA')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 5) || 'LYMBO';
  for (let attempt = 0; attempt < 25; attempt++) {
    const suffix =
      attempt === 0 && accountHint > 0
        ? String(accountHint * 13 + 13).slice(-2).padStart(2, '0')
        : crypto.randomBytes(2).toString('hex').toUpperCase().slice(0, 3);
    const candidate = `LYMBO-${letters}${suffix}`;
    const clash = db
      .prepare('SELECT 1 AS x FROM customer_accounts WHERE UPPER(referral_code) = ? LIMIT 1')
      .get(candidate);
    if (!clash) return candidate;
  }
  return `LYMBO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function authenticateCustomerRequest(
  customerTokenHeader: string | undefined,
  cookieToken: string | undefined
): CustomerAccountContext | null {
  let rawToken: string | null = null;
  if (customerTokenHeader && customerTokenHeader.trim()) {
    const trimmed = customerTokenHeader.trim();
    rawToken = trimmed.slice(0, 7).toLowerCase() === 'bearer ' ? trimmed.slice(7).trim() : trimmed;
  } else if (cookieToken && cookieToken.trim()) {
    rawToken = cookieToken.trim();
  }
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  const row = queryOne<{
    account_id: number;
    customer_id: number;
    name: string;
    email: string;
    phone: string;
    type: string;
    area: string | null;
    address: string | null;
    whatsapp_opt_in: number;
    whatsapp_stages: string | null;
    referral_code: string | null;
    referral_bonus_points: number;
    referred_by_code: string | null;
    expires_at: string;
  }>(
    `SELECT ca.id AS account_id, ca.customer_id, c.name, ca.email,
            COALESCE(NULLIF(c.phone, ''), ca.phone) AS phone,
            c.type, c.area, c.address,
            COALESCE(ca.whatsapp_opt_in, 0) AS whatsapp_opt_in,
            ca.whatsapp_stages,
            ca.referral_code,
            COALESCE(ca.referral_bonus_points, 0) AS referral_bonus_points,
            ca.referred_by_code,
            cs.expires_at
     FROM customer_sessions cs
     JOIN customer_accounts ca ON ca.id = cs.customer_account_id
     JOIN customers c ON c.id = ca.customer_id
     WHERE cs.token_hash = ?`,
    tokenHash
  );
  if (!row) return null;

  if (row.expires_at <= nowStr()) {
    execRun('DELETE FROM customer_sessions WHERE token_hash = ?', tokenHash);
    return null;
  }

  execRun(
    'UPDATE customer_sessions SET expires_at = ? WHERE token_hash = ?',
    nowStr(CUSTOMER_SESSION_MINUTES),
    tokenHash
  );

  let referralCode = row.referral_code || '';
  if (!referralCode) {
    referralCode = generateUniqueCustomerReferralCode(getDb(), row.name, row.account_id);
    execRun('UPDATE customer_accounts SET referral_code = ? WHERE id = ?', referralCode, row.account_id);
  }

  let parsedStages = ['Dispatched', 'Delivered'];
  try {
    if (row.whatsapp_stages) {
      const candidate = JSON.parse(row.whatsapp_stages);
      if (Array.isArray(candidate) && candidate.length > 0) {
        parsedStages = candidate.map(String);
      }
    }
  } catch {
    // keep default
  }

  return {
    accountId: row.account_id,
    customerId: row.customer_id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    type: row.type === 'institution' ? 'institution' : 'retail',
    area: row.area || 'Nyali',
    address: row.address || '',
    whatsappOptIn: Boolean(row.whatsapp_opt_in),
    whatsappStages: parsedStages,
    referralCode,
    referralBonusPoints: Number(row.referral_bonus_points || 0),
    referredByCode: row.referred_by_code ?? null,
    tokenHash,
  };
}

export function customerOrdersList(customerId: number, phone?: string, statusFilter?: string) {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  const tail = digits.length >= 9 ? digits.slice(-9) : '';

  const whereParts: string[] = [];
  const params: any[] = [];

  if (tail) {
    whereParts.push(
      "(o.customer_id = ? OR REPLACE(REPLACE(COALESCE(c.phone,''), '+', ''), ' ', '') LIKE ?)"
    );
    params.push(customerId, `%${tail}%`);
  } else {
    whereParts.push('o.customer_id = ?');
    params.push(customerId);
  }

  if (statusFilter && statusFilter !== 'all') {
    if (statusFilter === 'active') {
      whereParts.push("o.status IN ('draft','pending','approved','confirmed','processing')");
    } else {
      whereParts.push('o.status = ?');
      params.push(statusFilter);
    }
  }

  const sql = `
    SELECT o.id, o.order_number, o.order_date, o.status, o.source, o.customer_id, o.approved_at,
           o.transport_fee, o.mpesa_transaction_code, o.mpesa_code_shared_via, o.mpesa_code_submitted_at,
           o.payment_verified_at, o.payment_verified_by,
           c.name AS customer_name, c.phone AS customer_phone, c.area, c.address, c.type AS customer_type,
           COALESCE((SELECT SUM(quantity) FROM order_items WHERE order_id = o.id), 0) AS trays,
           COALESCE((SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = o.id), 0) AS eggs_subtotal,
           COALESCE((SELECT SUM(amount) FROM payments WHERE order_id = o.id), 0) AS paid,
           (SELECT method FROM payments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS payment_method,
           (SELECT mpesa_code FROM payments WHERE order_id = o.id AND mpesa_code IS NOT NULL AND TRIM(mpesa_code) != '' ORDER BY id DESC LIMIT 1) AS payment_mpesa_code,
           (SELECT tracking_number FROM shipments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS tracking_number,
           (SELECT status FROM shipments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS shipment_status,
           (SELECT eta FROM shipments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS shipment_eta,
           (SELECT delivery_note_no FROM deliveries WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS delivery_note_no,
           (SELECT delivery_date FROM deliveries WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS delivery_date,
           (SELECT invoice_number FROM invoices WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS invoice_number,
           (SELECT status FROM invoices WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS invoice_status
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
    WHERE ${whereParts.join(' AND ')}
    ORDER BY o.id DESC
    LIMIT 100
  `;

  const orders = queryAll<Record<string, any>>(sql, ...params);
  const itemStmt = getDb().prepare(
    `SELECT oi.id, oi.product_id, p.name AS product_name, p.unit, oi.quantity, oi.unit_price
     FROM order_items oi
     JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = ?
     ORDER BY oi.id ASC`
  );

  return orders.map((r) => {
    const items = (itemStmt.all(r.id) as Record<string, any>[]).map((it) => ({
      id: Number(it.id),
      product_id: Number(it.product_id),
      product_name: String(it.product_name || 'Eggs (tray of 30)'),
      unit: String(it.unit || 'tray'),
      quantity: Number(it.quantity),
      unit_price: Number(it.unit_price),
      line_total: Number(it.quantity) * Number(it.unit_price),
    }));
    const areaMeta = MOMBASA_DELIVERY_AREAS.find(
      (a) => a.area.toLowerCase() === String(r.area || '').toLowerCase()
    );
    const eggsSubtotal = Number(r.eggs_subtotal || 0);
    const transportFee = resolveOrderTransportFee(r.transport_fee, r.area);
    const totalBill = eggsSubtotal + transportFee;
    const statusLower = String(r.status || '').toLowerCase();
    const paymentUnlocked =
      Boolean(r.approved_at) ||
      ['approved', 'confirmed', 'processing', 'delivered'].includes(statusLower);
    const resolvedMpesa =
      (r.mpesa_transaction_code && String(r.mpesa_transaction_code).trim()) ||
      (r.payment_mpesa_code && String(r.payment_mpesa_code).trim()) ||
      null;
    const dispatchCleared =
      paymentUnlocked &&
      statusLower !== 'cancelled' &&
      (Boolean(resolvedMpesa) || Boolean(r.payment_verified_at));

    return {
      ...r,
      eggs_subtotal: eggsSubtotal,
      transport_fee: transportFee,
      delivery_fee: areaMeta?.fee ?? transportFee,
      total: totalBill,
      balance: totalBill - Number(r.paid || 0),
      mpesa_transaction_code: resolvedMpesa,
      dispatch_cleared: dispatchCleared,
      paybill_number: paymentUnlocked ? '625625' : null,
      account_number: paymentUnlocked ? '20159160' : null,
      payment_instructions_unlocked: paymentUnlocked,
      items,
    };
  });
}

export function ensureCompanyEmailStaffAccount(dbArg?: DatabaseSync, stampArg?: string): void {
  const db = dbArg || getDb();
  const stamp = stampArg || nowStr();
  const companyEmail = (process.env.LYMBO_COMPANY_STAFF_EMAIL || DEFAULT_SENDER_EMAIL).trim().toLowerCase();
  const companyPassword = (process.env.LYMBO_COMPANY_STAFF_PASSWORD || process.env.SMTP_PASS || '').trim();
  if (!companyEmail || companyEmail === SUPER_ADMIN_EMAIL.toLowerCase()) return;

  const existing = db
    .prepare('SELECT id, email, role, status, password_hash FROM staff WHERE LOWER(email) = LOWER(?)')
    .get(companyEmail) as
    | { id: number; email: string; role: string; status: string; password_hash: string }
    | undefined;

  if (!existing) {
    if (!companyPassword) return;
    db.prepare(
      `INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, verified_at, approved_at, approved_by)
       VALUES (?, ?, ?, 'manager', 'manager', ?, 'active', ?, ?, 'System (Company Email Account)')`
    ).run(
      'Lymbo Ventures Operations',
      companyEmail,
      hashPassword(companyPassword),
      DEPARTMENT_FOR_ROLE.manager,
      stamp,
      stamp
    );
    return;
  }

  if (companyPassword && (!verifyPassword(companyPassword, existing.password_hash) || existing.status !== 'active')) {
    const nextRole = existing.role === 'unassigned' || existing.role === 'admin' ? 'manager' : existing.role;
    db.prepare(
      `UPDATE staff
       SET password_hash = ?,
           role = ?,
           department = COALESCE(NULLIF(department, ''), ?),
           status = 'active',
           verified_at = COALESCE(verified_at, ?),
           approved_at = COALESCE(approved_at, ?),
           approved_by = COALESCE(approved_by, 'System (Company Email Account)'),
           failed_logins = 0,
           locked_until = NULL
       WHERE id = ?`
    ).run(
      hashPassword(companyPassword),
      nextRole,
      DEPARTMENT_FOR_ROLE[nextRole] || DEPARTMENT_FOR_ROLE.manager,
      stamp,
      stamp,
      existing.id
    );
  }
}

export function getEmailSettingsPublic(dbArg?: DatabaseSync): EmailSettingsPublic {
  const db = dbArg || getDb();
  const row = db.prepare('SELECT * FROM email_settings WHERE id = 1').get() as unknown as EmailSettingsRow | undefined;
  const envPass = (process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS || '').replace(/\s+/g, '').trim();
  if (!row) {
    return {
      senderEmail: DEFAULT_SENDER_EMAIL,
      senderName: DEFAULT_SENDER_NAME,
      smtpHost: process.env.SMTP_HOST?.trim() || 'smtp.gmail.com',
      smtpPort: Number(process.env.SMTP_PORT || 465) || 465,
      smtpSecure: process.env.SMTP_SECURE !== 'false',
      smtpUser: process.env.SMTP_USER?.trim() || DEFAULT_SENDER_EMAIL,
      hasPassword: Boolean(envPass),
      authVerified: false,
      lastVerifiedAt: null,
      lastVerifyError: null,
      updatedBy: null,
      updatedAt: new Date().toISOString(),
    };
  }
  const dbPass = decryptEmailSecret(db, row.smtp_pass_enc).replace(/\s+/g, '').trim();
  return {
    senderEmail: row.sender_email || DEFAULT_SENDER_EMAIL,
    senderName: row.sender_name || DEFAULT_SENDER_NAME,
    smtpHost: row.smtp_host || 'smtp.gmail.com',
    smtpPort: Number(row.smtp_port || 465),
    smtpSecure: Boolean(row.smtp_secure),
    smtpUser: row.smtp_user || DEFAULT_SENDER_EMAIL,
    hasPassword: Boolean(dbPass || envPass),
    authVerified: Boolean(row.auth_verified),
    lastVerifiedAt: row.last_verified_at ?? null,
    lastVerifyError: row.last_verify_error ?? null,
    updatedBy: row.updated_by ?? null,
    updatedAt: row.updated_at,
  };
}

export function getEffectiveSmtpRuntimeConfig(dbArg?: DatabaseSync): {
  senderEmail: string;
  senderName: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  authVerified: boolean;
  lastVerifiedAt: string | null;
  lastVerifyError: string | null;
} {
  const db = dbArg || getDb();
  const row = db.prepare('SELECT * FROM email_settings WHERE id = 1').get() as unknown as EmailSettingsRow | undefined;

  const senderEmail = row?.sender_email?.trim() || DEFAULT_SENDER_EMAIL;
  const senderName = row?.sender_name?.trim() || DEFAULT_SENDER_NAME;
  const smtpHost = process.env.SMTP_HOST?.trim() || row?.smtp_host?.trim() || 'smtp.gmail.com';
  const smtpPort = Number(process.env.SMTP_PORT || row?.smtp_port || (smtpHost === 'smtp.gmail.com' ? 465 : 587)) || 465;
  const smtpSecure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === 'true'
      : row
      ? Boolean(row.smtp_secure)
      : smtpPort === 465;
  const smtpUser = process.env.SMTP_USER?.trim() || row?.smtp_user?.trim() || senderEmail;

  const envAppPass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim();
  const envSmtpPass = (process.env.SMTP_PASS || '').replace(/\s+/g, '').trim();
  const dbPass = decryptEmailSecret(db, row?.smtp_pass_enc).replace(/\s+/g, '').trim();
  const smtpPass = envAppPass || dbPass || envSmtpPass;

  return {
    senderEmail,
    senderName,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    authVerified: Boolean(row?.auth_verified),
    lastVerifiedAt: row?.last_verified_at ?? null,
    lastVerifyError: row?.last_verify_error ?? null,
  };
}

export function saveEmailSettingsConfig(params: {
  smtpUser?: string;
  smtpPass?: string;
  senderName?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  updatedBy: string;
}): EmailSettingsPublic {
  const db = getDb();
  const current = db.prepare('SELECT * FROM email_settings WHERE id = 1').get() as unknown as EmailSettingsRow | undefined;
  const cleanPass = params.smtpPass !== undefined ? params.smtpPass.replace(/\s+/g, '').trim() : '';
  const encryptedPass = cleanPass ? encryptEmailSecret(db, cleanPass) : current?.smtp_pass_enc ?? null;
  const smtpUser = (params.smtpUser || current?.smtp_user || DEFAULT_SENDER_EMAIL).trim();
  const senderName = (params.senderName || current?.sender_name || DEFAULT_SENDER_NAME).trim();
  const smtpHost = (params.smtpHost || current?.smtp_host || 'smtp.gmail.com').trim();
  const smtpPort = Number(params.smtpPort || current?.smtp_port || 465) || 465;
  const smtpSecure = params.smtpSecure !== undefined ? (params.smtpSecure ? 1 : 0) : (current?.smtp_secure ?? 1);
  const stamp = new Date().toISOString();

  db.prepare(
    `INSERT INTO email_settings (
       id, sender_email, sender_name, smtp_host, smtp_port, smtp_secure,
       smtp_user, smtp_pass_enc, auth_verified, last_verified_at, last_verify_error, updated_by, updated_at
     ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       sender_name = excluded.sender_name,
       smtp_host = excluded.smtp_host,
       smtp_port = excluded.smtp_port,
       smtp_secure = excluded.smtp_secure,
       smtp_user = excluded.smtp_user,
       smtp_pass_enc = excluded.smtp_pass_enc,
       auth_verified = 0,
       last_verify_error = NULL,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`
  ).run(
    DEFAULT_SENDER_EMAIL,
    senderName,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    encryptedPass,
    params.updatedBy,
    stamp
  );

  return getEmailSettingsPublic(db);
}

export function recordEmailVerifyStatus(ok: boolean, errorMessage: string | null): void {
  const db = getDb();
  const stamp = new Date().toISOString();
  db.prepare(
    `UPDATE email_settings
     SET auth_verified = ?,
         last_verified_at = ?,
         last_verify_error = ?,
         updated_at = ?
     WHERE id = 1`
  ).run(ok ? 1 : 0, stamp, ok ? null : errorMessage, stamp);
}

export interface DailySummarySettingsPublic {
  enabled: boolean;
  sendHourEat: number;
  sendMinuteEat: number;
  recipientEmails: string[];
  lowStockThreshold: number;
  includePdfAttachment: boolean;
  lastSentDate: string | null;
  lastSentAt: string | null;
  lastStatus: 'Success' | 'Failed' | null;
  lastError: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

function formatDailySummarySettings(row?: DailySummarySettingsRow): DailySummarySettingsPublic {
  const recipientsRaw = row?.recipient_emails || `${SUPER_ADMIN_EMAIL},lymboventures0@gmail.com`;
  const recipientEmails = recipientsRaw
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
  return {
    enabled: Number(row?.enabled ?? 1) === 1,
    sendHourEat: Number.isFinite(Number(row?.send_hour_eat)) ? Number(row?.send_hour_eat) : 18,
    sendMinuteEat: Number.isFinite(Number(row?.send_minute_eat)) ? Number(row?.send_minute_eat) : 0,
    recipientEmails: recipientEmails.length ? Array.from(new Set(recipientEmails)) : [SUPER_ADMIN_EMAIL],
    lowStockThreshold: Math.max(1, Number(row?.low_stock_threshold ?? 50)),
    includePdfAttachment: Number(row?.include_pdf_attachment ?? 1) === 1,
    lastSentDate: row?.last_sent_date ?? null,
    lastSentAt: row?.last_sent_at ?? null,
    lastStatus: row?.last_status ?? null,
    lastError: row?.last_error ?? null,
    updatedBy: row?.updated_by ?? null,
    updatedAt: row?.updated_at ?? new Date().toISOString(),
  };
}

export function getDailySummarySettings(): DailySummarySettingsPublic {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM daily_summary_settings WHERE id = 1')
    .get() as unknown as DailySummarySettingsRow | undefined;
  return formatDailySummarySettings(row);
}

export function updateDailySummarySettings(params: {
  enabled?: boolean;
  sendHourEat?: number;
  sendMinuteEat?: number;
  recipientEmails?: string[];
  lowStockThreshold?: number;
  includePdfAttachment?: boolean;
  updatedBy: string;
}): DailySummarySettingsPublic {
  const db = getDb();
  const current = getDailySummarySettings();
  const enabled = params.enabled !== undefined ? (params.enabled ? 1 : 0) : current.enabled ? 1 : 0;
  const sendHourEat =
    params.sendHourEat !== undefined
      ? Math.min(23, Math.max(0, Math.trunc(Number(params.sendHourEat))))
      : current.sendHourEat;
  const sendMinuteEat =
    params.sendMinuteEat !== undefined
      ? Math.min(59, Math.max(0, Math.trunc(Number(params.sendMinuteEat))))
      : current.sendMinuteEat;
  const lowStockThreshold =
    params.lowStockThreshold !== undefined
      ? Math.min(10000, Math.max(1, Math.trunc(Number(params.lowStockThreshold))))
      : current.lowStockThreshold;
  const includePdfAttachment =
    params.includePdfAttachment !== undefined
      ? params.includePdfAttachment
        ? 1
        : 0
      : current.includePdfAttachment
      ? 1
      : 0;
  const nextRecipients =
    Array.isArray(params.recipientEmails) && params.recipientEmails.length > 0
      ? Array.from(new Set(params.recipientEmails.map((e) => e.trim().toLowerCase()).filter(Boolean)))
      : current.recipientEmails;
  const stamp = new Date().toISOString();

  db.prepare(
    `UPDATE daily_summary_settings
     SET enabled = ?,
         send_hour_eat = ?,
         send_minute_eat = ?,
         recipient_emails = ?,
         low_stock_threshold = ?,
         include_pdf_attachment = ?,
         updated_by = ?,
         updated_at = ?
     WHERE id = 1`
  ).run(
    enabled,
    sendHourEat,
    sendMinuteEat,
    nextRecipients.join(','),
    lowStockThreshold,
    includePdfAttachment,
    params.updatedBy,
    stamp
  );

  return getDailySummarySettings();
}

export function recordDailySummaryRun(params: {
  dateEat: string;
  ok: boolean;
  errorMessage?: string | null;
}): DailySummarySettingsPublic {
  const db = getDb();
  const stamp = new Date().toISOString();
  db.prepare(
    `UPDATE daily_summary_settings
     SET last_sent_date = ?,
         last_sent_at = ?,
         last_status = ?,
         last_error = ?,
         updated_at = ?
     WHERE id = 1`
  ).run(
    params.dateEat,
    stamp,
    params.ok ? 'Success' : 'Failed',
    params.ok ? null : params.errorMessage || 'Email dispatch failed',
    stamp
  );
  return getDailySummarySettings();
}

export { DUMMY_HASH };
