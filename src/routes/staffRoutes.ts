import { Router, type Response } from 'express';
import {
  ALL_PERMISSIONS,
  audit,
  auditSecurityAlert,
  DEPARTMENT_FOR_ROLE,
  effectivePermissions,
  execRun,
  hashPassword,
  isSuperAdminActor,
  isSuperAdminEmail,
  passwordProblem,
  queryAll,
  queryOne,
  sendOutboxEmail,
  STAFF_PUBLIC_COLS,
  staffPublic,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_ONLY_PERMS,
  VALID_ROLES,
  type StaffRow,
} from '../db/lymboSqlite.ts';
import {
  EMAIL_RE,
  handleSqliteError,
  requirePerm,
  requireSuperAdmin,
  type AuthedRequest,
} from './routeContext.ts';

function approveStaffHandler(req: AuthedRequest, res: Response): void {
  try {
    const sid = Number(req.params.id);
    const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
    if (!u) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    if (u.status !== 'pending_approval') {
      res.status(400).json({ error: 'Only verified accounts in pending_approval status can be approved' });
      return;
    }
    const role = String(req.body?.role || u.requested_position || '').trim();
    if (!VALID_ROLES.includes(role as (typeof VALID_ROLES)[number])) {
      res.status(400).json({ error: `role must be one of: ${VALID_ROLES.join(', ')}` });
      return;
    }
    if (role === 'admin' && !isSuperAdminEmail(u.email)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        sid,
        u.email,
        'staff',
        { severity: 'CRITICAL', attemptedRole: 'admin', endpoint: 'POST /api/staff/:id/approve' },
        req.actor
      );
      res.status(403).json({ error: `The super-admin role is reserved exclusively for ${SUPER_ADMIN_EMAIL}` });
      return;
    }
    if (role === 'admin' && !isSuperAdminActor(req.actor)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        sid,
        u.email,
        'staff',
        { severity: 'CRITICAL', attemptedRole: 'admin', endpoint: 'POST /api/staff/:id/approve' },
        req.actor
      );
      res.status(403).json({ error: `Only the Super-Admin (${SUPER_ADMIN_EMAIL}) can grant admin role` });
      return;
    }
    const dept = String(req.body?.department || '').trim() || u.department || DEPARTMENT_FOR_ROLE[role];
    execRun(
      `UPDATE staff SET status = 'active', role = ?, department = ?, approved_at = ?, approved_by = ? WHERE id = ?`,
      role,
      dept,
      new Date().toISOString().replace('T', ' ').slice(0, 19),
      req.actor!.name,
      sid
    );
    sendOutboxEmail(
      u.email,
      'Your Lymbo Ventures staff account is approved',
      'approval_confirmed',
      `Hello ${u.full_name}, your staff account has been approved with role "${role}" (${dept}). You can now sign in.`
    );
    audit('STAFF_APPROVED', sid, u.full_name, 'staff', { assignedRole: role, department: dept }, req.actor);
    res.json(staffPublic(sid));
  } catch (err) {
    handleSqliteError(res, err);
  }
}

function rejectStaffHandler(req: AuthedRequest, res: Response): void {
  try {
    const sid = Number(req.params.id);
    const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
    if (!u) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    if (isSuperAdminEmail(u.email)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        sid,
        u.email,
        'staff',
        { severity: 'CRITICAL', endpoint: 'POST /api/staff/:id/reject' },
        req.actor
      );
      res.status(403).json({ error: 'The protected Super-Admin account cannot be rejected' });
      return;
    }
    if (u.status !== 'pending_approval' && u.status !== 'pending_verification') {
      res.status(400).json({ error: 'Only pending registrations can be rejected' });
      return;
    }
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'A rejection reason is required' });
      return;
    }
    execRun("UPDATE staff SET status = 'rejected', rejection_reason = ? WHERE id = ?", reason, sid);
    sendOutboxEmail(
      u.email,
      'Your Lymbo Ventures staff application was not approved',
      'application_rejected',
      `Hello ${u.full_name}, your registration could not be approved. Reason: ${reason}`
    );
    audit('STAFF_REJECTED', sid, u.full_name, 'staff', { reason }, req.actor);
    res.json(staffPublic(sid));
  } catch (err) {
    handleSqliteError(res, err);
  }
}

