import crypto from 'node:crypto';
import { Router } from 'express';
import { HARDCODED_SUPER_ADMIN, verifySuperAdminLockState } from '../config/superAdminInit.ts';
import {
  audit,
  auditSecurityAlert,
  buildFrontendUserPayload,
  DEPARTMENT_FOR_ROLE,
  DUMMY_HASH,
  execRun,
  hashPassword,
  isSuperAdminEmail,
  LOCK_MINUTES,
  MAX_FAILED_LOGINS,
  MOMBASA_DELIVERY_AREAS,
  nowStr,
  passwordProblem,
  queryOne,
  sendOutboxEmail,
  SESSION_MINUTES,
  sha256Hex,
  staffPublic,
  SUPER_ADMIN_EMAIL,
  VALID_ROLES,
  verifyPassword,
  verifySessionSuperAdmin,
  type ActorContext,
  type StaffRow,
} from '../db/lymboSqlite.ts';
import {
  dispatchEmailMessage,
  getEmailTransportStatus,
  resolveConfiguredFromEmail,
} from '../services/emailService.ts';
import { authLoginSchema, validateBody } from '../validation/schemas.ts';
import {
  adminConfigGuard,
  authRateLimiter,
  clearSessionCookie,
  EMAIL_RE,
  getClientMeta,
  handleSqliteError,
  requireAuth,
  resolveActor,
  setSessionCookie,
  type AuthedRequest,
} from './routeContext.ts';

function buildAdminConfigPayload() {
  return {
    lockedSuperAdminEmail: HARDCODED_SUPER_ADMIN.email,
    lockedRole: HARDCODED_SUPER_ADMIN.role,
    fullAuditTrailAccess: HARDCODED_SUPER_ADMIN.fullAuditTrailAccess,
    elevatedPrivileges: [...HARDCODED_SUPER_ADMIN.elevatedPrivileges],
    locksVerified: verifySuperAdminLockState(),
    deliveryAreas: MOMBASA_DELIVERY_AREAS,
  };
}

