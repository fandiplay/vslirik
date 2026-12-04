import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const result=await build({
  entryPoints:[fileURLToPath(new URL('encoder-entry.js',import.meta.url))],
  bundle:true,minify:true,format:'iife',globalName:'AitakattaEncoder',
  legalComments:'inline',supported:{'template-literal':false},charset:'ascii',write:false,
});
await writeFile(new URL('encoder.min.js',import.meta.url),result.outputFiles[0].text);
