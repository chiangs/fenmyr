import fs from 'node:fs';
import os from 'node:os';
import { HostError } from '../shared/hostError.ts';
import type { ModelChoice } from '../shared/models.ts';
import type {
  Chattiness,
  Connections,
  MyraStyle,
  Ops,
  PlanAsk,
  SlashCommand,
  UsageSummary,
  VaultNoteForMyra,
  VaultTaskForMyra,
} from '../shared/ops.ts';
import {
  type Added,
  ASK_ROOT,
  type CardFile,
  parseCardPictures,
  parseFiles,
  parseNoPicture,
  parseSketches,
  writeFiles,
} from './askFiles.ts';
import { thrownFields } from './callLog.ts';
import { type Offer, offerArgs } from './connectors.ts';
import { log } from './log.ts';
import { modelArgs, noteDefaultWindow, parseChoice } from './models.ts';
import P from './paths.ts';
import * as prompts from './prompts.ts';
import { isRecord, jsonSafe, readJSON, run, strings, text, type Untrusted } from './util.ts';
import { parseVibe } from './vibeParse.ts';

const home = os.homedir();
const isExe = (f: string) => {
  try {
    fs.accessSync(f, fs.constants.X_OK);
    return fs.statSync(f).isFile();
  } catch {
    return false;
  }
};

// looked up again when it's missing (at most every 20 seconds, since asking the shell is slow),
// so installing Claude Code while Fenmyr is open just works
let found: string | null = null,
  missingSince = 0,
  looking: Promise<string | null> | null = null;
export async function claudePath(): Promise<string | null> {
  if (found && isExe(found)) return found;
  if (Date.now() - missingSince < 20000) return null;
  looking ??= findClaude()
    .then(p => {
      found = p;
      missingSince = p ? 0 : Date.now();
      return p;
    })
    .finally(() => {
      looking = null;
    });
  return looking;
}
async function findClaude(): Promise<string | null> {
  const spots = [
    `${home}/.local/bin/claude`,
    `${home}/.claude/local/claude`,
    '/usr/bin/claude',
    '/usr/local/bin/claude',
    '/opt/homebrew/bin/claude',
    `${home}/.npm-global/bin/claude`,
    `${home}/.volta/bin/claude`,
    `${home}/.bun/bin/claude`,
  ];
  try {
    const nvm = `${home}/.nvm/versions/node`;
    spots.push(
      ...fs
        .readdirSync(nvm)
        .sort()
        .reverse()
        .map(v => `${nvm}/${v}/bin/claude`),
    );
    // ignores on purpose: no nvm folder is one place fewer to look in
  } catch {}
  const hit = spots.find(isExe);
  if (hit) return hit;
  // the person's own shell (with their config) knows where else it might be; the time limit is for slow shells
  const shell = process.env.SHELL || '/bin/bash';
  for (const args of [
    ['-l', '-c', 'command -v claude'],
    ['-l', '-i', '-c', 'command -v claude'],
  ]) {
    const r = await run(shell, args, 6);
    const p = r.out
      .toString('utf8')
      .split('\n')
      .map(s => s.trim())
      .filter(s => s.startsWith('/'))
      .pop();
    if (p && isExe(p)) return p;
  }
  return null;
}

