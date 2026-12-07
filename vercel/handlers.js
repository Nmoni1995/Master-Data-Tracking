import { createHash, timingSafeEqual } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import worker from '../worker/index.js';

const noStore = { 'Cache-Control': 'private, no-store' };
const serviceUnavailable = error => Response.json({ error }, { status: 503, headers: noStore });

function accessError(request) {
  const password = process.env.TRACKER_PASSWORD;
  if (!password) return serviceUnavailable('Set TRACKER_PASSWORD on the Vercel project.');
  const expected = 'Basic ' + Buffer.from('tracker:' + password).toString('base64');
  const hash = value => createHash('sha256').update(value).digest();
  if (timingSafeEqual(hash(request.headers.get('authorization') ?? ''), hash(expected))) return null;
  return Response.json({ error: 'Sign in to access the tracker.' }, {
    status: 401,
    headers: { ...noStore, 'WWW-Authenticate': 'Basic realm="Master Data Tracker", charset="UTF-8"' }
  });
}

function trackerDatabase(sql) {
  // The shared Worker uses SQLite placeholders. PostgreSQL uses numbered placeholders.
  return {
    prepare(statement) {
      let parameter = 0;
      const query = statement.replaceAll('?', () => '$' + ++parameter);
      return {
        bind(...values) {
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
    if (!process.env.TRACKER_PASSWORD || !process.env.DATABASE_URL) {
      return new Response(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Master Data Tracker | Setup required</title>
<style>body{font:1rem system-ui;color:#15342a;background:#f2f6f3;margin:0;padding:32px}main{max-width:38rem;margin:8vh auto;background:white;border:1px solid #dce7df;border-radius:15px;padding:28px}h1{margin-top:0}</style>
<main><h1>Master Data Tracker</h1><p>This Vercel deployment is waiting for its database and access password.</p><p>Ask the project administrator to complete setup before sharing this link.</p></main>
</html>`, { status: 503, headers: { ...noStore, 'Content-Type': 'text/html; charset=utf-8' } });
    }
    return accessError(request) ?? worker.fetch(atPath(request, '/'));
  }
};

export const trackerHandler = {
  async fetch(request) {
    const denied = accessError(request);
    if (denied) return denied;
    if (!process.env.DATABASE_URL) return serviceUnavailable('Connect a Neon database to the Vercel project and set DATABASE_URL.');
    let database;
    try {
      database = trackerDatabase(neon(process.env.DATABASE_URL));
    } catch {
      return serviceUnavailable('Check the Vercel DATABASE_URL configuration.');
    }
    return worker.fetch(atPath(request, '/api/tracker'), { DB: database });
  }
};
