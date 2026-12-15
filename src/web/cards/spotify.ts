import { titleOf } from '../../shared/cardTypes.ts';
import { type Card, type CardOf, isRecord } from '../../shared/model.ts';
import { type SpotifyDetails, spotifyDetails } from '../../shared/spotifyPage.ts';
import { newWire } from '../canvas/newWire.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { renderTray } from '../canvas/tray.ts';
import { renderWires } from '../canvas/wires.ts';
import { uid } from '../core/base.ts';
import { save } from '../core/history.ts';
import { session, stillOn } from '../core/state.ts';
import { endEdit } from '../edit/editing.ts';
import { cardIn, changeBoard } from '../library/boardWrites.ts';
import { keepForLater } from '../library/lateCards.ts';
import { keptSrc } from '../media/keep.ts';
import { addVideo } from '../media/videoFile.ts';
import { card } from '../model/boards.ts';
import { removeSelected } from '../myra/helpers.ts';
import { say } from '../myra/say.ts';
import { centerWorld, revealCards } from '../panels/zoomMenu.ts';
import { addCard } from '../tools/penEdit.ts';
import { cardEl } from '../ui/dom.ts';

type Point = { x: number; y: number };
const SP_DESC: Record<string, string> = {
  track: 'Song',
  album: 'Album',
  playlist: 'Playlist',
  episode: 'Podcast episode',
  show: 'Podcast',
  artist: 'Artist',
};

// ---------- Spotify: a song, album, playlist, podcast or artist link becomes Spotify's own player on the board ----------
const SP_KINDS = ['track', 'album', 'playlist', 'episode', 'show', 'artist'];

export function spotifyOf(u: unknown) {
  const m =
    String(u || '')
      .trim()
      .match(
        /^(?:https?:\/\/)?open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,40})/i,
      ) ||
    String(u || '')
      .trim()
      .match(/^spotify:(track|album|playlist|episode|show|artist):([A-Za-z0-9]{10,40})$/i);
  const kind = m?.[1]?.toLowerCase(),
    sid = m?.[2];
  return kind && sid && SP_KINDS.includes(kind) ? { kind, sid } : null;
}

const SP_HEAD = 28;
const spH = (kind: string) => (['track', 'episode'].includes(kind) ? 152 : 352) + SP_HEAD + 6;
// Spotify's player only shows its full layout at exactly 152 / 352 tall
export const spEmbed = (c: { kind?: string; sid?: string }) =>
  `https://open.spotify.com/embed/${c.kind}/${c.sid}?utm_source=fenmyr`;

// what its page said and what a lookup found of the song a card held before
const DETAILS = [
  'by',
  'album',
  'released',
  'seconds',
  'genres',
  'moodTags',
  'about',
  'aboutUrl',
  'lookedUp',
  'lyricThemes',
] as const;

// what a page called itself, or nothing when the fetch failed (the host then answers with the host name) or Spotify sent
// its plain front page
const pageTitle = (title: string) =>
  /^(open\.spotify\.com|spotify)$/i.test(title.trim()) ? '' : title.replace(/\s*[|·-]\s*Spotify\s*$/i, '');

