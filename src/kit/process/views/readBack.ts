import type { Flow, Move, Person, Rule, Step } from '../engine/flow.ts';
import { textKey } from '../engine/luck.ts';
import { mainOrder } from '../engine/mainPath.ts';
import { type ChoiceShare, sharesAt } from '../engine/shares.ts';
import { condText, stepName, targetName } from '../engine/words.ts';
import { andList } from './roleWords.ts';
import { namesOf } from './simDone.ts';

// The main path's order, what each person does, and each decision, join and rule of a flow read back in plain words, for the
// person to say is right before Simulate first runs it. The builder writes the flow and the cases that walk it, so a card it
// misread is likely to be wrong in both, and every case passes: only a person who knows the process can see it. So the words
// come from the flow alone, never from the builder's own wording (a rule's `text`), and each reading has a key, a hash of its
// words, so that a yes holds until what it says changes and a build that changes one asks again for that one only. Pure, so
// Node can read the words.

export type ReadKind = 'path' | 'person' | 'decision' | 'join' | 'rule';
/** One thing the flow says, in words: `cards` are the board cards it was read from, by id. */
export type Reading = { key: string; kind: ReadKind; words: string; cards: string[] };

const quoted = (name: string): string => `“${name}”`;
const unique = (list: string[]): string[] => [...new Set(list)];
const reading = (kind: ReadKind, words: string, cards: string[]): Reading => ({
  key: textKey(`${kind}\n${words}`),
  kind,
  words,
  cards: unique(cards),
});

// "35%", and never 0% for a share that is some
function percent(share: number): string {
  const p = Math.round(share * 100);
  return p === 0 && share > 0 ? 'under 1%' : `${p}%`;
}

// where one move leads, and when: "to “Pay” when Amount is under £100"
function whereTo(flow: Flow, m: Move): string {
  const to = andList(m.to.map(t => quoted(targetName(flow, t))));
  const together = m.to.length > 1 ? ' at once' : '';
  const when = m.if ? ` when ${condText(m.if, flow)}` : '';
  return `to ${to}${together}${when}`;
}

