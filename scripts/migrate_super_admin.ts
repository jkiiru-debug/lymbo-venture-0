import { initializeSuperAdminDatabase } from '../src/config/superAdminInit.ts';
import {
  LEGACY_DEFAULT_ADMIN_EMAILS,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_ONLY_PERMS,
  getDb,
  queryAll,
} from '../src/db/lymboSqlite.ts';

/**
 * Database Migration Script:
 * Transitions from default settings (legacy admin@lymbo.local / lymboventures0@gmail.com
 * accounts, delegated audit/admin permissions, uninitialized audit trail) and locks
 * super-admin privileges, audit trail access, and elevated system rights exclusively
 * to jkiiru8251@gmail.com using LYMBO_ADMIN_PASSWORD (or preserving an existing scrypt hash).
 */
try {
  // Capture pre-migration baseline of default/legacy state if the staff table already exists
  const db = getDb();
  const preLegacyAdmins = queryAll<{ id: number; email: string }>(
    `SELECT id, email FROM staff WHERE LOWER(email) IN (${LEGACY_DEFAULT_ADMIN_EMAILS.map(() => '?').join(', ')})`,
    ...LEGACY_DEFAULT_ADMIN_EMAILS
  );
  const preOtherAdmins = queryAll<{ id: number; email: string }>(
    `SELECT id, email FROM staff WHERE role = 'admin' AND LOWER(email) != LOWER(?)`,
    SUPER_ADMIN_EMAIL
  );
  const preDelegatedRolePerms = queryAll<{ role: string; permission: string }>(
    `SELECT role, permission FROM role_permissions
     WHERE role != 'admin' AND permission IN (${SUPER_ADMIN_ONLY_PERMS.map(() => '?').join(', ')})`,
    ...SUPER_ADMIN_ONLY_PERMS
  );

  // Execute full idempotent transition & strict credential/trigger lock
  const report = initializeSuperAdminDatabase({ enforceLockedCredentials: true });

  console.log(
    JSON.stringify(
      {
        ...report,
        dbEngineReady: Boolean(db),
        transitionFromDefaults: {
          preMigrationLegacyAdminsFound: preLegacyAdmins.map((r) => r.email),
          preMigrationOtherAdminsFound: preOtherAdmins.map((r) => r.email),
          preMigrationDelegatedRolePermsFound: preDelegatedRolePerms.length,
          legacyAdminsRemovedNow: report.migration.removedLegacyEmails,
          demotedNonSuperAdminsNow: report.migration.demotedNonSuperAdmins,
          revokedDelegatedPrivilegesNow: report.migration.revokedDelegatedPrivileges,
        },
      },
      null,
      2
    )
  );
} catch (err: any) {
  console.error(
    JSON.stringify(
      {
        status: 'error',
        error: err?.message || 'Super-Admin migration failed',
      },
      null,
      2
    )
  );
  process.exit(1);
}
