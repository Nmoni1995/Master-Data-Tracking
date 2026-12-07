import { neon } from '@neondatabase/serverless';
import worker from '../worker/index.js';
import { authConfig, viewer } from './project-auth.js';
import { projectHtml, projectJson } from './project-routes.js';
import { portalPage, sharedPortalPage } from './project-portal.js';
import { projectFor, sharedProjectFor } from './project-store.js';
import { trackerKind, trackerTables } from './tracker-kind.js';
import { hasEvidence } from './project-files.js';

const noStore = { 'Cache-Control': 'private, no-store' };
const serviceUnavailable = error => Response.json({ error }, { status: 503, headers: noStore });

function trackerDatabase(sql, projectId, kind = 'master') {
  const { entries } = trackerTables(kind);
  const projectStatements = {
    SELECT: `SELECT id, data, revision, updated_at FROM ${entries} WHERE project_id = ? AND phase = ?`,
    INSERT: `INSERT INTO ${entries} (project_id,phase,id,data,revision,updated_at) VALUES (?,?,?,?,1,?) ON CONFLICT DO NOTHING`,
    UPDATE: `UPDATE ${entries} SET data = ?, revision = revision + 1, updated_at = ? WHERE phase = ? AND id = ? AND revision = ? AND project_id = ?`
  };
  // The shared Worker uses SQLite placeholders. PostgreSQL uses numbered placeholders.
  return {
    prepare(statement) {
      let parameter = 0;
      const operation = statement.split(' ', 1)[0];
      const scoped = projectId
        ? statement.startsWith('SELECT data FROM')
          ? `SELECT data FROM ${entries} WHERE project_id = ? AND phase = ? AND id = ?`
          : projectStatements[operation]
        : statement;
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
      const url = new URL(request.url);
      const sql = neon(process.env.DATABASE_URL);
      const id = url.searchParams.get('project');
      const kind = trackerKind(url);
      if (url.searchParams.get('legacy') === '1' && !id) {
        return worker.fetch(atPath(request, '/'), { TRACKER_LEGACY: true });
      }
      if (!id && !url.searchParams.has('private')) return projectHtml(sharedPortalPage());
      const shared = await sharedProjectFor(sql, id);
      if (!kind) return projectHtml('<h1>Tracker unavailable</h1><a href="/">All projects</a>', 404);
      if (shared) return worker.fetch(atPath(request, '/'), { TRACKER_PROJECT: shared, TRACKER_KIND: kind });
      const config = authConfig();
      const email = config ? await viewer(sql, request) : '';
      if (!id) return projectHtml(portalPage(Boolean(email)));
      const project = email && await projectFor(sql, id, email, email === config.admin);
      if (!project) return projectHtml('<h1>Project unavailable</h1><a href="/">All projects</a>', 404);
      return worker.fetch(atPath(request, '/'), { TRACKER_PROJECT: project, TRACKER_KIND: kind });
    } catch {
      return projectHtml('<h1>Master Data Tracker</h1><p>Projects are temporarily unavailable.</p>', 503);
    }
  }
};

export const trackerHandler = {
  async fetch(request) {
    if (!process.env.DATABASE_URL) return serviceUnavailable('Connect a Neon database to the Vercel project and set DATABASE_URL.');
    try {
      const sql = neon(process.env.DATABASE_URL);
      const url = new URL(request.url);
      const id = url.searchParams.get('project');
      const kind = trackerKind(url);
      if (!kind) return projectJson({ error: 'Select a supported tracker.' }, 400);
      if (!id && url.searchParams.get('legacy') === '1' && kind === 'master') {
        return worker.fetch(atPath(request, '/api/tracker'), { DB: trackerDatabase(sql) });
      }
      const shared = await sharedProjectFor(sql, id);
      const config = authConfig();
      const email = !shared && config ? await viewer(sql, request) : '';
      const project = shared || (email && await projectFor(sql, id, email, email === config.admin));
      if (!project) return projectJson({ error: 'Project unavailable.' }, 404);
      return worker.fetch(atPath(request, '/api/tracker'), {
        DB: trackerDatabase(sql, project.id, kind),
        TRACKER_PROJECT: project,
        TRACKER_KIND: kind,
        TRACKER_HAS_EVIDENCE: (phase, entry, category) => hasEvidence(sql, project.id, kind, phase, entry, category)
      });
    } catch {
      return serviceUnavailable('Check the Vercel DATABASE_URL configuration.');
    }
  }
};
