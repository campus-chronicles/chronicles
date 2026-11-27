import { NextFunction, Request, RequestHandler, Response } from 'express';
import { z, ZodTypeAny } from 'zod';
import { q } from './db';
import { Denial, PermKey, Perms, Person, Role, can } from './policy';
import { verifyAccess } from './security';

export class AppError extends Error { constructor(public status: number, message: string) { super(message); } }
export const deny = (d: Denial | null) => { if (d) throw new AppError(d.status, d.message); };
export const wrap = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => (req, res, next) => { fn(req, res).catch(next); };
export const parse = <T extends ZodTypeAny>(schema: T, data: unknown): z.infer<T> => {
  const r = schema.safeParse(data);
  if (!r.success) throw new AppError(422, r.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '));
  return r.data;
};

export interface AuthUser extends Person { email: string; name: string; active: boolean; emailVerified: boolean; createdAt: string; lastSeen: string | null; sessionId: string }
declare module 'express-serve-static-core' { interface Request { user?: AuthUser } }

export const publicUser = (u: any) => ({
  id: u.id, email: u.email, name: u.name, role: u.role as Role, permissions: u.permissions as Perms, active: u.active,
  emailVerified: !!u.email_verified_at || u.emailVerified === true, isOriginal: u.is_original_dev ?? u.isOriginal ?? false,
  createdAt: u.created_at ?? u.createdAt, lastSeen: u.last_seen_at ?? u.lastSeen ?? null,
});
export const toPerson = (r: any): Person => ({ id: r.id, role: r.role, permissions: r.permissions ?? {}, isOriginal: !!r.is_original_dev });

async function load(req: Request): Promise<AuthUser | null> {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return null;
  let claims; try { claims = verifyAccess(h.slice(7)); } catch { throw new AppError(401, 'Invalid or expired session'); }
  // Role/permissions/active are read from the database on every request, so changes apply immediately.
  const rows = await q(`SELECT u.*, s.id AS sid FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.active`, [claims.sid, claims.sub]);
  if (!rows[0]) throw new AppError(401, 'Session ended');
  const u = rows[0];
  q('UPDATE users SET last_seen_at = now() WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval \'5 minutes\')', [u.id]).catch(() => {});
  return { ...toPerson(u), email: u.email, name: u.name, active: u.active, emailVerified: !!u.email_verified_at, createdAt: u.created_at, lastSeen: u.last_seen_at, sessionId: u.sid };
}
export const optionalAuth: RequestHandler = (req, _res, next) => { load(req).then((u) => { if (u) req.user = u; next(); }, next); };
export const requireAuth: RequestHandler = (req, _res, next) => { load(req).then((u) => { if (!u) throw new AppError(401, 'Authentication required'); req.user = u; next(); }).catch(next); };
export const requirePerm = (p: PermKey): RequestHandler => (req, _res, next) => next(req.user && can(req.user, p) ? undefined : new AppError(403, 'Your role does not have permission for this action.'));

export async function audit(actor: AuthUser | null, action: string, targetType?: string, targetId?: string, detail = '') {
  await q('INSERT INTO audit_log(actor_id, actor_email, actor_role, action, target_type, target_id, detail) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [actor?.id ?? null, actor?.email ?? 'system', actor?.role ?? 'system', action, targetType ?? null, targetId ?? null, detail.slice(0, 1000)]);
}

export const errorHandler = (err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) return res.status(err.status).json({ detail: err.message });
  if (err?.type === 'entity.too.large') return res.status(413).json({ detail: 'Request too large' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ detail: 'Malformed JSON' });
  if (err?.message === 'Origin not allowed') return res.status(403).json({ detail: 'Origin not allowed' });
  console.error('Unhandled error:', err?.message ?? err);
  res.status(500).json({ detail: 'Something went wrong. Please try again.' });
};
