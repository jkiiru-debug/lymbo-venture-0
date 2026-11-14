import { initializeSuperAdminDatabase } from '../src/config/superAdminInit.ts';

try {
  const report = initializeSuperAdminDatabase({ enforceLockedCredentials: true });
  console.log(JSON.stringify(report, null, 2));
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
