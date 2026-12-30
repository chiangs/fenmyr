import { type AskFile, MAX_CHAT_SKETCHES, MAX_FILE_NAME } from '../../shared/askFiles.ts';
import { pictureTokens } from '../../shared/contextFit.ts';
import type { Card, Wire } from '../../shared/model.ts';
import { aboutSelection, type Box, type Sketch, sketchesOf, union, wholeSketch } from '../../shared/sketches.ts';
import { strokesPicture } from '../proto/pictures.ts';
import { sketchPictureSize } from '../proto/sketchSvg.ts';

// What Myra is sent of pen strokes. Every stroke is a drawing card, and listed one by one a scribble would take an entry
// each, so she reads a sketch as one entry that lists its strokes' ids, which are the ids she acts on, and is sent a
// picture of the few the question is about.
//
// A sketch in a section or a screen has that container's id, so when the container is listed its entry holds the strokes
// and no second entry is made: no id is listed twice.

const round = (n: number) => Math.round(n);

// what a sketch can be drawn over: a section, a screen and a collection hold cards, and a stroke is the sketch itself
const coverable = (c: Card) =>
  c.type !== 'drawing' && c.type !== 'section' && c.type !== 'screen' && c.type !== 'collection' && !c.hidden;

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

type SketchEntry = {
  type: 'sketch';
  strokes: string[];
  name?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  over?: string[];
  selected?: true;
};

/** The entries for the cards a snapshot sends. `sent` holds them in board order, `entry` makes one card's entry, and
 *  `board` holds every card of the list they came from, including the ones left out to fit, since a stroke belongs to its
 *  section whether or not the section was sent. Only the strokes in `sent` are listed, and a hidden stroke is in no sketch,
 *  so it goes nowhere. */
export function boardSketches<E extends object>(
  sent: readonly Card[],
  board: readonly Card[],
  selected: ReadonlySet<string>,
  entry: (c: Card) => E,
): (E | SketchEntry)[] {
  const cards = new Map(sent.map(c => [c.id, c])),
    // each sketch's strokes that were sent, and the sketch of each of them
    kept = new Map<Sketch, Card[]>(),
    sketchOf = new Map<string, Sketch>(),
    // the strokes of the sent section or screen that holds them
    held = new Map<string, string[]>();
  for (const s of sketchesOf(board)) {
    const strokes = s.strokes.flatMap(id => cards.get(id) ?? []);
    if (!strokes.length) continue;
    kept.set(s, strokes);
    for (const c of strokes) sketchOf.set(c.id, s);
    if (s.in && cards.has(s.in.id))
      held.set(
        s.in.id,
        strokes.map(c => c.id),
      );
  }
  const listed = new Set<Sketch>(),
    entries: (E | SketchEntry)[] = [];
  for (const c of sent) {
    if (c.type !== 'drawing') {
      const strokes = held.get(c.id);
      entries.push(strokes ? { ...entry(c), strokes } : entry(c));
      continue;
    }
    const sketch = sketchOf.get(c.id),
      strokes = sketch && kept.get(sketch);
    if (!sketch || !strokes || listed.has(sketch) || (sketch.in && cards.has(sketch.in.id))) continue;
    listed.add(sketch);
    const box = strokes.reduce<Box>(union, c),
      over = sent.filter(o => coverable(o) && overlaps(box, o)).map(o => o.id),
      name = sketch.in?.name;
    entries.push({
      type: 'sketch',
      strokes: strokes.map(s => s.id),
      ...(name ? { name } : {}),
      x: round(box.x),
      y: round(box.y),
      w: round(box.w),
      h: round(box.h),
      ...(over.length ? { over } : {}),
      ...(strokes.some(s => selected.has(s.id)) ? { selected: true as const } : {}),
    });
  }
  return entries;
}

/** The sketches that go to her as pictures: up to MAX_CHAT_SKETCHES of the ones the selection is about, the selected ones
 *  and those wired to a selected card. With none, the one drawn last, so a question about "my sketch" with nothing selected
 *  still has something to look at. */
export function chatSketches(board: readonly Card[], selected: ReadonlySet<string>, wires: readonly Wire[]): Sketch[] {
  const all = sketchesOf(board),
    about = aboutSelection(all, selected, wires).slice(0, MAX_CHAT_SKETCHES);
  if (about.length) return about;
  const newest = all.reduce<Sketch | undefined>((best, s) => (!best || s.last > best.last ? s : best), undefined);
  return newest ? [newest] : [];
}

/** What each picture of `sketches` draws, in their order: its sketch's id, the name it goes by (its container's name, or its
 *  first stroke's id, the same ids the board lists), its strokes in the board's order, and their joined box. A sketch drawn
 *  in a container is drawn with the strokes of every part under it too (`wholeSketch`), so a layout is seen whole, and that
 *  is settled here and not in the choice of sketches, so the parts take no place from the sketches the person asked
 *  about. */
export function seenOf(sketches: readonly Sketch[], board: readonly Card[]) {
  const cards = new Map(board.map(c => [c.id, c]));
  return sketches.map(s => {
    const whole = wholeSketch(s, board),
      strokes = whole.strokes.flatMap(id => {
        const c = cards.get(id);
        return c?.type === 'drawing' ? [c] : [];
      });
    return { id: s.id, name: s.in?.name || (s.strokes[0] ?? s.id), strokes, box: whole.box };
  });
}

/** What the pictures of `sketches` cost the model, each by the size `strokesPicture` draws it at. A picture's box is the one
 *  its strokes join to, as `sketchSvg` joins them. */
export const sketchTokens = (sketches: readonly Sketch[], board: readonly Card[]) =>
  seenOf(sketches, board).reduce((n, s) => n + pictureTokens(...sketchPictureSize(s.box.w, s.box.h)), 0);

// A sketch goes by its screen's name, which can be any length and hold a slash. The host reads a file's kind from its ending
// and its name from after the last slash, so a name that kept either would lose the sketch or its name.
const PNG = '.png';
const fileName = (name: string) => `${name.replace(/[/\\]/g, '-').slice(0, MAX_FILE_NAME - PNG.length)}${PNG}`;

/** The pictures of `sketches` as files to send with a message, each named after its sketch, and the ids of the sketches
 *  they are of. One that can't be drawn is left out. */
export async function sketchPictures(sketches: readonly Sketch[], board: readonly Card[]) {
  const files: AskFile[] = [],
    ids: string[] = [];
  for (const { id, name, strokes } of seenOf(sketches, board)) {
    const data = await strokesPicture(strokes).catch(() => null);
    if (!data) continue;
    files.push({ name: fileName(name), data });
    ids.push(id);
  }
  return { files, ids };
}
