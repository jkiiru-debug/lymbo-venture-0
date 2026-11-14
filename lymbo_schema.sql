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

-- =====================================================================
-- USEFUL REPORT QUERIES
-- =====================================================================

-- A. Stock on hand per product
SELECT p.name, SUM(m.quantity) AS trays_in_stock
FROM stock_movements m JOIN products p ON p.id = m.product_id
GROUP BY p.id;

-- B. What each customer owes (billed minus paid)
SELECT c.name,
  COALESCE((SELECT SUM(oi.quantity * oi.unit_price) FROM orders o JOIN order_items oi ON oi.order_id = o.id
            WHERE o.customer_id = c.id AND o.status != 'cancelled'), 0) AS billed,
  COALESCE((SELECT SUM(p.amount) FROM orders o JOIN payments p ON p.order_id = o.id
            WHERE o.customer_id = c.id AND o.status != 'cancelled'), 0) AS paid
FROM customers c;

-- C. LPO progress: delivered vs allocated per month
SELECT l.lpo_number, a.period, a.quantity AS allocated,
  COALESCE((SELECT SUM(d.quantity_delivered) FROM deliveries d JOIN orders o ON o.id = d.order_id
            WHERE o.lpo_id = l.id AND substr(d.delivery_date, 1, 7) = a.period), 0) AS delivered
FROM lpo_allocations a JOIN lpos l ON l.id = a.lpo_id;

-- D. Unpaid or overdue invoices
SELECT i.invoice_number, c.name, i.total, i.status, i.due_date
FROM invoices i JOIN customers c ON c.id = i.customer_id
WHERE i.status != 'Paid' ORDER BY i.due_date;

-- E. Who did what recently (audit trail)
SELECT logged_at, actor_name, action, target_name FROM audit_logs ORDER BY id DESC LIMIT 20;

-- F. Staff awaiting approval
SELECT full_name, email, requested_position, status FROM staff WHERE status = 'pending_approval';
