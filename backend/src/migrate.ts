import fs from 'fs';
import path from 'path';
import { pool } from './db';

/** Applies migrations/*.sql in order, once each, under an advisory lock (safe with several instances). */
export async function migrate() {
  const dir = path.resolve(__dirname, '../../migrations');
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(727274)');
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await c.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      console.log('Applying migration', f);
      try {
        await c.query('BEGIN');
        await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
        await c.query('INSERT INTO schema_migrations(name) VALUES($1)', [f]);
        await c.query('COMMIT');
      } catch (e) { await c.query('ROLLBACK'); throw e; }
    }
  } finally { await c.query('SELECT pg_advisory_unlock(727274)').catch(() => {}); c.release(); }
}
if (require.main === module) migrate().then(() => pool.end()).catch((e) => { console.error('Migration failed:', e.message); process.exit(1); });
