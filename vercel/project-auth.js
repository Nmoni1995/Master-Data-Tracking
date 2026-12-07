import { randomBytes, createHash, timingSafeEqual, scrypt } from 'node:crypto';
import { promisify } from 'node:util';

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
const deriveKey = promisify(scrypt);
const temporaryPassword = 'Abc@1234';
const validPassword = value => typeof value === 'string' && value.length >= 12 &&
  Buffer.byteLength(value, 'utf8') <= 256 && value !== temporaryPassword;
const compare = (left, right) => timingSafeEqual(Buffer.from(digest(left), 'hex'), Buffer.from(digest(right), 'hex'));

async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const result = await deriveKey(password, salt, 64);
  return salt + ':' + result.toString('hex');
}
async function matchesPassword(password, hash) {
  if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 256) return false;
  const expected = hash ?? ('0'.repeat(32) + ':' + '0'.repeat(128));
  return compare(await hashPassword(password, expected.split(':', 1)[0]), expected);
}
async function permitAttempt(sql, id) {
  const [row] = await sql`
    INSERT INTO tracker_password_attempts (principal, attempts) VALUES (${digest(id)}, 1)
    ON CONFLICT (principal) DO UPDATE SET
      attempts = CASE WHEN tracker_password_attempts.window_start < NOW() - INTERVAL '15 minutes'
        THEN 1 ELSE tracker_password_attempts.attempts + 1 END,
      window_start = CASE WHEN tracker_password_attempts.window_start < NOW() - INTERVAL '15 minutes'
        THEN NOW() ELSE tracker_password_attempts.window_start END
    WHERE tracker_password_attempts.attempts < 10 OR tracker_password_attempts.window_start < NOW() - INTERVAL '15 minutes'
    RETURNING attempts`;
  return Boolean(row);
}
async function issueSession(sql, email) {
  const session = token();
  await sql`
    INSERT INTO tracker_sessions (digest, email, expires_at)
    VALUES (${digest(session)}, ${email}, NOW() + INTERVAL '7 days')`;
  return cookieHeader(session, 604800);
}
export async function createInviteLink(sql, config, project, email, reset = false) {
  const value = token();
  await sql`
    INSERT INTO tracker_user_invites (digest, project_id, email, expires_at, reset_password)
    VALUES (${digest(value)}, ${project}, ${email}, NOW() + INTERVAL '24 hours', ${reset})
    ON CONFLICT (project_id, email) DO UPDATE SET digest = EXCLUDED.digest, expires_at = EXCLUDED.expires_at, reset_password = EXCLUDED.reset_password`;
  return config.origin + '/#invite=' + value;
}
export async function signInOwner(sql, config, code) {
  if (typeof code !== 'string' || !compare(code, config.ownerCode)) return null;
  return issueSession(sql, config.admin);
}
export async function signInPassword(sql, email, password) {
  if (!await permitAttempt(sql, 'account:' + email)) return null;
  const [user] = await sql`SELECT password_hash FROM tracker_users WHERE email = ${email}`;
  const matches = await matchesPassword(password, user?.password_hash);
  if (!user || !matches) return null;
  await sql`DELETE FROM tracker_password_attempts WHERE principal = ${digest('account:' + email)}`;
  return issueSession(sql, email);
}
export async function acceptInvite(sql, config, body) {
  const value = body?.token;
  if (typeof value !== 'string' || !tokenPattern.test(value)) return { error: 'This invite link is invalid, expired or already used.' };
  const key = digest(value);
  const [invite] = await sql`
    SELECT i.email, i.reset_password, u.password_hash FROM tracker_user_invites i LEFT JOIN tracker_users u ON u.email = i.email
    WHERE i.digest = ${key} AND i.expires_at > NOW()`;
  if (!invite || invite.email === config.admin) return { error: 'This invite link is invalid, expired or already used.' };
  if (!await permitAttempt(sql, 'invite:' + key)) return { error: 'Too many attempts. Try again in 15 minutes.' };
  const existing = invite.password_hash;
  if (existing && !invite.reset_password) {
    if (!await permitAttempt(sql, 'account:' + invite.email) ||
        !await matchesPassword(body.password, existing)) return { error: 'Enter the password for your existing account.' };
    await sql`DELETE FROM tracker_password_attempts WHERE principal = ${digest('account:' + invite.email)}`;
  } else if (body.password !== temporaryPassword || !validPassword(body.newPassword)) {
    return { error: 'Enter your temporary password and choose a new password of at least 12 characters.' };
  }
  const passwordHash = existing && !invite.reset_password ? existing : await hashPassword(body.newPassword);
  const session = token();
  const [record] = await sql`
    WITH accepted AS (
      DELETE FROM tracker_user_invites WHERE digest = ${key} AND expires_at > NOW()
      RETURNING project_id, email, reset_password
    ), registered AS (
      INSERT INTO tracker_users (email, password_hash)
      SELECT email, ${passwordHash} FROM accepted
      ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
        WHERE tracker_users.password_hash = ${existing ?? ''}
      RETURNING email
    ), joined AS (
      INSERT INTO tracker_project_members (project_id, email, role)
      SELECT accepted.project_id, registered.email, 'member' FROM accepted JOIN registered USING (email)
      ON CONFLICT DO NOTHING
    ), revoked AS (
      DELETE FROM tracker_sessions WHERE email IN (
        SELECT registered.email FROM registered JOIN accepted USING (email) WHERE accepted.reset_password
      )
    )
    INSERT INTO tracker_sessions (digest, email, expires_at)
    SELECT ${digest(session)}, email, NOW() + INTERVAL '7 days' FROM registered RETURNING email`;
  return record ? { cookie: cookieHeader(session, 604800) } : { error: 'This invite has already been used or the account changed. Request a new invite.' };
}
export async function listUsers(sql, project) {
  return sql`
    SELECT m.email, m.role, CASE WHEN m.role = 'owner' OR u.email IS NOT NULL THEN 'Active' ELSE 'Setup required' END AS status
    FROM tracker_project_members m LEFT JOIN tracker_users u ON u.email = m.email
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
