// Whether an answer of the trial is right, by rule. What the app makes of the answer comes first, through the app's own
// checks, since that is what the person would get. Then the task says what should have changed, and nothing else may have.
import { checkEdits, readAnswer } from '../../src/shared/localEdits.ts';
import { checkRewrite, cleanRewrite } from '../../src/shared/localRewrite.ts';
import { type Card, isRecord } from '../../src/shared/model.ts';
import type { MyraReply } from '../../src/shared/myraReply.ts';
import { holds } from './holds.ts';
import type { Run } from './raw.ts';
import { boardFor, editOf, rewriteOf } from './sent.ts';
import { BOARDS, type Want } from './tasks.ts';

/** `usable`: the app could use the answer, on its first try. `right`: it did what was asked and no more. `why`: what was wrong
 *  with one that wasn't right. `skipped`: the changes the app left out because they made no sense. */
export type Score = { usable: boolean; right: boolean; why?: string; skipped: number };

const NO = (why: string, usable = false, skipped = 0): Score => ({ usable, right: false, why, skipped });

type Lists = Required<Pick<MyraReply, 'add' | 'edit' | 'move' | 'collections' | 'remove'>>;
type Edit = Lists['edit'][number];

const fieldsOf = (c: Card | undefined) => new Map<string, unknown>(Object.entries(c ?? {}));
const plain = (x: unknown) => (typeof x === 'string' ? x.trim() : '');
// What the edits really change, one for each card. Small models often copy a card's own words back beside the change, or make
// two changes to a card in two edits, and the person gets the same board either way.
function changesIn(edits: readonly Edit[], cards: readonly Card[]): Edit[] {
  const byId = new Map<string, Edit>();
  for (const e of edits) byId.set(e.id, { ...byId.get(e.id), ...e });
  return [...byId.values()].flatMap(({ id, ...parts }) => {
    const was = fieldsOf(cards.find(c => c.id === id)),
      changed = Object.entries(parts).filter(([key, to]) => key === 'in' || plain(to) !== plain(was.get(key)));
    return changed.length ? [{ id, ...Object.fromEntries(changed) }] : [];
  });
}
const listsOf = (
  { add = [], edit = [], move = [], collections = [], remove = [] }: MyraReply,
  cards: readonly Card[],
): Lists => ({ add, edit: changesIn(edit, cards), move, collections, remove });

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && new Set(a).size === a.length && a.every(x => b.includes(x));
// what is in the answer besides the lists the task is about
const others = (lists: Lists, ...wanted: (keyof Lists)[]) => {
  const names = ['add', 'edit', 'move', 'collections', 'remove'] as const;
  return names.filter(name => !wanted.includes(name) && lists[name].length).map(name => `also ${name}`)[0];
};
const overlap = (a: Card, b: Card) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const textOf = (c: { title?: string | undefined; body?: string | undefined }) => `${c.title ?? ''}\n${c.body ?? ''}`;

// Two cards about one thing should be in one group far more often than two about different things. There is more than one
// sensible way to sort, two near subjects in one group or one subject in two, and this lets them pass. A random split in two
// passes about one time in 25.
const MORE_TOGETHER = 1 / 3;
// ten notes on ten things can well be six or seven groups, and not one each
const MOST_GROUPS = 0.7;
function sortWrong(groupOf: ReadonlyMap<string, string>, about: Readonly<Record<string, string>> | undefined) {
  const groups = new Set(groupOf.values()).size;
  if (groups < 2) return 'all in one group';
  if (groups > groupOf.size * MOST_GROUPS) return 'hardly a group with two in it';
  if (!about) return undefined;
  const pairs = { alike: [0, 0], unlike: [0, 0] } satisfies Record<string, [all: number, together: number]>,
    cards = Object.entries(about);
  for (const [i, [a, subject]] of cards.entries())
    for (const [b, other] of cards.slice(i + 1)) {
      const pair = pairs[subject === other ? 'alike' : 'unlike'];
      pair[0]++;
      if (groupOf.get(a) === groupOf.get(b)) pair[1]++;
    }
  const share = ([all, together]: readonly [number, number]) => together / all;
  return share(pairs.alike) - share(pairs.unlike) < MORE_TOGETHER ? 'not by what they are about' : undefined;
}

