import { Pool, PoolClient } from 'pg';
import { config } from './config';

export const pool = new Pool({ connectionString: config.databaseUrl, max: 10, ssl: /sslmode=require/.test(config.databaseUrl) || config.env === 'production' ? { rejectUnauthorized: true } : undefined });
export const q = <T = any>(text: string, params: unknown[] = []) => pool.query(text, params).then((r) => r.rows as T[]);
export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { c.release(); }
}
