-- Run only in the private Neon SQL Editor on the production database.
-- Enter the same email as TRACKER_ADMIN_EMAIL, then share the result only with the owner.
WITH settings AS (
  SELECT lower(trim('REPLACE_WITH_OWNER_EMAIL')) AS email,
         '00000000-0000-4000-8000-000000000001'::uuid AS project_id,
         replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') AS secret
), created AS (
  INSERT INTO tracker_projects (id, name)
  SELECT project_id, 'Kandetiya Agro' FROM settings
  ON CONFLICT DO NOTHING
  RETURNING id
), copied AS (
  INSERT INTO tracker_project_entries (project_id, phase, id, data, revision, updated_at)
  SELECT created.id, e.phase, e.id, e.data, e.revision, e.updated_at
  FROM created CROSS JOIN tracker_entries e
), invite AS (
  INSERT INTO tracker_user_invites (digest, project_id, email, expires_at, reset_password, owner_invite)
  SELECT encode(sha256(convert_to(secret, 'UTF8')), 'hex'), project_id, email,
         NOW() + INTERVAL '24 hours', TRUE, TRUE
  FROM settings
  WHERE position('@' IN email) > 1
  ON CONFLICT (project_id, email) DO UPDATE SET digest = EXCLUDED.digest,
      expires_at = EXCLUDED.expires_at, reset_password = TRUE, owner_invite = TRUE
  RETURNING email
)
SELECT 'https://masterdatatracking.vercel.app/#invite=' || settings.secret AS private_owner_invite
FROM settings JOIN invite USING (email);
