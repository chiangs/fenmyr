import type { BoardBrief } from './board.ts';
import { diffFlows, same } from './diff.ts';
import type { Case, Flow } from './flow.ts';
import { actualText, targetText } from './howLong.ts';
import { parseFlow } from './parse.ts';
import { canFinish } from './reach.ts';
import { keepNumbers, NUMBER_KEYS, numbersUnasked } from './unaskedNumbers.ts';

// What a change build changed that no changed card asked for. Each part of a flow names the board cards it came from in
// `cards`, so a build is checked against the board it was sent: a part that changed or went, whose cards are all as they
// were, and that the request doesn't name, was not asked for, and goes back as it was. A part with no cards came from the
// request or the rules, and an added part is the build's own, so neither is ever unasked, and the flow's target and actual
// are kept the same way. A case or a control that went is put back whatever asked, since a build is told never to remove
// one. The order of the moves out of one step decides which a case takes, and the order of a list isn't something a diff
// reports, so a step's moves that were reordered with no card of theirs changed go back too. The numbers a simulation is
// made from are kept the same way, each by the cards that said it and not the part's own, and a number no card or request
// gave, which a first build can have too, is taken off (unaskedNumbers.ts).
//
// Pure: it works on the files' parsed JSON and answers the same, so what it puts back keeps the builder's own shape, and
// the caller writes it. Nothing here is put back when the file with the parts put back wouldn't read.

type Raw = Record<string, unknown>;
type Part = Exclude<ReturnType<typeof diffFlows>[number]['part'], 'flow'>;

const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const idOf = (x: unknown) => (isRecord(x) && typeof x.id === 'string' ? x.id : undefined);

/** A build's files as one side of the check: the board it was sent and the files it was given or wrote, as parsed JSON. A
 *  file that isn't there, or doesn't parse, is `undefined`. */
export type Side = { board: BoardBrief; flow: unknown; tweaks?: unknown };

/** One thing put back. part: a part of the flow, `moves` for an order, `controls` for a control. id: its id, the step's for
 *  an order, the key for a control. words: what it is, as the person would say it ("the message New expense to approve"). */
type Unasked = { part: string; id: string; kind: 'changed' | 'removed' | 'order' | 'made up'; words: string };

/** What was found, and each file it changes as it is with the parts put back, left out where nothing in it is. unread: it
 *  would have left a flow that doesn't read, so nothing is put back and no file is given. */
export type Checked = { parts: Unasked[]; unread: boolean; flow?: unknown; tweaks?: unknown };

const find = <T extends { id: string }>(list: readonly T[], id: string) => list.find(x => x.id === id);
const called = (f: Flow, id: string) => (find(f.steps, id) ?? find(f.ends, id))?.name ?? id;
const cut = (s: string) => (s.length > 60 ? `${s.slice(0, 59).trimEnd()}…` : s);

// each part as the person would name it, from the version it goes back to
const WORDS: { [P in Part]: (f: Flow, id: string) => string } = {
  orgs: (f, id) => `the organisation ${find(f.orgs, id)?.name ?? id}`,
  people: (f, id) => `the person ${find(f.people, id)?.name ?? id}`,
  fields: (f, id) => `the field ${find(f.fields, id)?.label ?? id}`,
  steps: (f, id) => `the step ${find(f.steps, id)?.name ?? id}`,
  moves: (f, id) => {
    const m = find(f.moves, id);
    return m ? `the move from ${called(f, m.from)} to ${m.to.map(t => called(f, t)).join(' and ')}` : `the move ${id}`;
  },
  ends: (f, id) => `the end ${find(f.ends, id)?.name ?? id}`,
  reminders: (f, id) => {
    const r = find(f.reminders, id);
    return r ? `the reminder at ${called(f, r.at)}` : `the reminder ${id}`;
  },
  messages: (f, id) => `the message ${find(f.messages, id)?.subject ?? id}`,
  rules: (f, id) => `the rule ${cut(find(f.rules, id)?.text ?? id)}`,
  cases: (f, id) => `the case ${find(f.cases, id)?.name ?? id}`,
};

// The cards that came to be different between two boards: added, taken off, or briefed differently (words, section, wires).
function changedCards(was: BoardBrief, now: BoardBrief): Set<string> {
  const had = new Map(was.cards.map(c => [c.id, c]));
  const has = new Set(now.cards.map(c => c.id));
  return new Set([
    ...now.cards.filter(c => !same(had.get(c.id), c)).map(c => c.id),
    ...was.cards.filter(c => !has.has(c.id)).map(c => c.id),
  ]);
}

