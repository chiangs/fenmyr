// The README's pictures that need a scene made before the shot: Myra's plan waiting on the board, the themes side by
// side, Clear and Lantern's accessibility options, and Point at work on a prototype. tools/readme-shots.ts runs them.
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { type Board, settle } from '../tests/support/launch.ts';
import { grab, MODES, opened, save, saveJoined, withExample } from './readme-frame.ts';
import { openPrototype, PROTO_GROUPS } from './visual-proto.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown>) => ({
  id,
  type,
  x,
  y,
  w,
  h,
  r: 0,
  ...more,
});
const note = (id: string, x: number, y: number, color: string, text: string) =>
  at(id, 'note', x, y, 200, 110, { color, text });

// A small board in the format the tests' boards are in, which the app upgrades on opening, with fixed ids so a run draws
// what the last one did. Four notes under a title: enough to show a theme's card colours, small enough for a plan to sit
// below it.
const SMALL = (more: Record<string, unknown> = {}): Board => ({
  id: 'spring',
  name: 'Spring trip',
  cards: [
    at('t', 'title', 0, 0, 320, 50, { text: 'Notes for the trip' }),
    note('n1', 0, 80, 'butter', 'Scout the east bog'),
    note('n2', 230, 80, 'sky', 'Ask Sam about boots'),
    note('n3', 0, 220, 'mint', 'Pack a mosquito net'),
    note('n4', 230, 220, 'lilac', 'Photos of the first berries'),
  ],
  links: [],
  tray: [],
  ...more,
});

// A reply that would add eleven cards, one over what Myra makes without asking, so it waits as a plan: a kanban below the
// notes, with the trip's jobs in its two columns.
const PLAN_NOTES: [string, number][] = [
  ['Call Sam about the east bog', 0],
  ['Buy a bigger bucket', 0],
  ['Book the hut for Friday', 0],
  ['Check the boot sizes', 0],
  ['Pack the flask and a net', 0],
  ['Charge the camera', 0],
  ['Map the three best bogs', 1],
  ['Pick a name for the app', 1],
  ['Write up the trip', 1],
  ['Share the map with Sam', 1],
  ['Print the photos', 1],
];
const PLAN = {
  say: 'I’ve sorted these into a plan for the trip.',
  collections: [{ name: 'Jobs for the trip', x: 0, y: 380, kanban: true, columns: ['Before we go', 'After'] }],
  add: PLAN_NOTES.map(([body, column]) => ({ type: 'note', body, in: 'Jobs for the trip', column })),
};
const ASKED = 'Sort these into a plan for the trip, with what comes first.';

const blur = (page: Page) =>
  page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));

// where the board sits in the window: its top left at (x, y), at this zoom
async function viewAt(page: Page, x: number, y: number, z: number) {
  await page.evaluate(
    ([x, y, z]) => {
      Object.assign(window.__fenmyr.view, { x, y, z });
      window.__fenmyr.applyView(0);
    },
    [x, y, z] as const,
  );
}

async function planShot(mode: (typeof MODES)[number]) {
  const t = Date.UTC(2026, 11, 3, 9, 30);
  const l = await opened({ theme: mode }, { board: SMALL({ chat: [{ who: 'me', text: ASKED, t }] }) });
  try {
    await blur(l.page);
    await l.page.click('#mPill');
    await l.page.evaluate(r => window.__fenmyr.answerMyra(r, 'Sort these into a plan'), PLAN);
    await l.page.mouse.move(1, 1);
    // sleeps on purpose: the board glides to fit the plan, and nothing says when it has arrived
    await settle(l.page, 1500);
    await viewAt(l.page, 290, 130, 0.56);
    await settle(l.page, 800);
    await save(l.page, `myra-plan-${mode}`);
  } finally {
    await l.close();
  }
}

// Every look, in the order the README names them: the light ones, then the dark.
const LOOKS: [(typeof MODES)[number], string][] = [
  ['light', 'default'],
  ['light', 'fog'],
  ['light', 'midsummer'],
  ['light', 'cranberry-cream'],
  ['light', 'cranberry-jam'],
  ['light', 'pool'],
  ['light', 'clear'],
  ['dark', 'default'],
  ['dark', 'fog'],
  ['dark', 'polar-night'],
  ['dark', 'cranberry-jam'],
  ['dark', 'moss'],
  ['dark', 'pool'],
  ['dark', 'lantern'],
];
const CELL: [number, number] = [1100, 690];

async function lookShot(mode: (typeof MODES)[number], look: string) {
  const l = await opened({ theme: mode, [`${mode}Theme`]: look }, { board: SMALL(), size: CELL });
  try {
    await viewAt(l.page, 330, 150, 1);
    await l.page.mouse.move(1, 1);
    // sleeps on purpose: the board settles in the new view, and nothing says when it has
    await settle(l.page, 800);
    return await grab(l.page);
  } finally {
    await l.close();
  }
}

async function themeShots() {
  const l = await opened({}, { board: SMALL() });
  try {
    const looks: string[] = [];
    for (const [mode, look] of LOOKS) looks.push(await lookShot(mode, look));
    await saveJoined(l.page, 'themes', looks, 5);
  } finally {
    await l.close();
  }
}

