import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import path from 'path';
import { config } from './config';
import { pool } from './db';
import { errorHandler } from './http';
import { admin, history, users } from './routes/admin';
import { auth, setup } from './routes/auth';
import { moderation, stories } from './routes/stories';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // Render terminates TLS in front of the app
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'img-src': ["'self'", 'data:'],
        'connect-src': ["'self'"],
        'upgrade-insecure-requests': config.env === 'production' ? [] : null,
      },
    },
  }));
  // Same-origin requests (the normal case: site and API share one address) are always allowed.
  app.use(cors((req, cb) => {
    const origin = req.headers.origin;
    const ok = !origin || origin === `${req.protocol}://${req.get('host')}` || config.origins.includes(origin);
    cb(ok ? null : new Error('Origin not allowed'), {
      origin: ok, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Authorization', 'Content-Type', 'X-CC-CSRF'], maxAge: 600,
    });
  }));
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  app.get('/health', async (_req, res) => {
    try { await pool.query('SELECT 1'); res.json({ status: 'ok' }); } catch { res.status(503).json({ status: 'database unavailable' }); }
  });
  app.use('/api', rateLimit({ windowMs: 60_000, max: 300, standardHeaders: true, legacyHeaders: false, message: { detail: 'Too many requests.' } }));
  app.use('/api/auth', auth);
  app.use('/api/setup', setup);
  app.use('/api/stories', stories);
  app.use('/api/moderation', moderation);
  app.use('/api/users', users);
  app.use('/api/admin', admin);
  app.use('/api/history', history);
  app.use('/api', (_req, res) => res.status(404).json({ detail: 'Not found' }));
  // The website itself (index.html, auth.html, styles, scripts) lives in /web at the repository root.
  app.use(express.static(path.resolve(__dirname, '../../../web'), { extensions: ['html'], maxAge: '5m' }));
  app.use(errorHandler);
  return app;
}
