import { randomUUID } from 'node:crypto';

export const legacyProjectId = '00000000-0000-4000-8000-000000000001';
export const validId = id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id ?? '');

export async function projectFor(sql, id, email, isAdmin = false) {
  if (!validId(id)) return null;
  const [project] = await sql`
    SELECT p.id, p.name, p.scopes, CASE WHEN ${isAdmin} THEN 'owner' ELSE m.role END AS role
    FROM tracker_projects p LEFT JOIN tracker_project_members m ON m.project_id = p.id AND m.email = ${email}
    WHERE p.id = ${id} AND (${isAdmin} OR m.email IS NOT NULL)`;
  if (!project) return null;
  return project.id === legacyProjectId ? { ...project, scopes: undefined, seeded: true } : project;
}
export const listProjects = (sql, email, isAdmin = false) => sql`
  SELECT p.id, p.name FROM tracker_projects p LEFT JOIN tracker_project_members m ON m.project_id = p.id AND m.email = ${email}
  WHERE ${isAdmin} OR m.email IS NOT NULL ORDER BY p.name, p.created_at`;

function projectFields(values) {
  const name = typeof values.name === 'string' ? values.name.trim() : '';
  const scopes = typeof values.scopes === 'string' ? [...new Set(values.scopes.split(/\r?\n/).map(s => s.trim()).filter(Boolean))] : [];
  if (!name || name.length > 120 || scopes.length > 15 || scopes.some(s => s.length > 100)) return null;
  return { name, scopes: scopes.length ? scopes : ['Cross-plant'] };
}
export async function sharedProjectFor(sql, id) {
  if (!validId(id)) return null;
  const [project] = await sql`
    SELECT id, name, scopes, 'shared' AS role FROM tracker_projects WHERE id = ${id} AND link_shared`;
  return project ?? null;
}
export async function createSharedProject(sql, values) {
  const fields = projectFields(values);
  if (!fields) return null;
  const [project] = await sql`
    INSERT INTO tracker_projects (id, name, scopes, link_shared)
    VALUES (${randomUUID()}, ${fields.name}, ${fields.scopes}, TRUE)
    RETURNING id, name`;
  return project;
}
export async function createProject(sql, email, values) {
  const fields = projectFields(values);
  if (!fields) return null;
  const [project] = await sql`
    WITH created AS (
      INSERT INTO tracker_projects (id, name, scopes)
      VALUES (${randomUUID()}, ${fields.name}, ${fields.scopes})
      RETURNING id
    )
    INSERT INTO tracker_project_members (project_id, email, role)
    SELECT id, ${email}, 'owner' FROM created RETURNING project_id AS id`;
  return project;
}

export async function initializeLegacy(sql, admin) {
  await sql`
    WITH created AS (
      INSERT INTO tracker_projects (id, name) VALUES (${legacyProjectId}, 'Kandetiya Agro')
      ON CONFLICT DO NOTHING RETURNING id
    ), membership AS (
      INSERT INTO tracker_project_members (project_id, email, role)
      SELECT id, ${admin}, 'owner' FROM created
    )
    INSERT INTO tracker_project_entries (project_id, phase, id, data, revision, updated_at)
    SELECT created.id, e.phase, e.id, e.data, e.revision, e.updated_at
    FROM created CROSS JOIN tracker_entries e`;
}
