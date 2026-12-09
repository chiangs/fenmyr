// Says which tools/editor the committed web/vendor/editor.js and docx.js were built from. The build writes
// web/vendor/editor.stamp, a sha256 for each file it reads: the lockfile (which fixes every TipTap, docx and esbuild
// version), package.json (the build's flags), the two entry files and the fonts. A TipTap bump changes the lockfile
// but not the committed bundles, so --check fails until someone rebuilds and commits both.
//
//   node tools/editor-stamp.ts            writes web/vendor/editor.stamp (tools/editor's `npm run build` runs it last)
//   node tools/editor-stamp.ts --check    fails when the stamp differs from tools/editor (part of check:fast)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ED = path.join(ROOT, 'tools', 'editor');
const STAMP = path.join(ROOT, 'web', 'vendor', 'editor.stamp');

const inputs = () => [
  ...['package.json', 'package-lock.json', 'entry.js', 'docx-entry.js'],
  ...fs.readdirSync(path.join(ED, 'fonts')).map(f => `fonts/${f}`),
];

const stamp = () =>
  inputs()
    .sort()
    .map(
      f =>
        `${createHash('sha256')
          .update(fs.readFileSync(path.join(ED, f)))
          .digest('hex')}  tools/editor/${f}`,
    )
    .join('\n') + '\n';

if (process.argv[2] === '--check') {
  if (!fs.existsSync(STAMP) || fs.readFileSync(STAMP, 'utf8') !== stamp()) {
    console.error(
      'web/vendor/editor.js was built from an older tools/editor: run npm ci && npm run build in tools/editor',
    );
    process.exit(1);
  }
  console.log('web/vendor/editor.js was built from this tools/editor');
} else {
  fs.writeFileSync(STAMP, stamp());
  console.log(`wrote ${path.relative(process.cwd(), STAMP)}`);
}
