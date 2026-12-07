import { mkdir, writeFile } from 'node:fs/promises';

const output = new URL('../public/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('robots.txt', output), 'User-agent: *\nDisallow: /\n');
console.log('Prepared Vercel public output. The tracker is served by Vercel Functions.');