export function createAuthRouter(): Router {
  const router = Router();

  router.post('/api/staff/register', authRateLimiter, (req, res) => {
    try {
      const { full_name, email, password, requested_position = 'sales_officer', department } = req.body || {};
      const cleanName = String(full_name || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const position = String(requested_position || 'sales_officer').trim();

      if (!cleanName || !EMAIL_RE.test(cleanEmail)) {
        res.status(400).json({ error: 'full_name and a valid email are required' });
        return;
      }
      const pwErr = passwordProblem(password);
      if (pwErr) {
        res.status(400).json({ error: pwErr });
        return;
      }
      const allowedPositions = VALID_ROLES.filter((r) => r !== 'admin');
      if (!allowedPositions.includes(position as (typeof allowedPositions)[number])) {
        res.status(400).json({ error: `requested_position must be one of: ${allowedPositions.join(', ')}` });
        return;
      }
      if (queryOne('SELECT id FROM staff WHERE email = ?', cleanEmail)) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }

      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      const dept = String(department || '').trim() || DEPARTMENT_FOR_ROLE[position] || 'Operations';
      const meta = getClientMeta(req);

      const insertRes = execRun(
        `INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, verification_code, verification_expires_at)
         VALUES (?, ?, ?, 'unassigned', ?, ?, 'pending_verification', ?, ?)`,
        cleanName,
        cleanEmail,
        hashPassword(password),
        position,
        dept,
        code,
        nowStr(0, 1)
      );

      const verifySubject = 'Verify your Lymbo Ventures staff account';
      const verifyBody = `Hello ${cleanName}, your 6-digit verification code is ${code}. It expires in 24 hours.`;
      sendOutboxEmail(cleanEmail, verifySubject, 'verification_code', verifyBody);
      const transportStatus = getEmailTransportStatus();
      if (transportStatus.configured) {
        void dispatchEmailMessage({
          toEmail: cleanEmail,
          fromEmail: resolveConfiguredFromEmail(),
          subject: verifySubject,
          textBody: verifyBody,
        });
      }

      audit(
        'STAFF_REGISTERED',
        insertRes.lastInsertRowid,
        cleanName,
        'staff',
        { requested_position: position, email: cleanEmail },
        { id: insertRes.lastInsertRowid, name: cleanName, role: 'unassigned', ip: meta.ip, ua: meta.ua }
      );

      const responseBody: Record<string, unknown> = {
        message: 'Registered. Verify your email with the 6-digit code, then await administrator approval.',
        email: cleanEmail,
        status: 'pending_verification',
      };
      if (!transportStatus.configured) {
        responseBody.simulatedOutboxCode = code;
      }

      res.status(201).json(responseBody);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/staff/verify', authRateLimiter, (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const code = String(req.body?.code || '').trim();
      const u = queryOne<StaffRow>('SELECT * FROM staff WHERE email = ?', email);

      let codeMatch = false;
      if (u && u.verification_code && code.length === u.verification_code.length) {
        codeMatch = crypto.timingSafeEqual(Buffer.from(code), Buffer.from(u.verification_code));
      }

      if (
        !u ||
        u.status !== 'pending_verification' ||
        !codeMatch ||
        (u.verification_expires_at || '') < nowStr()
      ) {
        res.status(400).json({ error: 'Invalid or expired 6-digit verification code' });
        return;
      }

      execRun(
        `UPDATE staff
         SET status = 'pending_approval',
             role = 'unassigned',
             verified_at = ?,
             verification_code = NULL,
             verification_expires_at = NULL
         WHERE id = ?`,
        nowStr(),
        u.id
      );

      const meta = getClientMeta(req);
      audit(
        'EMAIL_VERIFIED',
        u.id,
        u.full_name,
        'staff',
        { new_status: 'pending_approval' },
        { id: u.id, name: u.full_name, role: 'unassigned', ip: meta.ip, ua: meta.ua }
      );

      res.status(200).json({
        message: 'Email verified. Your account is now awaiting administrator review and role assignment.',
        status: 'pending_approval',
        email: u.email,
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/auth/login', authRateLimiter, validateBody(authLoginSchema), (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const meta = getClientMeta(req);

      const u = queryOne<StaffRow>('SELECT * FROM staff WHERE email = ?', email);
      if (!u) {
        verifyPassword(password, DUMMY_HASH);
        audit(
          'AUTH_LOGIN_BLOCKED',
          null,
          email || 'unknown',
          'auth',
          { reason: 'unknown email' },
          { id: null, name: 'anonymous', role: 'anonymous', ip: meta.ip, ua: meta.ua }
        );
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const actor: ActorContext = {
        id: u.id,
        name: u.full_name,
        email: u.email,
        role: u.role,
        isSuperAdmin: isSuperAdminEmail(u.email) && u.role === 'admin',
        ip: meta.ip,
        ua: meta.ua,
      };

      if (u.locked_until && u.locked_until > nowStr()) {
        audit('AUTH_LOGIN_BLOCKED', u.id, u.full_name, 'auth', { reason: 'account locked' }, actor);
        res.status(429).json({ error: 'Too many failed login attempts. Try again in 15 minutes.' });
        return;
      }

      if (!verifyPassword(password, u.password_hash || '')) {
        const failed = (u.failed_logins || 0) + 1;
        const locked = failed >= MAX_FAILED_LOGINS ? nowStr(LOCK_MINUTES) : null;
        execRun(
          'UPDATE staff SET failed_logins = ?, locked_until = ? WHERE id = ?',
          locked ? 0 : failed,
          locked,
          u.id
        );
        audit(
          'AUTH_LOGIN_BLOCKED',
          u.id,
          u.full_name,
          'auth',
          { reason: 'wrong password', locked: Boolean(locked) },
          actor
        );
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      if (u.status !== 'active') {
        audit('AUTH_LOGIN_BLOCKED', u.id, u.full_name, 'auth', { reason: u.status }, actor);
        const messages: Record<string, string> = {
          pending_verification: 'Verify your email address with your 6-digit code first.',
          pending_approval: 'Your account is awaiting administrator approval.',
          rejected: u.rejection_reason
            ? `Your registration was not approved: ${u.rejection_reason}`
            : 'Your registration was not approved.',
          suspended: 'Your account has been suspended by an administrator.',
        };
        res.status(403).json({
          error: messages[u.status] || 'Account is not active.',
          status: u.status,
        });
        return;
      }

      const token = crypto.randomBytes(32).toString('base64url');
      const tokenHash = sha256Hex(token);
      execRun(
        'INSERT INTO sessions (token_hash, staff_id, expires_at) VALUES (?, ?, ?)',
        tokenHash,
        u.id,
        nowStr(SESSION_MINUTES)
      );
      execRun(
        'UPDATE staff SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?',
        nowStr(),
        u.id
      );
      audit('AUTH_LOGIN_SUCCESS', u.id, u.full_name, 'auth', null, actor);

      setSessionCookie(req, res, token, SESSION_MINUTES);
      const pub = staffPublic(u.id)!;
      res.json({
        token,
        expires_in_minutes: SESSION_MINUTES,
        user: buildFrontendUserPayload(pub),
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/auth/logout', (req: AuthedRequest, res) => {
    try {
      const actor = resolveActor(req);
      if (actor?.tokenHash) {
        execRun('DELETE FROM sessions WHERE token_hash = ?', actor.tokenHash);
        audit('AUTH_LOGOUT', actor.id, actor.name, 'auth', null, actor);
      }
      clearSessionCookie(req, res);
      res.json({ message: 'Logged out' });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    try {
      const actor = req.actor!;
      if (actor.id === null) {
        res.json(
          buildFrontendUserPayload({
            id: null,
            full_name: actor.name,
            role: actor.role,
            status: 'active',
          })
        );
        return;
      }
      const pub = staffPublic(actor.id);
      if (!pub) {
        res.status(401).json({ error: 'Account no longer exists' });
        return;
      }
      res.json(buildFrontendUserPayload(pub));
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/admin/me', (req, res) => {
    try {
      const actor = resolveActor(req);
      if (!actor) {
        res.status(401).json({ authenticated: false, user: null });
        return;
      }
      if (actor.id === null) {
        res.json({
          authenticated: true,
          user: buildFrontendUserPayload({
            id: null,
            full_name: actor.name,
            role: actor.role,
            status: 'active',
          }),
        });
        return;
      }
      const pub = staffPublic(actor.id);
      if (!pub) {
        res.status(401).json({ authenticated: false, user: null });
        return;
      }
      res.json({
        authenticated: true,
        user: buildFrontendUserPayload(pub),
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    try {
      const actor = req.actor!;
      if (actor.id === null) {
        res.status(400).json({ error: 'Not available for API key authentication' });
        return;
      }
      const { old_password, new_password } = req.body || {};
      const u = queryOne<{ password_hash: string }>('SELECT password_hash FROM staff WHERE id = ?', actor.id);
      if (!u || !verifyPassword(String(old_password || ''), u.password_hash)) {
        res.status(400).json({ error: 'Current password is incorrect' });
        return;
      }
      const pwErr = passwordProblem(new_password);
      if (pwErr) {
        res.status(400).json({ error: pwErr });
        return;
      }
      execRun('UPDATE staff SET password_hash = ? WHERE id = ?', hashPassword(new_password), actor.id);
      if (actor.tokenHash) {
        execRun('DELETE FROM sessions WHERE staff_id = ? AND token_hash != ?', actor.id, actor.tokenHash);
      }
      audit('PASSWORD_RESET_COMPLETED', actor.id, actor.name, 'staff', { by: 'self' }, actor);
      res.json({ message: 'Password updated successfully' });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/security/session-verify', (req, res) => {
    try {
      const actor = resolveActor(req);
      const verification = verifySessionSuperAdmin(actor);
      const screen = typeof req.query.screen === 'string' ? req.query.screen.trim().slice(0, 100) : null;

      if (actor && !verification.verified && screen) {
        auditSecurityAlert(
          'SECURITY_ALERT_ADMIN_SCREEN_ACCESS',
          actor.id ?? null,
          screen,
          'security',
          {
            severity: ['audit', 'backups', 'outbox', 'staff'].includes(screen.toLowerCase()) ? 'HIGH' : 'MEDIUM',
            attemptedScreen: screen,
          },
          actor
        );
      }

      res.json({
        authenticated: Boolean(actor),
        superAdminVerified: verification.verified,
        expectedSuperAdminEmail: verification.expectedSuperAdminEmail,
        sessionEmail: verification.sessionEmail,
        sessionRole: verification.sessionRole,
        reason: verification.reason,
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/security/audit-alert', (req, res) => {
    try {
      const meta = getClientMeta(req);
      const resolved = resolveActor(req);
      const actor: ActorContext = resolved || {
        id: null,
        name: 'Unauthenticated Visitor',
        role: 'anonymous',
        ip: meta.ip,
        ua: meta.ua,
      };

      const verification = verifySessionSuperAdmin(resolved);
      if (verification.verified) {
        res.json({
          alertLogged: false,
          superAdminVerified: true,
          expectedSuperAdminEmail: verification.expectedSuperAdminEmail,
        });
        return;
      }

      const attemptedScreen = String(req.body?.attemptedScreen || 'unknown').trim().slice(0, 120);
      const requiredPermission = req.body?.requiredPermission ? String(req.body.requiredPermission).trim().slice(0, 80) : null;
      const alertType = req.body?.type === 'privilege_escalation' ? 'privilege_escalation' : 'admin_screen_access';
      const reason = req.body?.reason ? String(req.body.reason).trim().slice(0, 160) : verification.reason;

      const action =
        alertType === 'privilege_escalation'
          ? 'SECURITY_ALERT_PRIVILEGE_ESCALATION'
          : 'SECURITY_ALERT_ADMIN_SCREEN_ACCESS';

      auditSecurityAlert(
        action,
        actor.id ?? null,
        attemptedScreen,
        'security',
        {
          severity: alertType === 'privilege_escalation' ? 'CRITICAL' : 'HIGH',
          attemptedScreen,
          requiredPermission,
          alertType,
          reason,
        },
        actor
      );

      res.status(201).json({
        alertLogged: true,
        superAdminVerified: false,
        action,
        expectedSuperAdminEmail: verification.expectedSuperAdminEmail,
        sessionEmail: verification.sessionEmail,
        sessionRole: verification.sessionRole,
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.use('/admin/config', adminConfigGuard);
  router.use('/api/admin/config', adminConfigGuard);

  router.get('/api/admin/config', (req: AuthedRequest, res) => {
    try {
      audit('ADMIN_CONFIG_ACCESSED', req.actor?.id ?? null, '/api/admin/config', 'admin_config', { method: 'GET' }, req.actor);
      res.json(buildAdminConfigPayload());
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.put('/api/admin/config', (req: AuthedRequest, res) => {
    res.status(403).json({
      error: `Hardened Super-Admin policy is immutable: privileges, audit logs, and system rights remain exclusively locked to ${SUPER_ADMIN_EMAIL}.`,
      actor: req.actor?.email || SUPER_ADMIN_EMAIL,
    });
  });

  router.get(['/admin/config', '/admin/config/*'], (req: AuthedRequest, res, next) => {
    try {
      audit('ADMIN_CONFIG_ACCESSED', req.actor?.id ?? null, req.originalUrl, 'admin_config', { method: 'GET' }, req.actor);
      if (req.query.format !== 'json' && req.accepts(['html', 'json']) === 'html') {
        next();
        return;
      }
      res.json(buildAdminConfigPayload());
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  return router;
}
