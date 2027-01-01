import fs from 'node:fs';
import path from 'node:path';
import type { Launched } from './launch.ts';
import { logLines } from './logLines.ts';
import { MODELS, OPUS, versionOf } from './modelNames.ts';
import { standIn } from './standIn.ts';

// A stand-in Claude Code that keeps each request's question, prompt, arguments and the bytes of each file, sketch and
// card picture it lists, so a test can see what Myra was given. A question, or a rewrite, containing "slow" waits while
// the `hold` file exists. `started` lists the questions it began, with the process of each, even one that was killed
// before it answered; `reply` is what it answers from then on, as Myra's JSON, and `reportWindow` the context window it says it ran with, as a
// version of the model it was asked for, or of Opus when it was asked for none.
type Sent = {
  q: string;
  prompt: string;
  args: string[];
  cwd: string;
  files: { name: string; kind: string; b64: string }[];
  sketches: { name: string; b64: string }[];
  cards: { id: string; name: string; b64: string }[];
};

type Begun = { q: string; pid: number };

// the model and effort a run was given: what follows --model and --effort in its arguments
const after = (args: string[], flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
export const flagsOf = (args: string[]) => ({ model: after(args, '--model'), effort: after(args, '--effort') });

export function askStandIn(l: Launched) {
  const { page } = l;
  const work = path.join(l.data, 'standin'),
    log = path.join(work, 'sent.jsonl'),
    hold = path.join(work, 'hold'),
    begun = path.join(work, 'started.jsonl'),
    told = path.join(work, 'reply.json'),
    ran = path.join(work, 'window.json');
  fs.mkdirSync(work);
  standIn(
    path.join(l.data, '.local/bin'),
    'claude',
    'node',
    `const fs = require('node:fs');
if (process.argv[2] !== '-p') process.exit(0);
const prompt = fs.readFileSync(0, 'utf8');
const q = (/The person asked you: (.*)/.exec(prompt) ?? [])[1] ?? '';
const files = [...prompt.matchAll(/^\\d\\. (\\S+) \\(a (picture|text file) they called "([^"]*)"\\)$/gm)].map(m => ({
  name: m[3], kind: m[2], b64: fs.readFileSync(m[1]).toString('base64'),
}));
const sketches = [...prompt.matchAll(/^\\d\\. (\\S+) \\(sketch "([^"]*)"\\)$/gm)].map(m => ({
  name: m[2], b64: fs.readFileSync(m[1]).toString('base64'),
}));
const cards = [...prompt.matchAll(/^\\d+\\. (\\S+) \\(card "([^"]*)", (.*)\\)$/gm)].map(m => ({
  id: m[2], name: m[3], b64: fs.readFileSync(m[1]).toString('base64'),
}));
(async () => {
  fs.appendFileSync(${JSON.stringify(begun)}, JSON.stringify({ q, pid: process.pid }) + '\\n');
  while ((q || prompt).includes('slow') && fs.existsSync(${JSON.stringify(hold)})) await new Promise(r => setTimeout(r, 50));
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ q, prompt, args: process.argv.slice(3), cwd: process.cwd(), files, sketches, cards }) + '\\n');
  const reply = fs.existsSync(${JSON.stringify(told)}) ? fs.readFileSync(${JSON.stringify(told)}, 'utf8') : JSON.stringify({ say: 'ok' });
  const at = process.argv.indexOf('--model');
  const modelUsage = fs.existsSync(${JSON.stringify(ran)}) ? JSON.parse(fs.readFileSync(${JSON.stringify(ran)}, 'utf8'))[at < 0 ? ${JSON.stringify(OPUS.id)} : process.argv[at + 1]] : undefined;
  console.log(JSON.stringify({ type: 'result', is_error: false, result: reply, modelUsage }));
})();
`,
  );

  async function sentWhere(is: (s: Sent) => boolean, what: string): Promise<Sent> {
    for (let i = 0; i < 200; i++) {
      const lines = logLines(log);
      const hit = lines.map((s): Sent => JSON.parse(s)).find(is);
      if (hit) return hit;
      await page.waitForTimeout(100);
    }
    // what the page shows says which it was: words still in the box, a line from Myra that she can't, or neither
    const seen = await page.evaluate(() => {
      const box = document.getElementById('mcInput');
      return {
        box: box instanceof HTMLTextAreaElement ? box.value : null,
        chat: document.getElementById('mcList')?.innerText.slice(-600) ?? null,
      };
    });
    const began = logLines(begun).length;
    throw new Error(`not sent: ${what} (${began} begun; the page shows ${JSON.stringify(seen)})`);
  }
  const sentFor = (q: string) => sentWhere(s => s.q.endsWith(q), q);
  // a run that is not a question, such as a rewrite, has no question to find it by: its prompt holds these words
  const sentAbout = (words: string) => sentWhere(s => s.prompt.includes(words), words);
  // by the key, since while she works for the board the button is Stop, and only Enter sends another question behind
  async function send(q: string) {
    await page.fill('#mcInput', q);
    await page.press('#mcInput', 'Control+Enter');
  }
  // Her answer lands after the stand-in has logged the question. Until it does the send button is Stop, and the line she
  // then adds is the one the next step reads, so a step that goes on to press Send or read her last line waits for it.
  const myraLines = () => page.locator('#mcList .mc-msg.myra:not(.typing)').count();
  const landed = (before: number) =>
    page.waitForFunction(n => document.querySelectorAll('#mcList .mc-msg.myra:not(.typing)').length > n, before);
  async function sendAndWait(q: string) {
    const before = await myraLines();
    await send(q);
    const sent = await sentFor(q);
    await landed(before);
    return sent;
  }
  const started = (): Begun[] => logLines(begun).map((line): Begun => JSON.parse(line));
  const reply = (r: Record<string, unknown>) => fs.writeFileSync(told, JSON.stringify(r));
  // what Claude Code puts in a result's modelUsage, for each model it may be asked for: the version and its window
  const reportWindow = (contextWindow: number) =>
    fs.writeFileSync(
      ran,
      JSON.stringify(
        Object.fromEntries(MODELS.map(m => [m.id, { [versionOf(m).id]: { inputTokens: 2, contextWindow } }])),
      ),
    );
  return { sentFor, sentAbout, send, sendAndWait, myraLines, landed, hold, started, reply, reportWindow };
}
