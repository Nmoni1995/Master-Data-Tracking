import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { neon } from '@neondatabase/serverless';

if (process.env.VERCEL_ENV === 'production' && process.env.DATABASE_URL) {
  const migration = await readFile(new URL('../drizzle/0000_tracker.sql', import.meta.url), 'utf8');
  const schema = migration.replace(/^CREATE TABLE /, 'CREATE TABLE IF NOT EXISTS ');
  try {
    const sql = neon(process.env.DATABASE_URL);
    const migration = await readFile(new URL('../vercel/migrations/0001_projects.sql', import.meta.url), 'utf8');
    const users = await readFile(new URL('../vercel/migrations/0002_users.sql', import.meta.url), 'utf8');
    const ownerInvites = await readFile(new URL('../vercel/migrations/0003_owner_invites.sql', import.meta.url), 'utf8');
    const linkShared = await readFile(new URL('../vercel/migrations/0004_link_shared_projects.sql', import.meta.url), 'utf8');
    const opening = await readFile(new URL('../vercel/migrations/0005_opening_balances.sql', import.meta.url), 'utf8');
    const documentTypes = await readFile(new URL('../vercel/migrations/0006_document_types.sql', import.meta.url), 'utf8');
    const statements = [schema, ...migration.split(';'), ...users.split(';'), ...ownerInvites.split(';'), ...linkShared.split(';'), ...opening.split(';'), ...documentTypes.split(';')].map(statement => statement.trim()).filter(Boolean);
    await sql.transaction(statements.map(statement => sql.query(statement, [])));
    console.log('Tracker database schema is ready.');
  } catch (error) {
    throw new Error('Could not initialize the tracker database. Check the production Neon connection and schema permissions.', { cause: new Error(error.code ?? 'database connection failed') });
  }
}

const output = new URL('../public/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('robots.txt', output), 'User-agent: *\nDisallow: /\n');
console.log('Prepared Vercel public output. The tracker is served by Vercel Functions.');
