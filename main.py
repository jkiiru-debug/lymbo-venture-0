"""Lymbo Ventures: master API (ASGI app named `app`).

Run:  uvicorn main:app
Needs only Python's standard library (plus uvicorn to serve it).

It combines the egg-business database (customers, orders, LPOs, deliveries,
payments, stock) with the enterprise-portal features (staff accounts, roles and
permissions, audit trail, shipments, invoices, support tickets, backups).

Environment variables (all optional):
  LYMBO_DB              SQLite file to keep data between restarts (default ":memory:" = wiped on restart)
  LYMBO_DEMO            "1" (default) loads sample business data into a NEW empty database; "0" = clean start
  LYMBO_ADMIN_EMAIL     super-admin login (default jkiiru8251@gmail.com)
  LYMBO_ADMIN_PASSWORD  first admin password. If not set, a random one is generated and
                        printed ONCE in the server log the first time the database is created
  LYMBO_API_KEY         optional machine key for server-to-server calls (acts as admin);
                        send it in the header  x-api-key
  LYMBO_BACKUP_DIR      folder for backup snapshots (default "backups")
"""
import contextvars
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from collections import namedtuple
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs

API_KEY = os.environ.get("LYMBO_API_KEY")
DB_PATH = os.environ.get("LYMBO_DB", ":memory:")
LOAD_DEMO = os.environ.get("LYMBO_DEMO", "1") == "1"
BACKUP_DIR = os.environ.get("LYMBO_BACKUP_DIR", "backups")
SESSION_MINUTES = 30      # a session ends after this long without activity
MAX_FAILED_LOGINS = 5     # then the account is locked for LOCK_MINUTES
LOCK_MINUTES = 15
MAX_BODY_BYTES = 1_000_000

# =====================================================================
# 1. DATABASE
# =====================================================================
SCHEMA = """
-- Lymbo Ventures: master database design (SQLite syntax)
-- Part A: business data (products, prices, customers, LPOs, orders, deliveries,
--         payments, stock, expenses)
-- Part B: enterprise portal data (staff, roles and permissions, sessions, audit
--         trail, shipments, invoices, support tickets, backups)

PRAGMA foreign_keys = ON;

-- =====================================================================
-- PART B (first, because other tables point to staff)
-- =====================================================================

-- STAFF: accounts for people who use the portal (passwords are stored hashed, never plain)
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

-- Which actions each role may do (admin always may do everything)
CREATE TABLE role_permissions (
    role       TEXT NOT NULL,
    permission TEXT NOT NULL,
    PRIMARY KEY (role, permission)
);

-- Per-person exceptions, e.g. let one sales officer delete orders
CREATE TABLE permission_overrides (
    staff_id   INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    permission TEXT NOT NULL,
    allowed    INTEGER NOT NULL,
    PRIMARY KEY (staff_id, permission)
);

-- Login sessions (only a hash of the token is stored)
CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    staff_id   INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
);

-- AUDIT TRAIL: who did what, when, from where. Rows are only ever added.
CREATE TABLE audit_logs (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    logged_at  TEXT NOT NULL DEFAULT (datetime('now')),
    actor_id   INTEGER,                 -- no foreign key, so history survives staff removal
    actor_name TEXT,
    actor_role TEXT,
    action     TEXT NOT NULL,           -- ORDER_MODIFIED, AUTH_LOGIN_SUCCESS, ...
    target_id  TEXT,
    target_name TEXT,
    resource   TEXT,
    ip_address TEXT,
    user_agent TEXT,
    details    TEXT                     -- JSON text
);

-- Simulated emails (verification codes, approvals) until a real mail service is connected
CREATE TABLE email_outbox (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    to_email TEXT NOT NULL,
    subject  TEXT NOT NULL,
    type     TEXT NOT NULL,
    body     TEXT NOT NULL,
    sent_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- BACKUPS: metadata for snapshot files
CREATE TABLE backups (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    filename      TEXT NOT NULL UNIQUE,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    created_by    TEXT,
    size_bytes    INTEGER NOT NULL,
    checksum      TEXT NOT NULL,        -- SHA-256 of the file
    record_counts TEXT                  -- JSON text
);

-- =====================================================================
-- PART A: business data
-- =====================================================================

CREATE TABLE products (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    name   TEXT NOT NULL,
    unit   TEXT NOT NULL DEFAULT 'tray',
    active INTEGER NOT NULL DEFAULT 1
);

-- Price history: dynamic prices are added as new rows, never overwritten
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
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT UNIQUE,                         -- SO-2026-001
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    lpo_id      INTEGER REFERENCES lpos(id),
    assigned_to INTEGER REFERENCES staff(id),         -- the sales rep
    order_date  TEXT NOT NULL DEFAULT (date('now')),
    status      TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('draft','pending','confirmed','processing','delivered','cancelled')),
    source      TEXT
);

CREATE TABLE order_items (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id   INTEGER NOT NULL REFERENCES orders(id),
    product_id INTEGER NOT NULL REFERENCES products(id),
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    unit_price REAL NOT NULL
);

-- SHIPMENTS: dispatch tracking (where a load is, which vehicle, expected arrival)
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

-- DELIVERIES: the signed, numbered delivery notes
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

-- INVOICES: raised against an order; status follows the payments received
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

-- SUPPORT TICKETS: customer complaints and queries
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
"""

SEED = """
-- SAMPLE DATA (demo mode only)
INSERT INTO products (name) VALUES ('Eggs (tray of 30)');
INSERT INTO prices (product_id, customer_type, price, effective_from)
    VALUES (1, 'retail', 500, '2026-10-01'), (1, 'institution', 650, '2026-10-01');

INSERT INTO customers (name, type, area) VALUES
    ('Shimo La Tewa School', 'institution', 'Shimo La Tewa'),
    ('Sample household',     'retail',      'Nyali');

INSERT INTO lpos (customer_id, lpo_number, product_id, agreed_price) VALUES (1, '2094', 1, 650);
INSERT INTO lpo_allocations (lpo_id, period, quantity) VALUES (1, '2026-10', 256), (1, '2026-11', 40);

INSERT INTO suppliers (name) VALUES ('Sample egg farm');
INSERT INTO stock_movements (product_id, movement, quantity, unit_cost, supplier_id, moved_on)
    VALUES (1, 'purchase', 300, 420, 1, '2026-10-10');

INSERT INTO orders (order_number, customer_id, lpo_id, order_date, status, source)
    VALUES ('SO-2026-001', 1, 1, '2026-10-17', 'delivered', 'phone');
INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (1, 1, 256, 650);
INSERT INTO shipments (tracking_number, order_id, destination, vehicle_reg, status, created_at)
    VALUES ('LV-TRK-0001', 1, 'Shimo La Tewa School', 'KTWD 903U', 'Delivered', '2026-10-17 07:00:00');
INSERT INTO deliveries (delivery_note_no, order_id, shipment_id, delivery_date, vehicle_reg,
                        quantity_delivered, received_by, broken_trays)
    VALUES ('079', 1, 1, '2026-10-17', 'KTWD 903U', 256, 'Store keeper', 0);
INSERT INTO stock_movements (product_id, movement, quantity, moved_on, note)
    VALUES (1, 'sale', -256, '2026-10-17', 'Delivery note 079');
INSERT INTO payments (order_id, amount, method, paid_at) VALUES (1, 100000, 'mpesa', '2026-10-30 10:00:00');
INSERT INTO invoices (invoice_number, customer_id, order_id, total, status, issue_date, due_date, items_summary)
    VALUES ('INV-2026-0001', 1, 1, 166400, 'Pending', '2026-10-17', '2026-11-16', '256 x Eggs (tray of 30)');
"""

VALID_ROLES = ["admin", "manager", "sales_officer", "dispatch_officer",
               "accounts_officer", "customer_support"]

DEPARTMENT_FOR_ROLE = {
    "admin": "Executive Operations",
    "manager": "Operations Management",
    "sales_officer": "Commercial Sales",
    "dispatch_officer": "Logistics & Fleet",
    "accounts_officer": "Finance & Accounting",
    "customer_support": "Client Services",
}