// rows of [seconds, tokens in, tokens out, cost in USD]
const readUsage = (): unknown[] => {
  const a = readJSON(P.usageFile);
  return Array.isArray(a) ? a : [];
};
const at = (row: unknown, i: number) => (Array.isArray(row) ? Number(row[i]) || 0 : 0);
function claudeResult(data: Buffer, model: ModelChoice | undefined) {
  const raw = data.toString('utf8');
  let j: unknown;
  try {
    j = JSON.parse(raw);
  } catch {
    return { text: raw, isError: false };
  }
  if (!isRecord(j) || typeof j.result !== 'string') return { text: raw, isError: isRecord(j) && Boolean(j.is_error) };
  noteUsage(j);
  noteDefaultWindow(j, model);
  return { text: j.result, isError: j.is_error === true };
}
// one call's tokens and cost, from Claude Code's result
export function noteUsage(j: Record<string, unknown>) {
  const u = isRecord(j.usage) ? j.usage : {},
    n = (k: string) => Number(u[k]) || 0;
  const all = readUsage();
  all.push([
    Date.now() / 1000,
    n('input_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens'),
    n('output_tokens'),
    Number(j.total_cost_usd) || 0,
  ]);
  if (all.length > 5000) all.splice(0, all.length - 5000);
  try {
    fs.writeFileSync(P.usageFile, JSON.stringify(all));
    // ignores on purpose: a figure missing from the usage list is not worth failing an answer that has been given
  } catch {}
}
// tokens in include the context Claude re-reads from its cache
export function usageSummary(): UsageSummary {
  const all = readUsage(),
    now = new Date(),
    day = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000,
    week = now.getTime() / 1000 - 7 * 86400;
  const sum = (since: number) => {
    const xs = all.filter(e => at(e, 0) >= since),
      f = (i: number) => xs.reduce((s: number, e) => s + at(e, i), 0);
    return { asks: xs.length, tokensIn: f(1), tokensOut: f(2), cost: f(3) };
  };
  return { today: sum(day), week: sum(week), all: sum(0), since: all.length ? at(all[0], 0) : 0 };
}
export function resetUsage(): true {
  try {
    fs.rmSync(P.usageFile, { force: true });
  } catch (e) {
    log('usage-reset-failed', thrownFields(e));
  }
  return true;
}

// Myra's calls always run with Claude Code hooks switched off, so hooks meant for the person's own Claude Code sessions (a desktop pet's
// thinking meter, reply bubbles…) don't fire for her background requests. Skills, plugins, connectors and the login are unaffected.
export const hookArgs = (more: Record<string, unknown> = {}) => [
  '--settings',
  JSON.stringify({ disableAllHooks: true, ...more }),
];

// Its file tools refuse to read or write outside the folder it runs in and the folders added for it, whatever
// permission mode it runs in. Claude Code enforces this.
export const FOLDER_ONLY = { blockWritesOutsideWorkingDirectories: true, blockReadsOutsideWorkingDirectories: true };

// Claude Code's own words when nobody is signed in, or the plan or key it found won't do. It names no code of its own, so
// this is the one place the words are read, and the page gets `signin` for them.
const SIGNED_OUT = /log ?in|api key|auth|credential|subscription|not (signed|logged)|oauth|unauthori[sz]ed|401|403/i;
const failure = (words: string) => {
  const why = words.slice(0, 300);
  return new HostError(SIGNED_OUT.test(why) ? 'signin' : 'failed', why);
};

// `offer`: the tools and connections the call may use, and nothing else (see connectors.ts)
// `cwd`: run there, with file tools kept inside it, so a request never reaches the folder that holds the boards.
// `signal`: aborting it kills Claude Code, and the call fails as it does for any run that gave no answer
// `ephemeral`: Claude Code keeps no transcript of the call. It saves each session's whole prompt under ~/.claude/projects
// otherwise, which a prompt that holds a song's lyrics must not be: they are for one reading and kept nowhere
type RunOptions = { need?: string; cwd?: string; model?: ModelChoice; signal?: AbortSignal; ephemeral?: boolean };
async function runClaude(
  prompt: string,
  offer: Offer,
  timeout: number,
  { need = 'I need Claude Code to do that.', cwd, model, signal, ephemeral }: RunOptions = {},
) {
  const claude = await claudePath();
  if (!claude) throw new HostError('no-claude', need);
  const { args, settings } = offerArgs(offer);
  // the prompt goes on stdin: one command-line argument can't pass 128 KiB on Linux
  const r = await run(
    claude,
    [
      '-p',
      '--output-format',
      'json',
      ...(ephemeral ? ['--no-session-persistence'] : []),
      ...hookArgs({ ...(cwd ? { permissions: FOLDER_ONLY } : {}), ...settings }),
      ...args,
      ...modelArgs(model),
    ],
    timeout,
    {},
    cwd,
    prompt,
    signal,
  );
  const { text, isError } = claudeResult(r.out, model);
  // a failed answer (not signed in, no plan…) comes back as an error, not as words for Myra to read
  if (isError) throw failure(text);
  if (r.code !== 0 && !text) throw failure(r.err.toString('utf8') || "Claude Code didn't answer");
  return text;
}