// turns a link card (or a new one) into Spotify's player
export async function spotifyFill(c: Card, url: string) {
  const s2 = spotifyOf(url);
  if (!s2) return false;
  const spotifyURL = `https://open.spotify.com/${s2.kind}/${s2.sid}`;
  const boardId = session.board.id;
  const was = titleOf(c);
  let title = was && !/^https?:/.test(was) ? was : 'Spotify',
    image = 'image' in c ? (c.image ?? '') : '';
  // what a card said of an earlier link isn't true of this one, so it starts with none
  for (const k of DETAILS) Reflect.deleteProperty(c, k);
  Object.assign(c, {
    type: 'spotify',
    url: spotifyURL,
    kind: s2.kind,
    sid: s2.sid,
    w: 320,
    h: spH(s2.kind),
    title,
    loading: false,
    draft: '',
  });
  renderCard(c);
  save();
  // Spotify's own public info (no account needed): the real name and cover art, kept on the card for offline, Layers and Myra
  try {
    const r = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyURL)}`);
    if (r.ok) {
      const o: unknown = await r.json();
      if (isRecord(o) && typeof o.title === 'string' && o.title) title = o.title;
      if (isRecord(o) && typeof o.thumbnail_url === 'string' && o.thumbnail_url) image = o.thumbnail_url;
    }
    // ignores on purpose: Spotify's own lookup is a nicety: without it the card keeps the name it already has
  } catch {}
  // and its page: who made it, its album, release date and length, for Myra and the builder, who can't hear it. A show's
  // oEmbed answer is its latest episode's title and cover, so a show takes its own from the page.
  let details: SpotifyDetails = {};
  try {
    const p = await Fenmyr.linkPreview(spotifyURL),
      named = pageTitle(p.title);
    if (s2.kind === 'show') {
      if (named) title = named;
      if (p.image) image = p.image;
    } else {
      if (!title || title === 'Spotify') title = named || title;
      if (!image && p.image) image = p.image;
    }
    details = spotifyDetails(s2.kind, p.tags);
    // ignores on purpose: the page's details are a nicety: without them the card keeps what the first lookup gave
  } catch {}
  // the board can be left while this runs, so what was found goes to the card by its board and id, open or not
  const found = { title, image, description: `${SP_DESC[s2.kind]} on Spotify`, ...details };
  let filled: Card | undefined;
  await changeBoard(boardId, b => {
    filled = cardIn(b, c.id);
    if (filled) Object.assign(filled, found);
    return !!filled;
  });
  const shown = filled;
  if (shown && stillOn(boardId)) {
    renderCard(shown);
    save();
  }
  return true;
}

export async function linkCard(url: string, at?: Point | null, toTray?: boolean) {
  if (spotifyOf(url)) {
    const c = card('spotify', { url, title: 'Spotify' });
    if (toTray) {
      session.board.tray.unshift(c);
      renderTray();
    } else {
      Object.assign(c, at || {});
      addCard(c);
    }
    const boardId = session.board.id;
    await spotifyFill(c, url);
    if (toTray && stillOn(boardId)) renderTray();
    return c;
  }
  const c = card('link', { url, title: url, description: '' });
  const boardId = session.board.id;
  if (toTray) {
    session.board.tray.unshift(c);
    // saved now so that leaving the board before the preview comes back still keeps the card
    save();
  } else {
    Object.assign(c, at || {});
    addCard(c);
  }
  // the board can be left while this runs, so the preview goes to the card by its board and id, open or not
  const p = await Fenmyr.linkPreview(url).catch(() => null);
  let filled: Card | undefined;
  await changeBoard(boardId, b => {
    filled = cardIn(b, c.id);
    if (filled && p) Object.assign(filled, { title: p.title || url, description: p.desc || url, image: p.image || '' });
    return !!filled;
  });
  const shown = filled;
  if (stillOn(boardId)) {
    if (toTray) renderTray();
    else if (shown) renderCard(shown);
    save();
  }
  return c;
}

// images come in scaled down, so they stay light, and go to a file of their own
// GIFs (and animated WebPs) keep their own file so they still move; PNGs stay PNGs so see-through parts stay see-through
const MOVING = ['image/gif', 'image/webp', 'image/apng'];
const MOVING_MAX = 12e6;

const readImage = (file: File) =>
  new Promise<{ src: string; w: number; h: number }>(res => {
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        if (MOVING.includes(file.type) && file.size <= MOVING_MAX)
          return res({ src: String(fr.result), w: im.width, h: im.height });
        const k = Math.min(1, 2800 / Math.max(im.width, im.height)), // full Retina size, so pictures stay sharp when you zoom in
          cv = document.createElement('canvas');
        cv.width = Math.round(im.width * k);
        cv.height = Math.round(im.height * k);
        cv.getContext('2d')?.drawImage(im, 0, 0, cv.width, cv.height);
        if (MOVING.includes(file.type)) say('That one is too big to keep moving, so I kept a still of it.');
        const png = file.type === 'image/png' || file.type === 'image/svg+xml',
          out = png ? cv.toDataURL('image/png') : '';
        res({ src: png && out.length < 6e6 ? out : cv.toDataURL('image/jpeg', 0.9), w: cv.width, h: cv.height });
      };
      im.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  });

export async function imageFromFile(file: File) {
  const im = await readImage(file);
  return { ...im, src: await keptSrc(im.src) };
}

const imageCardFrom = async (f: File) => {
  const im = await imageFromFile(f),
    w = 260;
  return card('image', { src: im.src, w, h: Math.round((w * im.h) / im.w) + 16 });
};

/** Returns the cards it put on the board. */
export async function addImages(files: File[], at?: { x: number; y: number } | null, toTray?: boolean) {
  files = [...files];
  const vfs = files.filter(f => f.type.startsWith('video/'));
  files = files.filter(f => !f.type.startsWith('video/'));
  const made: Card[] = vfs.map((f, n) => addVideo(f, at ? { x: at.x + n * 30, y: at.y + n * 30 } : null));
  const boardId = session.board.id;
  // pictures read after the person opened another board wait in the Unsorted tray of the board they were dropped on
  const late: Card[] = [];
  let i = 0;
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    const c = await imageCardFrom(f);
    if (!stillOn(boardId)) {
      late.push(c);
      continue;
    }
    if (toTray) {
      session.board.tray.unshift(c);
      renderTray();
      save();
      continue;
    }
    const p = at || centerWorld();
    c.x = p.x - c.w / 2 + i * 30;
    c.y = p.y - c.h / 2 + i * 30;
    i++;
    made.push(addCard(c));
  }
  await keepForLater(boardId, late);
  return made;
}

// a picture meant for a note becomes a card of its own, so a card never mixes kinds: an empty note turns into the picture,
// a note with words gets it beside it, joined by a connector (in the connector style you last chose)
export async function pictureForNote(c: CardOf<'note'>, files: File[]) {
  const el = cardEl(c.id),
    shown = (selector: string) => {
      const t = el?.querySelector(selector);
      return t instanceof HTMLElement ? t.innerText : undefined;
    },
    hasWords =
      !![shown('.note-body') ?? c.body, shown('.note-title') ?? titleOf(c)].join('').trim() || (c.tags || []).length;
  if (session.editing === c.id) endEdit();
  const boardId = session.board.id;
  const pics: Card[] = [];
  for (const f of files) if (f.type.startsWith('image/')) pics.push(await imageCardFrom(f));
  if (!pics.length) return;
  if (!stillOn(boardId)) return void (await keepForLater(boardId, pics));
  let anchor: Card = c;
  const made: Card[] = [];
  const first = pics.shift();
  if (first && hasWords) pics.unshift(first);
  else if (first) {
    const p = first,
      ties = session.board.wires.filter(l => l.a === c.id || l.b === c.id);
    p.x = c.x + c.w / 2 - p.w / 2;
    p.y = c.y + c.h / 2 - p.h / 2;
    if (c.group) p.group = c.group;
    session.sel = new Set([c.id]);
    removeSelected();
    addCard(p);
    ties.forEach(l => {
      session.board.wires.push({ ...l, id: uid(), a: l.a === c.id ? p.id : l.a, b: l.b === c.id ? p.id : l.b });
    });
    anchor = p;
    made.push(p);
  }
  const busy = (x: number, y: number, w: number, h: number) =>
    session.board.cards.some(
      k =>
        k.type !== 'screen' &&
        k.type !== 'section' &&
        x < k.x + k.w + 12 &&
        x + w + 12 > k.x &&
        y < k.y + k.h + 12 &&
        y + h + 12 > k.y,
    );
  for (const p of pics) {
    let x = anchor.x + anchor.w + 70,
      y = anchor.y;
    for (let k = 0; k < 10 && busy(x, y, p.w, p.h); k++) y = anchor.y + (k + 1) * (p.h + 24);
    p.x = x;
    p.y = y;
    if (anchor.group) p.group = anchor.group;
    addCard(p);
    made.push(p);
    session.board.wires.push(newWire(anchor.id, p.id));
  }
  renderWires();
  save();
  const last = made.at(-1);
  if (last) selectOnly([last.id]);
  revealCards(made);
}
