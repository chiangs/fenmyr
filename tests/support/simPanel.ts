import assert from 'node:assert';
import { withTweaks } from '../../src/kit/process/engine/tweaks.ts';
import { doneAll } from '../../src/kit/process/views/simDone.ts';
import { readFlow } from './readFlow.ts';
import { pilotsRaw } from './simPilots.ts';
import type { simWorld } from './simWorld.ts';
import { need } from './simWorld.ts';

// What the tests of changing Simulate's assumptions share: the pilots flow where every choice at Triage says how often, what the
// engine gives a flow with controls on it, the controls a tweaks.json holds, and where the panel's rows, boxes and messages are.
export type Raw = ReturnType<typeof pilotsRaw>;

export const flowText = (flow: unknown) => `${JSON.stringify(flow, null, 2)}\n`;

/** The pilots flow where every choice at Triage says how often, so that they move together: 35, 20 and 45%. */
export const together = (): Raw => {
  const flow = pilotsRaw();
  const moves = flow.moves;
  assert.ok(Array.isArray(moves));
  const pass = moves.find(m => m.id === 'triage-assess');
  assert.ok(pass);
  pass.share = { of: 0.45, cards: ['triage-pass'] };
  return flow;
};

/** What the engine gives for the flow with `controls` on it. */
export const run = (flow: Raw, controls: Record<string, unknown>) =>
  need(doneAll(withTweaks(readFlow(flow), controls).flow));

export function panelOf(w: Awaited<ReturnType<typeof simWorld>>) {
  const { page, frame, text, until, assumes, tweaksOf } = w;
  const rows = assumes.locator('ul[aria-label="Numbers"] > li');
  // a step's row for how far its time varies starts with the step's name too, as the row for when people work can start
  // with a person's, so each has its own: `spread` and `hours`
  const row = (label: string) =>
    rows
      .filter({ hasText: new RegExp(`^${label}`) })
      .filter({ hasNot: frame.getByLabel(/, quickest of 8 in 10 visits$/) })
      .filter({ hasNot: frame.getByLabel(/ works? from$/) });
  const spread = (step: string) => rows.filter({ has: frame.getByLabel(`${step}, quickest of 8 in 10 visits`) });
  const hours = (who: string) => rows.filter({ has: frame.getByLabel(new RegExp(`^${who} works? from$`)) });
  const rowText = (label: string) => text(row(label));
  return {
    row,
    rowText,
    spread,
    hours,
    // the boxes of how far a step varies, and of when people work
    quickest: (step: string) => frame.getByLabel(`${step}, quickest of 8 in 10 visits`),
    slowest: (step: string) => frame.getByLabel(`${step}, slowest of 8 in 10 visits`),
    dayFrom: (who: string) => frame.getByLabel(new RegExp(`^${who} works? from$`)),
    dayTo: (who: string) => frame.getByLabel(new RegExp(`^${who} works? to$`)),
    noLimit: assumes.locator('ul[aria-label="Give a limit"]'),
    perWeek: frame.getByLabel('How many ideas a week'),
    weeks: frame.getByLabel('How many weeks'),
    alert: frame.getByRole('alert'),
    keep: page.locator('.kb-keep'),
    percent: (choice: string, step: string) => frame.getByLabel(`${choice}, after ${step}, per cent`),
    said: async () => (await w.seenNow()).status,
    // the controls a tweaks.json holds, as values
    kept: (file: string): Record<string, unknown> => {
      const all: Record<string, { value?: unknown }> = tweaksOf(file);
      return Object.fromEntries(Object.entries(all).map(([key, v]) => [key, v.value]));
    },
    // what a row says when its number is set by the person, whatever else it says
    youSet: (label: string) => until(async () => (await rowText(label)).includes('You set this'), `${label} is set`),
    notSet: (label: string) =>
      until(async () => !(await rowText(label)).includes('You set this'), `${label} is not set`),
  };
}
