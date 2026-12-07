import { neon } from '@neondatabase/serverless';
import worker from '../worker/index.js';
import { viewer } from './project-auth.js';
import { projectHtml, projectJson, projectRuntime } from './project-routes.js';
import { portalPage } from './project-portal.js';
import { projectFor } from './project-store.js';

const noStore = { 'Cache-Control': 'private, no-store' };
const serviceUnavailable = error => Response.json({ error }, { status: 503, headers: noStore });

function trackerDatabase(sql, projectId) {
  const projectStatements = {
    SELECT: 'SELECT id, data, revision, updated_at FROM tracker_project_entries WHERE project_id = ? AND phase = ?',
    INSERT: 'INSERT INTO tracker_project_entries (project_id,phase,id,data,revision,updated_at) VALUES (?,?,?,?,1,?) ON CONFLICT DO NOTHING',
    UPDATE: 'UPDATE tracker_project_entries SET data = ?, revision = revision + 1, updated_at = ? WHERE phase = ? AND id = ? AND revision = ? AND project_id = ?'
  };
  // The shared Worker uses SQLite placeholders. PostgreSQL uses numbered placeholders.
  return {
    prepare(statement) {
      let parameter = 0;
      const operation = statement.split(' ', 1)[0];
      const scoped = projectId ? projectStatements[operation] : statement;
      const query = scoped.replaceAll('?', () => '$' + ++parameter);
      return {
        bind(...values) {
          if (projectId) {
            if (operation === 'UPDATE') values.push(projectId);
            else values.unshift(projectId);
          }
          return {
            async all() {
              return { results: await sql.query(query, values) };
            },
            async run() {
              const result = await sql.query(query, values, { fullResults: true });
              return { meta: { changes: result.rowCount } };
            }
          };
        }
      };
    }
  };
}

function atPath(request, pathname) {
  const url = new URL(request.url);
  url.pathname = pathname;
  return new Request(url, request);
}

export const pageHandler = {
  async fetch(request) {
    if (!process.env.DATABASE_URL) {
      return new Response(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Master Data Tracker | Setup required</title>
<style>body{font:1rem system-ui;color:#15342a;background:#f2f6f3;margin:0;padding:32px}main{max-width:38rem;margin:8vh auto;background:white;border:1px solid #dce7df;border-radius:15px;padding:28px}h1{margin-top:0}</style>
<main><h1>Master Data Tracker</h1><p>This Vercel deployment is waiting for its database.</p><p>Ask the project administrator to complete setup before sharing this link.</p></main>
</html>`, { status: 503, headers: { ...noStore, 'Content-Type': 'text/html; charset=utf-8' } });
    }
    try {
      const runtime = projectRuntime();
      if (!runtime) {
        if (process.env.TRACKER_ADMIN_EMAIL) return projectHtml('<h1>Master Data Tracker</h1><p>Project sign-in is awaiting server configuration.</p>', 503);
        return worker.fetch(atPath(request, '/'));
      }
      const email = await viewer(runtime.sql, request);
      const id = new URL(request.url).searchParams.get('project');
      if (!id || !email) return projectHtml(portalPage(Boolean(email)));
      const project = await projectFor(runtime.sql, id, email, email === runtime.config.admin);
      if (!project) return projectHtml('<h1>Project unavailable</h1><a href="/">All projects</a>', 404);
      return worker.fetch(atPath(request, '/'), { TRACKER_PROJECT: project });
    } catch {
      return projectHtml('<h1>Master Data Tracker</h1><p>Project sign-in is temporarily unavailable.</p>', 503);
    }
  }
};

export const trackerHandler = {
  async fetch(request) {
    if (!process.env.DATABASE_URL) return serviceUnavailable('Connect a Neon database to the Vercel project and set DATABASE_URL.');
    try {
      const runtime = projectRuntime();
      if (runtime) {
        const email = await viewer(runtime.sql, request);
        if (!email) return projectJson({ error: 'Sign in to continue.' }, 401);
        const id = new URL(request.url).searchParams.get('project');
        const project = await projectFor(runtime.sql, id, email, email === runtime.config.admin);
        if (!project) return projectJson({ error: 'Project unavailable.' }, 404);
        return worker.fetch(atPath(request, '/api/tracker'), { DB: trackerDatabase(runtime.sql, project.id), TRACKER_PROJECT: project });
      }
      if (process.env.TRACKER_ADMIN_EMAIL) return projectJson({ error: 'Project sign-in is awaiting server configuration.' }, 503);
      const database = trackerDatabase(neon(process.env.DATABASE_URL));
      return worker.fetch(atPath(request, '/api/tracker'), { DB: database });
    } catch {
      return serviceUnavailable('Check the Vercel DATABASE_URL configuration.');
    }
  }
};
