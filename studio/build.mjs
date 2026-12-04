// Bundles the player once for every song: studio/studio.bundle.js, and stamps its hash into player.html.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const here = name => new URL(name, import.meta.url);
const result = await build({
  entryPoints: [here('app.js').pathname], bundle: true, minify: true, format: 'iife', target: 'es2022',
  loader: { '.ttf': 'dataurl' }, write: false, legalComments: 'inline', logLevel: 'warning',
});
const code = result.outputFiles[0].text;
await writeFile(here('studio.bundle.js'), code);
const hash = createHash('sha256').update(code).digest('hex').slice(0, 12);
const page = here('player.html');
await writeFile(page, (await readFile(page, 'utf8')).replace(/studio\.bundle\.js\?v=[^"']+/, `studio.bundle.js?v=${hash}`));
console.log(`studio.bundle.js ${(code.length / 1024).toFixed(0)} KiB · v=${hash}`);
