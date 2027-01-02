// What the trial of local models comes to for the person who picks one, as a page of the docs, and whether the app's own
// figures are still what the trial found.
import { z } from 'zod/mini';
import type { LocalFigures } from '../../src/shared/localFigures.ts';
import type { LocalJob } from '../../src/shared/localJobs.ts';
import type { TrialModel } from './matrix.ts';
import { BAR, memoryClass } from './passMark.ts';

const picks = z.optional(z.object({ smallest: z.string(), recommended: z.string() }));
const jobPicks = z.object({ '12gb': picks, '24gb': picks });
const summarySchema = z.object({
  runs: z
    .array(
      z.object({
        starts: z
          .array(z.object({ at: z.string(), machine: z.object({ card: z.string(), server: z.string() }) }))
          .check(z.minLength(1)),
      }),
    )
    .check(z.minLength(1)),
  picks: z.object({ rewrite: jobPicks, ask: jobPicks }),
  charsPerToken: z.record(z.string(), z.number()),
  rows: z.array(
    z.object({
      tag: z.string(),
      job: z.enum(['rewrite', 'ask']),
      way: z.object({ window: z.number(), think: z.boolean(), temperature: z.number() }),
      calls: z.number(),
      right: z.object({ rate: z.number(), low: z.number(), high: z.number() }),
      later: z.optional(z.number()),
      done: z.optional(z.number()),
      gb: z.optional(z.number()),
      short: z.array(z.string()),
    }),
  ),
});
export type Trialled = z.infer<typeof summarySchema>;
export const readSummary = (json: unknown): Trialled => z.parse(summarySchema, json);
type Row = Trialled['rows'][number];

/** The model to recommend for a job, and the memory of the computers it is for: the smaller when one does it there. */
function pickOf({ picks }: Trialled, job: LocalJob) {
  for (const on of ['12gb', '24gb'] as const) {
    const pick = picks[job][on];
    if (pick) return { tag: pick.recommended, on };
  }
  return undefined;
}

/** Each of the app's figures that isn't what the trial found, in words that say what it should be. */
export function disagreements(figures: LocalFigures, trial: Trialled, models: readonly TrialModel[]): string[] {
  const found: string[] = [];
  for (const job of ['rewrite', 'ask'] as const) {
    const pick = pickOf(trial, job),
      { recommended, cleared, temperature, seconds } = figures.jobs[job];
    // the app gives up when the trial would have called it too slow
    for (const limit of ['first', 'done'] as const)
      if (seconds[limit] !== BAR[job][limit])
        found.push(`jobs.${job}.seconds.${limit} is ${seconds[limit]}, and the trial's bar is ${BAR[job][limit]}`);
    if (!pick) {
      if (cleared) found.push(`jobs.${job}.cleared is true, and no model reached the bar`);
      continue;
    }
    // small edits wait for the app, which can't send one to a local model yet (#1231)
    if (!cleared && job === 'rewrite') found.push(`jobs.rewrite.cleared is false, and ${pick.tag} does it well enough`);
    const params = Math.floor(models.find(m => m.tag === pick.tag)?.params ?? 0),
      { window } = figures.classes[pick.on];
    if (recommended !== params) found.push(`jobs.${job}.recommended is ${recommended}, and ${pick.tag} has ${params}`);
    const asRun = trial.rows.find(
      r =>
        r.tag === pick.tag &&
        r.job === job &&
        r.way.window === window &&
        !r.way.think &&
        r.way.temperature === temperature,
    );
    if (!asRun) found.push(`${pick.tag} wasn't tried at ${job} as the app runs it: ${window}, ${temperature}`);
    else if (asRun.short.length) found.push(`${pick.tag} falls short at ${job} as the app runs it`);
  }
  for (const [name, { most }] of Object.entries(figures.classes))
    if (memoryClass(most) !== name || memoryClass(most + 0.01) === name)
      found.push(`classes.${name}.most is ${most}, which isn't where the trial's bar has it`);
  for (const [family, per] of Object.entries(trial.charsPerToken))
    if (figures.charsPerToken * (1 - figures.margin) > per)
      found.push(`charsPerToken is ${figures.charsPerToken}, and ${family} models had ${per}`);
  return found;
}

const share = (n: number) => `${Math.round(n * 100)}%`;
const percent = (r: Row | undefined) => (r ? share(r.right.rate) : 'not tried');
const tokens = (n: number) => n.toLocaleString('en-GB');
const seconds = (r: Row | undefined) => (r?.done === undefined ? 'not tried' : `${(r.done / 1000).toFixed(1)} s`);
const memory = (r: Row | undefined) => (r?.gb === undefined ? 'not known' : `${r.gb.toFixed(1)} GB`);
const table = (head: readonly string[], rows: readonly (readonly string[])[]) =>
  [head, head.map(() => '---'), ...rows].map(cells => `| ${cells.join(' | ')} |`).join('\n');
const CARD = { '12gb': '12 GB', '24gb': '24 GB' } as const;
const DAY = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

