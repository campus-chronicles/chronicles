import { Router } from 'express';
import { z } from 'zod';
import { q, tx } from '../db';
import { AppError, audit, deny, parse, publicUser, requireAuth, requirePerm, toPerson, wrap } from '../http';
import { DEFAULT_ADMIN_PERMS, MAX_ADDITIONAL_DEV, MAX_JUNIOR, PERMISSION_KEYS, ROLES, accountRemovalDenial, permissionEditDenial, roleChangeDenial } from '../policy';

export const users = Router();
export const admin = Router();
export const history = Router();
const uid = z.string().uuid();
const target = async (c: { query: Function }, id: string, lock = true) => {
  const r = (await c.query(`SELECT * FROM users WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [uuidOr404(id)])).rows[0];
  if (!r) throw new AppError(404, 'User not found');
  return r;
};
const uuidOr404 = (id: string) => { if (!uid.safeParse(id).success) throw new AppError(404, 'User not found'); return id; };
const counts = async (c: { query: Function }) => {
  const r = (await c.query(`SELECT count(*) FILTER (WHERE role='dev' AND NOT is_original_dev)::int AS additional_dev, count(*) FILTER (WHERE role='dev')::int AS dev,
    count(*) FILTER (WHERE role='junior')::int AS junior FROM users WHERE active`)).rows[0];
  return { additionalDev: r.additional_dev as number, dev: r.dev as number, junior: r.junior as number };
};

users.use(requireAuth);
users.get('/', requirePerm('manageUsers'), wrap(async (_req, res) => {
  res.json({ items: (await q('SELECT * FROM users ORDER BY created_at DESC LIMIT 1000')).map(publicUser) });
}));

users.patch('/:id/role', requirePerm('manageUsers'), wrap(async (req, res) => {
  const b = parse(z.object({ role: z.enum(ROLES as [string, ...string[]]) }), req.body);
  const result = await tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(727276)'); // serialises role changes so limits can't be raced
    const t = await target(c, req.params.id);
    deny(roleChangeDenial(req.user!, toPerson(t), b.role as any, await counts(c)));
    const perms = b.role === 'admin' ? JSON.stringify(DEFAULT_ADMIN_PERMS) : '{}';
    await c.query('UPDATE users SET role = $2, permissions = $3::jsonb, updated_at = now() WHERE id = $1', [t.id, b.role, perms]);
    return t;
  });
  await audit(req.user!, 'Changed role', 'user', result.id, `${result.email}: ${result.role} -> ${b.role}`);
  res.json({ message: 'Role updated' });
}));

users.patch('/:id/permissions', wrap(async (req, res) => {
  const b = parse(z.object({ permissions: z.object(Object.fromEntries(PERMISSION_KEYS.map((k) => [k, z.boolean()]))).strict() }), req.body);
  const t = await tx(async (c) => {
    const row = await target(c, req.params.id);
    deny(permissionEditDenial(req.user!, toPerson(row)));
    await c.query('UPDATE users SET permissions = $2::jsonb, updated_at = now() WHERE id = $1', [row.id, JSON.stringify(b.permissions)]);
    return row;
  });
  await audit(req.user!, 'Changed admin permissions', 'user', t.id, `${t.email}: ${JSON.stringify(b.permissions)}`);
  res.json({ message: 'Permissions updated' });
}));

async function removal(req: any, res: any, kind: 'status' | 'delete') {
  const active = kind === 'status' ? parse(z.object({ active: z.boolean() }), req.body).active : false;
  const t = await tx(async (c) => {
    const row = await target(c, req.params.id);
    deny(accountRemovalDenial(req.user, toPerson(row)));
    if (kind === 'delete') await c.query('DELETE FROM users WHERE id = $1', [row.id]);
    else {
      await c.query('UPDATE users SET active = $2, updated_at = now() WHERE id = $1', [row.id, active]);
      if (!active) await c.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [row.id]);
    }
    return row;
  });
  await audit(req.user, kind === 'delete' ? 'Deleted account' : `Set account active=${active}`, 'user', t.id, t.email);
  res.json({ message: kind === 'delete' ? 'Account deleted' : 'Account status updated' });
}
users.patch('/:id/status', requirePerm('manageUsers'), wrap((req, res) => removal(req, res, 'status')));
users.delete('/:id', requirePerm('manageUsers'), wrap((req, res) => removal(req, res, 'delete')));

users.get('/:id/history', requirePerm('viewHistory'), wrap(async (req, res) => {
  const t = await target({ query: (s: string, p: unknown[]) => q(s, p).then((rows) => ({ rows })) }, req.params.id, false);
  const rows = await q(`SELECT h.story_id, h.read_at, s.title FROM reading_history h JOIN stories s ON s.id = h.story_id WHERE h.user_id = $1 ORDER BY h.read_at DESC LIMIT 500`, [t.id]);
  await audit(req.user!, 'Viewed reading history', 'user', t.id, t.email);
  res.json({ user: publicUser(t), items: rows.map((r) => ({ contentId: r.story_id, title: r.title, readAt: r.read_at })) });
}));

// ---- Admin ----
admin.use(requireAuth);
admin.get('/activity', requirePerm('viewActivity'), wrap(async (req, res) => {
  const limit = Math.max(1, Math.min(Number(req.query.limit) || 100, 500));
  const rows = await q('SELECT * FROM audit_log ORDER BY id DESC LIMIT $1', [limit]);
  res.json({ items: rows.map((r) => ({ actor: r.actor_email, role: r.actor_role, action: r.action, target: r.target_type ? `${r.target_type}:${r.target_id ?? ''}` : '', detail: r.detail, at: r.created_at })) });
}));
admin.get('/limits', requirePerm('manageUsers'), wrap(async (_req, res) => {
  const c = await counts({ query: (s: string, p: unknown[]) => q(s, p).then((rows) => ({ rows })) });
  res.json({ dev: { used: c.dev, max: MAX_ADDITIONAL_DEV + 1, additionalUsed: c.additionalDev, additionalMax: MAX_ADDITIONAL_DEV }, junior: { used: c.junior, max: MAX_JUNIOR } });
}));

// ---- Own reading history (synchronised across devices) ----
history.use(requireAuth);
history.get('/', wrap(async (req, res) => {
  const rows = await q(`SELECT h.story_id, h.read_at, s.title, s.status FROM reading_history h JOIN stories s ON s.id = h.story_id
    WHERE h.user_id = $1 AND s.status = 'PUBLISHED' ORDER BY h.read_at DESC LIMIT 200`, [req.user!.id]);
  res.json({ items: rows.map((r) => ({ storyId: r.story_id, title: r.title, readAt: r.read_at })) });
}));
history.post('/', wrap(async (req, res) => {
  const b = parse(z.object({ storyId: z.string().uuid() }), req.body);
  const rows = await q(`INSERT INTO reading_history(user_id, story_id) SELECT $1, id FROM stories WHERE id = $2 AND status = 'PUBLISHED'
    AND NOT EXISTS (SELECT 1 FROM reading_history h WHERE h.user_id = $1 AND h.story_id = $2 AND h.read_at > now() - interval '10 minutes') RETURNING id`, [req.user!.id, b.storyId]);
  res.status(rows.length ? 201 : 200).json({ recorded: rows.length > 0 });
}));
