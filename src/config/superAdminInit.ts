import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  ALL_PERMISSIONS,
  DB_PATH,
  DEPARTMENT_FOR_ROLE,
  LEGACY_DEFAULT_ADMIN_EMAILS,
  STAFF_PUBLIC_COLS,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_ONLY_PERMS,
  effectivePermissions,
  getDb,
  migrateSuperAdmin,
  queryAll,
  queryOne,
  verifyPassword,
} from '../db/lymboSqlite.ts';

/**
 * Hardcoded, immutable Super-Admin security policy.
 * Role, full audit trail access, and elevated system privileges are strictly
 * locked exclusively to jkiiru8251@gmail.com.
 */
export const HARDCODED_SUPER_ADMIN = Object.freeze({
  email: SUPER_ADMIN_EMAIL,
  role: 'admin' as const,
  status: 'active' as const,
  department: DEPARTMENT_FOR_ROLE.admin,
  fullAuditTrailAccess: true as const,
  elevatedPrivileges: Object.freeze([...SUPER_ADMIN_ONLY_PERMS]),
  allSystemPermissionsCount: ALL_PERMISSIONS.length,
});

export interface SuperAdminLockCheckResult {
  valid: boolean;
  lockedEmail: string;
  passwordVerified: boolean;
  exclusiveAdminCount: number;
  otherAdminsCount: number;
  legacyAdminsRemainingCount: number;
  nonAdminReservedPermsCount: number;
  delegatedReservedOverridesCount: number;
  installedTriggers: string[];
  auditInitialized: boolean;
  effectivePermissionCount: number;
}

export function verifySuperAdminLockState(): SuperAdminLockCheckResult {
  const superAdmin = queryOne<{ id: number; email: string; role: string; status: string; password_hash: string }>(
    `SELECT id, email, role, status, password_hash FROM staff WHERE LOWER(email) = LOWER(?)`,
    HARDCODED_SUPER_ADMIN.email
  );

  const envAdminPassword = (process.env.LYMBO_ADMIN_PASSWORD || '').trim();
  const hasValidHash = Boolean(superAdmin?.password_hash && superAdmin.password_hash.startsWith('scrypt$'));
  const passwordVerified = Boolean(
    superAdmin &&
      superAdmin.role === HARDCODED_SUPER_ADMIN.role &&
      superAdmin.status === HARDCODED_SUPER_ADMIN.status &&
      hasValidHash &&
      (envAdminPassword ? verifyPassword(envAdminPassword, superAdmin.password_hash) : true)
  );

  const otherAdmins = queryAll<{ id: number; email: string }>(
    `SELECT id, email FROM staff WHERE role = 'admin' AND LOWER(email) != LOWER(?)`,
    HARDCODED_SUPER_ADMIN.email
  );

  const legacyAdminsRemaining = queryAll<{ id: number; email: string }>(
    `SELECT id, email FROM staff WHERE LOWER(email) IN (${LEGACY_DEFAULT_ADMIN_EMAILS.map(() => '?').join(', ')})`,
    ...LEGACY_DEFAULT_ADMIN_EMAILS
  );

  const nonAdminReservedPerms = queryAll<{ role: string; permission: string }>(
    `SELECT role, permission FROM role_permissions
     WHERE role != 'admin' AND permission IN (${SUPER_ADMIN_ONLY_PERMS.map(() => '?').join(', ')})`,
    ...SUPER_ADMIN_ONLY_PERMS
  );

  const delegatedReservedOverrides = queryAll<{ staff_id: number; email: string; permission: string }>(
    `SELECT po.staff_id, s.email, po.permission
     FROM permission_overrides po
     JOIN staff s ON s.id = po.staff_id
     WHERE LOWER(s.email) != LOWER(?)
       AND po.permission IN (${SUPER_ADMIN_ONLY_PERMS.map(() => '?').join(', ')})`,
    HARDCODED_SUPER_ADMIN.email,
    ...SUPER_ADMIN_ONLY_PERMS
  );

  const installedTriggers = queryAll<{ name: string }>(
    `SELECT name FROM sqlite_master
     WHERE type = 'trigger'
       AND (name LIKE 'trg_staff_lock_%' OR name LIKE 'trg_audit_logs_%' OR name LIKE 'trg_role_perms_%' OR name LIKE 'trg_perm_overrides_%')
     ORDER BY name ASC`
  ).map((r) => r.name);

  const auditInit = queryOne<{ id: number }>(
    `SELECT id FROM audit_logs WHERE action = 'AUDIT_LOG_INITIALIZED' LIMIT 1`
  );

  const perms = superAdmin
    ? effectivePermissions({ id: superAdmin.id, role: superAdmin.role, email: superAdmin.email })
    : [];

  const expectedTriggers = [
    'trg_audit_logs_immutable_delete',
    'trg_audit_logs_immutable_update',
    'trg_perm_overrides_lock_super_admin',
    'trg_perm_overrides_lock_super_admin_update',
    'trg_role_perms_lock_super_admin',
    'trg_role_perms_lock_super_admin_update',
    'trg_staff_lock_super_admin_delete',
    'trg_staff_lock_super_admin_insert',
    'trg_staff_lock_super_admin_update',
  ];

  const valid =
    Boolean(superAdmin) &&
    passwordVerified &&
    otherAdmins.length === 0 &&
    legacyAdminsRemaining.length === 0 &&
    nonAdminReservedPerms.length === 0 &&
    delegatedReservedOverrides.length === 0 &&
    expectedTriggers.every((trg) => installedTriggers.includes(trg)) &&
    Boolean(auditInit) &&
    perms.length === ALL_PERMISSIONS.length;

  return {
    valid,
    lockedEmail: HARDCODED_SUPER_ADMIN.email,
    passwordVerified,
    exclusiveAdminCount: superAdmin ? 1 : 0,
    otherAdminsCount: otherAdmins.length,
    legacyAdminsRemainingCount: legacyAdminsRemaining.length,
    nonAdminReservedPermsCount: nonAdminReservedPerms.length,
    delegatedReservedOverridesCount: delegatedReservedOverrides.length,
    installedTriggers,
    auditInitialized: Boolean(auditInit),
    effectivePermissionCount: perms.length,
  };
}

