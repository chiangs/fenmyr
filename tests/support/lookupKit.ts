// What the Look it up tests (tests/vibeLookup*.ts) share: boards with songs on them in a project with a linked repo, the
// bridge's ask, songLookup and protoBuild stood in for and written down, and Myra's chat read and pressed as the person sees it.
// A lookup's answer is chosen by link, and can be held back until the test lets it go.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { type Card, type CardOf, isRecord } from '../../src/shared/model.ts';
import type { SongFound } from '../../src/shared/ops.ts';
import { still } from './settled.ts';
import { templateChat } from './templateChat.ts';

export type Sent = {
  prompt: string;
  confirmed: boolean;
  vibe: {
    what: string;
    waiting: string;
    palettes?: unknown;
    lyrics?: { card: string; name: string; lyrics: string }[];
  } | null;
  pictures: string[];
  board: string;
};
export type Looked = { url: string; title: string; by: string; album?: string; seconds?: number; lyrics?: true };
type Built = { vibe: boolean; request: string; cards: string[] };
export type Spec = { id: string; name: string; prototype: boolean; cards: Card[] };

export const TRACK = 'https://open.spotify.com/track/4wajJ1o7jWIg62YqpkHC7S';
export const ALBUM = 'https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK';
export const LIST = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
// where the Spotify card's own player is: it is a page from Spotify, which never loads here
export const NO_SPOTIFY = ['--host-resolver-rules=MAP open.spotify.com ~NOTFOUND'];
const at = { y: 200, w: 320, h: 186 };

// a Spotify card as a pasted link makes it, with what its page said
export const song = (id: string, x: number, more: Partial<CardOf<'spotify'>> = {}): Card => {
  const url = more.url ?? TRACK,
    [kind, sid] = url.split('/').slice(-2);
  return { id, type: 'spotify', x, ...at, kind, sid, url, description: 'Song on Spotify', ...more };
};
export const FISHES = {
  title: 'Weird Fishes / Arpeggi',
  by: 'Radiohead',
  album: 'In Rainbows',
  released: '2007-12-28',
};
export const FOUND: SongFound = {
  genres: ['art rock', 'alternative rock'],
  moodTags: ['dreamy'],
  about: 'In Rainbows is an album by Radiohead.',
  aboutUrl: 'https://en.wikipedia.org/wiki/In_Rainbows',
  // never kept: the test looks for these words on the board, in the chat and in what is sent to her
  lyrics: 'An invented first line\nAn invented second line',
};
export const LYRIC = 'An invented first line';
export const NOTHING: SongFound = { genres: [], moodTags: [], about: '', aboutUrl: '', lyrics: '' };

export const reading = (mood: string, offer?: object) => ({
  say: 'Here’s how it feels to me.',
  vibe: { mood, palette: [{ role: 'background', hex: '#ffffff', from: 'the song' }] },
  ...(offer ? { offerPrototype: offer } : {}),
});

