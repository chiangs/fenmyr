// src/kit/process is copied into each process prototype as it is, where nothing else of Fenmyr's exists. So every file in
// it imports only files in the same folder and the React that every prototype has; anything else would break the
// prototype in the preview, in Open in browser and in a clone. No app runs.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const KIT = 'src/kit/process';
const PACKAGES = new Set(['react', 'react-dom/client', 'react/jsx-runtime']);
const IMPORT =
  /(?:^|\n)\s*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

const files = fs
  .readdirSync(KIT, { recursive: true, encoding: 'utf8' })
  .filter(f => /\.tsx?$/.test(f))
  .map(f => path.join(KIT, f));
assert.ok(files.length > 0, 'the kit has files');

const strays = files.flatMap(file =>
  [...fs.readFileSync(file, 'utf8').matchAll(IMPORT)].flatMap(m => {
    const spec = m[1] ?? m[2] ?? '';
    if (!spec.startsWith('.')) return PACKAGES.has(spec) ? [] : [`${file} imports ${spec}`];
    const to = path.resolve(path.dirname(file), spec);
    return to.startsWith(path.resolve(KIT) + path.sep) ? [] : [`${file} imports ${spec}, outside ${KIT}`];
  }),
);
assert.deepEqual(strays, [], 'the kit imports only its own files and React');