export function createStaffRouter(): Router {
  const router = Router();

  router.get('/api/staff', requirePerm('staff:read'), (req, res) => {
    try {
      const where: string[] = [];
      const params: unknown[] = [];
      for (const k of ['status', 'role', 'department']) {
        if (typeof req.query[k] === 'string' && req.query[k]) {
          where.push(`${k} = ?`);
          params.push(req.query[k]);
        }
      }
      const sql = `SELECT ${STAFF_PUBLIC_COLS} FROM staff ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC`;
      res.json(queryAll(sql, ...(params as any[])));
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/staff', requirePerm('staff:edit'), (req: AuthedRequest, res) => {
    try {
      const { full_name, email, password, role, department } = req.body || {};
      const cleanName = String(full_name || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanName || !EMAIL_RE.test(cleanEmail) || !VALID_ROLES.includes(role)) {
        res.status(400).json({ error: 'full_name, valid email, and valid role are required' });
        return;
      }
      const pwErr = passwordProblem(password);
      if (pwErr) {
        res.status(400).json({ error: pwErr });
        return;
      }
      if (role === 'admin' && !isSuperAdminEmail(cleanEmail)) {
        auditSecurityAlert(
          'SECURITY_ALERT_PRIVILEGE_ESCALATION',
          req.actor?.id ?? null,
          cleanEmail,
          'staff',
          { severity: 'CRITICAL', attemptedRole: 'admin', endpoint: 'POST /api/staff' },
          req.actor
        );
        res.status(403).json({ error: `The super-admin role is reserved exclusively for ${SUPER_ADMIN_EMAIL}` });
        return;
      }
      if (role === 'admin' && !isSuperAdminActor(req.actor)) {
        auditSecurityAlert(
          'SECURITY_ALERT_PRIVILEGE_ESCALATION',
          req.actor?.id ?? null,
          cleanEmail,
          'staff',
          { severity: 'CRITICAL', attemptedRole: 'admin', endpoint: 'POST /api/staff' },
          req.actor
        );
        res.status(403).json({ error: `Only the Super-Admin (${SUPER_ADMIN_EMAIL}) can manage admin access` });
        return;
      }
      if (queryOne('SELECT id FROM staff WHERE email = ?', cleanEmail)) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }
      const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
      const dept = String(department || '').trim() || DEPARTMENT_FOR_ROLE[role];
      const r = execRun(
        `INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, verified_at, approved_at, approved_by)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
        cleanName,
        cleanEmail,
        hashPassword(password),
        role,
        role,
        dept,
        stamp,
        stamp,
        req.actor!.name
      );
      audit('STAFF_DIRECT_PROVISIONED', r.lastInsertRowid, cleanName, 'staff', { role, department: dept }, req.actor);
      res.status(201).json(staffPublic(r.lastInsertRowid));
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/staff/:id', requirePerm('staff:read'), (req, res) => {
    try {
      const sid = Number(req.params.id);
      const u = staffPublic(sid);
      if (!u) {
        res.status(404).json({ error: 'Staff member not found' });
        return;
      }
      const overridesRows = queryAll<{ permission: string; allowed: number }>(
        'SELECT permission, allowed FROM permission_overrides WHERE staff_id = ?',
        sid
      );
      const overrides: Record<string, boolean> = {};
      for (const r of overridesRows) {
        overrides[r.permission] = Boolean(r.allowed);
      }
      res.json({
        ...u,
        permission_overrides: overrides,
        permissions: effectivePermissions({ id: sid, role: u.role, email: u.email }),
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.put('/api/staff/:id', requirePerm('staff:edit'), (req: AuthedRequest, res) => {
    try {
      const sid = Number(req.params.id);
      const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
      if (!u) {
        res.status(404).json({ error: 'Staff member not found' });
        return;
      }
      if (isSuperAdminEmail(u.email) && !isSuperAdminActor(req.actor)) {
        auditSecurityAlert(
          'SECURITY_ALERT_PRIVILEGE_ESCALATION',
          sid,
          u.email,
          'staff',
          { severity: 'CRITICAL', endpoint: 'PUT /api/staff/:id' },
          req.actor
        );
        res.status(403).json({ error: 'Cannot modify the protected Super-Admin account' });
        return;
      }
      const changes: Record<string, unknown> = {};
      for (const col of ['full_name', 'department', 'avatar_url'] as const) {
        if (col in (req.body || {})) {
          execRun(`UPDATE staff SET ${col} = ? WHERE id = ?`, req.body[col], sid);
          changes[col] = req.body[col];
        }
      }
      if ('permission_overrides' in (req.body || {})) {
        const overrides = req.body.permission_overrides;
        if (!overrides || typeof overrides !== 'object' || Object.keys(overrides).some((p) => !ALL_PERMISSIONS.includes(p))) {
          res.status(400).json({ error: 'permission_overrides must map valid permissions to booleans' });
          return;
        }
        if (isSuperAdminEmail(u.email)) {
          res.status(403).json({ error: 'Super-Admin permissions cannot be overridden' });
          return;
        }
        if (
          Object.entries(overrides).some(
            ([perm, allowed]) => Boolean(allowed) && (SUPER_ADMIN_ONLY_PERMS as readonly string[]).includes(perm)
          )
        ) {
          auditSecurityAlert(
            'SECURITY_ALERT_PRIVILEGE_ESCALATION',
            sid,
            u.email,
            'staff',
            { severity: 'CRITICAL', attemptedOverrides: overrides, endpoint: 'PUT /api/staff/:id' },
            req.actor
          );
          res.status(403).json({ error: `Super-admin system rights are reserved exclusively for ${SUPER_ADMIN_EMAIL}` });
          return;
        }
        execRun('DELETE FROM permission_overrides WHERE staff_id = ?', sid);
        for (const [perm, allowed] of Object.entries(overrides)) {
          execRun(
            'INSERT INTO permission_overrides (staff_id, permission, allowed) VALUES (?, ?, ?)',
            sid,
            perm,
            allowed ? 1 : 0
          );
        }
        changes.permission_overrides = overrides;
      }
      if (!Object.keys(changes).length) {
        res.status(400).json({ error: 'Nothing to update' });
        return;
      }
      audit('STAFF_PROFILE_EDITED', sid, u.full_name, 'staff', changes, req.actor);
      res.json(staffPublic(sid));
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post(['/api/staff/:id/approve', '/api/admin/staff/:id/approve'], requirePerm('staff:approve'), approveStaffHandler);
  router.post(['/api/staff/:id/reject', '/api/admin/staff/:id/reject'], requirePerm('staff:approve'), rejectStaffHandler);

  router.put('/api/staff/:id/role', requirePerm('staff:edit'), (req: AuthedRequest, res) => {
    try {
      const sid = Number(req.params.id);
      const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
      if (!u) {
        res.status(404).json({ error: 'Staff member not found' });
        return;
      }
      if (u.id === req.actor!.id) {
        res.status(403).json({ error: 'You cannot change your own role' });
        return;
      }
      if (isSuperAdminEmail(u.email)) {
        auditSecurityAlert(
          'SECURITY_ALERT_PRIVILEGE_ESCALATION',
          sid,
          u.email,
          'staff',
          { severity: 'CRITICAL', endpoint: 'PUT /api/staff/:id/role' },
          req.actor
        );
        res.status(403).json({ error: 'The protected Super-Admin account role cannot be modified or demoted' });
        return;
      }
      const role = String(req.body?.role || '');
      if (!VALID_ROLES.includes(role as (typeof VALID_ROLES)[number])) {
        res.status(400).json({ error: `role must be one of: ${VALID_ROLES.join(', ')}` });
        return;
      }
      if (role === 'admin' || u.role === 'admin') {
        auditSecurityAlert(
          'SECURITY_ALERT_PRIVILEGE_ESCALATION',
          sid,
          u.email,
          'staff',
          { severity: 'CRITICAL', attemptedRole: role, endpoint: 'PUT /api/staff/:id/role' },
          req.actor
        );
        res.status(403).json({ error: `Super-admin rights are reserved exclusively for ${SUPER_ADMIN_EMAIL}` });
        return;
      }
      const dept = DEPARTMENT_FOR_ROLE[role] || u.department;
      execRun('UPDATE staff SET role = ?, department = ? WHERE id = ?', role, dept, sid);
      audit('ROLE_UPDATED', sid, u.full_name, 'staff', { from: u.role, to: role }, req.actor);
      res.json(staffPublic(sid));
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.put('/api/staff/:id/status', requirePerm('staff:edit'), (req: AuthedRequest, res) => {
    try {
      const sid = Number(req.params.id);
      const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
      if (!u) {
        res.status(404).json({ error: 'Staff member not found' });
        return;
      }
      if (u.id === req.actor!.id) {
        res.status(403).json({ error: 'You cannot suspend or alter your own status' });
        return;
      }
      if (isSuperAdminEmail(u.email)) {
        auditSecurityAlert(
          'SECURITY_ALERT_PRIVILEGE_ESCALATION',
          sid,
          u.email,
          'staff',
          { severity: 'CRITICAL', endpoint: 'PUT /api/staff/:id/status' },
          req.actor
        );
        res.status(403).json({ error: 'The protected Super-Admin account cannot be suspended' });
        return;
      }
      const nextStatus = String(req.body?.status || '');
      if (!['active', 'suspended'].includes(nextStatus) || !['active', 'suspended'].includes(u.status)) {
        res.status(400).json({ error: 'Only active or suspended accounts can be toggled between active and suspended' });
        return;
      }
      execRun('UPDATE staff SET status = ? WHERE id = ?', nextStatus, sid);
      if (nextStatus === 'suspended') {
        execRun('DELETE FROM sessions WHERE staff_id = ?', sid);
      }
      audit('STATUS_CHANGED', sid, u.full_name, 'staff', { from: u.status, to: nextStatus }, req.actor);
      res.json(staffPublic(sid));
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.put('/api/staff/:id/password', requirePerm('staff:edit'), (req: AuthedRequest, res) => {
    try {
      const sid = Number(req.params.id);
      const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
      if (!u) {
        res.status(404).json({ error: 'Staff member not found' });
        return;
      }
      if (isSuperAdminEmail(u.email) && !isSuperAdminActor(req.actor)) {
        auditSecurityAlert(
          'SECURITY_ALERT_PRIVILEGE_ESCALATION',
          sid,
          u.email,
          'staff',
          { severity: 'CRITICAL', endpoint: 'PUT /api/staff/:id/password' },
          req.actor
        );
        res.status(403).json({ error: 'Only the Super-Admin can update the Super-Admin password' });
        return;
      }
      const pwErr = passwordProblem(req.body?.password);
      if (pwErr) {
        res.status(400).json({ error: pwErr });
        return;
      }
      execRun(
        'UPDATE staff SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?',
        hashPassword(req.body.password),
        sid
      );
      execRun('DELETE FROM sessions WHERE staff_id = ?', sid);
      audit('PASSWORD_RESET_COMPLETED', sid, u.full_name, 'staff', { by: 'administrator' }, req.actor);
      res.json({ message: 'Password reset; staff member must log in again' });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/staff/:id/audit', requireSuperAdmin, (req, res) => {
    try {
      const sid = String(req.params.id);
      const logs = queryAll('SELECT * FROM audit_logs WHERE target_id = ? ORDER BY id DESC LIMIT 200', sid).map((r: any) => ({
        ...r,
        details: r.details ? JSON.parse(r.details) : null,
      }));
      res.json(logs);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/role-permissions', requirePerm('staff:read'), (_req, res) => {
    try {
      res.json(queryAll('SELECT * FROM role_permissions ORDER BY role, permission'));
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  return router;
}
