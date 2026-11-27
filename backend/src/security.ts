import argon2 from 'argon2';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from './config';

export const hashPassword = (pw: string) => argon2.hash(pw, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const verifyPassword = (hash: string, pw: string) => argon2.verify(hash, pw).catch(() => false);
export const randomToken = () => crypto.randomBytes(32).toString('base64url');
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
export const signAccess = (userId: string, sessionId: string) =>
  jwt.sign({ sub: userId, sid: sessionId }, config.jwtSecret, { algorithm: 'HS256', expiresIn: config.accessTtlSec, issuer: 'campus-chronicles' });
export const verifyAccess = (t: string) => jwt.verify(t, config.jwtSecret, { algorithms: ['HS256'], issuer: 'campus-chronicles' }) as { sub: string; sid: string };
export const safeEqual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