// The names a part goes by in either version, as a request would say them: a move by the steps it joins.
const NAMES: { [P in Part]: (f: Flow, id: string) => (string | undefined)[] } = {
  orgs: (f, id) => [find(f.orgs, id)?.name],
  people: (f, id) => [find(f.people, id)?.name, find(f.people, id)?.role],
  fields: (f, id) => [find(f.fields, id)?.label],
  steps: (f, id) => [find(f.steps, id)?.name],
  moves: (f, id) => {
    const m = find(f.moves, id);
    return m ? [called(f, m.from), ...m.to.map(t => called(f, t))] : [];
  },
  ends: (f, id) => [find(f.ends, id)?.name],
  reminders: (f, id) => {
    const r = find(f.reminders, id);
    return r ? [called(f, r.at)] : [];
  },
  messages: (f, id) => [find(f.messages, id)?.subject],
  rules: (f, id) => [find(f.rules, id)?.text],
  cases: (f, id) => [find(f.cases, id)?.name],
};

// The request names the part, in either version, so the person asked for it even though no card changed. Generous on
// purpose: a part kept that wasn't asked for costs less than an ask undone, and Keep the build's version is the way back.
const namedIn = (request: string, part: Part, id: string, ...flows: Flow[]) => {
  const said = request.toLowerCase();
  return flows.some(f =>
    NAMES[part](f, id).some(n => n !== undefined && n.trim().length > 2 && said.includes(n.toLowerCase())),
  );
};

// The flow's own target and actual are kept like a part is: one that changed or went, whose cards are all as they were, goes
// back unless the request speaks of it. `named` is how a request does, in plain words, and `words` what is put back.
const TIMES = [
  {
    key: 'target',
    named: /\b(target|goal|sla|deadline|within|aim)\b/i,
    words: (f: Flow) => f.target && `the target of ${targetText(f.target)}`,
  },
  {
    key: 'actual',
    named: /\b(today|currently|actual|actually|average|usually|how long)\b/i,
    words: (f: Flow) => f.actual && `the time it takes today, ${actualText(f.actual)}`,
  },
] as const;

// A path the build took off takes the choice it offered out of the cases that made it, and a case that lists no card of the
// path's steps changed with no card of its own. What it lost is only such choices, so it is the path's and not unasked:
// put back, it would hold a choice no move offers, which doesn't read. A path that is itself put back (`goingBack`, the ids
// of its moves) offers its choice again, so the case goes back with it.
function lostWithItsPath(
  was: Case | undefined,
  now: Case | undefined,
  fields: string[],
  flow: { was: Flow; now: Flow },
  goingBack: ReadonlySet<string>,
): boolean {
  if (!was || !now || fields.some(f => f !== 'choices')) return false;
  return [...new Set([...Object.keys(was.choices), ...Object.keys(now.choices)])].every(step => {
    const [had, has] = [was.choices[step] ?? [], now.choices[step] ?? []];
    const offered = (choice: string) =>
      flow.now.moves.some(m => m.from === step && m.choice === choice) ||
      flow.was.moves.some(m => goingBack.has(m.id) && m.from === step && m.choice === choice);
    return has.every(choice => had.includes(choice)) && had.every(choice => has.includes(choice) || !offered(choice));
  });
}

// no card asked for it: it came from some, and each is as it was
const askedByNone = (cards: readonly string[], moved: ReadonlySet<string>) =>
  cards.length > 0 && cards.every(c => !moved.has(c));

// the entries of a list in a parsed file, or none where it has none
const listIn = (x: unknown, key: string): unknown[] => (isRecord(x) && Array.isArray(x[key]) ? x[key] : []);

/** `now` with each entry of `was` named in `back` as `was` had it: one still there takes its place, and one that went comes
 *  after the entry before it in `was` that is there, or first when none is. `idAt` reads an entry's id. */
function putBack<T>(
  was: readonly T[],
  now: readonly T[],
  back: ReadonlySet<string>,
  idAt: (x: T) => string | undefined,
): T[] {
  const had = new Map(was.flatMap(x => [[idAt(x), x] as const]));
  const asked = (x: T) => {
    const id = idAt(x);
    return id !== undefined && back.has(id);
  };
  const out = now.map(x => (asked(x) ? (had.get(idAt(x)) ?? x) : x));
  for (const [i, x] of was.entries()) {
    if (!asked(x) || out.some(y => idAt(y) === idAt(x))) continue;
    const before = was.slice(0, i).map(idAt);
    out.splice(out.findLastIndex(y => before.includes(idAt(y))) + 1, 0, x);
  }
  return out;
}