// a call that only thinks: no built-in tool, no connection
const NONE: Offer = { builtin: [], grants: [] };
const CHATS: readonly Chattiness[] = ['quiet', 'normal', 'chatty'];
function parseStyle(s: unknown): MyraStyle {
  const r = isRecord(s) ? s : {};
  const chat = CHATS.find(c => c === r.chat) ?? 'normal';
  return { name: text(r.name), chat, emoji: Boolean(r.emoji) };
}
function parseCommands(list: unknown): SlashCommand[] | undefined {
  if (!Array.isArray(list)) return undefined;
  return list.filter(isRecord).map(c => ({
    cmd: text(c.cmd),
    arg: typeof c.arg === 'string' ? c.arg : undefined,
    desc: text(c.desc),
    ex: typeof c.ex === 'string' ? c.ex : Array.isArray(c.ex) ? strings(c.ex) : undefined,
    opts: Array.isArray(c.opts) ? strings(c.opts) : undefined,
  }));
}
const parseVaultNotes = (list: unknown): VaultNoteForMyra[] =>
  (Array.isArray(list) ? list : [])
    .slice(0, 8)
    .filter(isRecord)
    .map(n => ({
      vault: text(n.vault),
      path: text(n.path),
      title: text(n.title),
      tags: strings(n.tags),
      text: text(n.text),
    }));

function parseVaultTasks(v: unknown): { items: VaultTaskForMyra[]; summary: string } | undefined {
  if (!isRecord(v) || !Array.isArray(v.items)) return undefined;
  const items = v.items
    .slice(0, 300)
    .filter(isRecord)
    .map(n => ({
      vault: text(n.vault),
      rel: text(n.rel),
      title: text(n.title),
      heading: text(n.heading),
      text: text(n.text),
      ...(typeof n.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n.due) ? { due: n.due } : {}),
      kids: (Array.isArray(n.kids) ? n.kids : [])
        .slice(0, 30)
        .filter(isRecord)
        .map(k => ({ t: text(k.t), done: k.done === true })),
    }));
  return { items, summary: text(v.summary).slice(0, 300) };
}
// The plan waiting when the message was sent, cut to a size a prompt can carry.
function parsePlan(x: unknown): PlanAsk | undefined {
  if (!isRecord(x) || !text(x.reply)) return undefined;
  return {
    request: text(x.request).slice(0, 2000),
    reply: text(x.reply).slice(0, 20000),
    steps: strings(x.steps)
      .slice(0, 12)
      .map(s => s.slice(0, 200)),
  };
}
const NEED = 'I need Claude Code to think. Set it up (Settings → Connections shows how), then try again.';
// the asks that can be stopped, by the id the window gave them, for as long as they run
const asking = new Map<string, AbortController>();
/** Kills the Claude Code behind the ask with this id. False when none is running. The ask itself still ends, with an
 *  error, because no answer came; the window drops what comes back for an ask it stopped. */