DEFAULT_ROLE_PERMISSIONS = {
    "admin": [
        "orders:read", "orders:create", "orders:edit", "orders:delete",
        "dispatch:read", "dispatch:create", "dispatch:edit", "dispatch:delete",
        "accounts:read", "accounts:create", "accounts:edit", "accounts:delete", "accounts:approve",
        "support:read", "support:create", "support:edit", "support:resolve",
        "staff:read", "staff:edit", "staff:approve",
        "audit:read", "audit:export", "settings:manage", "backup:manage", "ai:use",
    ],
    "manager": [
        "orders:read", "orders:create", "orders:edit",
        "dispatch:read", "dispatch:create", "dispatch:edit",
        "accounts:read", "accounts:create", "accounts:edit",
        "support:read", "support:create", "support:edit",
        "staff:read", "staff:approve", "audit:read", "audit:export", "ai:use",
    ],
    "sales_officer": ["orders:read", "orders:create", "orders:edit", "ai:use"],
    "dispatch_officer": ["dispatch:read", "dispatch:create", "dispatch:edit"],
    "accounts_officer": ["accounts:read", "accounts:create", "accounts:edit", "accounts:approve", "ai:use"],
    "customer_support": ["support:read", "support:create", "support:edit", "support:resolve", "ai:use"],
    "unassigned": [],
}
ALL_PERMISSIONS = sorted(set(DEFAULT_ROLE_PERMISSIONS["admin"]))

db = sqlite3.connect(DB_PATH, check_same_thread=False)
db.row_factory = sqlite3.Row
db.execute("PRAGMA foreign_keys = ON")


def rows(sql, params=()):
    return [dict(r) for r in db.execute(sql, params).fetchall()]


def one(sql, params=()):
    r = db.execute(sql, params).fetchone()
    return dict(r) if r else None


def now_str(minutes=0, days=0):
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes, days=days)).strftime("%Y-%m-%d %H:%M:%S")


# ---------- passwords (scrypt, salted) ----------
def hash_password(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2 ** 14, r=8, p=1, dklen=32)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password, stored):
    try:
        _, salt, digest = stored.split("$")
        calc = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2 ** 14, r=8, p=1, dklen=32)
        return hmac.compare_digest(calc.hex(), digest)
    except Exception:
        return False


DUMMY_HASH = hash_password("not-a-real-password")  # keeps login timing similar for unknown emails


def setup_database():
    exists = one("SELECT 1 AS x FROM sqlite_master WHERE name = 'products'")
    if exists and not one("SELECT 1 AS x FROM sqlite_master WHERE name = 'staff'"):
        raise RuntimeError("This database file uses the old layout. Use a new LYMBO_DB file name.")
    fresh = not exists
    if fresh:
        db.executescript(SCHEMA)
        if LOAD_DEMO:
            db.executescript(SEED)
        db.commit()
    if not one("SELECT 1 AS x FROM role_permissions LIMIT 1"):
        for role, perms in DEFAULT_ROLE_PERMISSIONS.items():
            for perm in perms:
                db.execute("INSERT INTO role_permissions (role, permission) VALUES (?, ?)", (role, perm))
    if not one("SELECT 1 AS x FROM staff LIMIT 1"):
        email = os.environ.get("LYMBO_ADMIN_EMAIL", "jkiiru8251@gmail.com").strip().lower()
        password = os.environ.get("LYMBO_ADMIN_PASSWORD")
        generated = not password
        if generated:
            password = secrets.token_urlsafe(9)
        stamp = now_str()
        db.execute(
            "INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, "
            "status, verified_at, approved_at, approved_by) "
            "VALUES (?, ?, ?, 'admin', 'admin', ?, 'active', ?, ?, 'System')",
            (os.environ.get("LYMBO_ADMIN_NAME", "Administrator"), email, hash_password(password),
             DEPARTMENT_FOR_ROLE["admin"], stamp, stamp),
        )
        if generated:
            print(f"\n*** First admin created: {email}  password: {password}  (change it after logging in) ***\n")
    db.commit()


setup_database()

# =====================================================================
# 2. REQUEST CONTEXT, PERMISSIONS, AUDIT TRAIL
# =====================================================================
CURRENT = contextvars.ContextVar("current", default={"id": None, "name": "System", "role": "system"})


def has_perm(user, perm):
    if user.get("role") == "admin":
        return True
    if user.get("id") is not None:
        override = one("SELECT allowed FROM permission_overrides WHERE staff_id = ? AND permission = ?",
                       (user["id"], perm))
        if override is not None:
            return bool(override["allowed"])
    return one("SELECT 1 AS x FROM role_permissions WHERE role = ? AND permission = ?",
               (user.get("role"), perm)) is not None


def effective_permissions(user):
    return [p for p in ALL_PERMISSIONS if has_perm(user, p)]


def audit(action, target_id=None, target_name=None, resource=None, details=None, actor=None):
    a = {**CURRENT.get(), **(actor or {})}
    db.execute(
        "INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, target_id, target_name, "
        "resource, ip_address, user_agent, details) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (a.get("id"), a.get("name"), a.get("role"), action,
         None if target_id is None else str(target_id), target_name, resource,
         a.get("ip"), a.get("ua"), json.dumps(details) if details else None),
    )


def authenticate(headers):
    key = headers.get("x-api-key")
    if API_KEY and key and hmac.compare_digest(key, API_KEY):
        return {"id": None, "name": "API key", "role": "admin"}
    auth = headers.get("authorization", "")
    if auth[:7].lower() != "bearer ":
        return None
    token_hash = hashlib.sha256(auth[7:].strip().encode()).hexdigest()
    row = one(
        "SELECT st.id, st.full_name, st.role, st.status, s.expires_at FROM sessions s "
        "JOIN staff st ON st.id = s.staff_id WHERE s.token_hash = ?", (token_hash,))
    if not row:
        return None
    if row["expires_at"] <= now_str():
        audit("SESSION_TIMEOUT_LOGOUT", row["id"], row["full_name"], "auth",
              actor={"id": row["id"], "name": row["full_name"], "role": row["role"]})
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
        db.commit()
        return None
    if row["status"] != "active":
        return None
    db.execute("UPDATE sessions SET expires_at = ? WHERE token_hash = ?", (now_str(SESSION_MINUTES), token_hash))
    db.commit()
    return {"id": row["id"], "name": row["full_name"], "role": row["role"], "token_hash": token_hash}


# =====================================================================
# 3. SIMPLE TABLES (generic list / get / create / update / delete)
# =====================================================================
# route name: (table, allowed columns, required columns)
RESOURCES = {
    "products":        ("products", ["name", "unit", "active"], ["name"]),
    "prices":          ("prices", ["product_id", "customer_type", "price", "effective_from"],
                        ["product_id", "price"]),
    "customers":       ("customers", ["name", "type", "phone", "area", "address"], ["name"]),
    "suppliers":       ("suppliers", ["name", "phone"], ["name"]),
    "expenses":        ("expenses", ["category", "amount", "spent_on", "note"], ["category", "amount"]),
    "lpos":            ("lpos", ["customer_id", "lpo_number", "product_id", "agreed_price", "note"],
                        ["customer_id", "lpo_number", "product_id", "agreed_price"]),
    "lpo_allocations": ("lpo_allocations", ["lpo_id", "period", "quantity"], ["lpo_id", "period", "quantity"]),
    "shipments":       ("shipments", ["tracking_number", "order_id", "destination", "carrier", "status",
                                      "vehicle_reg", "driver", "eta"], ["destination"]),
    "invoices":        ("invoices", ["customer_id", "order_id", "total", "status", "issue_date", "due_date",
                                     "items_summary"], ["order_id"]),
    "tickets":         ("support_tickets", ["customer_id", "customer_name", "subject", "priority", "status",
                                            "assigned_to", "ai_suggested_resolution"], ["subject"]),
}
# which permission family guards each route name (suffix comes from the HTTP method)
PERM_FAMILY = {
    "products": "orders", "prices": "orders", "customers": "orders", "lpos": "orders",
    "lpo_allocations": "orders", "suppliers": "dispatch", "shipments": "dispatch",
    "expenses": "accounts", "invoices": "accounts", "tickets": "support",
}
AUDIT_NAME = {"shipments": "SHIPMENT_UPDATED", "invoices": "INVOICE_MODIFIED", "tickets": "TICKET_MODIFIED"}
METHOD_SUFFIX = {"GET": "read", "POST": "create", "PUT": "edit", "DELETE": "delete"}


