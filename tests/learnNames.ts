// Each tab, button and command that /learn's cards name is still made by the code under that name. tests/support/
// namesScreens.ts and namesProcess.ts say which file makes each, and with what code: this fails when the file no longer
// holds it, which is a rename the cards must follow, and when no card says the name any more, which is a line to remove.
import assert from 'node:assert';
import fs from 'node:fs';
import { type Chapter, textOf } from '../src/web/app/tourPlan.ts';
import { PROCESS_CHAPTERS } from '../src/web/proto/learnProcess.ts';
import { SCREENS_CHAPTERS } from '../src/web/proto/learnScreens.ts';
import { checks } from './support/checks.ts';
import type { Named } from './support/named.ts';
import { PROCESS_NAMES } from './support/namesProcess.ts';
import { SCREENS_NAMES } from './support/namesScreens.ts';

const c = checks();
const wordsOf = (chapters: readonly Chapter[]) =>
  chapters.flatMap(ch => ch.steps.map(st => textOf(st, { lacks: null, proto: true, controls: true }))).join('\n');
const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function hold(kind: string, chapters: readonly Chapter[], names: readonly Named[]) {
  const words = wordsOf(chapters);
  for (const { name, file, code } of names)
    await c.check(`${kind}: ${name}`, () => {
      assert.ok(
        fs.readFileSync(file, 'utf8').includes(code),
        `${file} no longer has ${code}, so what is it called now?`,
      );
      assert.match(words, new RegExp(`(?<!\\w)${escaped(name)}(?!\\w)`), 'no card says it');
    });
}
await hold('screens', SCREENS_CHAPTERS, SCREENS_NAMES);
await hold('process', PROCESS_CHAPTERS, PROCESS_NAMES);
c.done();