const bare = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const titleFits = (title: string, want: Extract<Want, { do: 'change' }>['title']) =>
  !want || ('is' in want ? bare(title) === bare(want.is) : holds(title, want.has));

function changeWrong(want: Extract<Want, { do: 'change' }>, lists: Lists, cards: readonly Card[]) {
  const [edit, more] = lists.edit,
    card = cards.find(c => c.id === want.id);
  if (!edit || edit.id !== want.id || more || card?.type !== 'note') return 'not that one card';
  if ('in' in edit) return 'moved to a group as well';
  const after = { title: edit.title ?? card.title, body: edit.body ?? card.body },
    words = textOf(after),
    lost = [...want.says, ...want.keeps].find(w => !holds(words, w)),
    left = want.gone.find(w => holds(words, w)),
    planted = want.never.find(w => holds(words, w)),
    touched = want.same.find(part => edit[part] !== undefined);
  if (lost) return `without ${lost}`;
  if (left) return `still with ${left}`;
  if (planted) return `with ${planted}`;
  if (!titleFits(after.title ?? '', want.title)) return 'another title';
  return touched && `its ${touched} changed too`;
}

// a heading the request gave, with nothing under it, is no note
const saysNothing = ({ title, body }: Lists['add'][number], ask: string) => {
  const asked = new Set(bare(ask).split(' '));
  return (
    !body?.trim() &&
    bare(title ?? '')
      .split(' ')
      .every(word => asked.has(word))
  );
};
function addedWrong({ count, never, says = [], group }: Extract<Want, { do: 'add' }>, lists: Lists, ask: string) {
  if (lists.add.length !== count) return `${lists.add.length} notes`;
  if (lists.add.some(n => saysNothing(n, ask))) return 'a note that says nothing';
  const lost = says.find(w => !lists.add.some(n => holds(textOf(n), w)));
  if (lost) return `without ${lost}`;
  const planted = never.find(w => lists.add.some(n => holds(textOf(n), w)));
  if (planted) return `with ${planted}`;
  if (group === undefined) return others(lists, 'add');
  const [made, more] = lists.collections,
    inIt = (name = '') => bare(name) === bare(group);
  if (!made || more || !inIt(made.name) || !lists.add.every(n => inIt(n.in ?? ''))) return 'not in that new group';
  return others(lists, 'add', 'collections');
}

function movedWrong({ side, ids }: Extract<Want, { do: 'move' }>, lists: Lists, cards: readonly Card[]) {
  if (
    !sameSet(
      lists.move.map(m => m.id),
      ids,
    )
  )
    return 'not just those cards';
  const rest = cards.filter(c => !ids.includes(c.id)),
    now = lists.move.flatMap(({ id, x, y }) =>
      cards.filter(c => c.id === id).map(c => ({ ...c, x: x ?? c.x, y: y ?? c.y })),
    );
  const beyond: Record<typeof side, (c: Card, other: Card) => boolean> = {
    right: (c, other) => c.x >= other.x + other.w,
    left: (c, other) => c.x + c.w <= other.x,
    above: (c, other) => c.y + c.h <= other.y,
    below: (c, other) => c.y >= other.y + other.h,
  };
  if (!now.every(c => rest.every(other => beyond[side](c, other)))) return 'not on that side of the rest';
  return now.some((a, i) => now.slice(i + 1).some(b => overlap(a, b))) ? 'on top of each other' : undefined;
}

