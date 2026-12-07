import { randomBytes, createHash } from 'node:crypto';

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
  if (!admin || !origin || !env.RESEND_API_KEY || !env.TRACKER_FROM_EMAIL) return null;
  return { admin, origin, key: env.RESEND_API_KEY, sender: env.TRACKER_FROM_EMAIL };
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
export async function requestLink(sql, config, email) {
  const [invite] = await sql`SELECT 1 FROM tracker_project_members WHERE email = ${email} LIMIT 1`;
  if (!invite && email !== config.admin) return;
  const value = token();
  const [issued] = await sql`
    INSERT INTO tracker_login_links (digest, email, expires_at)
    SELECT ${digest(value)}, ${email}, NOW() + INTERVAL '15 minutes'
    WHERE NOT EXISTS (
      SELECT 1 FROM tracker_login_links WHERE email = ${email} AND created_at > NOW() - INTERVAL '2 minutes'
    )
    RETURNING digest`;
  if (!issued) return;
  const link = config.origin + '/api/projects?action=verify&token=' + value;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + config.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: config.sender,
        to: [email],
        subject: 'Sign in to Master Data Tracker',
        text: 'Open this link to sign in. It expires in 15 minutes.\n\n' + link
      })
    });
    if (!response.ok) throw new Error('Email delivery failed.');
  } catch (error) {
    await sql`DELETE FROM tracker_login_links WHERE digest = ${digest(value)}`;
    throw error;
  }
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
export function isLoginToken(value) { return tokenPattern.test(value ?? ''); }
