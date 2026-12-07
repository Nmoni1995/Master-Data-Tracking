import { neon } from '@neondatabase/serverless';
import { attachmentContext, downloadFile, listFiles, uploadFile } from './project-files.js';
import { authConfig, emailAddress, createInviteLink, privateHeaders, signIn, signInOwner, signOut, viewer } from './project-auth.js';
import { createProject, initializeLegacy, listProjects, projectFor, validId } from './project-store.js';
import { portalClient } from './project-portal.js';
import { projectClient } from './project-client.js';

export const projectJson = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { ...privateHeaders, ...headers } });
export const projectHtml = (data, status = 200, headers = {}) => new Response(data, { status, headers: { ...privateHeaders, ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
const script = data => new Response(data, { headers: { ...privateHeaders, 'Content-Type': 'text/javascript; charset=utf-8' } });
const unavailable = () => projectJson({ error: 'Project sign-in is awaiting server configuration.' }, 503);
const noMember = () => projectJson({ error: 'Project unavailable.' }, 404);
const noSession = () => projectJson({ error: 'Sign in to continue.' }, 401);


export function projectRuntime() {
  const config = authConfig();
  return config && process.env.DATABASE_URL ? { config, sql: neon(process.env.DATABASE_URL) } : null;
}
async function jsonBody(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return null;
  const text = await request.text();
  if (text.length > 4096) return null;
  try {
    const result = JSON.parse(text);
    return result && typeof result === 'object' && !Array.isArray(result) ? result : null;
  } catch { return null; }
}

export async function projectRoutes(request) {
  const url = new URL(request.url);
  const action = url.searchParams.get('action');
  const method = request.method;
  if (method === 'GET' && action === 'client') return script(projectClient);
  if (method === 'GET' && action === 'portal-client') return script(portalClient);
  try {
    const runtime = projectRuntime();
    if (!runtime) return unavailable();
    const { sql, config } = runtime;
    if (method === 'POST' && request.headers.get('origin') !== url.origin) return projectJson({ error: 'Request rejected.' }, 403);
    if (method === 'POST' && (action === 'verify' || action === 'owner')) {
      const body = await jsonBody(request);
      const cookie = action === 'verify'
        ? await signIn(sql, body?.token)
        : await signInOwner(sql, config, body?.code);
      const message = action === 'verify' ? 'This invite link is invalid, expired or already used.' : 'The owner code did not match.';
      return cookie ? projectJson({ ok: true }, 200, { 'Set-Cookie': cookie }) : projectJson({ error: message }, 401);
    }
    const email = await viewer(sql, request);
    if (!email) return noSession();
    if (action === 'logout' && method === 'POST') return projectJson({ ok: true }, 200, { 'Set-Cookie': await signOut(sql, request) });
    if (action === 'list' && method === 'GET') {
      if (email === config.admin) await initializeLegacy(sql, email);
      return projectJson(await listProjects(sql, email));
    }
    if (action === 'create' && method === 'POST') {
      const body = await jsonBody(request);
      const project = body && await createProject(sql, email, body);
      return project ? projectJson(project, 201) : projectJson({ error: 'Enter a project name and up to 15 organizations.' }, 400);
    }
    const project = await projectFor(sql, url.searchParams.get('project'), email);
    if (!project) return noMember();
    if (action === 'access' && method === 'GET') return projectJson({ role: project.role });
    if (action === 'invite' && method === 'POST') {
      if (project.role !== 'owner') return projectJson({ error: 'Only project owners can invite teammates.' }, 403);
      const body = await jsonBody(request);
      const invitee = emailAddress(body?.email);
      if (!invitee) return projectJson({ error: 'Enter a valid email address.' }, 400);
      await sql`
        INSERT INTO tracker_project_members (project_id, email, role)
        VALUES (${project.id}, ${invitee}, 'member') ON CONFLICT DO NOTHING`;
      const link = await createInviteLink(sql, config, invitee);
      return projectJson({ link }, 201);
    }
    if (action === 'files') {
      const context = attachmentContext(url);
      if (!context) return projectJson({ error: 'Select a valid data object and phase.' }, 400);
      if (method === 'GET') return projectJson(await listFiles(sql, project.id, context));
      if (method === 'POST') {
        if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) return projectJson({ error: 'Choose a file to upload.' }, 400);
        const form = await request.formData();
        const result = await uploadFile(sql, project.id, context, form.get('file'), form.get('category'));
        return projectJson(result, result.error ? 400 : 201);
      }
    }
    if (action === 'download' && method === 'GET') {
      const file = url.searchParams.get('file');
      return validId(file) && await downloadFile(sql, project.id, file) || projectJson({ error: 'File unavailable.' }, 404);
    }
    return projectJson({ error: 'Action unavailable.' }, 404);
  } catch {
    console.error('Tracker project request failed.');
    return projectJson({ error: 'The project service is temporarily unavailable.' }, 503);
  }
}
