import { Router } from 'express';
import { z } from 'zod';
import { q, tx } from '../db';
import { AppError, audit, optionalAuth, parse, requireAuth, wrap } from '../http';
import { can } from '../policy';

export const stories = Router();
const TOPICS = ['campus', 'science', 'tech', 'clubs', 'sports', 'arts'] as const;
const storySchema = z.object({
  kind: z.enum(['story', 'article']).default('story'),
  title: z.string().trim().min(3).max(120),
  hook: z.string().trim().max(300).default(''),
  body: z.array(z.string().trim().min(1).max(10000)).min(1).max(100),
  topic: z.enum(TOPICS),
  author: z.string().trim().min(1).max(80).optional(),
  status: z.enum(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED']).optional(), // honoured for moderators only
});
const out = (r: any) => ({ id: r.id, kind: r.kind, title: r.title, hook: r.hook, body: r.body, topic: r.topic, author: r.author_name, status: r.status, submittedBy: r.submitted_by, createdAt: r.created_at, updatedAt: r.updated_at, publishedAt: r.published_at });
const uuid = z.string().uuid();
const idOf = (v: unknown) => { const r = uuid.safeParse(v); if (!r.success) throw new AppError(404, 'Story not found'); return r.data; };

// Public: published stories only.
stories.get('/', wrap(async (req, res) => {
  const kind = req.query.kind === 'article' || req.query.kind === 'story' ? req.query.kind : null;
  const rows = await q(`SELECT * FROM stories WHERE status = 'PUBLISHED' AND ($1::text IS NULL OR kind = $1) ORDER BY COALESCE(published_at, created_at) DESC LIMIT 500`, [kind]);
  res.json({ items: rows.map(out) });
}));

// Moderators: every story regardless of status.
stories.get('/all', requireAuth, wrap(async (req, res) => {
  if (!can(req.user!, 'manageStories')) throw new AppError(403, 'Your role does not have permission for this action.');
  res.json({ items: (await q('SELECT * FROM stories ORDER BY created_at DESC LIMIT 1000')).map(out) });
}));

stories.get('/mine', requireAuth, wrap(async (req, res) => {
  const rows = await q(`SELECT s.*, (SELECT note FROM story_moderation m WHERE m.story_id = s.id ORDER BY m.created_at DESC LIMIT 1) AS last_note
    FROM stories s WHERE s.submitted_by = $1 ORDER BY s.created_at DESC`, [req.user!.id]);
  res.json({ items: rows.map((r) => ({ ...out(r), moderationNote: r.last_note ?? '' })) });
}));

stories.get('/:id', optionalAuth, wrap(async (req, res) => {
  const [s] = await q('SELECT * FROM stories WHERE id = $1', [idOf(req.params.id)]);
  const u = req.user;
  const visible = s && (s.status === 'PUBLISHED' || (u && (s.submitted_by === u.id || can(u, 'manageStories'))));
  if (!visible) throw new AppError(404, 'Story not found');
  res.json(out(s));
}));

// Submission: ALWAYS pending for regular submitters. Status in the body is ignored unless the caller may moderate.
stories.post('/', requireAuth, wrap(async (req, res) => {
  const b = parse(storySchema, req.body);
  const mod = can(req.user!, 'manageStories');
  const status = mod ? (b.status ?? 'PUBLISHED') : 'PENDING_REVIEW';
  const kind = mod ? b.kind : 'story';
  const author = mod ? (b.author ?? req.user!.name) : req.user!.name;
  const hook = b.hook || b.body.join(' ').slice(0, 120);
  const [s] = await q(`INSERT INTO stories(kind, title, hook, body, topic, author_name, status, submitted_by, published_at)
    VALUES($1,$2,$3,$4::jsonb,$5,$6,$7,$8, CASE WHEN $7 = 'PUBLISHED' THEN now() END) RETURNING *`,
    [kind, b.title, hook, JSON.stringify(b.body), b.topic, author, status, req.user!.id]);
  await audit(req.user!, mod ? 'Created story' : 'Submitted story for review', 'story', s.id, b.title);
  res.status(201).json(out(s));
}));

// Editing: moderators edit anything; owners may revise their own unpublished work (which returns it to review).
stories.put('/:id', requireAuth, wrap(async (req, res) => {
  const id = idOf(req.params.id); const b = parse(storySchema, req.body); const u = req.user!;
  const mod = can(u, 'manageStories');
  const row = await tx(async (c) => {
    const cur = (await c.query('SELECT * FROM stories WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!cur) throw new AppError(404, 'Story not found');
    if (!mod && (cur.submitted_by !== u.id || !['PENDING_REVIEW', 'REJECTED', 'DRAFT'].includes(cur.status))) throw new AppError(403, 'You cannot edit this story.');
    const status = mod ? (b.status ?? cur.status) : 'PENDING_REVIEW';
    return (await c.query(`UPDATE stories SET kind = $2, title = $3, hook = $4, body = $5::jsonb, topic = $6, author_name = $7, status = $8, updated_at = now(),
        published_at = CASE WHEN $8 = 'PUBLISHED' THEN COALESCE(published_at, now()) ELSE NULL END WHERE id = $1 RETURNING *`,
      [id, mod ? b.kind : 'story', b.title, b.hook || b.body.join(' ').slice(0, 120), JSON.stringify(b.body), b.topic, mod ? (b.author ?? cur.author_name) : cur.author_name, status])).rows[0];
  });
  await audit(u, mod ? 'Edited story' : 'Revised own submission', 'story', id, b.title);
  res.json(out(row));
}));

stories.delete('/:id', requireAuth, wrap(async (req, res) => {
  const id = idOf(req.params.id); const u = req.user!;
  const [cur] = await q('SELECT submitted_by, status, title FROM stories WHERE id = $1', [id]);
  if (!cur) throw new AppError(404, 'Story not found');
  if (!can(u, 'manageStories') && !(cur.submitted_by === u.id && cur.status !== 'PUBLISHED')) throw new AppError(403, 'You cannot delete this story.');
  await q('DELETE FROM stories WHERE id = $1', [id]);
  await audit(u, 'Deleted story', 'story', id, cur.title);
  res.json({ message: 'Deleted' });
}));

// ---- Moderation ----
export const moderation = Router();
moderation.use(requireAuth, (req, _res, next) => next(can(req.user!, 'manageStories') ? undefined : new AppError(403, 'Your role does not have permission for this action.')));

moderation.get('/queue', wrap(async (req, res) => {
  const status = ['PENDING_REVIEW', 'REJECTED', 'PUBLISHED'].includes(String(req.query.status)) ? String(req.query.status) : 'PENDING_REVIEW';
  const rows = await q(`SELECT s.*, u.name AS submitter_name, u.email AS submitter_email FROM stories s LEFT JOIN users u ON u.id = s.submitted_by
    WHERE s.status = $1 ORDER BY s.created_at ASC LIMIT 200`, [status]);
  res.json({ items: rows.map((r) => ({ ...out(r), submitterName: r.submitter_name, submitterEmail: r.submitter_email })) });
}));

moderation.get('/stories/:id', wrap(async (req, res) => {
  const id = idOf(req.params.id);
  const [s] = await q('SELECT s.*, u.name AS submitter_name, u.email AS submitter_email FROM stories s LEFT JOIN users u ON u.id = s.submitted_by WHERE s.id = $1', [id]);
  if (!s) throw new AppError(404, 'Story not found');
  const decisions = await q('SELECT decision, note, moderator_email, created_at FROM story_moderation WHERE story_id = $1 ORDER BY created_at DESC', [id]);
  res.json({ ...out(s), submitterName: s.submitter_name, submitterEmail: s.submitter_email,
    decisions: decisions.map((d) => ({ decision: d.decision, note: d.note, moderator: d.moderator_email, at: d.created_at })) });
}));

moderation.post('/stories/:id/decision', wrap(async (req, res) => {
  const id = idOf(req.params.id);
  const b = parse(z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(2000).default('') }), req.body);
  const decision = b.decision === 'approve' ? 'APPROVED' : 'REJECTED';
  const status = b.decision === 'approve' ? 'PUBLISHED' : 'REJECTED';
  await tx(async (c) => {
    if (!(await c.query('SELECT 1 FROM stories WHERE id = $1 FOR UPDATE', [id])).rowCount) throw new AppError(404, 'Story not found');
    await c.query(`UPDATE stories SET status = $2, updated_at = now(), published_at = CASE WHEN $2 = 'PUBLISHED' THEN COALESCE(published_at, now()) ELSE NULL END WHERE id = $1`, [id, status]);
    await c.query('INSERT INTO story_moderation(story_id, moderator_id, moderator_email, decision, note) VALUES($1,$2,$3,$4,$5)', [id, req.user!.id, req.user!.email, decision, b.note]);
  });
  await audit(req.user!, `Moderation: ${decision.toLowerCase()} story`, 'story', id, b.note);
  res.json({ message: status === 'PUBLISHED' ? 'Story published' : 'Story rejected', status });
}));
