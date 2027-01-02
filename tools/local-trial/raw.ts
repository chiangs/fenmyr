// What the runs of a trial leave behind, in a folder of its own that git ignores: `about.json` says when and on what it was
// run, and `runs.jsonl` has a line for each call, written as the call ends. A run that is stopped loses at most the call it
// was in, and is picked up from here.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod/mini';
import { callSchema, keyOf } from './matrix.ts';
import { sameAsked } from './sent.ts';

/** Whether the server still had half of a prompt or more, and so read it in next to no time. */
export const isKept = ({ cached, read }: { cached: number; read: number }) => cached > 0 && cached * 2 >= read;

/** A model that is loaded says it took a few tenths of this to load, in milliseconds. One that says more was loaded again
 *  inside the answer's time, after the server or its runner came down, and that time is no figure. */
export const RELOADED = 1_000;

const runSchema = z.object({
  ...callSchema.shape,
  at: z.string(),
  /** How long the prompt was, in characters, to set beside the tokens the server read. */
  chars: z.number(),
  /** The prompt's fingerprint, by which `sameAsked` knows an answer to another one. */
  asked: z.optional(z.string()),
  /** How long the model took to load before this call and the ones around it, and the memory it then took, in all and of the
   *  graphics card's, by the server's count. `card` is the card's own, which is the one to go by. */
  loaded: z.optional(z.object({ ms: z.number(), bytes: z.number(), onCard: z.number(), card: z.optional(z.number()) })),
  outcome: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('answered'),
      text: z.string(),
      /** It stopped at the most it may answer with. */
      cut: z.boolean(),
      /** The server's own count of tokens. `cached`: the ones of `read` it still had from the call before. */
      read: z.number(),
      cached: z.number(),
      wrote: z.number(),
      /** `load` is next to nothing, since the model is loaded before it is asked, unless it was loaded again meanwhile. */
      ms: z.object({ load: z.number(), first: z.number(), total: z.number() }),
      /** What the server counts for reading the prompt and for writing the answer, in milliseconds. */
      spent: z.object({ reading: z.number(), writing: z.number() }),
    }),
    /** Too long: for the app, which then sends nothing, or for the server. */
    z.object({ kind: z.literal('refused'), by: z.enum(['app', 'server']) }),
    z.object({ kind: z.literal('failed'), code: z.string(), why: z.string() }),
  ]),
});
export type Run = z.infer<typeof runSchema>;

const startSchema = z.object({
  at: z.string(),
  /** The commit the tool was run from. */
  commit: z.string(),
  machine: z.object({
    card: z.string(),
    /** What was in use on the graphics card before any model was loaded, in MB. */
    cardInUse: z.optional(z.number()),
    processor: z.string(),
    memoryGB: z.number(),
    system: z.string(),
    server: z.string(),
    /** How the server was set, when the trial started it. */
    settings: z.optional(z.string()),
  }),
});
export type Start = z.infer<typeof startSchema>;
const aboutSchema = z.object({ v: z.literal(1), stage: z.string(), starts: z.array(startSchema) });
export type About = z.infer<typeof aboutSchema>;

const parsed = <T>(schema: z.ZodMiniType<T>, text: string): T => {
  const json: unknown = JSON.parse(text);
  return z.parse(schema, json);
};

/** The lines of a file that is only ever added to, none when it isn't there. */
export function readLines<T>(file: string, schema: z.ZodMiniType<T>): T[] {
  // the power can go in the middle of a line, and the next one must not be joined to it
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '',
    whole = text.slice(0, text.lastIndexOf('\n') + 1);
  // shortened in place: a kill while the whole of it is written again could lose a night's answers
  if (whole !== text) fs.truncateSync(file, Buffer.byteLength(whole));
  return whole.split('\n').flatMap(line => (line ? [parsed(schema, line)] : []));
}

export function openRaw(dir: string) {
  const file = path.join(dir, 'runs.jsonl'),
    about = path.join(dir, 'about.json');
  fs.mkdirSync(dir, { recursive: true });
  const every = readLines(file, runSchema),
    // one to a prompt that has changed since says nothing of today's, and its call is made again
    runs = every.filter(sameAsked),
    done = new Set(runs.map(keyOf));
  return {
    dir,
    runs,
    /** The tasks with answers to what was asked before, and none to what is asked today. */
    outdated: () => [...new Set(every.filter(run => !done.has(keyOf(run))).map(run => run.task))],
    has: (call: Parameters<typeof keyOf>[0]) => done.has(keyOf(call)),
    add(run: Run) {
      fs.appendFileSync(file, `${JSON.stringify(run)}\n`);
      runs.push(run);
      done.add(keyOf(run));
    },
    about: () => (fs.existsSync(about) ? parsed(aboutSchema, fs.readFileSync(about, 'utf8')) : undefined),
    /** Each start is kept, since a run may be picked up on another commit or beside another program. */
    begin(stage: string, start: Start) {
      const starts = [...(this.about()?.starts ?? []), start];
      // whole or not at all, since half of one would stop the next start
      fs.writeFileSync(`${about}.new`, `${JSON.stringify({ v: 1, stage, starts } satisfies About, null, 2)}\n`);
      fs.renameSync(`${about}.new`, about);
    },
  };
}
export type Raw = ReturnType<typeof openRaw>;
