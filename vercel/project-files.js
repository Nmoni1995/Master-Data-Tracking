import { randomUUID } from 'node:crypto';
import { privateHeaders } from './project-auth.js';
import { trackerTables } from './tracker-kind.js';

export const categories = ['template', 'received', 'amended', 'uploaded', 'upload-result', 'confirmation-sent', 'confirmation', 'other'];
const maxFile = 4000000;
const maxProjectBytes = 50000000;
const headerType = 'application/octet-stream';
const supported = /\.(xlsx|xlsm|xls|csv|pdf|docx|doc|eml|msg|png|jpe?g|webp|txt|zip)$/i;

export function attachmentContext(url) {
  const phase = url.searchParams.get('phase');
  const entry = url.searchParams.get('entry') ?? '';
  return (phase === 'uat' || phase === 'live') && /^[a-z0-9-]{1,70}$/.test(entry) ? { phase, entry } : null;
}
export function listFiles(sql, project, { phase, entry }, kind) {
  const table = sql.unsafe(trackerTables(kind).attachments);
  return sql`
    SELECT id, category, filename, size_bytes, created_at
    FROM ${table}
    WHERE project_id = ${project} AND phase = ${phase} AND entry_id = ${entry}
    ORDER BY created_at DESC, id LIMIT 250`;
}
export async function uploadFile(sql, project, { phase, entry }, file, category, kind) {
  const tables = trackerTables(kind);
  const entryTable = sql.unsafe(tables.entries);
  const fileTable = sql.unsafe(tables.attachments);
  if (!(file instanceof File) || file.size < 1 || file.size > maxFile || !categories.includes(category)) {
    return { error: 'Choose a supported file of up to 4 MB and select a file type.' };
  }
  const filename = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, '_').trim();
  if (!filename || filename.length > 255 || !supported.test(filename)) return { error: 'Choose an Excel, CSV, PDF, Word, email, image, text or ZIP file.' };
  const bytes = Buffer.from(await file.arrayBuffer()).toString('base64');
  const id = randomUUID();
  const [stored] = await sql`
    WITH reserve AS (
      UPDATE tracker_projects SET storage_bytes = storage_bytes + ${file.size}
      WHERE id = ${project} AND storage_bytes + ${file.size} <= ${maxProjectBytes}
        AND EXISTS (SELECT 1 FROM ${entryTable} WHERE project_id = ${project} AND phase = ${phase} AND id = ${entry})
        AND (SELECT count(*) FROM ${fileTable} WHERE project_id = ${project} AND phase = ${phase} AND entry_id = ${entry}) < 250
      RETURNING id
    )
    INSERT INTO ${fileTable} (id, project_id, phase, entry_id, category, filename, size_bytes, content)
    SELECT ${id}, id, ${phase}, ${entry}, ${category}, ${filename}, ${file.size}, decode(${bytes}, 'base64') FROM reserve
    RETURNING id, category, filename, size_bytes, created_at`;
  return stored ?? { error: 'Save the data object first and check the project storage limit (50 MB).' };
}
export async function downloadFile(sql, project, fileId, kind) {
  const table = sql.unsafe(trackerTables(kind).attachments);
  const [file] = await sql`
    SELECT filename, encode(content, 'base64') AS payload
    FROM ${table} WHERE project_id = ${project} AND id = ${fileId}`;
  if (!file) return null;
  const name = encodeURIComponent(file.filename).replace(/[!'()*]/g, character => '%' + character.charCodeAt(0).toString(16));
  return new Response(Buffer.from(file.payload, 'base64'), {
    headers: { ...privateHeaders, 'Content-Type': headerType, 'Content-Disposition': "attachment; filename*=UTF-8''" + name }
  });
}

export async function hasEvidence(sql, project, kind, phase, entry, category) {
  const table = sql.unsafe(trackerTables(kind).attachments);
  const [record] = await sql`
    SELECT 1 FROM ${table} WHERE project_id = ${project} AND phase = ${phase}
      AND entry_id = ${entry} AND category = ${category} LIMIT 1`;
  return Boolean(record);
}