export function askStop(id: string): boolean {
  const stop = asking.get(id);
  stop?.abort();
  return stop !== undefined;
}
export async function ask(a: Untrusted<Ops['ask']['args']>): Promise<string> {
  const added = parseFiles(a.files),
    sketches = parseSketches(a.sketches),
    cards = parseCardPictures(a.cardPictures),
    pictures = [...added, ...sketches, ...cards];
  const confirmed = Boolean(a.confirmed),
    mobbin = a.mobbin === undefined || Boolean(a.mobbin),
    higgs = a.higgs === undefined || Boolean(a.higgs),
    web = Boolean(a.web);
  const offer: Offer = { builtin: [], grants: [] };
  if (pictures.length) offer.builtin.push('Read');
  if (web) offer.builtin.push('WebSearch', 'WebFetch');
  if (mobbin) offer.grants.push({ connector: 'mobbin', use: 'search' });
  // the generator is only switched on after the person taps "yes" in the app: spending credits needs their say-so
  if (confirmed && higgs) offer.grants.push({ connector: 'higgsfield', use: 'generate' });
  // written in the order they were given: the person's files, then the sketches, then the cards' pictures
  const vibe = parseVibe(a.vibe),
    written = pictures.length ? writeFiles<Added | CardFile>(pictures) : null,
    out = written?.files ?? [];
  // her tone settings and slash commands go in the prompt, not in the board data
  const snapshot: Record<string, unknown> = isRecord(a.board) ? a.board : {};
  const { myraStyle, commands, ...board } = snapshot;
  const prompt = prompts.ask({
    request: text(a.prompt),
    boardJSON: jsonSafe(board),
    style: parseStyle(myraStyle),
    commands: parseCommands(commands),
    confirmed,
    mobbin,
    higgs,
    web,
    vaultNotes: parseVaultNotes(a.vaultNotes),
    vaultTasks: parseVaultTasks(a.vaultTasks),
    canVault: Boolean(a.canVault),
    prototype: isRecord(board.prototype),
    process: isRecord(board.prototype) && board.prototype.kind === 'process',
    spec: isRecord(board.prototype) && typeof board.prototype.spec === 'string' ? board.prototype.spec : '',
    questions:
      isRecord(board.prototype) && Array.isArray(board.prototype.questions)
        ? board.prototype.questions
            .filter((id: unknown): id is string => typeof id === 'string' && id.length <= 64)
            .slice(0, 200)
        : [],
    files: out.slice(0, added.length),
    sketches: out.slice(added.length, added.length + sketches.length),
    cards: {
      pictures: out.flatMap(f => ('id' in f ? [{ path: f.path, id: f.id, name: f.name }] : [])),
      none: parseNoPicture(a.noPicture),
    },
    plan: parsePlan(a.plan),
    vibe,
  });
  // listed before the first wait, so a stop that comes while Claude Code is still being found takes it too
  const id = text(a.id),
    stop = new AbortController();
  if (id) asking.set(id, stop);
  try {
    const model = await parseChoice(a.myraModel);
    return await runClaude(prompt, offer, 300, {
      need: NEED,
      cwd: ASK_ROOT,
      model,
      signal: stop.signal,
      ephemeral: !!vibe?.lyrics,
    });
  } finally {
    asking.delete(id);
    if (written) fs.rmSync(written.dir, { recursive: true, force: true });
  }
}
export async function rewrite(a: Untrusted<Ops['rewrite']['args']>): Promise<string> {
  const words = { text: text(a.text), how: text(a.how), title: text(a.title), around: text(a.around) };
  const model = await parseChoice(a.myraModel);
  return (await runClaude(prompts.rewrite(words), NONE, 180, { need: NEED, model })).trim();
}
// Higgsfield in two steps: the quote only looks up the price and balance, and generating is only called after the person taps yes
export const higgsQuote = async (a: Untrusted<Ops['higgsQuote']['args']>) =>
  runClaude(
    prompts.higgsQuote({ model: text(a.model) }),
    { builtin: [], grants: [{ connector: 'higgsfield', use: 'quote' }] },
    180,
    { model: await parseChoice(a.myraModel) },
  );
export const higgsMake = async (a: Untrusted<Ops['higgsMake']['args']>) =>
  runClaude(
    prompts.higgsMake({ model: text(a.model), style: text(a.style) }, jsonSafe(a.images || [])),
    { builtin: [], grants: [{ connector: 'higgsfield', use: 'make' }] },
    1200,
    { model: await parseChoice(a.myraModel) },
  );
// without Higgsfield, Claude can still draw simple flat illustrations as SVG, with no credits spent
export const drawFill = async (a: Untrusted<Ops['drawFill']['args']>) =>
  runClaude(prompts.drawFill({ style: text(a.style) }, jsonSafe(a.images || [])), NONE, 600, {
    model: await parseChoice(a.myraModel),
  });

export async function connections(): Promise<Connections> {
  const claude = await claudePath();
  if (!claude) return { claude: false, mobbin: false, higgsfield: false };
  const r = await run(claude, ['mcp', 'list'], 60);
  const lines = r.out.toString('utf8').toLowerCase().split('\n');
  const ok = (name: string) => lines.some(l => l.includes(name) && l.includes('connected') && !l.includes('needs'));
  return { claude: true, mobbin: ok('mobbin'), higgsfield: ok('higgsfield') };
}
