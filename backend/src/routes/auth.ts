import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config, mailEnabled } from '../config';
import { q, tx } from '../db';
import { AppError, audit, parse, publicUser, requireAuth, wrap } from '../http';
import { sendMail } from '../mailer';
import { DEFAULT_ADMIN_PERMS } from '../policy';
import { hashPassword, randomToken, safeEqual, sha256, signAccess, verifyPassword } from '../security';

export const auth = Router();
const limiter = (max: number, windowMin: number) => rateLimit({ windowMs: windowMin * 60_000, max, standardHeaders: true, legacyHeaders: false, message: { detail: 'Too many attempts. Please try again later.' } });
const loginLimit = limiter(10, 15), signupLimit = limiter(5, 60), mailLimit = limiter(5, 60), setupLimit = limiter(10, 60);

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(12, 'Password must be at least 12 characters').max(128);
const name = z.string().trim().min(1).max(80);
let dummyHash: Promise<string> | undefined;

const COOKIE = 'cc_refresh';
const cookieOpts = () => ({ httpOnly: true, secure: config.env === 'production' || config.cookieSameSite === 'none', sameSite: config.cookieSameSite, domain: config.cookieDomain, path: '/api/auth' });

// Cross-site cookie requests must carry a custom header (forces a CORS preflight) from an allowed origin.
function csrfGuard(req: Request) {
  const origin = req.headers.origin;
  if (req.headers['x-cc-csrf'] !== '1' || (origin && origin !== `${req.protocol}://${req.get('host')}` && !config.origins.includes(origin))) throw new AppError(403, 'Blocked by CSRF protection');
}

async function startSession(req: Request, res: Response, userId: string, familyId?: string) {
  const token = randomToken();
  const [s] = await q('INSERT INTO sessions(user_id, family_id, token_hash, user_agent, expires_at) VALUES($1, COALESCE($2, gen_random_uuid()), $3, $4, $5) RETURNING id',
    [userId, familyId ?? null, sha256(token), String(req.headers['user-agent'] ?? '').slice(0, 200), new Date(Date.now() + config.refreshTtlMs)]);
  res.cookie(COOKIE, token, { ...cookieOpts(), maxAge: config.refreshTtlMs });
  return { accessToken: signAccess(userId, s.id), expiresIn: config.accessTtlSec };
}

async function issueEmailToken(userId: string, purpose: 'verify_email' | 'reset_password', ttlMin: number) {
  const token = randomToken();
  await q('UPDATE one_time_tokens SET used_at = now() WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL', [userId, purpose]);
  await q('INSERT INTO one_time_tokens(user_id, purpose, token_hash, expires_at) VALUES($1,$2,$3, now() + make_interval(mins => $4))', [userId, purpose, sha256(token), ttlMin]);
  return token;
}
const sendVerification = async (u: { id: string; email: string }) => {
  const t = await issueEmailToken(u.id, 'verify_email', 24 * 60);
  return sendMail(u.email, 'Verify your Campus Chronicles email', `Confirm your email address:\n\n${config.frontendUrl}/auth.html?mode=verify&token=${t}\n\nThis link expires in 24 hours. If you didn't create an account, ignore this message.`);
};

auth.post('/register', signupLimit, wrap(async (req, res) => {
  const b = parse(z.object({ name, email, password }), req.body);
  if (b.email === config.initialDevEmail) throw new AppError(409, 'This address is reserved. Use the first-time setup link instead.');
  const hash = await hashPassword(b.password);
  const rows = await q('INSERT INTO users(email, name, password_hash) VALUES($1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING id, email', [b.email, b.name, hash]);
  if (!rows[0]) throw new AppError(409, 'An account with that email already exists.');
  await audit(null, 'User registered', 'user', rows[0].id, b.email);
  const emailSent = await sendVerification(rows[0]);
  res.status(201).json({ message: 'Account created', verificationEmailSent: emailSent });
}));

auth.post('/login', loginLimit, wrap(async (req, res) => {
  const b = parse(z.object({ email, password: z.string().min(1).max(128) }), req.body);
  const [u] = await q('SELECT * FROM users WHERE email = $1', [b.email]);
  dummyHash ??= hashPassword('not-a-real-password');
  const ok = await verifyPassword(u ? u.password_hash : await dummyHash, b.password);
  if (!u || !ok || !u.active) throw new AppError(401, 'Incorrect email or password.');
  const tokens = await startSession(req, res, u.id);
  res.json({ ...tokens, user: publicUser(u) });
}));

auth.post('/refresh', wrap(async (req, res) => {
  csrfGuard(req);
  const token = req.cookies?.[COOKIE];
  if (!token) throw new AppError(401, 'No session');
  const [s] = await q('SELECT * FROM sessions WHERE token_hash = $1', [sha256(token)]);
  if (!s) { res.clearCookie(COOKIE, cookieOpts()); throw new AppError(401, 'Session not found'); }
  if (s.revoked_at) {
    // A rotated token being replayed after the grace window means theft: end the whole family.
    if (Date.now() - new Date(s.revoked_at).getTime() > 10_000) await q('UPDATE sessions SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL', [s.family_id]);
    res.clearCookie(COOKIE, cookieOpts()); throw new AppError(401, 'Session ended');
  }
  if (new Date(s.expires_at) < new Date()) { res.clearCookie(COOKIE, cookieOpts()); throw new AppError(401, 'Session expired'); }
  const [u] = await q('SELECT * FROM users WHERE id = $1 AND active', [s.user_id]);
  if (!u) throw new AppError(401, 'Account unavailable');
  await q('UPDATE sessions SET revoked_at = now() WHERE id = $1', [s.id]);
  const tokens = await startSession(req, res, u.id, s.family_id);
  res.json({ ...tokens, user: publicUser(u) });
}));

