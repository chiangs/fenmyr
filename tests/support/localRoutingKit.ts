// What the tests of where Myra's work runs share: the app beside a stand-in Claude Code and a stand-in Ollama, with the
// lines she says in the chat and in her bubble, and a check that the local server is asked for no chat.
import assert from 'node:assert';
import { replyBoard } from '../fixtures/boards.ts';
import { askStandIn } from './askStandIn.ts';
import { checks } from './checks.ts';
import { launch } from './launch.ts';
import { ollamaStandIn } from './ollamaStandIn.ts';
import { quiet, still } from './settled.ts';

export const server = await ollamaStandIn();
export const LOCAL = { provider: 'ollama', id: 'small:4b' } as const;
const listed = () => server.models([{ tag: 'small:4b', window: 32_000 }]);
export const NOT_LOCAL = 'I can’t do that on small:4b. It needs Claude.';
export const NO_SERVER = 'small:4b isn’t answering. Is Ollama running?';
const NO_MODEL = 'Ollama no longer has small:4b. Pick another from my model menu.';
export const CHANGED = 'Those words have changed since. Select them and ask me again.';
export const CAN = 'I can do this on small:4b, on this computer.';
export const COULD = 'A local model could do this: pick one from my model menu.';
export const Q = 'what is on this board?';
export const WORDS = 'The quick brown fox jumps over the lazy dog.';
/** What the second doc says, which nothing asks her to rewrite. */
export const OTHER = 'Words of another doc.';
/** What the local model answers a rewrite with, unless a test says otherwise. */
export const SHORTER = 'A fox jumps.';

export const STATES = [
  {
    name: 'a model that is there',
    words: NOT_LOCAL,
    set: async () => listed(),
  },
  { name: 'the server off', words: NO_SERVER, set: () => server.mode('off') },
  { name: 'the model gone', words: NO_MODEL, set: async () => server.models([{ tag: 'other:1b', window: 32_000 }]) },
];
async function fine() {
  await server.mode('ok');
  server.replies();
  server.reply(SHORTER);
  listed();
}

const note = (id: string, x: number, y: number, text: string) => ({ id, type: 'note', x, y, w: 220, h: 140, text });
const scattered = {
  id: 'mess',
  name: 'Mess',
  cards: [note('s1', 0, 0, 'Milk'), note('s2', 410, 230, 'Eggs'), note('s3', 130, 520, 'Flour')],
  wires: [],
  tray: [],
};
const papers = {
  id: 'papers',
  name: 'Papers',
  cards: [
    { id: 'd1', type: 'doc', x: 0, y: 0, w: 220, h: 80, title: 'Report', body: WORDS },
    { id: 'd2', type: 'doc', x: -500, y: 0, w: 220, h: 80, title: 'Other', body: OTHER },
  ],
  wires: [],
  tray: [],
};

// `answers`: the local server may be asked, since the test is of a job that runs on it
export type Opts = {
  answers?: boolean;
  claude?: boolean;
  model?: unknown;
  open?: string;
  settings?: Record<string, unknown>;
};
async function start({ claude = true, model = LOCAL, open = 'one', settings = {} }: Opts = {}) {
  const l = await launch({
    boards: [replyBoard('one', 'One'), replyBoard('two', 'Two'), scattered, papers],
    open,
    claude,
    ollama: server.address,
    settings: { chatKeep: 'board', ...(model === null ? {} : { myraModel: model }), ...settings },
  });
  const { page } = l;
  const stand = claude ? askStandIn(l) : null;
  const from = server.sent().length;
  const lines = page.locator('#mcList .mc-msg.myra:not(.typing)');
  const input = () => page.inputValue('#mcInput');
  const openChat = async () => {
    await page.click('#mPill');
    await page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
    await still(page);
  };
  // asks in the open chat, and waits for the line that answers, whatever it says
  const ask = async (q: string) => {
    const before = await lines.count();
    await page.fill('#mcInput', q);
    await page.press('#mcInput', 'Control+Enter');
    await page.waitForFunction(
      n =>
        document.querySelectorAll('#mcList .mc-msg.myra:not(.typing)').length > n &&
        !document.querySelector('#mcList .mc-msg.typing'),
      before,
    );
    await quiet(page);
  };
  // the last line in the chat: her words, without its buttons, and the buttons
  const last = () =>
    lines.last().evaluate(m => ({
      words: m.firstChild?.textContent ?? '',
      buttons: [...m.querySelectorAll('.m-acts button')].map(b => b.textContent ?? ''),
    }));
  // her bubble, which holds a line while the chat is closed
  const bubble = () =>
    page.evaluate(() => ({
      words: document.getElementById('mSay')?.textContent ?? '',
      buttons: [...document.querySelectorAll('#mActs button')].map(b => b.textContent ?? ''),
    }));
  const saved = (key: 'myraModel' | 'lastLocal') =>
    page.evaluate(k => {
      const raw: unknown = JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}');
      return typeof raw === 'object' && raw !== null ? (Reflect.get(raw, k) ?? null) : null;
    }, key);
  const status = () => page.evaluate(() => document.getElementById('mcStatusSay')?.firstChild?.textContent ?? '');
  // selects the doc's words and asks for them shorter, or as `how` says
  const rewrite = async (how?: string) => {
    await page.locator('#cards [data-id="d1"]').dblclick();
    await page.locator('#docview.on .ProseMirror').waitFor();
    await quiet(page);
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('Shift+End');
    await page.locator('#dvTools .dt-myra').click();
    if (how === undefined) return page.locator('#dvPop [data-how]').first().click();
    await page.fill('#dpAskIn', how);
    await page.press('#dpAskIn', 'Enter');
  };
  const docWords = () => page.locator('#dvBody .ProseMirror').innerText();
  return {
    ...l,
    stand,
    lines,
    input,
    openChat,
    ask,
    last,
    bubble,
    saved,
    status,
    rewrite,
    docWords,
    started: () => stand?.started().map(s => s.q) ?? [],
    chats: () =>
      server
        .sent()
        .slice(from)
        .filter(r => r.path === '/api/chat'),
  };
}
export type App = Awaited<ReturnType<typeof start>>;

export const c = checks();
export async function withApp(name: string, opts: Opts, run: (t: App) => Promise<void>, before: () => unknown = fine) {
  await c.check(name, async () => {
    await fine();
    await before();
    const t = await start(opts);
    try {
      await run(t);
      if (!opts.answers) assert.deepStrictEqual(t.chats(), [], 'the local server was asked no chat');
    } finally {
      await t.close();
    }
  });
}
export const runOnClaude = (t: App, where: '#mcList' | '#mActs') =>
  t.page.locator(where).getByRole('button', { name: 'Run on Claude' }).last().click();
// says what her last line was when these words never came, since a time-out alone doesn't
export const saidLast = (t: App, words: string) =>
  t.lines
    .last()
    .filter({ hasText: words })
    .waitFor()
    .catch(async (e: unknown) => {
      const { words: said } = await t.last();
      throw new Error(`she never said “${words}”. Her last line: “${said}”, her status: “${await t.status()}”`, {
        cause: e,
      });
    });
