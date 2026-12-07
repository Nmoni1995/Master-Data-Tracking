import { neon } from '@neondatabase/serverless';
import { attachmentContext, downloadFile, listFiles, uploadFile } from './project-files.js';
import { authConfig, emailAddress, isLoginToken, privateHeaders, requestLink, signIn, signOut, viewer } from './project-auth.js';
import { createProject, initializeLegacy, listProjects, projectFor, validId } from './project-store.js';
import { invalidLinkPage, portalClient, portalPage, verifyPage } from './project-portal.js';
import { projectClient } from './project-client.js';

export const projectJson = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { ...privateHeaders, ...headers } });
export const projectHtml = (data, status = 200, headers = {}) => new Response(data, { status, headers: { ...privateHeaders, ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
const script = data => new Response(data, { headers: { ...privateHeaders, 'Content-Type': 'text/javascript; charset=utf-8' } });
const unavailable = () => projectJson({ error: 'Project sign-in is awaiting server configuration.' }, 503);
const noMember = () => projectJson({ error: 'Project unavailable.' }, 404);
const noSession = () => projectJson({ error: 'Sign in to continue.' }, 401);
const redirect = (path, headers = {}) => new Response(null, { status: 303, headers: { ...privateHeaders, ...headers, Location: path } });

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
    if (action === 'verify') {
      if (method === 'GET') {
        const token = url.searchParams.get('token');
        return isLoginToken(token) ? projectHtml(verifyPage(token)) : projectHtml(invalidLinkPage(), 400);
      }
      if (method === 'POST') {
        const form = await request.formData();
        const cookie = await signIn(sql, form.get('token'));
        return cookie ? redirect('/', { 'Set-Cookie': cookie }) : projectHtml(invalidLinkPage(), 400);
      }
    }
    if (action === 'login' && method === 'POST') {
      const body = await jsonBody(request);
      const email = emailAddress(body?.email);
      if (email) {
        try { await requestLink(sql, config, email); }
        catch { console.error('Tracker sign-in email delivery failed.'); }
      }
      return projectJson({ ok: true });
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
      try {
        await requestLink(sql, config, invitee);
        return projectJson({ message: 'Access granted. The teammate can sign in with their email address.' });
      } catch {
        return projectJson({ message: 'Access granted, but the invitation email could not be sent. The teammate can request a sign-in link from the homepage.' });
      }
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
