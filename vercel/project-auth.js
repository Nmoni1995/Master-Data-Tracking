import { randomBytes, createHash } from 'node:crypto';

export const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff'
};
const cookie = '__Host-tracker_invite_session';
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
  if (!admin || !origin) return null;
  return { admin, origin };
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
export async function createInviteLink(sql, config, project, email) {
  const value = token();
  await sql`
    INSERT INTO tracker_user_invites (digest, project_id, email, expires_at)
    VALUES (${digest(value)}, ${project}, ${email}, NOW() + INTERVAL '24 hours')
    ON CONFLICT (project_id, email) DO UPDATE SET digest = EXCLUDED.digest, expires_at = EXCLUDED.expires_at,
      reset_password = FALSE, owner_invite = FALSE`;
  return config.origin + '/#invite=' + value;
}
export async function acceptInvite(sql, config, body) {
  const value = body?.token;
  const invalid = { error: 'This invite link is invalid, expired or already used.' };
  if (typeof value !== 'string' || !tokenPattern.test(value)) return invalid;
  const session = token();
  const [record] = await sql`
    WITH accepted AS (
      DELETE FROM tracker_user_invites WHERE digest = ${digest(value)} AND expires_at > NOW()
        AND owner_invite = (email = ${config.admin})
      RETURNING project_id, email, owner_invite
    ), joined AS (
      INSERT INTO tracker_project_members (project_id, email, role)
      SELECT project_id, email, CASE WHEN owner_invite THEN 'owner' ELSE 'member' END FROM accepted
      ON CONFLICT (project_id, email) DO UPDATE SET role = 'owner'
        WHERE EXCLUDED.role = 'owner'
    )
    INSERT INTO tracker_sessions (digest, email, expires_at)
    SELECT ${digest(session)}, email, NOW() + INTERVAL '7 days' FROM accepted RETURNING email`;
  return record ? { cookie: cookieHeader(session, 604800) } : invalid;
}
export async function listUsers(sql, project) {
  return sql`
    SELECT m.email, m.role, 'Active' AS status
    FROM tracker_project_members m
    WHERE m.project_id = ${project}
    UNION ALL
    SELECT i.email, 'member', 'Invited' FROM tracker_user_invites i
    WHERE i.project_id = ${project} AND i.expires_at > NOW()
      AND NOT EXISTS (SELECT 1 FROM tracker_project_members m WHERE m.project_id = i.project_id AND m.email = i.email)
    ORDER BY role DESC, email`;
}
export async function signOut(sql, request) {
  const value = sessionToken(request);
  if (value) await sql`DELETE FROM tracker_sessions WHERE digest = ${digest(value)}`;
  return cookieHeader('', 0);
}