def res_list(res, q):
    table, cols, _ = RESOURCES[res]
    where, params = [], []
    for key, val in q.items():  # filters such as ?area=Nyali (whitelisted columns only)
        if key in cols or key == "id":
            where.append(f"{key} = ?")
            params.append(val)
    sql = f"SELECT * FROM {table}"
    if where:
        sql += " WHERE " + " AND ".join(where)
    return 200, rows(sql + " ORDER BY id", params)


def res_get(res, rid):
    row = one(f"SELECT * FROM {RESOURCES[res][0]} WHERE id = ?", (rid,))
    return (200, row) if row else (404, {"error": "Not found"})


def res_create(res, data):
    table, cols, required = RESOURCES[res]
    missing = [c for c in required if data.get(c) in (None, "")]
    if missing:
        return 400, {"error": "Missing: " + ", ".join(missing)}
    fields = [c for c in cols if c in data]
    marks = ", ".join("?" for _ in fields)
    cur = db.execute(f"INSERT INTO {table} ({', '.join(fields)}) VALUES ({marks})",
                     [data[c] for c in fields])
    db.commit()
    return 201, one(f"SELECT * FROM {table} WHERE id = ?", (cur.lastrowid,))


def res_update(res, rid, data):
    table, cols, _ = RESOURCES[res]
    if not one(f"SELECT id FROM {table} WHERE id = ?", (rid,)):
        return 404, {"error": "Not found"}
    fields = [c for c in cols if c in data]
    if not fields:
        return 400, {"error": "Nothing to update"}
    sets = ", ".join(f"{c} = ?" for c in fields)
    db.execute(f"UPDATE {table} SET {sets} WHERE id = ?", [data[c] for c in fields] + [rid])
    db.commit()
    return 200, one(f"SELECT * FROM {table} WHERE id = ?", (rid,))


def res_delete(res, rid):
    cur = db.execute(f"DELETE FROM {RESOURCES[res][0]} WHERE id = ?", (rid,))
    db.commit()
    return (204, None) if cur.rowcount else (404, {"error": "Not found"})


def next_number(table, column, prefix, width):
    r = one(f"SELECT MAX(CAST(SUBSTR({column}, ?) AS INTEGER)) AS m FROM {table} WHERE {column} LIKE ?",
            (len(prefix) + 1, prefix + "%"))
    return f"{prefix}{(r['m'] or 0) + 1:0{width}d}"


def this_year():
    return datetime.now(timezone.utc).year


# ---------- shipments, invoices, tickets (need numbering / extra rules) ----------
def shipment_create(data):
    data = dict(data)
    data["tracking_number"] = data.get("tracking_number") or next_number("shipments", "tracking_number", "LV-TRK-", 4)
    return res_create("shipments", data)


def sync_invoices():
    """Mark invoices Paid once payments cover them, and Pending ones past their due date Overdue."""
    db.execute(
        "UPDATE invoices SET status = 'Paid' WHERE order_id IS NOT NULL AND total > 0 AND "
        "COALESCE((SELECT SUM(amount) FROM payments WHERE payments.order_id = invoices.order_id), 0) >= total")
    db.execute("UPDATE invoices SET status = 'Overdue' WHERE status = 'Pending' AND due_date < date('now')")
    db.commit()


def invoice_create(data):
    order = one("SELECT * FROM orders WHERE id = ?", (data.get("order_id"),))
    if not order:
        return 400, {"error": "A valid order_id is required"}
    items = rows("SELECT oi.quantity, oi.unit_price, p.name FROM order_items oi "
                 "JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?", (order["id"],))
    total = data.get("total")
    if total is None:
        total = sum(i["quantity"] * i["unit_price"] for i in items)
    if not isinstance(total, (int, float)) or total <= 0:
        return 400, {"error": "Invoice total must be above zero (the order has no items?)"}
    summary = data.get("items_summary") or ", ".join(f"{i['quantity']} x {i['name']}" for i in items)
    cur = db.execute(
        "INSERT INTO invoices (invoice_number, customer_id, order_id, total, issue_date, due_date, items_summary) "
        "VALUES (?, ?, ?, ?, COALESCE(?, date('now')), COALESCE(?, date('now', '+14 days')), ?)",
        (next_number("invoices", "invoice_number", f"INV-{this_year()}-", 4), order["customer_id"], order["id"],
         total, data.get("issue_date"), data.get("due_date"), summary))
    db.commit()
    sync_invoices()
    return 201, one("SELECT * FROM invoices WHERE id = ?", (cur.lastrowid,))


def ticket_create_numbered(data):
    data = dict(data)
    if not data.get("subject"):
        return 400, {"error": "Missing: subject"}
    if data.get("customer_id") and not data.get("customer_name"):
        cust = one("SELECT name FROM customers WHERE id = ?", (data["customer_id"],))
        data["customer_name"] = cust["name"] if cust else None
    cols = ["customer_id", "customer_name", "subject", "priority", "status", "assigned_to",
            "ai_suggested_resolution"]
    fields = ["ticket_number"] + [c for c in cols if c in data]
    values = [next_number("support_tickets", "ticket_number", "SUP-", 4)] + [data[c] for c in cols if c in data]
    cur = db.execute(
        f"INSERT INTO support_tickets ({', '.join(fields)}) VALUES ({', '.join('?' for _ in fields)})", values)
    db.commit()
    return 201, one("SELECT * FROM support_tickets WHERE id = ?", (cur.lastrowid,))


def ticket_update(rid, data):
    if data.get("status") == "Resolved" and not has_perm(CURRENT.get(), "support:resolve"):
        return 403, {"error": "Forbidden: you may not resolve tickets"}
    status, payload = res_update("tickets", rid, data)
    if status == 200:
        resolved_at = now_str() if payload["status"] == "Resolved" else None
        db.execute("UPDATE support_tickets SET resolved_at = ? WHERE id = ?", (resolved_at, rid))
        db.commit()
        payload["resolved_at"] = resolved_at
    return status, payload


# =====================================================================
# 4. ORDERS
# =====================================================================
def current_price(product_id, customer_type):
    r = one("SELECT price FROM prices WHERE product_id = ? AND customer_type = ? "
            "ORDER BY effective_from DESC, id DESC LIMIT 1", (product_id, customer_type))
    return r["price"] if r else None


def order_detail(order_id):
    o = one("SELECT o.*, c.name AS customer, s.full_name AS sales_rep FROM orders o "
            "JOIN customers c ON c.id = o.customer_id LEFT JOIN staff s ON s.id = o.assigned_to "
            "WHERE o.id = ?", (order_id,))
    if not o:
        return None
    o["items"] = rows("SELECT oi.*, p.name AS product FROM order_items oi "
                      "JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?", (order_id,))
    o["total"] = sum(i["quantity"] * i["unit_price"] for i in o["items"])
    o["payments"] = rows("SELECT * FROM payments WHERE order_id = ?", (order_id,))
    o["paid"] = sum(p["amount"] for p in o["payments"])
    o["balance"] = o["total"] - o["paid"]
    o["deliveries"] = rows("SELECT * FROM deliveries WHERE order_id = ?", (order_id,))
    o["shipments"] = rows("SELECT * FROM shipments WHERE order_id = ?", (order_id,))
    o["invoices"] = rows("SELECT * FROM invoices WHERE order_id = ?", (order_id,))
    return o


def order_get(order_id):
    o = order_detail(order_id)
    return (200, o) if o else (404, {"error": "Order not found"})