// the ids of the moves in a list that leave one step, in the order listed
const movesFrom = (list: readonly unknown[], step: string) =>
  list.flatMap(x => (isRecord(x) && x.from === step && typeof x.id === 'string' ? [x.id] : []));

// The parts by which a build gave a flow that no case could finish its way to finish: a step that became an end of the same
// card, and the moves that led to that step or lead to an end. The flow was broken without them, so they are never unasked:
// put back, the step would take the end's place and no case could finish again. Everything else it changed is judged as ever.
function waysToFinish(was: Flow, now: Flow): (part: Part, id: string) => boolean {
  if (canFinish(was) || !canFinish(now)) return () => false;
  const ended = new Set(now.ends.flatMap(e => e.cards)),
    steps = new Set(was.steps.filter(s => !find(now.steps, s.id) && s.cards.some(c => ended.has(c))).map(s => s.id));
  return (part, id) => {
    if (part === 'steps') return steps.has(id);
    if (part !== 'moves') return false;
    return !!find(was.moves, id)?.to.some(t => steps.has(t)) || !!find(now.moves, id)?.to.some(t => find(now.ends, t));
  };
}

function inFlow(was: Flow, now: Flow, rawWas: unknown, rawNow: Raw, moved: ReadonlySet<string>, request: string) {
  const parts: Unasked[] = [];
  const back = new Map<Part, Set<string>>();
  // the cases last, since a case that lost a choice is the build's to answer for only when the path that offered it goes back
  const changes = diffFlows(was, now);
  const finishes = waysToFinish(was, now);
  for (const c of [...changes.filter(x => x.part !== 'cases'), ...changes.filter(x => x.part === 'cases')]) {
    if (c.part === 'flow' || c.kind === 'added' || finishes(c.part, c.id)) continue;
    // a part that changed only in the numbers it holds is judged by the cards that said them (numbersUnasked)
    if (c.kind === 'changed' && c.fields.every(k => NUMBER_KEYS[c.part]?.includes(k))) continue;
    const cards = (f: Flow) => find<{ id: string; cards: string[] }>(f[c.part], c.id)?.cards ?? [];
    const wasCase = c.part === 'cases' ? find(was.cases, c.id) : undefined;
    if (lostWithItsPath(wasCase, find(now.cases, c.id), c.fields, { was, now }, back.get('moves') ?? new Set()))
      continue;
    // a build is told never to remove a case, so a case that went comes back whether a card asked or not
    const gone = c.part === 'cases' && c.kind === 'removed';
    if (!gone && (!askedByNone([...cards(was), ...cards(now)], moved) || namedIn(request, c.part, c.id, was, now)))
      continue;
    parts.push({ part: c.part, id: c.id, kind: c.kind, words: WORDS[c.part](was, c.id) });
    back.set(c.part, (back.get(c.part) ?? new Set()).add(c.id));
  }
  let flow: Raw = rawNow;
  for (const [part, ids] of back) {
    const put = putBack(listIn(rawWas, part), listIn(flow, part), ids, idOf);
    flow = { ...flow, [part]: keepNumbers(part, put, listIn(rawNow, part), ids) };
  }
  for (const { key, named, words } of TIMES) {
    const said = words(was),
      cards = [...(was[key]?.cards ?? []), ...(now[key]?.cards ?? [])];
    if (said === undefined || same(was[key], now[key]) || named.test(request) || !askedByNone(cards, moved)) continue;
    parts.push({ part: 'flow', id: key, kind: now[key] ? 'changed' : 'removed', words: said });
    flow = { ...flow, [key]: isRecord(rawWas) ? rawWas[key] : undefined };
  }

  // the moves out of a step, in the order the flow lists them, as they were
  const wasMoves = listIn(rawWas, 'moves');
  const steps = new Set([...wasMoves, ...listIn(flow, 'moves')].flatMap(m => (isRecord(m) ? [m.from] : [])));
  for (const step of steps) {
    if (typeof step !== 'string') continue;
    const moves = listIn(flow, 'moves'),
      ids = movesFrom(moves, step),
      had = movesFrom(wasMoves, step);
    const both = ids.filter(id => had.includes(id)),
      order = had.filter(id => both.includes(id));
    const cards = [...was.moves, ...now.moves]
      .filter(m => ids.includes(m.id) || had.includes(m.id))
      .flatMap(m => m.cards);
    if (same(both, order) || !askedByNone(cards, moved) || namedIn(request, 'steps', step, was, now)) continue;
    const byId = new Map(moves.map(m => [idOf(m), m]));
    const slots = moves.flatMap((m, i) => (both.includes(idOf(m) ?? '') ? [i] : []));
    const reordered = [...moves];
    for (const [n, slot] of slots.entries()) reordered[slot] = byId.get(order[n]);
    flow = { ...flow, moves: reordered };
    parts.push({ part: 'moves', id: step, kind: 'order', words: `the order of the moves from ${called(was, step)}` });
  }
  return { parts, flow };
}

