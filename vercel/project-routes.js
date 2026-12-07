import { neon } from '@neondatabase/serverless';
import { attachmentContext, downloadFile, listFiles, uploadFile } from './project-files.js';
import { authConfig, emailAddress, acceptInvite, createInviteLink, listUsers, privateHeaders, signOut, viewer } from './project-auth.js';
import { createProject, createSharedProject, initializeLegacy, listProjects, projectFor, sharedProjectFor, validId } from './project-store.js';
import { portalClient, sharedClient } from './project-portal.js';
import { projectClient } from './project-client.js';
import { trackerKind } from './tracker-kind.js';

export const projectJson = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { ...privateHeaders, ...headers } });
export const projectHtml = (data, status = 200, headers = {}) => new Response(data, { status, headers: { ...privateHeaders, ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
const script = data => new Response(data, { headers: { ...privateHeaders, 'Content-Type': 'text/javascript; charset=utf-8' } });
const unavailable = () => projectJson({ error: 'Project sign-in is awaiting server configuration.' }, 503);
const noMember = () => projectJson({ error: 'Project unavailable.' }, 404);
const noSession = () => projectJson({ error: 'Sign in to continue.' }, 401);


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
  if (method === 'GET' && action === 'shared-client') return script(sharedClient);
  try {
    if (!process.env.DATABASE_URL) return projectJson({ error: 'The tracker database is unavailable.' }, 503);
    const sql = neon(process.env.DATABASE_URL);
    const config = authConfig();
    if (method === 'POST' && request.headers.get('origin') !== url.origin) return projectJson({ error: 'Request rejected.' }, 403);
    if (method === 'POST' && action === 'create-shared') {
      const body = await jsonBody(request);
      const project = body && await createSharedProject(sql, body);
      return project ? projectJson(project, 201) : projectJson({ error: 'Enter a project name and up to 15 organizations.' }, 400);
    }
    if (method === 'POST' && action === 'verify') {
      if (!config) return unavailable();
      const result = await acceptInvite(sql, config, await jsonBody(request));
      return result.cookie ? projectJson({ ok: true }, 200, { 'Set-Cookie': result.cookie }) : projectJson({ error: result.error }, 401);
    }
    const id = url.searchParams.get('project');
    const shared = await sharedProjectFor(sql, id);
    const email = !shared && config ? await viewer(sql, request) : '';
    const isAdmin = Boolean(email && email === config?.admin);
    if (!shared && !email) return id ? noMember() : noSession();
    if (action === 'logout' && method === 'POST' && email) return projectJson({ ok: true }, 200, { 'Set-Cookie': await signOut(sql, request) });
    if (action === 'list' && method === 'GET' && email) {
      if (isAdmin) await initializeLegacy(sql, email);
      return projectJson(await listProjects(sql, email, isAdmin));
    }
    if (action === 'create' && method === 'POST' && email) {
      const body = await jsonBody(request);
      const project = body && await createProject(sql, email, body);
      return project ? projectJson(project, 201) : projectJson({ error: 'Enter a project name and up to 15 organizations.' }, 400);
    }
    const project = shared ?? await projectFor(sql, id, email, isAdmin);
    if (!project) return noMember();
    if (action === 'access' && method === 'GET') return projectJson({ role: project.role, canInvite: isAdmin && !shared, name: project.name });
    if (action === 'users' && method === 'GET') {
      if (project.role !== 'owner') return projectJson({ error: 'Only project owners can view this list.' }, 403);
      return projectJson({ accounts: await listUsers(sql, project.id) });
    }
    if (action === 'invite' && method === 'POST') {
      if (!isAdmin || shared) return projectJson({ error: 'Only the app administrator can issue sign-in invitations.' }, 403);
      const body = await jsonBody(request);
      const invitee = emailAddress(body?.email);
      if (!invitee || invitee === config.admin) return projectJson({ error: 'Enter a valid teammate email address.' }, 400);
      const link = await createInviteLink(sql, config, project.id, invitee);
      return projectJson({ link }, 201);
    }
    const kind = trackerKind(url);
    if (!kind) return projectJson({ error: 'Select a supported tracker.' }, 400);
    if (action === 'files') {
      const context = attachmentContext(url);
      if (!context) return projectJson({ error: 'Select a valid data object and phase.' }, 400);
      if (method === 'GET') return projectJson(await listFiles(sql, project.id, context, kind));
      if (method === 'POST') {
        if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) return projectJson({ error: 'Choose a file to upload.' }, 400);
        const form = await request.formData();
        const result = await uploadFile(sql, project.id, context, form.get('file'), form.get('category'), kind);
        return projectJson(result, result.error ? 400 : 201);
      }
    }
    if (action === 'download' && method === 'GET') {
      const file = url.searchParams.get('file');
      return validId(file) && await downloadFile(sql, project.id, file, kind) || projectJson({ error: 'File unavailable.' }, 404);
    }
    return projectJson({ error: 'Action unavailable.' }, 404);
  } catch {
    console.error('Tracker project request failed.');
    return projectJson({ error: 'The project service is temporarily unavailable.' }, 503);
  }
}