def orders_list(q):
    where, params = [], []
    for key in ("customer_id", "status", "lpo_id", "source", "assigned_to"):
        if key in q:
            where.append(f"o.{key} = ?")
            params.append(q[key])
    sql = ("SELECT o.id, o.order_number, o.order_date, o.status, o.source, o.customer_id, "
           "c.name AS customer, s.full_name AS sales_rep, "
           "COALESCE((SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = o.id), 0) AS total, "
           "COALESCE((SELECT SUM(amount) FROM payments WHERE order_id = o.id), 0) AS paid "
           "FROM orders o JOIN customers c ON c.id = o.customer_id LEFT JOIN staff s ON s.id = o.assigned_to")
    if where:
        sql += " WHERE " + " AND ".join(where)
    out = rows(sql + " ORDER BY o.id DESC", params)
    for o in out:
        o["balance"] = o["total"] - o["paid"]
    return 200, out


def order_create(data):
    cust = one("SELECT * FROM customers WHERE id = ?", (data.get("customer_id"),))
    if not cust:
        return 400, {"error": "A valid customer_id is required"}
    items = data.get("items")
    if not isinstance(items, list) or not items:
        return 400, {"error": "items must be a non-empty list of {product_id, quantity}"}
    lpo = None
    if data.get("lpo_id"):
        lpo = one("SELECT * FROM lpos WHERE id = ?", (data["lpo_id"],))
        if not lpo:
            return 400, {"error": "lpo_id not found"}
    prepared = []
    for it in items:
        pid, qty = it.get("product_id"), it.get("quantity")
        if not one("SELECT id FROM products WHERE id = ?", (pid,)):
            return 400, {"error": f"Unknown product_id {pid}"}
        if not isinstance(qty, int) or qty <= 0:
            return 400, {"error": "quantity must be a positive whole number"}
        price = it.get("unit_price")
        if price is None:  # LPO price first, otherwise today's price for that customer type
            price = lpo["agreed_price"] if lpo and lpo["product_id"] == pid else current_price(pid, cust["type"])
        if price is None:
            return 400, {"error": f"No price set for product {pid}; add one under /prices"}
        prepared.append((pid, qty, price))
    rep = data.get("assigned_to") or CURRENT.get().get("id")
    cur = db.execute(
        "INSERT INTO orders (order_number, customer_id, lpo_id, assigned_to, order_date, status, source) "
        "VALUES (?, ?, ?, ?, COALESCE(?, date('now')), ?, ?)",
        (next_number("orders", "order_number", f"SO-{this_year()}-", 3), cust["id"], data.get("lpo_id"), rep,
         data.get("order_date"), data.get("status", "pending"), data.get("source")))
    for pid, qty, price in prepared:
        db.execute("INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)",
                   (cur.lastrowid, pid, qty, price))
    db.commit()
    return 201, order_detail(cur.lastrowid)


def order_update(order_id, data):
    if not one("SELECT id FROM orders WHERE id = ?", (order_id,)):
        return 404, {"error": "Order not found"}
    fields = [c for c in ("status", "assigned_to", "source") if c in data]
    if not fields:
        return 400, {"error": "You can change: status, assigned_to, source"}
    sets = ", ".join(f"{c} = ?" for c in fields)
    db.execute(f"UPDATE orders SET {sets} WHERE id = ?", [data[c] for c in fields] + [order_id])
    db.commit()
    return 200, order_detail(order_id)


def order_delete(order_id):
    if not one("SELECT id FROM orders WHERE id = ?", (order_id,)):
        return 404, {"error": "Order not found"}
    for table in ("payments", "deliveries", "shipments", "invoices"):
        if one(f"SELECT 1 AS x FROM {table} WHERE order_id = ? LIMIT 1", (order_id,)):
            return 400, {"error": f"Order already has {table}; set its status to 'cancelled' instead"}
    db.execute("DELETE FROM order_items WHERE order_id = ?", (order_id,))
    db.execute("DELETE FROM orders WHERE id = ?", (order_id,))
    db.commit()
    return 204, None


# =====================================================================
# 5. DELIVERIES, PAYMENTS, STOCK
# =====================================================================
def next_note_no():
    r = one("SELECT MAX(CAST(delivery_note_no AS INTEGER)) AS m FROM deliveries")
    return f"{(r['m'] or 0) + 1:03d}"  # 079 -> 080


def delivery_create(data):
    order = one("SELECT * FROM orders WHERE id = ?", (data.get("order_id"),))
    if not order:
        return 400, {"error": "A valid order_id is required"}
    qty, broken = data.get("quantity_delivered"), data.get("broken_trays", 0)
    if not isinstance(qty, int) or qty <= 0 or not isinstance(broken, int) or broken < 0:
        return 400, {"error": "quantity_delivered must be a positive whole number"}
    product_id = data.get("product_id")
    if not product_id:
        first = one("SELECT product_id FROM order_items WHERE order_id = ? LIMIT 1", (order["id"],))
        product_id = first["product_id"] if first else None
    if not product_id:
        return 400, {"error": "Order has no items; pass product_id"}
    note_no = data.get("delivery_note_no") or next_note_no()
    cur = db.execute(
        "INSERT INTO deliveries (delivery_note_no, order_id, shipment_id, delivery_date, vehicle_reg, driver, "
        "quantity_delivered, received_by, broken_trays) VALUES (?, ?, ?, COALESCE(?, date('now')), ?, ?, ?, ?, ?)",
        (note_no, order["id"], data.get("shipment_id"), data.get("delivery_date"), data.get("vehicle_reg"),
         data.get("driver"), qty, data.get("received_by"), broken))
    db.execute("INSERT INTO stock_movements (product_id, movement, quantity, moved_on, note) "
               "VALUES (?, 'sale', ?, COALESCE(?, date('now')), ?)",
               (product_id, -qty, data.get("delivery_date"), f"Delivery note {note_no}"))
    if broken:
        db.execute("INSERT INTO stock_movements (product_id, movement, quantity, moved_on, note) "
                   "VALUES (?, 'breakage', ?, COALESCE(?, date('now')), ?)",
                   (product_id, -broken, data.get("delivery_date"), f"Broken on delivery note {note_no}"))
    db.execute("UPDATE orders SET status = 'delivered' WHERE id = ?", (order["id"],))
    if data.get("shipment_id"):
        db.execute("UPDATE shipments SET status = 'Delivered' WHERE id = ?", (data["shipment_id"],))
    db.commit()
    return 201, one("SELECT * FROM deliveries WHERE id = ?", (cur.lastrowid,))


def payment_create(data):
    if not one("SELECT id FROM orders WHERE id = ?", (data.get("order_id"),)):
        return 400, {"error": "A valid order_id is required"}
    amount = data.get("amount")
    if not isinstance(amount, (int, float)) or amount <= 0:
        return 400, {"error": "amount must be a positive number"}
    cur = db.execute("INSERT INTO payments (order_id, amount, method, mpesa_code) VALUES (?, ?, ?, ?)",
                     (data["order_id"], amount, data.get("method", "mpesa"), data.get("mpesa_code")))
    db.commit()
    sync_invoices()
    return 201, one("SELECT * FROM payments WHERE id = ?", (cur.lastrowid,))


