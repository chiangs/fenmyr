// What the Keep the look tests share: a vibe build's reading and CSS, boards whose chats hold its builds, and what they read
// and do in Myra's chat and on the board's cards. The builds are records in a chat, so no build has to run.
import fs from 'node:fs';
import path from 'node:path';
import type { BuildRecord } from '../../src/shared/build.ts';
import type { ChatMsg } from '../../src/shared/chat.ts';
import { lookGuide } from '../../src/shared/lookGuide.ts';
import type { Card, CardOf } from '../../src/shared/model.ts';
import { readTokens } from '../../src/shared/tokens.ts';
import { readingText, type VibeReading } from '../../src/shared/vibe.ts';
import { roleDocs } from './guides.ts';
import type { Launched } from './launch.ts';
import { still } from './settled.ts';
import { templateChat } from './templateChat.ts';

export const OFFER =
  'Happy with how it looks? I can keep it as a design guide and tokens on the board, so later builds follow it.';
export const ASK = 'This prototype’s design already has words in it. Shall I replace them with this guide?';
export const NO_VIBE = 'I have no vibe build here to keep the look of.';
export const KEPT = 'Kept the look ✦ This prototype’s design now holds the guide';
export const TOKENS = 'Design tokens';
export const OWN = 'Our own design words';

const reading: VibeReading = {
  mood: 'Quiet, wintry, a little hopeful',
  tensions: '',
  palette: [
    { role: 'background', hex: '#f4efe6', from: 'fjord photo' },
    { role: 'ink', hex: '#2b2420', from: '' },
    { role: 'accent', hex: '#c8553d', from: 'Rust card' },
  ],
  type: 'A soft serif for headings',
  spacing: '',
  shape: 'Large, gentle corners',
  imagery: '',
  motion: 'Slow fades',
  voice: '',
  sketches: '',
  missed: '',
};
export const words = readingText('landing page', ['fjord photo', 'Rust card'], reading);

// the prototype's CSS: a theme block, a dark-mode override that must not be read, and a second file read after the first
export const STYLES = `@import "tailwindcss";

@theme {
  --color-background: #f4efe6;
  --color-ink: #2b2420;
  --color-accent: #c8553d;
  --font-heading: "Fraunces", serif;
  --radius-card: 1.25rem;
  --duration-slow: 600ms;
}

@media (prefers-color-scheme: dark) {
  :root {
    --color-background: #14110f;
  }
}
`;
export const MORE = ':root {\n  --spacing-4: 1rem;\n}\n';
// the tokens card's CSS: what both files hold at the top, in the order they are read
export const BLOCK = `:root {
  --color-background: #f4efe6;
  --color-ink: #2b2420;
  --color-accent: #c8553d;
  --font-heading: "Fraunces", serif;
  --radius-card: 1.25rem;
  --duration-slow: 600ms;
  --spacing-4: 1rem;
}`;

export const record = (board: string, build: string, request: string, vibe?: string): BuildRecord => ({
  kind: 'build',
  board,
  build,
  request,
  cards: 1,
  start: { at: 1, snapshot: 'a'.repeat(40) },
  end: { kind: 'built', at: 2, files: [], outside: [], from: [] },
  ...(vibe === undefined ? {} : { vibe: { reading: vibe } }),
});
export const chatOf = (...builds: BuildRecord[]): ChatMsg[] =>
  builds.flatMap((b, i) => [
    { who: 'me', text: i ? 'make it warmer' : '/vibe landing page', t: 2 * i + 1 },
    { who: 'myra', text: 'Built.', t: 2 * i + 2, acts: [b] },
  ]);
export const colour: Card = { id: 'c', type: 'colour', x: 0, y: 0, w: 120, h: 150, hex: '#c8553d', name: 'Rust card' };
export const ownDesign: Card = {
  id: 'own',
  type: 'doc',
  x: 0,
  y: -400,
  w: 400,
  h: 52,
  title: 'Our design',
  role: 'design',
  body: OWN,
};

