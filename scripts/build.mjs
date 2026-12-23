// Copies src/ to dist/ and gives the offline worker its file list and a build number.
import { createHash } from 'node:crypto';
import { cp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = join(root, 'src'), dist = join(root, 'dist');
// Only for app stores, link previews and errors, so not downloaded to every phone.
const SKIP = /^\/(sw\.js|404\.html|fonts\/OFL\.txt|icons\/(share|screen-phone|screen-wide)\.png)$/;

await rm(dist, { recursive: true, force: true });
await cp(src, dist, { recursive: true });

const files = (await readdir(src, { recursive: true, withFileTypes: true }))
  .filter((f) => f.isFile())
  .map((f) => `/${relative(src, join(f.parentPath, f.name)).split(sep).join('/')}`)
  .sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(await readFile(join(src, f)));
const build = hash.digest('hex').slice(0, 12);
const cached = files.filter((f) => !SKIP.test(f)).map((f) => (f === '/index.html' ? '/' : f));

const worker = await readFile(join(src, 'sw.js'), 'utf8');
await writeFile(join(dist, 'sw.js'), worker.replace('__BUILD__', build).replace('__FILES__', JSON.stringify(cached)));
console.log(`Built dist/ (${build}), ${cached.length} files saved for offline use.`);
