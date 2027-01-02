// Writes docs/local-models.md from what the trial of local models found (tools/local-trial/summary.json), and holds the
// figures the app uses (src/shared/localFigures.ts) to the same.
//
//   node tools/local-models-doc.ts            writes the page, and says which figures don't agree
//   node tools/local-models-doc.ts --check    fails if the page isn't what the trial found, or a figure that `disagreements`
//                                             in tools/local-trial/page.ts reads (part of check:fast)
//
// A file after either is used in place of the page.
import fs from 'node:fs';
import path from 'node:path';
import { LOCAL_FIGURES } from '../src/shared/localFigures.ts';
import { readModels } from './local-trial/matrix.ts';
import { disagreements, pageOf, readSummary } from './local-trial/page.ts';

const check = process.argv[2] === '--check',
  FILE = path.resolve(process.argv[check ? 3 : 2] ?? path.join(import.meta.dirname, '..', 'docs', 'local-models.md'));
const jsonIn = (name: string): unknown =>
  JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'local-trial', name), 'utf8'));

const trial = readSummary(jsonIn('summary.json')),
  models = readModels(jsonIn('models.json')),
  page = pageOf(trial, LOCAL_FIGURES, models),
  wrong = disagreements(LOCAL_FIGURES, trial, models).map(what => `src/shared/localFigures.ts: ${what}`);

if (!check) {
  fs.writeFileSync(FILE, page);
  console.log(`wrote ${path.relative(process.cwd(), FILE)}`);
} else if (!fs.existsSync(FILE) || fs.readFileSync(FILE, 'utf8') !== page) {
  wrong.push('docs/local-models.md is out of date. Run: node tools/local-models-doc.ts');
}
if (wrong.length) {
  console.error(wrong.join('\n'));
  process.exitCode = 1;
} else console.log('docs/local-models.md and the figures for local models are what the trial found');