export const guideOf = (changes: string[], css: string) =>
  lookGuide({ what: 'landing page', reading: words, tokens: readTokens(css), changes });
/** The JSON fence of a tokens card's body, as data. */
export const jsonOf = (body: string | undefined) => {
  const [, text = ''] = body?.match(/```json\n([\s\S]*?)\n```/) ?? [];
  return JSON.parse(text);
};

type Seed = { id: string; name: string; cards: Card[]; chat: ChatMsg[]; css?: boolean };

export function lookKit(l: Launched, repo: string) {
  const { page } = l;
  const cardsOf = (): Promise<Card[]> => page.evaluate(() => window.__fenmyr.curBoard()?.cards ?? []);
  const dirs: Record<string, string> = {};
  const write = (dir: string, file: string, css: string) => {
    const f = path.join(repo, dir, file);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, css);
  };
  return {
    page,
    lines: templateChat(page).lines,
    cardsOf,
    docs: async (title: string) =>
      (await cardsOf()).filter((c): c is CardOf<'doc'> => c.type === 'doc' && c.title === title && !c.role),
    designs: async () => roleDocs(await cardsOf()),
    async open(id: string) {
      await page.evaluate(id => window.__fenmyr.openBoard(id), id);
      await page.waitForFunction(id => window.__fenmyr.curBoard()?.id === id, id);
      await page.waitForSelector('#mcInput', { state: 'visible' });
      await still(page);
    },
    // her reply, as it comes when the person says in words that they're happy with the look
    happy: (say: string) =>
      page.evaluate(say => window.__fenmyr.applyMyra({ say, keepLook: true }, 'I’m happy with how it looks'), say),
    said: (text: string) =>
      page.waitForFunction(
        t => [...document.querySelectorAll('#mcList .mc-msg')].some(m => m.firstChild?.textContent === t),
        text,
      ),
    heard: (part: string) =>
      page.waitForFunction(
        t => [...document.querySelectorAll('#mcList .mc-msg')].some(m => m.firstChild?.textContent?.startsWith(t)),
        part,
      ),
    tap: (label: string) => page.locator('#mcList .m-acts button', { hasText: new RegExp(`^${label}$`) }).click(),
    // the buttons now under the newest line of hers that starts with `text`
    under: (text: string) =>
      page.evaluate(t => {
        const line = [...document.querySelectorAll('#mcList .mc-msg')]
          .filter(m => m.firstChild?.textContent?.startsWith(t))
          .at(-1);
        return [...(line?.querySelectorAll('.m-acts button') ?? [])].map(b => b.textContent ?? '');
      }, text),
    async undo() {
      await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      });
      await page.keyboard.press('Control+z');
      await still(page);
    },
    write,
    dirs,
    /** Makes a prototype board for each seed in one project, with the CSS above in the ones that say so. */
    async boards(seeds: Seed[]) {
      const made = await page.evaluate(
        async ({ repo, seeds }) => {
          await window.Fenmyr.saveFolders({
            projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
            folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
            order: {},
          });
          const out: Record<string, string> = {};
          for (const s of seeds) {
            const proto = await window.Fenmyr.protoCreate({ root: repo, name: s.name, stack: 'react' });
            out[s.id] = proto.dir;
            await window.Fenmyr.save({
              id: s.id,
              name: s.name,
              folder: 'pf',
              kind: 'prototype',
              proto,
              cards: s.cards,
              wires: [],
              tray: [],
              chat: s.chat,
            });
          }
          await window.__fenmyr.refreshBoards();
          return out;
        },
        { repo, seeds },
      );
      Object.assign(dirs, made);
      for (const s of seeds)
        if (s.css) {
          write(made[s.id] ?? '', 'src/styles.css', STYLES);
          write(made[s.id] ?? '', 'src/zz.css', MORE);
        }
    },
  };
}
