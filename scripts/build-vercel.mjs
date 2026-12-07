import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { neon } from '@neondatabase/serverless';

if (process.env.VERCEL_ENV === 'production' && process.env.DATABASE_URL) {
  const migration = await readFile(new URL('../drizzle/0000_tracker.sql', import.meta.url), 'utf8');
  const schema = migration.replace(/^CREATE TABLE /, 'CREATE TABLE IF NOT EXISTS ');
  try {
    await neon(process.env.DATABASE_URL).query(schema, []);
    console.log('Tracker database schema is ready.');
  } catch (error) {
    throw new Error('Could not initialize the tracker database. Check the production Neon connection and schema permissions.', { cause: new Error(error.code ?? 'database connection failed') });
  }
}

const output = new URL('../public/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('robots.txt', output), 'User-agent: *\nDisallow: /\n');
console.log('Prepared Vercel public output. The tracker is served by Vercel Functions.');