def stock_add(kind, data):
    """kind: purchase (adds), breakage (removes), adjustment (+ or -)."""
    if not one("SELECT id FROM products WHERE id = ?", (data.get("product_id"),)):
        return 400, {"error": "A valid product_id is required"}
    qty = data.get("quantity")
    if not isinstance(qty, int) or qty == 0:
        return 400, {"error": "quantity must be a non-zero whole number"}
    qty = abs(qty) if kind == "purchase" else -abs(qty) if kind == "breakage" else qty
    cur = db.execute(
        "INSERT INTO stock_movements (product_id, movement, quantity, unit_cost, supplier_id, note) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (data["product_id"], kind, qty, data.get("unit_cost"), data.get("supplier_id"), data.get("note")))
    db.commit()
    return 201, one("SELECT * FROM stock_movements WHERE id = ?", (cur.lastrowid,))


def stock_on_hand():
    return 200, rows("SELECT p.id AS product_id, p.name, COALESCE(SUM(m.quantity), 0) AS in_stock "
                     "FROM products p LEFT JOIN stock_movements m ON m.product_id = p.id GROUP BY p.id")


# =====================================================================
# 6. REPORTS
# =====================================================================
def report_balances():
    out = rows(
        """SELECT c.id, c.name, c.type,
             COALESCE((SELECT SUM(oi.quantity * oi.unit_price) FROM orders o
                       JOIN order_items oi ON oi.order_id = o.id
                       WHERE o.customer_id = c.id AND o.status != 'cancelled'), 0) AS billed,
             COALESCE((SELECT SUM(p.amount) FROM orders o
                       JOIN payments p ON p.order_id = o.id
                       WHERE o.customer_id = c.id AND o.status != 'cancelled'), 0) AS paid
           FROM customers c""")
    for r in out:
        r["owing"] = r["billed"] - r["paid"]
    return 200, out


def report_lpo():
    out = rows(
        """SELECT l.lpo_number, c.name AS customer, a.period, a.quantity AS allocated,
             COALESCE((SELECT SUM(d.quantity_delivered) FROM deliveries d
                       JOIN orders o ON o.id = d.order_id
                       WHERE o.lpo_id = l.id AND substr(d.delivery_date, 1, 7) = a.period), 0) AS delivered
           FROM lpo_allocations a
           JOIN lpos l ON l.id = a.lpo_id
           JOIN customers c ON c.id = l.customer_id
           ORDER BY a.period""")
    for r in out:
        r["remaining"] = r["allocated"] - r["delivered"]
    return 200, out


def report_summary():
    sync_invoices()
    sales = one("SELECT COALESCE(SUM(oi.quantity * oi.unit_price), 0) AS v FROM order_items oi "
                "JOIN orders o ON o.id = oi.order_id WHERE o.status != 'cancelled'")["v"]
    received = one("SELECT COALESCE(SUM(p.amount), 0) AS v FROM payments p "
                   "JOIN orders o ON o.id = p.order_id WHERE o.status != 'cancelled'")["v"]
    purchases = one("SELECT COALESCE(SUM(quantity * unit_cost), 0) AS v FROM stock_movements "
                    "WHERE movement = 'purchase'")["v"]
    expenses = one("SELECT COALESCE(SUM(amount), 0) AS v FROM expenses")["v"]
    return 200, {
        "sales_billed": sales, "payments_received": received, "outstanding": sales - received,
        "stock_purchases": purchases, "expenses": expenses, "cash_position": received - purchases - expenses,
        "invoices_overdue": one("SELECT COUNT(*) AS n FROM invoices WHERE status = 'Overdue'")["n"],
        "open_tickets": one("SELECT COUNT(*) AS n FROM support_tickets WHERE status != 'Resolved'")["n"],
        "shipments_in_progress": one("SELECT COUNT(*) AS n FROM shipments WHERE status != 'Delivered'")["n"],
    }


def report_by_area():
    return 200, rows(
        "SELECT COALESCE(c.area, 'Unknown') AS area, COUNT(DISTINCT o.id) AS orders, "
        "COALESCE(SUM(oi.quantity), 0) AS trays, COALESCE(SUM(oi.quantity * oi.unit_price), 0) AS sales "
        "FROM customers c JOIN orders o ON o.customer_id = c.id "
        "JOIN order_items oi ON oi.order_id = o.id WHERE o.status != 'cancelled' "
        "GROUP BY c.area ORDER BY sales DESC")


# =====================================================================
# 7. STAFF, LOGIN, AUDIT LOG, BACKUPS
# =====================================================================
STAFF_COLS = ("id, full_name, email, role, requested_position, department, status, avatar_url, "
              "submitted_at, verified_at, approved_at, approved_by, rejection_reason, last_login_at")
EMAIL_RE = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


def staff_public(sid):
    return one(f"SELECT {STAFF_COLS} FROM staff WHERE id = ?", (sid,))


def send_email(to, subject, kind, body):
    db.execute("INSERT INTO email_outbox (to_email, subject, type, body) VALUES (?, ?, ?, ?)",
               (to, subject, kind, body))


def password_problem(pw):
    if not isinstance(pw, str) or len(pw) < 8:
        return "Password must be at least 8 characters"
    return None


def staff_register(data):
    name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    position = data.get("requested_position") or "sales_officer"
    if not name or not EMAIL_RE.fullmatch(email):
        return 400, {"error": "full_name and a valid email are required"}
    if password_problem(data.get("password")):
        return 400, {"error": password_problem(data.get("password"))}
    if position not in VALID_ROLES or position == "admin":
        return 400, {"error": "requested_position must be one of: " + ", ".join(VALID_ROLES[1:])}
    if one("SELECT id FROM staff WHERE email = ?", (email,)):
        return 409, {"error": "An account with this email already exists"}
    code = f"{secrets.randbelow(1_000_000):06d}"
    cur = db.execute(
        "INSERT INTO staff (full_name, email, password_hash, requested_position, department, "
        "verification_code, verification_expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (name, email, hash_password(data["password"]), position,
         data.get("department") or DEPARTMENT_FOR_ROLE[position], code, now_str(days=1)))
    send_email(email, "Verify your Lymbo Ventures staff account", "verification_code",
               f"Hello {name}, your 6-digit verification code is {code}. It expires in 24 hours.")
    audit("STAFF_REGISTERED", cur.lastrowid, name, "staff", {"requested_position": position})
    db.commit()
    return 201, {"message": "Registered. Verify your email with the 6-digit code, then wait for admin approval.",
                 "email": email}


def staff_verify(data):
    email = (data.get("email") or "").strip().lower()
    u = one("SELECT * FROM staff WHERE email = ?", (email,))
    if (not u or u["status"] != "pending_verification" or not u["verification_code"]
            or not hmac.compare_digest(str(data.get("code", "")).strip(), u["verification_code"])
            or (u["verification_expires_at"] or "") < now_str()):
        return 400, {"error": "Invalid or expired verification code"}
    db.execute("UPDATE staff SET status = 'pending_approval', verified_at = ?, verification_code = NULL, "
               "verification_expires_at = NULL WHERE id = ?", (now_str(), u["id"]))
    audit("EMAIL_VERIFIED", u["id"], u["full_name"], "staff", actor={"id": u["id"], "name": u["full_name"], "role": "unassigned"})
    db.commit()
    return 200, {"message": "Email verified. An administrator must now approve your account."}


def auth_login(data):
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    u = one("SELECT * FROM staff WHERE email = ?", (email,))
    if not u:
        verify_password(password, DUMMY_HASH)
        audit("AUTH_LOGIN_BLOCKED", None, email, "auth", {"reason": "unknown email"})
        db.commit()
        return 401, {"error": "Invalid email or password"}
    actor = {"id": u["id"], "name": u["full_name"], "role": u["role"]}
    if u["locked_until"] and u["locked_until"] > now_str():
        audit("AUTH_LOGIN_BLOCKED", u["id"], u["full_name"], "auth", {"reason": "account locked"}, actor)
        db.commit()
        return 429, {"error": "Too many failed attempts. Try again later."}
    if not verify_password(password, u["password_hash"]):
        failed = u["failed_logins"] + 1
        locked = now_str(LOCK_MINUTES) if failed >= MAX_FAILED_LOGINS else None
        db.execute("UPDATE staff SET failed_logins = ?, locked_until = ? WHERE id = ?",
                   (0 if locked else failed, locked, u["id"]))
        audit("AUTH_LOGIN_BLOCKED", u["id"], u["full_name"], "auth",
              {"reason": "wrong password", "locked": bool(locked)}, actor)
        db.commit()
        return 401, {"error": "Invalid email or password"}
    if u["status"] != "active":
        audit("AUTH_LOGIN_BLOCKED", u["id"], u["full_name"], "auth", {"reason": u["status"]}, actor)
        db.commit()
        messages = {"pending_verification": "Verify your email first",
                    "pending_approval": "Your account is awaiting administrator approval",
                    "rejected": "Your registration was not approved",
                    "suspended": "Your account is suspended"}
        return 403, {"error": messages.get(u["status"], "Account not active")}
    token = secrets.token_urlsafe(32)
    db.execute("INSERT INTO sessions (token_hash, staff_id, expires_at) VALUES (?, ?, ?)",
               (hashlib.sha256(token.encode()).hexdigest(), u["id"], now_str(SESSION_MINUTES)))
    db.execute("UPDATE staff SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?",
               (now_str(), u["id"]))
    audit("AUTH_LOGIN_SUCCESS", u["id"], u["full_name"], "auth", None, actor)
    db.commit()
    user = staff_public(u["id"])
    user["permissions"] = effective_permissions(actor)
    return 200, {"token": token, "expires_in_minutes": SESSION_MINUTES, "user": user}


