const list = (v?: string) => (v ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
const need = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`Missing required environment variable ${k}`); return v; };

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 8000),
  databaseUrl: need('DATABASE_URL'),
  jwtSecret: (() => { const s = need('JWT_SECRET'); if (s.length < 32) throw new Error('JWT_SECRET must be at least 32 characters'); return s; })(),
  setupToken: process.env.SETUP_TOKEN ?? '',
  origins: list(process.env.FRONTEND_ORIGINS), // optional: extra origins (only needed if the site is hosted elsewhere)
  frontendUrl: (process.env.FRONTEND_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, ''),
  cookieSameSite: (process.env.COOKIE_SAMESITE ?? 'lax') as 'none' | 'lax' | 'strict',
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  resendKey: process.env.RESEND_API_KEY ?? '',
  mailFrom: process.env.MAIL_FROM ?? '',
  initialDevEmail: 'jordan.agaba@student.rusinga.ac.ke',
  accessTtlSec: 15 * 60,
  refreshTtlMs: 30 * 24 * 3600 * 1000,
};
export const mailEnabled = () => !!(config.resendKey && config.mailFrom && config.frontendUrl);