auth.post('/logout', wrap(async (req, res) => {
  csrfGuard(req);
  const token = req.cookies?.[COOKIE];
  if (token) await q('UPDATE sessions SET revoked_at = now() WHERE family_id = (SELECT family_id FROM sessions WHERE token_hash = $1) AND revoked_at IS NULL', [sha256(token)]);
  res.clearCookie(COOKIE, cookieOpts());
  res.json({ message: 'Signed out' });
}));

auth.get('/me', requireAuth, wrap(async (req, res) => { res.json(publicUser(req.user)); }));

auth.patch('/me', requireAuth, wrap(async (req, res) => {
  const b = parse(z.object({ name }), req.body);
  await q('UPDATE users SET name = $1, updated_at = now() WHERE id = $2', [b.name, req.user!.id]);
  res.json({ message: 'Profile updated' });
}));

auth.post('/password', requireAuth, loginLimit, wrap(async (req, res) => {
  const b = parse(z.object({ currentPassword: z.string().min(1).max(128), newPassword: password }), req.body);
  const [u] = await q('SELECT password_hash FROM users WHERE id = $1', [req.user!.id]);
  if (!(await verifyPassword(u.password_hash, b.currentPassword))) throw new AppError(403, 'Current password is incorrect.');
  await q('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [await hashPassword(b.newPassword), req.user!.id]);
  await q('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL', [req.user!.id, req.user!.sessionId]);
  await audit(req.user!, 'Changed own password', 'user', req.user!.id);
  res.json({ message: 'Password changed. Other devices were signed out.' });
}));

auth.post('/verify-email/send', requireAuth, mailLimit, wrap(async (req, res) => {
  if (req.user!.emailVerified) return void res.json({ message: 'Already verified' });
  if (!mailEnabled()) throw new AppError(501, 'Email is not configured on this server.');
  if (!(await sendVerification({ id: req.user!.id, email: req.user!.email }))) throw new AppError(502, 'Could not send email right now.');
  res.json({ message: 'Verification email sent' });
}));

async function consumeToken(purpose: string, token: string) {
  const [t] = await q('UPDATE one_time_tokens SET used_at = now() WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now() RETURNING user_id', [sha256(token), purpose]);
  if (!t) throw new AppError(400, 'This link is invalid or has expired.');
  return t.user_id as string;
}
auth.post('/verify-email', mailLimit, wrap(async (req, res) => {
  const b = parse(z.object({ token: z.string().min(20).max(100) }), req.body);
  const id = await consumeToken('verify_email', b.token);
  await q('UPDATE users SET email_verified_at = now() WHERE id = $1 AND email_verified_at IS NULL', [id]);
  res.json({ message: 'Email verified' });
}));

auth.post('/forgot', mailLimit, wrap(async (req, res) => {
  const b = parse(z.object({ email }), req.body);
  if (!mailEnabled()) throw new AppError(501, 'Password recovery by email is not configured on this server.');
  const [u] = await q('SELECT id, email FROM users WHERE email = $1 AND active', [b.email]);
  if (u) {
    const t = await issueEmailToken(u.id, 'reset_password', 60);
    await sendMail(u.email, 'Reset your Campus Chronicles password', `Reset your password:\n\n${config.frontendUrl}/auth.html?mode=reset&token=${t}\n\nThis link expires in 1 hour. If you didn't ask for this, ignore this message.`);
  }
  res.json({ message: 'If that address has an account, a reset link is on its way.' }); // same answer either way
}));

auth.post('/reset', mailLimit, wrap(async (req, res) => {
  const b = parse(z.object({ token: z.string().min(20).max(100), newPassword: password }), req.body);
  const id = await consumeToken('reset_password', b.token);
  await q('UPDATE users SET password_hash = $1, email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $2', [await hashPassword(b.newPassword), id]);
  await q('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
  res.json({ message: 'Password updated. You can sign in now.' });
}));

// ---- First-time setup of the original DEV (no password lives in source code) ----
export const setup = Router();
setup.get('/status', wrap(async (_req, res) => {
  const [r] = await q('SELECT EXISTS(SELECT 1 FROM users WHERE is_original_dev) AS done');
  res.json({ available: !r.done && !!config.setupToken, email: config.initialDevEmail });
}));
setup.post('/dev', setupLimit, wrap(async (req, res) => {
  const b = parse(z.object({ token: z.string().min(1).max(200), password, name: name.optional() }), req.body);
  if (!config.setupToken) throw new AppError(503, 'Setup is disabled: SETUP_TOKEN is not configured.');
  if (!safeEqual(b.token, config.setupToken)) throw new AppError(403, 'Invalid setup token.');
  const hash = await hashPassword(b.password);
  await tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(727275)');
    if ((await c.query('SELECT 1 FROM users WHERE is_original_dev OR email = $1', [config.initialDevEmail])).rowCount) throw new AppError(409, 'Setup has already been completed.');
    await c.query(`INSERT INTO users(email, name, password_hash, role, permissions, is_original_dev) VALUES($1,$2,$3,'dev',$4,true)`,
      [config.initialDevEmail, b.name ?? 'Jordan Agaba', hash, JSON.stringify(DEFAULT_ADMIN_PERMS)]);
  });
  await audit(null, 'Original DEV account created', 'user', undefined, config.initialDevEmail);
  res.status(201).json({ message: 'Original DEV account created. You can sign in now. Remove SETUP_TOKEN afterwards.' });
}));