def auth_logout():
    me = CURRENT.get()
    if me.get("token_hash"):
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (me["token_hash"],))
        db.commit()
    return 200, {"message": "Logged out"}


def auth_me():
    me = CURRENT.get()
    if me.get("id") is None:
        return 200, {"id": None, "full_name": me["name"], "role": me["role"],
                     "permissions": effective_permissions(me)}
    user = staff_public(me["id"])
    user["permissions"] = effective_permissions(me)
    return 200, user


def auth_change_password(data):
    me = CURRENT.get()
    if me.get("id") is None:
        return 400, {"error": "Not available for the API key"}
    u = one("SELECT password_hash FROM staff WHERE id = ?", (me["id"],))
    if not verify_password(data.get("old_password") or "", u["password_hash"]):
        return 400, {"error": "Current password is wrong"}
    if password_problem(data.get("new_password")):
        return 400, {"error": password_problem(data.get("new_password"))}
    db.execute("UPDATE staff SET password_hash = ? WHERE id = ?", (hash_password(data["new_password"]), me["id"]))
    db.execute("DELETE FROM sessions WHERE staff_id = ? AND token_hash != ?", (me["id"], me.get("token_hash")))
    audit("PASSWORD_RESET_COMPLETED", me["id"], me["name"], "staff", {"by": "self"})
    db.commit()
    return 200, {"message": "Password changed"}


def staff_list(q):
    where, params = [], []
    for key in ("status", "role", "department"):
        if key in q:
            where.append(f"{key} = ?")
            params.append(q[key])
    sql = f"SELECT {STAFF_COLS} FROM staff" + (" WHERE " + " AND ".join(where) if where else "")
    return 200, rows(sql + " ORDER BY id", params)


def staff_get(sid):
    u = staff_public(sid)
    if not u:
        return 404, {"error": "Staff member not found"}
    u["permission_overrides"] = {r["permission"]: bool(r["allowed"]) for r in rows(
        "SELECT permission, allowed FROM permission_overrides WHERE staff_id = ?", (sid,))}
    u["permissions"] = effective_permissions({"id": sid, "role": u["role"]})
    return 200, u


def staff_approve(sid, data):
    u = one("SELECT * FROM staff WHERE id = ?", (sid,))
    if not u:
        return 404, {"error": "Staff member not found"}
    if u["status"] != "pending_approval":
        return 400, {"error": "Only accounts awaiting approval can be approved"}
    role = data.get("role") or u["requested_position"]
    if role not in VALID_ROLES:
        return 400, {"error": "role must be one of: " + ", ".join(VALID_ROLES)}
    me = CURRENT.get()
    if role == "admin" and me.get("role") != "admin":
        return 403, {"error": "Only an admin can create another admin"}
    dept = data.get("department") or u["department"] or DEPARTMENT_FOR_ROLE[role]
    db.execute("UPDATE staff SET status = 'active', role = ?, department = ?, approved_at = ?, approved_by = ? "
               "WHERE id = ?", (role, dept, now_str(), me["name"], sid))
    send_email(u["email"], "Your staff account is approved", "approval_confirmed",
               f"Hello {u['full_name']}, your account is approved as {role}. You can now log in.")
    audit("STAFF_APPROVED", sid, u["full_name"], "staff", {"assignedRole": role, "department": dept})
    db.commit()
    return 200, staff_public(sid)


def staff_reject(sid, data):
    u = one("SELECT * FROM staff WHERE id = ?", (sid,))
    if not u:
        return 404, {"error": "Staff member not found"}
    if u["status"] not in ("pending_approval", "pending_verification"):
        return 400, {"error": "Only pending registrations can be rejected"}
    reason = (data.get("reason") or "").strip()
    if not reason:
        return 400, {"error": "A rejection reason is required"}
    db.execute("UPDATE staff SET status = 'rejected', rejection_reason = ? WHERE id = ?", (reason, sid))
    send_email(u["email"], "Your staff application was not approved", "application_rejected",
               f"Hello {u['full_name']}, your application was not approved. Reason: {reason}")
    audit("STAFF_REJECTED", sid, u["full_name"], "staff", {"reason": reason})
    db.commit()
    return 200, staff_public(sid)


def staff_set_role(sid, data):
    u = one("SELECT * FROM staff WHERE id = ?", (sid,))
    me = CURRENT.get()
    if not u:
        return 404, {"error": "Staff member not found"}
    if u["id"] == me.get("id"):
        return 403, {"error": "You cannot change your own role"}
    role = data.get("role")
    if role not in VALID_ROLES:
        return 400, {"error": "role must be one of: " + ", ".join(VALID_ROLES)}
    if (role == "admin" or u["role"] == "admin") and me.get("role") != "admin":
        return 403, {"error": "Only an admin can grant or change the admin role"}
    db.execute("UPDATE staff SET role = ? WHERE id = ?", (role, sid))
    audit("ROLE_UPDATED", sid, u["full_name"], "staff", {"from": u["role"], "to": role})
    db.commit()
    return 200, staff_public(sid)


def staff_set_status(sid, data):
    u = one("SELECT * FROM staff WHERE id = ?", (sid,))
    me = CURRENT.get()
    if not u:
        return 404, {"error": "Staff member not found"}
    if u["id"] == me.get("id"):
        return 403, {"error": "You cannot change your own status"}
    status = data.get("status")
    if status not in ("active", "suspended") or u["status"] not in ("active", "suspended"):
        return 400, {"error": "Only active or suspended accounts can be switched between active and suspended"}
    db.execute("UPDATE staff SET status = ? WHERE id = ?", (status, sid))
    if status == "suspended":
        db.execute("DELETE FROM sessions WHERE staff_id = ?", (sid,))
    audit("STATUS_CHANGED", sid, u["full_name"], "staff", {"from": u["status"], "to": status})
    db.commit()
    return 200, staff_public(sid)


def staff_edit(sid, data):
    u = one("SELECT * FROM staff WHERE id = ?", (sid,))
    if not u:
        return 404, {"error": "Staff member not found"}
    changes = {}
    for col in ("full_name", "department", "avatar_url"):
        if col in data:
            db.execute(f"UPDATE staff SET {col} = ? WHERE id = ?", (data[col], sid))
            changes[col] = data[col]
    if "permission_overrides" in data:
        overrides = data["permission_overrides"]
        if not isinstance(overrides, dict) or any(p not in ALL_PERMISSIONS for p in overrides):
            return 400, {"error": "permission_overrides must map known permissions to true/false"}
        db.execute("DELETE FROM permission_overrides WHERE staff_id = ?", (sid,))
        for perm, allowed in overrides.items():
            db.execute("INSERT INTO permission_overrides (staff_id, permission, allowed) VALUES (?, ?, ?)",
                       (sid, perm, int(bool(allowed))))
        changes["permission_overrides"] = overrides
    if not changes:
        return 400, {"error": "Nothing to update"}
    audit("STAFF_PROFILE_EDITED", sid, u["full_name"], "staff", changes)
    db.commit()
    return staff_get(sid)


