// The demo project's data, in web/demo/, which the app fetches when the demo is added. Its boards are drafted by code from
// the modules in tools/demo/boards/, its pictures are drawn from tools/demo/art/*.svg, and a hand-finished copy comes back
// from the app.
//
//   node tools/demo-project.ts draft          writes web/demo/: the manifest and a file for each board
//   node tools/demo-project.ts art            needs npm run build; draws each svg in tools/demo/art/ as a WebP in web/demo/media/
//   node tools/demo-project.ts zip [out.zip]  writes the project as a zip that Home → Import a zip… opens
//   node tools/demo-project.ts take <zip>     reads the project the app exported back into web/demo/, refusing what it must not hold
//
// Take back a project that `zip` made and the app imported, never one added in the app on Linux or Windows: its shortcuts are
// already spelt Ctrl+K there, and would ship so to a Mac.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../tests/support/launch.ts';
import { drawArt } from './demo/art.ts';
import { takeDemo, zipDemo } from './demo/exchange.ts';
import { DEMO, ROOT, writeDraft } from './demo/files.ts';

const rel = (file: string) => path.relative(process.cwd(), file) || '.';
const USAGE = [
  'Usage: node tools/demo-project.ts draft',
  '       node tools/demo-project.ts art',
  '       node tools/demo-project.ts zip [out.zip]',
  '       node tools/demo-project.ts take <project.zip>',
].join('\n');

async function art() {
  const l = await launch();
  try {
    const from = path.join(ROOT, 'tools', 'demo', 'art'),
      names = await drawArt(l.page, from, path.join(DEMO, 'media'));
    console.log(`drew ${names.length} pictures into ${rel(path.join(DEMO, 'media'))}: ${names.join(', ')}`);
  } finally {
    await l.close();
  }
}

const [command, arg] = process.argv.slice(2);
try {
  if (command === 'draft') console.log(`wrote ${writeDraft().length} files into ${rel(DEMO)}`);
  else if (command === 'art') await art();
  else if (command === 'zip') {
    const out = path.resolve(arg ?? path.join(os.tmpdir(), 'Demo project.fenmyr.zip'));
    fs.writeFileSync(out, zipDemo());
    console.log(`wrote ${rel(out)}`);
  } else if (command === 'take' && arg) console.log(takeDemo(path.resolve(arg)));
  else throw new Error(USAGE);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
