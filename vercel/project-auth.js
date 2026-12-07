import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

export const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff'
};
const cookie = '__Host-kap_session';
const tokenPattern = /^[a-f0-9]{64}$/;
const digest = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('hex');
const cookieHeader = (value, age) => cookie + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + age;

export function emailAddress(input) {
  const value = typeof input === 'string' ? input.trim().toLowerCase() : '';
  return value.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value) ? value : '';
}
export function authConfig(env = process.env) {
  const admin = emailAddress(env.TRACKER_ADMIN_EMAIL);
  const origin = env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + env.VERCEL_PROJECT_PRODUCTION_URL : '';
  const ownerCode = env.TRACKER_OWNER_CODE;
  if (!admin || !origin || !ownerCode || ownerCode.length < 24) return null;
  return { admin, origin, ownerCode };
}
function sessionToken(request) {
  const value = request.headers.get('cookie')?.split(';').map(item => item.trim())
    .find(item => item.startsWith(cookie + '='))?.slice(cookie.length + 1);
  return tokenPattern.test(value ?? '') ? value : '';
}
export async function viewer(sql, request) {
  const value = sessionToken(request);
  if (!value) return '';
  const [session] = await sql`SELECT email FROM tracker_sessions WHERE digest = ${digest(value)} AND expires_at > NOW()`;
  return session?.email ?? '';
}
export async function createInviteLink(sql, config, email) {
  const value = token();
  await sql`
    INSERT INTO tracker_login_links (digest, email, expires_at)
    VALUES (${digest(value)}, ${email}, NOW() + INTERVAL '24 hours')`;
  return config.origin + '/#invite=' + value;
}
export async function signInOwner(sql, config, code) {
  if (typeof code !== 'string' || !timingSafeEqual(
    Buffer.from(digest(code), 'hex'), Buffer.from(digest(config.ownerCode), 'hex')
  )) return null;
  const session = token();
  await sql`
    INSERT INTO tracker_sessions (digest, email, expires_at)
    VALUES (${digest(session)}, ${config.admin}, NOW() + INTERVAL '7 days')`;
  return cookieHeader(session, 604800);
}
export async function signIn(sql, value) {
  if (!tokenPattern.test(value ?? '')) return null;
  const session = token();
  const [record] = await sql`
    WITH link AS (
      DELETE FROM tracker_login_links WHERE digest = ${digest(value)} AND expires_at > NOW()
      RETURNING email
    )
    INSERT INTO tracker_sessions (digest, email, expires_at)
    SELECT ${digest(session)}, email, NOW() + INTERVAL '7 days' FROM link
    RETURNING email`;
  return record ? cookieHeader(session, 604800) : null;
}
export async function signOut(sql, request) {
  const value = sessionToken(request);
  if (value) await sql`DELETE FROM tracker_sessions WHERE digest = ${digest(value)}`;
  return cookieHeader('', 0);
}
