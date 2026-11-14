import dotenv from 'dotenv';
import {
  DB_PATH,
  STAFF_PUBLIC_COLS,
  SUPER_ADMIN_EMAIL,
  getDb,
  migrateSuperAdmin,
  queryAll,
  queryOne,
} from '../src/db/lymboSqlite.ts';

dotenv.config();

function runMigration(): void {
  const db = getDb();
  const result = migrateSuperAdmin(db);

  const superAdmin = queryOne(
    `SELECT ${STAFF_PUBLIC_COLS} FROM staff WHERE LOWER(email) = LOWER(?)`,
    SUPER_ADMIN_EMAIL
  );
  const allStaff = queryAll(
    `SELECT id, full_name, email, role, status, department FROM staff ORDER BY id ASC`
  );
  const latestMigrationAudit = queryOne(
    `SELECT id, logged_at, actor_id, actor_name, actor_role, action, target_name, details
     FROM audit_logs
     WHERE action = 'SUPER_ADMIN_MIGRATED'
     ORDER BY id DESC
     LIMIT 1`
  );

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        dbPath: DB_PATH,
        migration: result,
        superAdmin,
        staffDirectoryCount: allStaff.length,
        staffDirectory: allStaff,
        latestMigrationAudit: latestMigrationAudit
          ? {
              ...latestMigrationAudit,
              details: latestMigrationAudit.details ? JSON.parse(String(latestMigrationAudit.details)) : null,
            }
          : null,
      },
      null,
      2
    )
  );
}

runMigration();