export function initializeSuperAdminDatabase(options?: { enforceLockedCredentials?: boolean }) {
  const db = getDb();
  const migration = migrateSuperAdmin(db, {
    enforceLockedCredentials: options?.enforceLockedCredentials ?? true,
  });
  const locksVerified = verifySuperAdminLockState();

  if (!locksVerified.valid) {
    throw new Error(
      `Super-Admin initialization lock verification failed: ${JSON.stringify(locksVerified)}`
    );
  }

  const superAdmin = queryOne(
    `SELECT ${STAFF_PUBLIC_COLS} FROM staff WHERE LOWER(email) = LOWER(?)`,
    HARDCODED_SUPER_ADMIN.email
  );
  const auditInitialization = queryOne(
    `SELECT id, logged_at, actor_id, actor_name, actor_role, action, target_name, details
     FROM audit_logs
     WHERE action = 'AUDIT_LOG_INITIALIZED'
     ORDER BY id ASC
     LIMIT 1`
  );
  const latestMigrationAudit = queryOne(
    `SELECT id, logged_at, actor_id, actor_name, actor_role, action, target_name, details
     FROM audit_logs
     WHERE action = 'SUPER_ADMIN_MIGRATED'
     ORDER BY id DESC
     LIMIT 1`
  );

  return {
    status: 'ok' as const,
    dbPath: DB_PATH,
    lockedPolicy: {
      email: HARDCODED_SUPER_ADMIN.email,
      role: HARDCODED_SUPER_ADMIN.role,
      status: HARDCODED_SUPER_ADMIN.status,
      department: HARDCODED_SUPER_ADMIN.department,
      fullAuditTrailAccess: HARDCODED_SUPER_ADMIN.fullAuditTrailAccess,
      elevatedPrivileges: [...HARDCODED_SUPER_ADMIN.elevatedPrivileges],
    },
    migration,
    locksVerified,
    superAdmin,
    auditInitialization: auditInitialization
      ? {
          ...auditInitialization,
          details: auditInitialization.details ? JSON.parse(String(auditInitialization.details)) : null,
        }
      : null,
    latestMigrationAudit: latestMigrationAudit
      ? {
          ...latestMigrationAudit,
          details: latestMigrationAudit.details ? JSON.parse(String(latestMigrationAudit.details)) : null,
        }
      : null,
  };
}

const isCliEntrypoint =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliEntrypoint) {
  try {
    dotenv.config({ quiet: true });
    const report = initializeSuperAdminDatabase({ enforceLockedCredentials: true });
    console.log(JSON.stringify(report, null, 2));
  } catch (err: any) {
    console.error(
      JSON.stringify(
        {
          status: 'error',
          error: err?.message || 'Super-Admin database initialization failed',
        },
        null,
        2
      )
    );
    process.exit(1);
  }
}