/** The page. Its sentences say what the first trial found, so read them again beside the tables after another one. */
export function pageOf(trial: Trialled, figures: LocalFigures, models: readonly TrialModel[]): string {
  const base = { rewrite: figures.jobs.rewrite.temperature, ask: figures.jobs.ask.temperature },
    rowAt = (tag: string, job: LocalJob, window = 16_000, think = false) =>
      trial.rows.find(
        r =>
          r.tag === tag &&
          r.job === job &&
          r.way.window === window &&
          r.way.think === think &&
          r.way.temperature === base[job],
      ),
    edits = figures.jobs.ask.cleared,
    rewriting = pickOf(trial, 'rewrite'),
    editing = pickOf(trial, 'ask');

  const choices = [
    { pick: rewriting, job: 'rewrite', what: 'Rewriting words in a doc' },
    { pick: editing, job: 'ask', what: `Small changes to a board${edits ? '' : ' (not in the app yet)'}` },
  ] as const;
  const choiceRows = choices.flatMap(({ pick, job, what }) =>
    pick
      ? [[what, `\`${pick.tag}\``, memory(rowAt(pick.tag, job)), CARD[pick.on]]]
      : [[what, 'none does it well enough', '', '']],
  );

  const tried = [...models]
    .filter(m => rowAt(m.tag, 'ask'))
    .sort((a, b) => (rowAt(b.tag, 'ask')?.right.rate ?? 0) - (rowAt(a.tag, 'ask')?.right.rate ?? 0));
  const triedRows = tried.map(({ tag }) => {
    const ask = rowAt(tag, 'ask'),
      rewrite = rowAt(tag, 'rewrite');
    return [`\`${tag}\``, memory(ask), percent(ask), seconds(ask), percent(rewrite), seconds(rewrite)];
  });
  const more = tried.filter(({ tag }) => rowAt(tag, 'ask', 16_000, true)),
    moreRows = more.map(({ tag }) => [
      `\`${tag}\``,
      percent(rowAt(tag, 'ask', 8_000)),
      percent(rowAt(tag, 'ask')),
      percent(rowAt(tag, 'ask', 32_000)),
      `${percent(rowAt(tag, 'ask', 16_000, true))}, in ${seconds(rowAt(tag, 'ask', 16_000, true))}`,
    ]);

  const later = more.flatMap(({ tag }) => {
      const on = rowAt(tag, 'ask')?.later;
      return on === undefined ? [] : [`\`${tag}\` got ${share(on)}`];
    }),
    laterWords = later.length ? ` Of those alone, ${new Intl.ListFormat('en-GB').format(later)}.` : '',
    picked = editing && rowAt(editing.tag, 'ask')?.right,
    spread = picked
      ? ` \`${editing.tag}\` got between ${share(picked.low)} and ${share(picked.high)} of the changes right from one time to the next.`
      : '',
    windows = new Intl.ListFormat('en-GB', { type: 'disjunction' }).format([
      ...new Set(Object.values(figures.classes).map(c => tokens(c.window))),
    ]);

  const small = '**Below the recommended size** means that it can be used, and gets more wrong.',
    menu = edits ? small : `**Rewrites only** is what any model that does well enough says today. ${small}`;

  const start = trial.runs[0]?.starts[0],
    day = start ? DAY.format(new Date(start.at)) : '',
    machine = start?.machine;

  const now = edits
    ? 'She can rewrite words in a doc this way, and make small changes to a board, such as adding, moving and sorting notes.'
    : "She can rewrite words in a doc this way. She can't change a board with one yet.";

  return `<!-- Written by tools/local-models-doc.ts from what the trial of local models found. Change tools/local-trial/page.ts, not this file. -->

# Models on your own computer

Myra can do some of her work with a model that runs on your computer, through [Ollama](https://ollama.com), and what the model is sent stays there. ${now} The rest of what she does with AI needs Claude Code.

## Which model to use

${table(['What for', 'Model', 'Graphics memory it takes', 'Graphics card'], choiceRows)}

1. Install Ollama and get the model in a terminal, such as \`ollama pull ${rewriting?.tag ?? 'the model'}\`.
2. Check that Settings → Myra → Local models finds the server.
3. In Myra's chat, open the menu with her model and choose it under **More models**.

The menu says what a model is good for. ${menu}

Take what a local model gives you as a first draft to read and put right. The trial below checked that facts are kept and that only the cards you asked about change. It didn't settle how well the words read.

## How each model did

Each model was asked for 34 changes to made-up boards and for 6 rewrites, five times each. A change is right when it does what was asked and touches nothing else. A rewrite is right when every name and number is still there, and when it is a list only if it should be one. To be recommended, a model has to get ${BAR.ask.right * 100}% of the changes right, or ${BAR.rewrite.right * 100}% of the rewrites.

${table(['Model', 'Graphics memory', 'Changes right', 'Time for one', 'Rewrites right', 'Time for one'], triedRows)}

Each score rests on 34 changes or 6 rewrites, mostly answered alike each time, so a few points between two models mean nothing.${spread} Where two are that close, the one that takes less memory is recommended.

The times are the middle ones, once the model is loaded. Loading took from a few seconds to half a minute, and takes longer from a slow disk.

## A bigger window, or thinking first

${table(['Changes right', '8,000 tokens', '16,000', '32,000', '16,000, thinking first'], moreRows)}

A bigger window lets a model see more of a big board at once. It didn't make these answers better. Thinking first takes longer, and its room comes out of what the board is given. It helped the smallest of these most, though not enough, and \`gemma4:12b\`, which was tried that way once and not five times, often ran out of room before it answered. So Fenmyr runs models with ${windows} tokens, by their size, and without thinking.

## How it was tried

- It began on ${day}, with ${machine?.server ?? 'Ollama'}'s own settings and no prompts kept between calls. The graphics card was: ${machine?.card ?? 'not known'}. An ordinary graphics card is taken to be three times as slow.
- All of the models are in 4 bits, which is what Ollama gives you unless you ask for another.
- What the models are told was improved while they were being tried, so the figures may be a little kind to them. To see how kind, 12 of the 34 changes were written later by somebody who hadn't read it.${laterWords}
- A Mac with Apple silicon wasn't tried. Its memory is shared, so a model needs about as much of it free as the table says.
- The tasks, every rule and the figures are in the repo, under \`tools/local-trial/\`.
`;
}
