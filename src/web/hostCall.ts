import { HostError, readHostError } from '../shared/hostError.ts';
import type { Ops } from '../shared/ops.ts';
import { showAll } from './canvas/offView.ts';
import { TIMEOUTS } from './hostTimeouts.ts';
import { settings } from './settings/settings.ts';

type Waiting = {
  res: (value: never) => void;
  rej: (err: Error) => void;
  op: keyof Ops;
  limit?: ReturnType<typeof setTimeout>;
};

// How the page reaches the host (src/host/main.ts). Outside the desktop app there is no host, and the bridge falls back.
export const native = !!window.fenmyrHost;
export const platform = native ? (window.fenmyrHost?.platform ?? 'linux') : 'web';
const waiting = new Map<number, Waiting>();
/** How many calls wait for an answer now, for a test to see that none is left behind. */
export const pendingCalls = () => waiting.size;
/** Which ops those calls are for, so a test names what it waits on and leaves the ones that wait on Claude. */
export const pendingOps = (): (keyof Ops)[] => [...waiting.values()].map(w => w.op);
// Where this page's ids start. A reload keeps the window, so an answer to the page before it can still arrive here: counting
// from the same number again would hand it to another call.
const PER_PAGE = 2 ** 20;
let seq = 0;
const nextId = () => {
  seq ||= (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) * PER_PAGE;
  return ++seq;
};
// the host answers with window.__fenmyrReply(id, ok, value); a failure's value is { code, message }, which the call
// rejects with as a HostError. An answer for a call that has timed out finds nothing waiting and is dropped.
export function listenForReplies() {
  window.__fenmyrReply = (id, ok, value) => {
    const w = waiting.get(id);
    if (!w) return;
    clearTimeout(w.limit);
    waiting.delete(id);
    if (ok) (w.res as (v: unknown) => void)(value);
    else w.rej(readHostError(value));
  };
}
// Every op that runs Claude Code takes Myra's chosen model. The record names each one, and the compiler fails when an
// op gains a `myraModel` argument that isn't listed, so no call site passes the choice and none can forget it.
// (an op with no arguments is typed with an index signature, which would match any name)
type Names<K extends keyof Ops> = string extends keyof Ops[K]['args'] ? never : keyof Ops[K]['args'];
type RunsClaude = { [K in keyof Ops]: 'myraModel' extends Names<K> ? K : never }[keyof Ops];
const RUNS_CLAUDE: Record<RunsClaude, true> = {
  ask: true,
  rewrite: true,
  drawFill: true,
  higgsQuote: true,
  higgsMake: true,
  protoBuild: true,
  protoExplain: true,
};
const runsClaude = (op: keyof Ops): op is RunsClaude => Object.hasOwn(RUNS_CLAUDE, op);

// Asked before each of those ops goes out. While it hands back a promise the op waits for it, so the choice it sends is
// the one that check left, not a model the host has stopped listing. Set by modelPicker.ts, which this file can't import.
let beforeClaude: () => Promise<void> | undefined = () => undefined;
export const checkBeforeClaude = (check: typeof beforeClaude) => {
  beforeClaude = check;
};

// Run once each of those ops has settled, however it ended: a call that failed can still have taught the host something.
// Set by modelPicker.ts too.
let afterClaude: () => Promise<void> | void = () => undefined;
export const refreshAfterClaude = (refresh: typeof afterClaude) => {
  afterClaude = refresh;
};

const waited = (ms: number) =>
  ms >= 120_000 ? `${Math.round(ms / 60_000)} minutes` : `${Math.round(ms / 1000)} seconds`;

// A message the host drops, or a handler that hangs, is never answered, so a call gives up when its op's limit
// (hostTimeouts.ts) has passed since the message went out. It no longer waits, and a late answer is dropped above.
function startLimit(id: number, op: keyof Ops) {
  const ms = TIMEOUTS[op],
    w = waiting.get(id);
  if (!w || ms === 'none') return;
  w.limit = setTimeout(() => {
    waiting.delete(id);
    w.rej(new HostError('timeout', `Fenmyr stopped waiting for “${op}” after ${waited(ms)}.`));
  }, ms);
}

export const call = <K extends keyof Ops>(op: K, args?: Ops[K]['args']) => {
  const done = new Promise<Ops[K]['result']>((res, rej) => {
    const id = nextId();
    waiting.set(id, { res, rej, op });
    const post = () => {
      const myraModel = runsClaude(op) ? settings.myraModel : undefined;
      startLimit(id, op);
      window.fenmyrHost?.post({ id, op, args: myraModel ? { ...args, myraModel } : (args ?? {}) });
    };
    const held = runsClaude(op) ? beforeClaude() : undefined;
    // a check that fails must not strand the call
    if (held) void held.then(post, post);
    else post();
  });
  if (!runsClaude(op)) return done;
  // what `finally` gives back settles as `done` did, so a rejection still reaches the caller, but not before the refresh
  // has ended, since `finally` waits for the promise it is given. A build is answered with its id and its events follow
  // at once, which the page takes for another build's until it has the id, so its answer isn't held for the refresh.
  return op === 'protoBuild' ? done.finally(() => void afterClaude()) : done.finally(afterClaude);
};

// The host takes a picture of the window: an export, or a build's picture of a wireframe screen. Every such op comes
// through here, so no picture shows what is drawn only for the person looking, such as a waiting plan's preview. Two
// frames and a moment pass first: the host captures the frame last put on screen, which two frames alone don't always
// reach.
export async function picture<K extends 'captureArea' | 'export'>(op: K, args: Ops[K]['args']) {
  document.body.classList.add('picturing');
  // every card is drawn for it, the ones far from the window too: a card still hidden when the host captures is blank
  const drawn = showAll();
  try {
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 100))));
    return await call(op, args);
  } finally {
    document.body.classList.remove('picturing');
    drawn();
  }
}

// in a browser there's no host to ask, and every caller already handles a refusal
export const desktopOnly = () => Promise.reject(new Error('This needs the desktop app.'));