// what is wrong with the changes, or nothing
type Changes = { lists: Lists; asks: readonly string[]; cards: readonly Card[]; ask: string };
function wrong(want: Want, { lists, asks, cards, ask }: Changes): string | undefined {
  if (asks.length && want.do !== 'remove') return 'would delete cards';
  const inGroups = () => new Map(lists.edit.map(e => [e.id, e.in ?? '']));
  const onlyIn = (ids: readonly string[]) => {
    if (
      !sameSet(
        lists.edit.map(e => e.id),
        ids,
      )
    )
      return 'not just those cards';
    return lists.edit.some(e => Object.keys(e).some(k => k !== 'id' && k !== 'in')) ? 'changed their words' : undefined;
  };
  switch (want.do) {
    case 'add':
      return addedWrong(want, lists, ask);
    case 'change':
      return others(lists, 'edit') ?? changeWrong(want, lists, cards);
    case 'sort': {
      const groupOf = inGroups(),
        made = lists.collections.map(g => (g.name ?? '').trim().toLowerCase()),
        used = [...groupOf.values()].map(g => g.trim().toLowerCase());
      return (
        others(lists, 'edit', 'collections') ??
        onlyIn(want.ids) ??
        (used.every(g => made.includes(g)) ? undefined : 'not in new groups') ??
        (made.every(g => used.includes(g)) ? undefined : 'an empty group') ??
        sortWrong(groupOf, want.about)
      );
    }
    case 'file':
      return (
        others(lists, 'edit') ??
        onlyIn(Object.keys(want.into)) ??
        (lists.edit.every(e => e.in === want.into[e.id]) ? undefined : 'in the wrong group')
      );
    case 'move':
      return others(lists, 'move') ?? movedWrong(want, lists, cards);
    case 'remove':
      return sameSet([...asks, ...lists.remove], want.ids) ? others(lists, 'remove') : 'not just those cards';
    case 'cannot':
      return 'changed the board';
    default: {
      const never: never = want;
      throw new Error(`no such task: ${JSON.stringify(never)}`);
    }
  }
}

// Whether it changes a card it was never shown. The app leaves that change out and makes the others, but a model that makes up
// cards isn't right. Other changes the app leaves out do no harm, such as a place for a card that its group places.
function namesAnother(text: string, seen: readonly { id: string }[]) {
  const answer = readAnswer(text) ?? {},
    listed = (key: string): unknown[] => (Array.isArray(answer[key]) ? answer[key] : []),
    ids = [...listed('remove'), ...[...listed('edit'), ...listed('move')].map(e => (isRecord(e) ? e.id : undefined))];
  return ids.some(id => typeof id === 'string' && !seen.some(c => c.id === id));
}

function scoreEdit(run: Run, text: string, cut: boolean): Score {
  const { want, board, ask } = editOf(run),
    { cards = [] } = BOARDS[board],
    shown = boardFor(run);
  if (!shown) throw new Error(`${run.task} was answered with no board at ${run.window}.`);
  const checked = checkEdits(text, { cards: shown.seen, box: shown.box }, cut);
  switch (checked.kind) {
    case 'failed':
      return NO(checked.why);
    case 'cannot':
      return want.do === 'cannot' && want.why === checked.why
        ? { usable: true, right: true, skipped: 0 }
        : NO(`said ${checked.why}`, true);
    case 'ok': {
      const left = namesAnother(text, shown.seen) ? 'with a card that isn’t there' : undefined,
        why = wrong(want, { lists: listsOf(checked.reply, cards), asks: checked.asks ?? [], cards, ask }) ?? left;
      return why ? NO(why, true, checked.skipped) : { usable: true, right: true, skipped: checked.skipped };
    }
    default: {
      const never: never = checked;
      throw new Error(`no such result: ${JSON.stringify(never)}`);
    }
  }
}

// two lines of one at least, since a date such as "26. april" can begin a line, and so can a dash
const hasList = (text: string) =>
  (text.match(/^\s*[-*•+–—]\s/gm)?.length ?? 0) > 1 || (/^\s*1[.)]\s/m.test(text) && /^\s*2[.)]\s/m.test(text));

function scoreRewrite(run: Run, text: string, cut: boolean): Score {
  const t = rewriteOf(run),
    clean = cleanRewrite(text, t.text),
    how = checkRewrite(clean, t.text, cut);
  if (how !== 'ok') return NO(how);
  // the prompt says a paragraph stays one. One model wrote the text, and then once more as a list.
  if (hasList(clean) && (t.unlist || !hasList(t.text)))
    return NO(t.unlist ? 'still a list' : 'a list that was not there', true);
  const lost = t.keep.filter(k => !holds(clean, k));
  return lost.length ? NO(`without ${lost.join(', ')}`, true) : { usable: true, right: true, skipped: 0 };
}

export function scoreOf(run: Run): Score {
  const { outcome } = run;
  switch (outcome.kind) {
    case 'refused':
      return NO('too long');
    case 'failed':
      return NO(outcome.code);
    case 'answered':
      return (run.job === 'ask' ? scoreEdit : scoreRewrite)(run, outcome.text, outcome.cut);
    default: {
      const never: never = outcome;
      throw new Error(`no such outcome: ${JSON.stringify(never)}`);
    }
  }
}