// What is in a control's own list, as a case is, by id: a control holds a list of the person's cases as its value.
const valueList = (control: unknown): unknown[] | null =>
  isRecord(control) && Array.isArray(control.value) ? control.value : null;

function inTweaks(rawWas: unknown, rawNow: unknown) {
  const was = isRecord(rawWas) ? rawWas : {},
    now = isRecord(rawNow) ? rawNow : {};
  const parts: Unasked[] = [];
  const keys = (o: Raw) => Object.entries(o);
  const gone = new Set(Object.keys(was).filter(k => !(k in now)));
  for (const k of gone) {
    const label = isRecord(was[k]) && typeof was[k].label === 'string' ? was[k].label : k;
    parts.push({ part: 'controls', id: k, kind: 'removed', words: `the control ${label}` });
  }
  let entries = putBack(keys(was), keys(now), gone, ([k]) => k);
  // the person's own cases are one control's list: each that the build dropped from it comes back
  const control = now.cases,
    wasCases = valueList(was.cases);
  if (wasCases && isRecord(control)) {
    const nowCases = valueList(control) ?? [],
      have = new Set(nowCases.map(idOf));
    const lost = wasCases.filter(c => idOf(c) !== undefined && !have.has(idOf(c)));
    for (const c of lost) {
      const name = isRecord(c) && typeof c.name === 'string' ? c.name : idOf(c);
      parts.push({ part: 'cases', id: idOf(c) ?? '', kind: 'removed', words: `the case ${name}` });
    }
    const back = putBack(wasCases, nowCases, new Set(lost.map(c => idOf(c) ?? '')), idOf);
    if (lost.length) entries = entries.map(([k, v]) => (k === 'cases' ? [k, { ...control, value: back }] : [k, v]));
  }
  return { parts, tweaks: Object.fromEntries(entries) };
}

export function unasked(before: Side, after: Side, request = ''): Checked {
  const was = parseFlow(before.flow),
    now = parseFlow(after.flow);
  const moved = changedCards(before.board, after.board);
  const flows: { parts: Unasked[]; flow: unknown } =
    was.kind === 'ok' && now.kind === 'ok' && isRecord(after.flow)
      ? inFlow(was.flow, now.flow, before.flow, after.flow, moved, request)
      : { parts: [], flow: after.flow };
  // the numbers are judged on the flow the other parts are left as, and in a first build too, which has no flow before it
  const left = flows.parts.length ? parseFlow(flows.flow) : now;
  const earlier = was.kind === 'ok' ? was.flow : undefined;
  const numbers =
    left.kind === 'ok' && isRecord(flows.flow)
      ? numbersUnasked(earlier, left.flow, before.flow, flows.flow, {
          request,
          moved,
          named: (part, id) => namedIn(request, part, id, ...(earlier ? [earlier] : []), left.flow),
        })
      : { parts: [], flow: flows.flow };
  const controls = inTweaks(before.tweaks, after.tweaks);
  const parts = [...flows.parts, ...numbers.parts, ...controls.parts];
  const flow = numbers.parts.length ? numbers.flow : flows.flow;
  const written = flows.parts.length + numbers.parts.length > 0;
  // a flow with its parts put back must still read, or nothing is put back
  if (written && parseFlow(flow).kind === 'bad') return { parts, unread: true };
  return {
    parts,
    unread: false,
    ...(written ? { flow } : {}),
    ...(controls.parts.length ? { tweaks: controls.tweaks } : {}),
  };
}