def staff_create(data):
    name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    role = data.get("role")
    if not name or not EMAIL_RE.fullmatch(email) or role not in VALID_ROLES:
        return 400, {"error": "full_name, a valid email and a valid role are required"}
    if password_problem(data.get("password")):
        return 400, {"error": password_problem(data.get("password"))}
    if role == "admin" and CURRENT.get().get("role") != "admin":
        return 403, {"error": "Only an admin can create another admin"}
    if one("SELECT id FROM staff WHERE email = ?", (email,)):
        return 409, {"error": "An account with this email already exists"}
    stamp = now_str()
    cur = db.execute(
        "INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, "
        "verified_at, approved_at, approved_by) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)",
        (name, email, hash_password(data["password"]), role, role,
         data.get("department") or DEPARTMENT_FOR_ROLE[role], stamp, stamp, CURRENT.get()["name"]))
    audit("STAFF_DIRECT_PROVISIONED", cur.lastrowid, name, "staff", {"role": role})
    db.commit()
    return 201, staff_public(cur.lastrowid)


def staff_set_password(sid, data):
    u = one("SELECT * FROM staff WHERE id = ?", (sid,))
    if not u:
        return 404, {"error": "Staff member not found"}
    if password_problem(data.get("password")):
        return 400, {"error": password_problem(data.get("password"))}
    db.execute("UPDATE staff SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?",
               (hash_password(data["password"]), sid))
    db.execute("DELETE FROM sessions WHERE staff_id = ?", (sid,))
    audit("PASSWORD_RESET_COMPLETED", sid, u["full_name"], "staff", {"by": "administrator"})
    db.commit()
    return 200, {"message": "Password reset; the person must log in again"}


def audit_rows(q, limit):
    where, params = [], []
    for key, col in (("action", "action"), ("actor_id", "actor_id"), ("resource", "resource"),
                     ("target_id", "target_id")):
        if key in q:
            where.append(f"{col} = ?")
            params.append(q[key])
    if "since" in q:
        where.append("logged_at >= ?")
        params.append(q["since"])
    sql = "SELECT * FROM audit_logs" + (" WHERE " + " AND ".join(where) if where else "")
    out = rows(sql + " ORDER BY id DESC LIMIT ?", params + [limit])
    for r in out:
        r["details"] = json.loads(r["details"]) if r["details"] else None
    return out


def audit_list(q):
    try:
        limit = min(max(int(q.get("limit", 100)), 1), 1000)
    except ValueError:
        limit = 100
    return 200, audit_rows(q, limit)


def audit_export(q):
    out = audit_rows(q, 1_000_000)
    audit("REPORT_EXPORTED", None, "audit-logs", "audit", {"rows": len(out)})
    db.commit()
    return 200, out


def staff_audit(sid, q):
    return 200, audit_rows({**q, "target_id": str(sid)}, 200)


SNAPSHOT_TABLES = ["role_permissions", "permission_overrides", "audit_logs", "products", "prices", "customers",
                   "lpos", "lpo_allocations", "orders", "order_items", "shipments", "deliveries", "payments",
                   "invoices", "support_tickets", "suppliers", "stock_movements", "expenses"]


def backup_create():
    data = {"staff": rows(f"SELECT {STAFF_COLS} FROM staff")}  # never includes password hashes
    for table in SNAPSHOT_TABLES:
        data[table] = rows(f"SELECT * FROM {table}")
    counts = {t: len(v) for t, v in data.items()}
    text = json.dumps({"version": "lymbo-master-1", "createdAt": now_str(), "createdBy": CURRENT.get()["name"],
                       "data": data}, indent=2)
    filename = f"lymbo-snapshot-{int(time.time() * 1000)}.json"
    try:
        os.makedirs(BACKUP_DIR, exist_ok=True)
        with open(os.path.join(BACKUP_DIR, filename), "w", encoding="utf-8") as f:
            f.write(text)
    except OSError:
        return 500, {"error": "Cannot write to the backup folder; set LYMBO_BACKUP_DIR to a writable path"}
    cur = db.execute("INSERT INTO backups (filename, created_by, size_bytes, checksum, record_counts) "
                     "VALUES (?, ?, ?, ?, ?)",
                     (filename, CURRENT.get()["name"], len(text.encode()),
                      hashlib.sha256(text.encode()).hexdigest(), json.dumps(counts)))
    audit("BACKUP_CREATED", cur.lastrowid, filename, "backups", {"records": counts})
    db.commit()
    return 201, backup_row(cur.lastrowid)


def backup_row(bid):
    r = one("SELECT * FROM backups WHERE id = ?", (bid,))
    if r:
        r["record_counts"] = json.loads(r["record_counts"]) if r["record_counts"] else None
    return r


def backup_download(bid):
    r = backup_row(bid)
    if not r:
        return 404, {"error": "Backup not found"}
    try:
        with open(os.path.join(BACKUP_DIR, os.path.basename(r["filename"])), encoding="utf-8") as f:
            content = json.load(f)
    except OSError:
        return 404, {"error": "Backup file is missing on this server"}
    audit("BACKUP_DOWNLOADED", bid, r["filename"], "backups")
    db.commit()
    return 200, content


# =====================================================================
# 8. ROUTES
# =====================================================================
Route = namedtuple("Route", "method pattern fn perm public audit resource")
ROUTES = []


def add(method, pattern, fn, perm=None, public=False, audit=None, resource=None):
    """perm: permission needed (None = any logged-in user). audit: action name written to the audit trail."""
    ROUTES.append(Route(method, re.compile(pattern + r"\Z"), fn, perm, public, audit, resource))


def make_list(res):
    def handler(m, d, q):
        if res == "invoices":
            sync_invoices()
        return res_list(res, q)
    return handler


CUSTOM_CREATE = {"shipments": shipment_create, "invoices": invoice_create, "tickets": ticket_create_numbered}

for _res in RESOURCES:
    family = PERM_FAMILY.get(_res, "orders")
    audit_for = lambda method, r=_res: ("INVOICE_GENERATED" if r == "invoices" and method == "POST"
                                        else AUDIT_NAME.get(r, "RECORD_MODIFIED"))
    add("GET", f"/{_res}", make_list(_res), f"{family}:read")
    add("POST", f"/{_res}", lambda m, d, q, r=_res: CUSTOM_CREATE.get(r, lambda x: res_create(r, x))(d),
        f"{family}:create", audit=audit_for("POST"), resource=_res)
    add("GET", f"/{_res}/(\\d+)", lambda m, d, q, r=_res: res_get(r, int(m.group(1))), f"{family}:read")
    if _res == "tickets":
        add("PUT", f"/{_res}/(\\d+)", lambda m, d, q: ticket_update(int(m.group(1)), d),
            f"{family}:edit", audit=audit_for("PUT"), resource=_res)
    else:
        add("PUT", f"/{_res}/(\\d+)", lambda m, d, q, r=_res: res_update(r, int(m.group(1)), d),
            f"{family}:edit", audit=audit_for("PUT"), resource=_res)
    if _res != "tickets":  # tickets are resolved, not deleted
        add("DELETE", f"/{_res}/(\\d+)", lambda m, d, q, r=_res: res_delete(r, int(m.group(1))),
            f"{family}:delete", audit=audit_for("DELETE"), resource=_res)

add("GET", "/orders", lambda m, d, q: orders_list(q), "orders:read")
add("POST", "/orders", lambda m, d, q: order_create(d), "orders:create", audit="ORDER_MODIFIED", resource="orders")
add("GET", "/orders/(\\d+)", lambda m, d, q: order_get(int(m.group(1))), "orders:read")
add("PUT", "/orders/(\\d+)", lambda m, d, q: order_update(int(m.group(1)), d), "orders:edit",
    audit="ORDER_MODIFIED", resource="orders")
add("DELETE", "/orders/(\\d+)", lambda m, d, q: order_delete(int(m.group(1))), "orders:delete",
    audit="ORDER_MODIFIED", resource="orders")