// "a, b, and c": the last comma keeps a condition on one way from reading as part of the next
const listed = (items: string[], word: 'and' | 'or', apart = ', '): string =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(apart)}${items.length > 2 ? apart : ', '}${word} ${items.at(-1)}`;

// A step's moves gathered by their choice, each choice once in the order its first move is listed, and the moves that need
// no choice as one group where the first of them is.
type Group = { choice: string | undefined; moves: Move[] };
function groupsOf(moves: Move[]): Group[] {
  const groups: Group[] = [];
  for (const m of moves) {
    const same = groups.find(g => g.choice === m.choice);
    if (same) same.moves.push(m);
    else groups.push({ choice: m.choice, moves: [m] });
  }
  return groups;
}

// What a choice is called, with how often it is made when the flow has a volume: "Decline (20%)", the first to say a share
// saying of what, "Send back for detail (35% of ideas)". The moves with no choice take what the choices leave.
function labelOf(flow: Flow, g: Group, shares: ChoiceShare[], first: boolean): string {
  const of = first ? ` of ${namesOf(flow).many}` : '';
  if (g.choice === undefined) {
    const left = 1 - shares.reduce((sum, s) => sum + s.share, 0);
    return flow.volume ? `the rest (${percent(Math.max(0, left))}${of})` : 'the rest';
  }
  const said = shares.find(s => s.choice === g.choice);
  const optional = g.moves.some(m => m.optional === true);
  const guess = said?.from === 'guess' || said?.from === 'even' ? ', a guess' : '';
  const share = flow.volume && said && !(optional && said.share === 0) ? `${percent(said.share)}${of}${guess}` : '';
  const notes = [optional ? 'optional' : '', share].filter(n => n !== '');
  return notes.length > 0 ? `${g.choice} (${notes.join(', ')})` : g.choice;
}

/** "After “Triage the idea”, Send back for detail (35% of ideas) goes to “Add the missing detail”, Decline (20%) to “Idea
 *  declined”, and Pass on (45%) to “Assess the pilot”": where a step with a choice or a condition on its moves sends a case. */
function decisionWords(flow: Flow, step: Step): string {
  const moves = flow.moves.filter(m => m.from === step.id);
  const after = `After ${quoted(step.name)}`;
  if (moves.every(m => m.choice === undefined)) {
    const ways = moves.map((m, i) => `${i > 0 && m.if === undefined ? 'otherwise ' : ''}${whereTo(flow, m)}`);
    return `${after}, ${namesOf(flow).many} go ${listed(ways, 'and')}.`;
  }
  const shares = sharesAt(flow, step.id);
  const groups = groupsOf(moves);
  const firstShared = flow.volume
    ? groups.findIndex(g => g.choice === undefined || shares.some(s => s.choice === g.choice))
    : -1;
  const parts = groups.map((g, i) => {
    const verb = i > 0 ? '' : g.choice === undefined ? ' go' : ' goes';
    return `${labelOf(flow, g, shares, i === firstShared)}${verb} ${listed(
      g.moves.map(m => whereTo(flow, m)),
      'or',
    )}`;
  });
  // a choice that leads two ways has commas of its own, so three or more choices are set apart more strongly
  const apart = groups.some(g => g.moves.length > 1) ? '; ' : ', ';
  return `${after}, ${listed(parts, 'and', apart)}.`;
}

/** "“Adjudicator decides” waits until “Records checks”, “Referee 1 replies” and “Referee 2 replies” are all done, or can no
 *  longer reach it": what a step that waits for the branches before it waits for. */
function joinWords(flow: Flow, step: Step): string {
  const before = unique(flow.moves.filter(m => m.to.includes(step.id) && m.from !== step.id).map(m => m.from));
  const names = before.map(id => quoted(stepName(flow, id)));
  const it = quoted(step.name);
  if (names.length === 0) return `${it} waits for every branch still on its way to it.`;
  if (names.length === 1) return `${it} waits until ${names.join('')} is done, or can no longer reach it.`;
  const all = names.length === 2 ? `both ${andList(names)}` : andList(names);
  return `${it} waits until ${all} are ${names.length === 2 ? '' : 'all '}done, or can no longer reach it.`;
}

/** "If Amount is under £100, then by the end Manager approves has not happened": what a rule holds, and when. */
function ruleWords(flow: Flow, rule: Rule): string {
  const must = condText(rule.must, flow);
  const when = rule.if ? condText(rule.if, flow) : undefined;
  if (rule.when === 'end') return when ? `If ${when}, then by the end ${must}.` : `By the end, ${must}.`;
  return when ? `Whenever ${when}, ${must}.` : `At all times, ${must}.`;
}

/** "Legal does “Review it for legal” and “Sign off”": the steps one person does, in the flow's order. */
const personWords = (p: Person, steps: Step[]): string => `${p.name} does ${andList(steps.map(s => quoted(s.name)))}.`;

/** "A typical idea goes through “Triage the idea”, then “Assess the pilot”, then “Decide”": the main path in the order a case
 *  starts its steps, with steps one move starts together said at once. */
function pathWords(flow: Flow, order: readonly string[]): string {
  const together = (a: string, b: string) => flow.moves.some(m => m.to.includes(a) && m.to.includes(b));
  const groups: string[][] = [];
  for (const id of order) {
    const last = groups.at(-1);
    const prev = last?.at(-1);
    if (last && prev !== undefined && together(prev, id)) last.push(id);
    else groups.push([id]);
  }
  const said = groups.map(g => {
    const names = g.map(id => quoted(stepName(flow, id)));
    return g.length > 1 ? `${andList(names)} at once` : names.join('');
  });
  return `A typical ${namesOf(flow).one} goes through ${said.join(', then ')}.`;
}

/** Every reading of `flow`: the order of the main path when it has two steps or more, what each person who does a step does,
 *  in the flow's order of people, each decision and join in the order of their steps, then the rules. */
export function readBackOf(flow: Flow): Reading[] {
  const order = mainOrder(flow);
  const path =
    order.length > 1
      ? [
          reading(
            'path',
            pathWords(flow, order),
            order.flatMap(id => flow.steps.find(s => s.id === id)?.cards ?? []),
          ),
        ]
      : [];
  const people = flow.people.flatMap(p => {
    const steps = flow.steps.filter(s => s.by === p.id);
    return steps.length === 0
      ? []
      : [reading('person', personWords(p, steps), [...p.cards, ...steps.flatMap(s => s.cards)])];
  });
  const decisions = flow.steps.flatMap(s => {
    const moves = flow.moves.filter(m => m.from === s.id);
    if (!moves.some(m => m.choice !== undefined || m.if !== undefined)) return [];
    return [reading('decision', decisionWords(flow, s), [...s.cards, ...moves.flatMap(m => m.cards)])];
  });
  const joins = flow.steps.flatMap(s => {
    if (!s.join) return [];
    const into = flow.moves.filter(m => m.to.includes(s.id));
    return [reading('join', joinWords(flow, s), [...s.cards, ...into.flatMap(m => m.cards)])];
  });
  const rules = flow.rules.map(r => reading('rule', ruleWords(flow, r), r.cards));
  return [...path, ...people, ...decisions, ...joins, ...rules];
}

const KEY = /^[0-9a-z]{1,16}$/;
/** Most keys a message may say yes to: far more than any flow has readings. */
const MOST_KEYS = 2000;

/** The keys of the readings said to be right, as Fenmyr's preview posts them as `fenmyrReadBack` from the prototype's own
 *  file of them; none when the message is not one. A key that is not one is left out. */
export function readChecked(message: unknown): string[] | undefined {
  if (typeof message !== 'object' || message === null || !('fenmyrReadBack' in message)) return undefined;
  const sent = message.fenmyrReadBack;
  const yes = typeof sent === 'object' && sent !== null && 'yes' in sent ? sent.yes : undefined;
  if (!Array.isArray(yes)) return undefined;
  return yes.filter((k): k is string => typeof k === 'string' && KEY.test(k)).slice(0, MOST_KEYS);
}

/** What the person has said of the readings: those they said are right, by key, those of them said on this page, those they
 *  said are not right, whether they chose to run before saying yes to all, and whether they chose to run with the guess of
 *  how much of a step is work, which workAsk.ts asks about once the readings are done. */
export type Said = {
  yes: ReadonlySet<string>;
  here: ReadonlySet<string>;
  wrong: ReadonlySet<string>;
  anyway: boolean;
  withGuess: boolean;
};

/** Whether Simulate runs: it asks first while a reading has no yes, unless the person chose to run anyway, and then the run
 *  says how many of how many are unchecked. Outside Fenmyr nothing is asked, since nothing can keep a yes or take a
 *  correction to Myra. */
export type Gate = { kind: 'ask' } | { kind: 'run'; unchecked: number; of: number };
export function gateOf(readings: readonly Reading[], said: Said, inFenmyr: boolean): Gate {
  const open = readings.filter(r => !said.yes.has(r.key)).length;
  if (!inFenmyr || open === 0) return { kind: 'run', unchecked: 0, of: readings.length };
  return said.anyway ? { kind: 'run', unchecked: open, of: readings.length } : { kind: 'ask' };
}

/** The readings asked about: those with no yes, and those said right on this page, which stay until all are; a yes kept
 *  from before, for a reading that reads as it did, is not asked again. */
export const askedOf = (readings: readonly Reading[], said: Said): Reading[] =>
  readings.filter(r => !said.yes.has(r.key) || said.here.has(r.key));

/** What the read-back says first, and that a reading that reads as it did when the person said it was right is not asked
 *  again. */
export function introLine(readings: readonly Reading[], asked: readonly Reading[]): string {
  const first = 'Myra read these from the board when she built the process.';
  const last = 'Simulate runs once you’ve said each one is right.';
  const rest = readings.length - asked.length;
  if (rest === 0) return `${first} ${last}`;
  const kept =
    rest === 1
      ? 'The other one reads as it did when you said it was right, so it isn’t asked again.'
      : `The other ${rest} read as they did when you said they were right, so they aren’t asked again.`;
  return `${first} ${kept} ${last}`;
}

/** What a run made before every reading had a yes says above its figures. */
export const uncheckedLine = (unchecked: number, of: number): string =>
  `Unchecked: ${unchecked} of ${of} ${of === 1 ? 'reading' : 'readings'} of the board ${unchecked === 1 ? 'hasn’t' : 'haven’t'} been said to be right, so these figures may rest on a misreading.`;

/** How far the person has got through the readings asked about. */
export const checkedLine = (asked: readonly Reading[], said: Said): string =>
  `${asked.filter(r => said.yes.has(r.key)).length} of ${asked.length} said to be right.`;
