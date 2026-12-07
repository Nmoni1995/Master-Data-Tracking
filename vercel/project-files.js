import { randomUUID } from 'node:crypto';
import { privateHeaders } from './project-auth.js';

export const categories = ['received', 'uploaded', 'confirmation', 'amended'];
const maxFile = 4000000;
const maxProjectBytes = 50000000;
const headerType = 'application/octet-stream';
const supported = /\.(xlsx|xlsm|xls|csv|pdf|docx|doc|eml|msg|png|jpe?g|webp|txt)$/i;

export function attachmentContext(url) {
  const phase = url.searchParams.get('phase');
  const entry = url.searchParams.get('entry') ?? '';
  return (phase === 'uat' || phase === 'live') && /^[a-z0-9-]{1,70}$/.test(entry) ? { phase, entry } : null;
}
export function listFiles(sql, project, { phase, entry }) {
  return sql`
    SELECT id, category, filename, size_bytes, created_at
    FROM tracker_attachments
    WHERE project_id = ${project} AND phase = ${phase} AND entry_id = ${entry}
    ORDER BY created_at DESC, id LIMIT 250`;
}
export async function uploadFile(sql, project, { phase, entry }, file, category) {
  if (!(file instanceof File) || file.size < 1 || file.size > maxFile || !categories.includes(category)) {
    return { error: 'Choose a supported file of up to 4 MB and select a file type.' };
  }
  const filename = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, '_').trim();
  if (!filename || filename.length > 255 || !supported.test(filename)) return { error: 'Choose an Excel, CSV, PDF, Word, email, image or text file.' };
  const bytes = Buffer.from(await file.arrayBuffer()).toString('base64');
  const id = randomUUID();
  const [stored] = await sql`
    WITH reserve AS (
      UPDATE tracker_projects SET storage_bytes = storage_bytes + ${file.size}
      WHERE id = ${project} AND storage_bytes + ${file.size} <= ${maxProjectBytes}
        AND EXISTS (SELECT 1 FROM tracker_project_entries WHERE project_id = ${project} AND phase = ${phase} AND id = ${entry})
        AND (SELECT count(*) FROM tracker_attachments WHERE project_id = ${project} AND phase = ${phase} AND entry_id = ${entry}) < 250
      RETURNING id
    )
    INSERT INTO tracker_attachments (id, project_id, phase, entry_id, category, filename, size_bytes, content)
    SELECT ${id}, id, ${phase}, ${entry}, ${category}, ${filename}, ${file.size}, decode(${bytes}, 'base64') FROM reserve
    RETURNING id, category, filename, size_bytes, created_at`;
  return stored ?? { error: 'Save the data object first and check the project storage limit (50 MB).' };
}
export async function downloadFile(sql, project, fileId) {
  const [file] = await sql`
    SELECT filename, encode(content, 'base64') AS payload
    FROM tracker_attachments WHERE project_id = ${project} AND id = ${fileId}`;
  if (!file) return null;
  const name = encodeURIComponent(file.filename).replace(/[!'()*]/g, character => '%' + character.charCodeAt(0).toString(16));
  return new Response(Buffer.from(file.payload, 'base64'), {
    headers: { ...privateHeaders, 'Content-Type': headerType, 'Content-Disposition': "attachment; filename*=UTF-8''" + name }
  });
}
