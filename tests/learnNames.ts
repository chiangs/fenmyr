// Each tab, button and command that /learn's cards, the tours and setup name is still made by the code under that name.
// tests/support/namesScreens.ts, namesProcess.ts and namesTours.ts say which file makes each, and with what code: this
// fails when the file no longer holds it, which is a rename the words must follow, and when they no longer say the name,
// which is a line to remove. The prototype boards' tours are /learn's first chapters, so they are read with its cards.
import assert from 'node:assert';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { type TourStep, textOf } from '../src/web/app/tourPlan.ts';
import { TOUR } from '../src/web/app/tourSteps.ts';
import { PROCESS_CHAPTERS } from '../src/web/proto/learnProcess.ts';
import { SCREENS_CHAPTERS } from '../src/web/proto/learnScreens.ts';
import { checks } from './support/checks.ts';
import type { Named } from './support/named.ts';
import { PROCESS_NAMES } from './support/namesProcess.ts';
import { SCREENS_NAMES } from './support/namesScreens.ts';
import { SETUP_NAMES, TOUR_NAMES } from './support/namesTours.ts';

const c = checks();
const wordsOf = (steps: readonly TourStep[]) =>
  steps.map(st => textOf(st, { lacks: null, proto: true, controls: true })).join('\n');
const setup =
  parseHTML(fs.readFileSync('web/index.html', 'utf8')).document.getElementById('onboard')?.textContent ?? '';
const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function hold(kind: string, words: string, names: readonly Named[]) {
  for (const { name, file, code } of names)
    await c.check(`${kind}: ${name}`, () => {
      assert.ok(
        fs.readFileSync(file, 'utf8').includes(code),
        `${file} no longer has ${code}, so what is it called now?`,
      );
      assert.match(words, new RegExp(`(?<!\\w)${escaped(name)}(?!\\w)`), 'the words no longer say it');
    });
}
const stepsOf = (chapters: typeof SCREENS_CHAPTERS) => chapters.flatMap(ch => ch.steps);
await hold('screens', wordsOf(stepsOf(SCREENS_CHAPTERS)), SCREENS_NAMES);
await hold('process', wordsOf(stepsOf(PROCESS_CHAPTERS)), PROCESS_NAMES);
await hold('tour', wordsOf(TOUR), TOUR_NAMES);
await hold('setup', setup, SETUP_NAMES);
c.done();