// Clear and Lantern turn the accessibility options on: outlined cards with their colour's name, straight cards, a thick focus
// ring and solid panels. A note is selected and F10 sends the keyboard to the bar over it, so the ring shows on a button
// beside the cards. The close-up is the left part of the window, from the sidebar's panels to the end of that bar.
const CLOSE_UP = { x: 0, y: 90, width: 1168, height: 570 };

async function accessShot(mode: (typeof MODES)[number], look: string) {
  const l = await withExample({ theme: mode, [`${mode}Theme`]: look });
  try {
    await l.page.evaluate(() => {
      const card = window.__fenmyr.board.cards.find(c => JSON.stringify(c).includes('Plan the first trip'));
      if (!card) throw new Error('the example board has no Plan the first trip note');
      window.__fenmyr.selectOnly([card.id]);
    });
    // sleeps on purpose: the bar over the selection slides in, and nothing says when it has stopped
    await settle(l.page, 500);
    await l.page.keyboard.press('F10');
    await l.page.mouse.move(1, 899);
    await settle(l.page, 600);
    await save(l.page, `access-${mode}`, CLOSE_UP);
  } finally {
    await l.close();
  }
}

// The two files the stand-in's build is told in the chat to have written, so the preview shows the checkout the chat
// describes instead of the starter page. They go in the prototype's folder before the preview is drawn.
const APP: Record<string, string> = {
  'src/App.tsx': `import { Form } from './Form';

export function App() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col gap-6 p-6 text-neutral-900">
      <header>
        <p className="text-sm text-neutral-500">Total</p>
        <h1 className="text-4xl font-semibold">£42.50</h1>
      </header>
      <Form />
    </main>
  );
}
`,
  'src/Form.tsx': `const field = 'w-full rounded-lg border border-neutral-300 px-3 py-2 text-base';

export function Form() {
  return (
    <form className="flex flex-col gap-4" onSubmit={e => e.preventDefault()}>
      <label className="flex flex-col gap-1 text-sm">
        Card number
        <input className={field} placeholder="1234 5678 9012 3456" inputMode="numeric" />
      </label>
      <div className="flex gap-4">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          Expiry
          <input className={field} placeholder="MM / YY" />
        </label>
        <label className="flex w-24 flex-col gap-1 text-sm">
          CVC
          <input className={field} placeholder="123" />
        </label>
      </div>
      <button className="mt-2 rounded-lg bg-emerald-600 px-4 py-3 font-medium text-white" type="submit">
        Pay now
      </button>
    </form>
  );
}
`,
};

// the preview, the code and the chat: not the board's pane, which at this width is a narrow strip of its sidebar
const POINT_CLIP = { x: 346, y: 0, width: 1094, height: 800 };

// Point on a prototype board, with the stand-in build the visual diff uses: the Pay now button in the preview is clicked,
// and the code pane opens the file at the line that draws it, marked. Point is turned on again and the pointer left over
// the button, which lights it in the preview, so the picture shows the tool on and what it found.
async function pointShot(mode: (typeof MODES)[number]) {
  const group = PROTO_GROUPS['proto-build'];
  const built = group?.states.find(([name]) => name === 'built')?.[1];
  if (!group || !built) throw new Error('tools/visual-proto.ts has no built state to start from');
  const l = await opened({ theme: mode }, { claude: group.claude, size: [1440, 800] });
  try {
    await openPrototype(l.page);
    await built(l.page);
    const where = await l.page.evaluate(() => {
      const b = window.__fenmyr.curBoard();
      const repo = window.__fenmyr.lib().projects.find(p => p.repo)?.repo?.folder;
      return b?.kind === 'prototype' && repo ? { repo, dir: b.proto.dir } : null;
    });
    if (!where) throw new Error('the prototype board has no folder to write into');
    for (const [file, text] of Object.entries(APP)) fs.writeFileSync(path.join(where.repo, where.dir, file), text);
    await l.page.evaluate(() => window.__fenmyr.openBoard('vb'));
    const pay = l.page.frameLocator('#pr-preview iframe').locator('button');
    await pay.waitFor({ timeout: 30000 });
    await l.page.addStyleTag({ content: '* { caret-color: transparent !important; }' });
    // sleeps on purpose: the preview frame renders after the build's block, and nothing in the app's page says when
    await settle(l.page, 1500);
    await l.page.click('#pr-preview [data-pv="point"]');
    await pay.click();
    await l.page.waitForSelector('#pr-code .pc-mark');
    await l.page.click('#pr-preview [data-pv="point"]');
    // sleeps on purpose: the frame hears that Point is on by a message, and lights what the pointer then enters
    await settle(l.page, 400);
    const at = await pay.boundingBox();
    if (at) await l.page.mouse.move(at.x + at.width / 2, at.y - 120);
    await pay.hover();
    await settle(l.page, 800);
    await save(l.page, `point-${mode}`, POINT_CLIP);
  } finally {
    await l.close();
  }
}

export const SCENES: Record<string, () => Promise<void>> = {
  plan: async () => {
    for (const mode of MODES) await planShot(mode);
  },
  themes: themeShots,
  access: async () => {
    await accessShot('light', 'clear');
    await accessShot('dark', 'lantern');
  },
  point: async () => {
    for (const mode of MODES) await pointShot(mode);
  },
};