export function lookupKit(page: Page) {
  const chat = templateChat(page),
    { lines } = chat;
  const queue = (r: object) => page.evaluate(r => Reflect.get(window, 'replies').push(r), r);
  const sent = (): Promise<Sent[]> => page.evaluate(() => Reflect.get(window, 'sent'));
  const looked = (): Promise<Looked[]> => page.evaluate(() => Reflect.get(window, 'lookups'));
  const built = (): Promise<Built[]> => page.evaluate(() => Reflect.get(window, 'built'));
  // the answer a link's lookup gives, which is nothing for any other link
  const answer = (url: string, found: SongFound) =>
    page.evaluate(([url, found]) => Reflect.set(Reflect.get(window, 'answers'), String(url), found), [url, found]);
  // answers wait for release() from now on, so the person can do something else while a lookup runs
  const hold = () =>
    page.evaluate(() => {
      Reflect.set(window, 'gate', new Promise<void>(go => Reflect.set(window, 'release', go)));
    });
  const release = () =>
    page.evaluate(() => {
      Reflect.get(window, 'release')();
      Reflect.set(window, 'gate', null);
    });

  // once this many lookups have been answered, which is when whatever follows an answer has had its turn
  const answered = (n: number) =>
    page.waitForFunction(n => Reflect.get(window, 'answered') >= n, n).then(() => still(page));

  const selected = (s: Sent) => {
    const board: unknown = JSON.parse(s.board);
    assert(isRecord(board) && Array.isArray(board.cards), 'the board she is sent has its cards');
    return board.cards.flatMap(c => (isRecord(c) && c.selected === true && typeof c.id === 'string' ? [c.id] : []));
  };
  // Typed and sent with Ctrl+Enter, which sends words as well as a command; Enter alone adds a line to words
  async function typed(text: string) {
    const mark = (await lines()).length;
    await page.fill('#mcInput', text);
    if (await chat.menuShown()) await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Enter');
    return mark;
  }
  const asked = (n: number) =>
    page.waitForFunction(n => Reflect.get(window, 'sent').length === n, n).then(() => still(page));
  // a button on screen with this label, counted from the oldest; a press takes its message's row away
  const press = (label: string, nth = 0) =>
    page
      .locator('#mcList .m-acts button', { hasText: new RegExp(`^${label}$`) })
      .nth(nth)
      .click();
  const buttons = (label: string) =>
    page.locator('#mcList .m-acts button', { hasText: new RegExp(`^${label}$`) }).count();
  const meLines = async () => (await lines()).filter(m => m.who === 'me').map(m => m.text);
  const chatText = () => page.evaluate(() => document.getElementById('mcList')?.textContent ?? '');
  // the card as the board has it now
  const cardOf = (id: string): Promise<Record<string, unknown> | undefined> =>
    page.evaluate(id => {
      const c = window.__fenmyr.curBoard().cards.find(c => c.id === id);
      return c && JSON.parse(JSON.stringify(c));
    }, id);
  const goTo = async (id: string) => {
    await page.evaluate(id => window.__fenmyr.openBoard(id), id);
    await page.waitForFunction(id => window.__fenmyr.curBoard().id === id, id);
    await page.waitForSelector('#mcInput', { state: 'visible' });
    await still(page);
  };
  // the board as it is on disk, once what was changed is written
  async function stored(id: string): Promise<Card[]> {
    await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
      polling: 50,
    });
    return page.evaluate(async id => (await window.Fenmyr.load(id))?.cards ?? [], id);
  }
  // Ctrl+Z with nothing typed in
  async function undo() {
    await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
    await page.keyboard.press('Control+z');
    await still(page);
  }

  // the boards: a project with a linked repo, an ideas folder and a prototyping folder, the first board open
  async function setup(repo: string, specs: Spec[]) {
    await page.evaluate(
      async ({ repo, specs }) => {
        await window.Fenmyr.saveFolders({
          projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
          folders: [
            { id: 'mf', name: 'Ideas', project: 'p1', open: true },
            { id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true },
          ],
          order: {},
        });
        for (const s of specs) {
          if (s.prototype) {
            const proto = await window.Fenmyr.protoCreate({ root: repo, name: s.name, stack: 'react' });
            await window.Fenmyr.save({
              id: s.id,
              name: s.name,
              folder: 'pf',
              kind: 'prototype',
              proto,
              cards: s.cards,
              wires: [],
              tray: [],
            });
          } else
            await window.Fenmyr.save({ id: s.id, name: s.name, folder: 'mf', cards: s.cards, wires: [], tray: [] });
        }
        await window.__fenmyr.refreshBoards();
        await window.__fenmyr.openBoard(specs[0]?.id ?? '');
        Reflect.set(window, 'sent', []);
        Reflect.set(window, 'replies', []);
        Reflect.set(window, 'built', []);
        Reflect.set(window, 'lookups', []);
        Reflect.set(window, 'answers', {});
        Reflect.set(window, 'gate', null);
        Reflect.set(window, 'answered', 0);
        window.Fenmyr.ask = async (prompt, board, confirmed, opts) => {
          Reflect.get(window, 'sent').push({
            prompt,
            confirmed,
            vibe: opts?.vibe ?? null,
            pictures: (opts?.cardPictures ?? []).map(p => p.id),
            board: JSON.stringify(board),
          });
          return JSON.stringify(Reflect.get(window, 'replies').shift() ?? { say: 'Nothing queued.' });
        };
        window.Fenmyr.songLookup = async args => {
          Reflect.get(window, 'lookups').push(args);
          await Reflect.get(window, 'gate');
          Reflect.set(window, 'answered', Reflect.get(window, 'answered') + 1);
          // as the host does, it reads the lyrics only when they are asked for
          const found = Reflect.get(window, 'answers')[args.url] ?? Reflect.get(window, 'nothing');
          return args.lyrics ? found : { ...found, lyrics: '' };
        };
        const real = window.Fenmyr.protoBuild;
        window.Fenmyr.protoBuild = async a => {
          Reflect.get(window, 'built').push({ vibe: a.vibe, request: a.request, cards: a.cards.map(c => c.text) });
          return real(a);
        };
      },
      { repo, specs },
    );
    await page.evaluate(n => Reflect.set(window, 'nothing', n), NOTHING);
    await page.waitForFunction(() => document.querySelector('#cards .card'));
    await still(page);
  }

  return {
    ...chat,
    queue,
    sent,
    looked,
    built,
    answer,
    answered,
    hold,
    release,
    selected,
    typed,
    asked,
    press,
    buttons,
    meLines,
    chatText,
    cardOf,
    goTo,
    stored,
    undo,
    setup,
  };
}