add("GET", "/deliveries", lambda m, d, q: (200, rows("SELECT * FROM deliveries ORDER BY id DESC")), "dispatch:read")
add("POST", "/deliveries", lambda m, d, q: delivery_create(d), "dispatch:create",
    audit="SHIPMENT_UPDATED", resource="deliveries")
add("GET", "/payments", lambda m, d, q: (200, rows("SELECT * FROM payments ORDER BY id DESC")), "accounts:read")
add("POST", "/payments", lambda m, d, q: payment_create(d), "accounts:create",
    audit="PAYMENT_RECORDED", resource="payments")

add("GET", "/stock", lambda m, d, q: stock_on_hand(), "dispatch:read")
add("GET", "/stock/movements", lambda m, d, q: (200, rows("SELECT * FROM stock_movements ORDER BY id DESC")),
    "dispatch:read")
add("POST", "/stock/(purchase|breakage|adjustment)", lambda m, d, q: stock_add(m.group(1), d), "dispatch:create",
    audit="STOCK_CHANGED", resource="stock")

add("GET", "/reports/summary", lambda m, d, q: report_summary(), "accounts:read")
add("GET", "/reports/balances", lambda m, d, q: report_balances(), "accounts:read")
add("GET", "/reports/lpo", lambda m, d, q: report_lpo(), "accounts:read")
add("GET", "/reports/by-area", lambda m, d, q: report_by_area(), "accounts:read")

add("POST", "/auth/login", lambda m, d, q: auth_login(d), public=True)
add("POST", "/auth/logout", lambda m, d, q: auth_logout())
add("GET", "/auth/me", lambda m, d, q: auth_me())
add("POST", "/auth/change-password", lambda m, d, q: auth_change_password(d))

add("POST", "/staff/register", lambda m, d, q: staff_register(d), public=True)
add("POST", "/staff/verify", lambda m, d, q: staff_verify(d), public=True)
add("GET", "/staff", lambda m, d, q: staff_list(q), "staff:read")
add("POST", "/staff", lambda m, d, q: staff_create(d), "staff:edit")
add("GET", "/staff/(\\d+)", lambda m, d, q: staff_get(int(m.group(1))), "staff:read")
add("PUT", "/staff/(\\d+)", lambda m, d, q: staff_edit(int(m.group(1)), d), "staff:edit")
add("POST", "/staff/(\\d+)/approve", lambda m, d, q: staff_approve(int(m.group(1)), d), "staff:approve")
add("POST", "/staff/(\\d+)/reject", lambda m, d, q: staff_reject(int(m.group(1)), d), "staff:approve")
add("PUT", "/staff/(\\d+)/role", lambda m, d, q: staff_set_role(int(m.group(1)), d), "staff:edit")
add("PUT", "/staff/(\\d+)/status", lambda m, d, q: staff_set_status(int(m.group(1)), d), "staff:edit")
add("PUT", "/staff/(\\d+)/password", lambda m, d, q: staff_set_password(int(m.group(1)), d), "staff:edit")
add("GET", "/staff/(\\d+)/audit", lambda m, d, q: staff_audit(int(m.group(1)), q), "audit:read")
add("GET", "/role-permissions", lambda m, d, q: (200, rows("SELECT * FROM role_permissions ORDER BY role, permission")),
    "staff:read")
add("GET", "/email-outbox", lambda m, d, q: (200, rows("SELECT * FROM email_outbox ORDER BY id DESC")),
    "settings:manage")

add("GET", "/audit-logs", lambda m, d, q: audit_list(q), "audit:read")
add("GET", "/audit-logs/export", lambda m, d, q: audit_export(q), "audit:export")

add("GET", "/backups", lambda m, d, q: (200, [backup_row(r["id"]) for r in rows("SELECT id FROM backups ORDER BY id DESC")]),
    "backup:manage")
add("POST", "/backups", lambda m, d, q: backup_create(), "backup:manage")
add("GET", "/backups/(\\d+)/download", lambda m, d, q: backup_download(int(m.group(1))), "backup:manage")

add("GET", "/", lambda m, d, q: (200, {
    "app": "Lymbo Ventures master API",
    "login": "POST /auth/login {email, password}, then send header  Authorization: Bearer <token>",
    "storage": DB_PATH,
    "endpoints": sorted({f"{r.method} {r.pattern.pattern[:-2]}" for r in ROUTES}),
}), public=True)


# =====================================================================
# 9. ASGI SERVER GLUE
# =====================================================================
HEADERS = [
    (b"access-control-allow-origin", b"*"),
    (b"access-control-allow-headers", b"content-type, authorization, x-api-key"),
    (b"access-control-allow-methods", b"GET, POST, PUT, DELETE, OPTIONS"),
    (b"x-content-type-options", b"nosniff"),
]


async def read_body(receive):
    body = b""
    while True:
        message = await receive()
        body += message.get("body", b"")
        if len(body) > MAX_BODY_BYTES:
            return None
        if not message.get("more_body"):
            return body


async def respond(send, status, payload):
    body = b"" if payload is None else json.dumps(payload).encode()
    await send({"type": "http.response.start", "status": status,
                "headers": [(b"content-type", b"application/json")] + HEADERS})
    await send({"type": "http.response.body", "body": body})


def first_name(payload):
    if isinstance(payload, dict):
        for key in ("order_number", "invoice_number", "ticket_number", "tracking_number", "delivery_note_no",
                    "name", "full_name", "subject"):
            if payload.get(key):
                return str(payload[key])
    return None


async def app(scope, receive, send):
    if scope["type"] == "lifespan":
        while True:
            message = await receive()
            if message["type"] == "lifespan.startup":
                await send({"type": "lifespan.startup.complete"})
            elif message["type"] == "lifespan.shutdown":
                await send({"type": "lifespan.shutdown.complete"})
                return
    if scope["type"] != "http":
        return

    method = scope["method"]
    path = scope["path"].rstrip("/") or "/"
    headers = {k.decode().lower(): v.decode() for k, v in scope["headers"]}
    query = {k: v[0] for k, v in parse_qs(scope.get("query_string", b"").decode()).items()}
    client = (headers.get("x-forwarded-for", "").split(",")[0].strip()
              or (scope.get("client") or ["unknown"])[0])
    CURRENT.set({"id": None, "name": "anonymous", "role": "anonymous", "ip": client,
                 "ua": headers.get("user-agent", "")[:200]})

    if method == "OPTIONS":
        return await respond(send, 204, None)
    raw = await read_body(receive)
    if raw is None:
        return await respond(send, 413, {"error": "Request too large"})
    try:
        data = json.loads(raw) if raw else {}
    except ValueError:
        data = None
    if not isinstance(data, dict):
        return await respond(send, 400, {"error": "Body must be a JSON object"})

    path_known = False
    for route in ROUTES:
        match = route.pattern.match(path)
        if not match:
            continue
        path_known = True
        if route.method != method:
            continue
        if not route.public:
            user = authenticate(headers)
            if not user:
                return await respond(send, 401, {"error": "Log in first (Authorization: Bearer <token>)"})
            CURRENT.set({**CURRENT.get(), **user})
            if route.perm and not has_perm(user, route.perm):
                return await respond(send, 403, {"error": f"Forbidden: requires {route.perm}"})
        try:
            status, payload = route.fn(match, data, query)
            if route.audit and method != "GET" and 200 <= status < 300:
                target = payload.get("id") if isinstance(payload, dict) else None
                if target is None and match.groups():
                    target = match.group(1)
                audit(route.audit, target, first_name(payload), route.resource, {"method": method, "path": path})
                db.commit()
        except sqlite3.IntegrityError as exc:
            db.rollback()
            status, payload = 400, {"error": f"Database rule failed: {exc}"}
        except (sqlite3.InterfaceError, OverflowError):
            db.rollback()
            status, payload = 400, {"error": "A value has the wrong type"}
        except Exception:
            db.rollback()
            status, payload = 500, {"error": "Server error"}
        return await respond(send, status, payload)

    if path_known:
        return await respond(send, 405, {"error": "Method not allowed"})
    return await respond(send, 404, {"error": "Not found"})
