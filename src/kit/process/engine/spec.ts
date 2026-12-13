import { hoursText } from './cond.ts';
import { DAYS, type Day, type Flow, type Message } from './flow.ts';
import { actualText, targetText } from './howLong.ts';
import { numberLines } from './numberWords.ts';
import type { Outcome } from './run.ts';
import {
  choiceWords,
  condText,
  endName,
  fieldLabel,
  orgName,
  personName,
  stepName,
  targetName,
  valueText,
} from './words.ts';

// A flow as a written spec, in markdown a person can check against what they know of the process and a doc card can hold.
// People, steps, the ways on from each step, messages, rules and then each case as it ran. Nothing in it is HTML.

const NONE = 'None.';
const SLOT = /\{([\w-]+)\}/g;

// One line of plain markdown: line breaks and runs of spaces become one space, and nothing in it can end a table cell,
// escape what follows or open a tag.
const md = (s: string): string =>
  s
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\|<]/g, '\\$&');

function table(head: string[], rows: string[][]): string {
  if (rows.length === 0) return NONE;
  const line = (cells: string[]) => `| ${cells.map(md).join(' | ')} |`;
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
}

const bullets = (lines: string[]): string => lines.map(l => `- ${md(l)}`).join('\n');
const section = (title: string, body: string): string => `## ${title}\n\n${body}`;

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const day = (d: Day): string => d.charAt(0).toUpperCase() + d.slice(1);

// "Mon to Fri" for a run of three days or more, else the days in the week's order
function daysText(days: Day[]): string {
  const week = DAYS.filter(d => days.includes(d));
  const [first] = week;
  const last = week.at(-1);
  if (first === undefined || last === undefined || week.length === DAYS.length) return 'Any day';
  const run = week.length >= 3 && DAYS.indexOf(last) - DAYS.indexOf(first) === week.length - 1;
  return run ? `${day(first)} to ${day(last)}` : week.map(day).join(', ');
}

const andList = (items: string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

// When a message goes out
function when(flow: Flow, m: Message): string {
  const { on } = m;
  switch (on.kind) {
    case 'enter':
      return `On entering ${stepName(flow, on.step)}`;
    case 'end':
      return `When the case ends ${endName(flow, on.end)}`;
    case 'reminder': {
      const r = flow.reminders.find(x => x.id === on.reminder);
      if (!r) return 'A reminder';
      const again = r.every === undefined ? '' : `, then every ${hoursText(r.every)}`;
      return `Reminder ${hoursText(r.after)} into ${stepName(flow, r.at)}${again}`;
    }
    default: {
      const unhandled: never = on;
      return unhandled;
    }
  }
}

// the slots in a subject are written with the field's label, as a person knows the field, not with its id
const subjectText = (flow: Flow, subject: string): string =>
  subject.replace(SLOT, (slot, name: string) =>
    flow.fields.some(f => f.id === name) ? `{${fieldLabel(flow, name)}}` : slot,
  );

// The moves of each step that has more than one, or a choice or a condition on one: the first that applies is taken, so
// the order they are listed in is the order they are tried in. An optional move says so, and gives its wire's words after
// where it leads when they say more.
function paths(flow: Flow): string[] {
  return flow.steps.flatMap(s => {
    const moves = flow.moves.filter(m => m.from === s.id);
    if (moves.length < 2 && moves.every(m => m.choice === undefined && m.if === undefined)) return [];
    return moves.map((m, i) => {
      const to = andList(m.to.map(t => targetName(flow, t)));
      if (m.optional) {
        const said = choiceWords(flow, m);
        return `After ${s.name}: optionally → ${to}${said === undefined ? '' : ` (${said})`}`;
      }
      const given = [m.choice ?? '', m.if ? condText(m.if, flow) : ''].filter(x => x !== '');
      const how = given.length > 0 ? given.join(' and ') : i === 0 ? 'always' : 'otherwise';
      return `After ${s.name}: ${how} → ${to}`;
    });
  });
}

function summary(flow: Flow): string {
  const orgs = flow.orgs.length > 0 ? ` in ${count(flow.orgs.length, 'organisation')}` : '';
  const [people, steps, cases] = [
    count(flow.people.length, 'person', 'people'),
    count(flow.steps.length, 'step'),
    count(flow.cases.length, 'case'),
  ];
  return `It has ${people}${orgs}, ${steps} and ${cases}.`;
}

// what was said of how long the whole process takes, one line each and none where nobody said
const times = (flow: Flow): string[] => [
  ...(flow.target ? [`Target: within ${targetText(flow.target)}.`] : []),
  ...(flow.actual ? [`Today it takes ${actualText(flow.actual)}.`] : []),
];

// what was said of how many cases come in, how often each choice is made and what each person can take on, one line each
const numbers = (flow: Flow): string[] => {
  const lines = numberLines(flow);
  return lines.length > 0 ? [section('Numbers', bullets(lines))] : [];
};

// `runs[i]` is the run of `flow.cases[i]`; a case with no run is left out of the rules and the cases.
export function specOf(flow: Flow, runs: Outcome[]): string {
  const ran = flow.cases.flatMap((k, i) => {
    const o = runs[i];
    return o ? [{ name: k.name, o }] : [];
  });
  const people = table(
    ['Name', 'Role', 'Organisation', 'Authority'],
    flow.people.map(p => [p.name, p.role, p.org === undefined ? '' : orgName(flow, p.org), p.authority.join('; ')]),
  );
  const steps = table(
    ['Step', 'Who', 'Time', 'Days', 'Needs', 'Sets'],
    flow.steps.map(s => [
      s.join ? `${s.name} (waits for every branch)` : s.name,
      personName(flow, s.by),
      hoursText(s.takes),
      daysText(s.days),
      s.needs ?? '',
      Object.entries(s.sets)
        .map(([f, v]) => `${fieldLabel(flow, f)} is ${valueText(flow, f, v)}`)
        .join('; '),
    ]),
  );
  const ways = paths(flow);
  const messages = table(
    ['To', 'Via', 'When', 'Subject'],
    flow.messages.map(m => [personName(flow, m.to), m.via, when(flow, m), subjectText(flow, m.subject)]),
  );
  const rules = flow.rules.map(r => {
    const by = ran.filter(x => x.o.broken.includes(r.id)).map(x => x.name);
    const verdict =
      by.length > 0 ? `Broken by: ${by.join('; ')}` : ran.length > 0 ? 'Held in every case' : 'No case has tried it';
    return `- ${md(r.text)}\n  ${md(verdict)}`;
  });
  const cases = table(
    ['Case', 'Path', 'Outcome', 'Time', 'Rules broken'],
    ran.map(({ name, o }) => [
      name,
      o.path.map(id => stepName(flow, id)).join(' → '),
      o.loop !== undefined
        ? `Stopped: ${stepName(flow, o.loop)} was reached too often`
        : o.end !== undefined
          ? endName(flow, o.end)
          : 'No end reached',
      hoursText(o.hours),
      o.broken.map(id => flow.rules.find(r => r.id === id)?.text ?? id).join('; ') || 'None',
    ]),
  );

  return `${[
    `# ${md(flow.name)}`,
    summary(flow),
    ...times(flow),
    section('People', people),
    section('Steps', steps),
    section('Paths', ways.length > 0 ? bullets(ways) : 'Every step leads straight on.'),
    ...numbers(flow),
    section('Messages', messages),
    section('Rules', rules.length > 0 ? rules.join('\n') : NONE),
    section('Cases', cases),
  ].join('\n\n')}\n`;
}
