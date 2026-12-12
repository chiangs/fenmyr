import { type ReactNode, useState } from 'react';
import type { Flow } from '../engine/flow.ts';
import { knowsAt, nextAt, type Outcome, type State } from '../engine/run.ts';
import { heading, muted } from './look.ts';
import { WalkPerson } from './WalkPerson.tsx';
import { brokenRules } from './walkBroke.ts';
import { type Choice, choicesOf, layoutOf, type Op, replay } from './walkSides.ts';
import { clockText, endText, nowText, waitingLine } from './walkWords.ts';

const WEEK = 7 * 24;

type Which = 'A' | 'B';
const WHICH: Which[] = ['A', 'B'];

// the earlier version being compared with: its name, its flow and its cases run
type Against = { label: string; flow: Flow; runs: Outcome[] };

// A case being walked: what the person did, which every version of the process can do again, and the flow it was begun on
type Trail = { flow: Flow; against: Against | undefined; kase: string; ops: Op[] };

// one version of the process with the case in it, partway through
type Side = { flow: Flow; now: State };

const button =
  'cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-[7px] text-[13px] text-slate-900 hover:bg-slate-50 disabled:cursor-default disabled:text-slate-400 disabled:hover:bg-white';
const quiet = 'rounded-xl border border-dashed border-slate-300 p-3.5 text-xs text-slate-500';

// One case of the process walked through hour by hour: the clock, who the case is waiting on, and for each person what they
// know, were told and did, with the rules it breaks as they break. With an earlier version to compare with (`against`) the
// same walk can be seen in it (A) and in this one (B), with every person where they were, so what changed is all that moves.
export function Walk({ flow, runs, against }: { flow: Flow; runs: Outcome[]; against?: Against | undefined }) {
  const choices = choicesOf(flow, against?.flow);
  const [first] = choices;
  if (!first) return <p className={muted}>This process has no cases yet.</p>;
  return <Walker flow={flow} runs={runs} against={against} choices={choices} first={first.id} />;
}

type Parts = { status: ReactNode; alerts: ReactNode; cells: Map<string, ReactNode> };

type Walking = {
  ids: string[];
  tint: (id: string) => number;
  nameOf: (id: string) => string;
  choose: (step: string, choice: string) => void;
  carryOn: (step: string) => void;
};

// The parts of the walk that depend on the version: the clock, the rules broken and how the case ended, and a card for each
// person. A version without the case, or a person, has a quiet word where it would be, which keeps the others where they are.
function partsOf(side: Side | null, w: Walking, missing: string): Parts {
  if (!side)
    return {
      status: <p className={`m-0 text-[13px] ${muted}`}>{missing}</p>,
      alerts: null,
      cells: new Map(
        w.ids.map(id => [
          id,
          <p key={id} className={`m-0 ${quiet}`}>
            {w.nameOf(id)}
          </p>,
        ]),
      ),
    };
  const { flow, now } = side;
  const nowLine = nowText(now);
  const end = endText(now);
  const knows = knowsAt(now);
  const banners = brokenRules(now).map(b => (
    <div
      key={b.id}
      role="alert"
      className="flex items-center gap-2 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2 text-[13px] leading-[19px]"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-4 w-4 flex-none fill-none stroke-red-700 stroke-[2.2] [stroke-linecap:round] [stroke-linejoin:round]"
      >
        <path d="M12 3l10 18H2z" />
        <path d="M12 10v5M12 18h.01" />
      </svg>
      <span>
        <b className="text-red-900">Broke a rule at {b.when}:</b> “{b.rule}” {b.cause}
      </span>
    </div>
  ));
  const cells = w.ids.map((id): [string, ReactNode] => {
    const person = flow.people.find(p => p.id === id);
    if (!person)
      return [
        id,
        <p key={id} className={`m-0 ${quiet}`}>
          {w.nameOf(id)} isn’t in this version.
        </p>,
      ];
    const know = knows[id] ?? { knows: [], doing: [] };
    return [
      id,
      <WalkPerson
        key={id}
        s={now}
        person={person}
        index={w.tint(id)}
        know={know}
        choose={w.choose}
        carryOn={w.carryOn}
      />,
    ];
  });
  return {
    status: (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <div role="status" className="grid gap-0.5">
          <span className="text-[22px] font-bold leading-7">{clockText(now.at)}</span>
          <span className="text-[12.5px] text-slate-600">{waitingLine(now)}</span>
        </div>
        {nowLine && (
          <span className="rounded-lg bg-sky-50 px-2.5 py-1 text-[12.5px] font-semibold text-sky-900">{nowLine}</span>
        )}
      </div>
    ),
    alerts: (
      <>
        {banners}
        {end && (
          <section
            aria-label="How the case ended"
            className="grid gap-0.5 rounded-[10px] border border-slate-300 bg-slate-50 px-3.5 py-2.5"
          >
            <span className={heading}>{end.outcome}</span>
            <span className={`text-[13px] ${muted}`}>{end.took}</span>
          </section>
        )}
      </>
    ),
    cells: new Map(cells),
  };
}

// What stands in one place in both versions: the one shown, and the other laid under it unseen, so the place is as large as
// the larger of the two and nothing below moves when the version shown does
function Both({ shown, hidden }: { shown: ReactNode; hidden: ReactNode | undefined }) {
  if (hidden === undefined) return <>{shown}</>;
  return (
    <div className="grid">
      <div className="col-start-1 row-start-1 grid min-w-0">{shown}</div>
      <div aria-hidden="true" className="invisible col-start-1 row-start-1 grid min-w-0">
        {hidden}
      </div>
    </div>
  );
}

function Walker(props: {
  flow: Flow;
  runs: Outcome[];
  against: Against | undefined;
  choices: Choice[];
  first: string;
}) {
  const { flow, runs, against, choices, first } = props;
  const [trail, setTrail] = useState<Trail>(() => ({ flow, against, kase: first, ops: [] }));
  const [which, setWhich] = useState<Which>('B');
  // the flow was changed under the walk, or another version is compared with: start the case again from the new one, if it
  // is still there
  if (trail.flow !== flow || trail.against?.flow !== against?.flow)
    setTrail({ flow, against, kase: choices.some(c => c.id === trail.kase) ? trail.kase : first, ops: [] });
  const open = against ? which : 'B';
  const sideOf = (f: Flow): Side | null => {
    const kase = f.cases.find(k => k.id === trail.kase);
    return kase ? { flow: f, now: replay(f, kase, trail.ops) } : null;
  };
  const sides: Record<Which, Side | null> = { A: against ? sideOf(against.flow) : null, B: sideOf(flow) };
  const shown = sides[open];
  const other = against ? sides[open === 'A' ? 'B' : 'A'] : null;
  const now = shown?.now;

  const go = (op: Op) => setTrail(t => ({ ...t, ops: [...t.ops, op] }));
  const back = () => setTrail(t => ({ ...t, ops: t.ops.slice(0, -1) }));
  const pick = (id: string) => setTrail(t => ({ ...t, kase: id, ops: [] }));
  const later = (hours: number) => () => now && go({ kind: 'to', at: now.at + hours });
  const next = () => now && go({ kind: 'to', at: nextAt(now) ?? now.at });

  const weeks = [...runs, ...(against?.runs ?? [])].some(o => o.hours > WEEK);
  const options = choices.map(c => {
    const note = c.mark === 'new' ? ' (new)' : c.mark === 'gone' ? ' (removed)' : '';
    return (
      <option key={c.id} value={c.id}>
        {c.name}
        {note}
      </option>
    );
  });
  const people = (f: Flow) => f.people.map(p => p.id);
  const ids = new Set([...people(flow), ...(against ? people(against.flow) : [])]);
  const w: Walking = {
    ids: [...ids],
    // a person has one colour in both versions: their place in this one, or in the earlier one when this has them no more
    tint: id => {
      const here = flow.people.findIndex(p => p.id === id);
      return here >= 0 ? here : Math.max(against?.flow.people.findIndex(p => p.id === id) ?? 0, 0);
    },
    nameOf: id => flow.people.find(p => p.id === id)?.name ?? against?.flow.people.find(p => p.id === id)?.name ?? id,
    choose: (step, choice) => go({ kind: 'act', step, choice }),
    carryOn: step => go({ kind: 'carry', step }),
  };
  const kaseName = choices.find(c => c.id === trail.kase)?.name ?? trail.kase;
  const missing = (version: Which) =>
    `${kaseName} isn’t in ${version === 'A' ? 'that version' : 'the process as it is now'}.`;
  const mine = partsOf(shown, w, missing(open));
  const theirs = against ? partsOf(other, w, missing(open === 'A' ? 'B' : 'A')) : undefined;
  const groups = layoutOf(against?.flow, flow).map(g => {
    const cards = g.ids.map(id => <Both key={id} shown={mine.cells.get(id)} hidden={theirs?.cells.get(id)} />);
    return (
      <section
        key={g.heading ?? ''}
        className="grid content-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5"
      >
        {g.heading !== undefined && <h2 className="m-0 text-[11px] font-bold text-slate-700">{g.heading}</h2>}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-2.5">{cards}</div>
      </section>
    );
  });
  const switcher = against && (
    <fieldset className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0 text-xs text-slate-600">
      <legend className="sr-only">Version</legend>
      {WHICH.map(v => (
        <button
          key={v}
          type="button"
          aria-pressed={open === v}
          onClick={() => setWhich(v)}
          className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[13px] ${open === v ? 'border-slate-900 bg-slate-900 font-semibold text-white' : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'}`}
        >
          {v}
        </button>
      ))}
      <span>A is “{against.label}”, B is the process as it is now.</span>
    </fieldset>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
        <label htmlFor="walk-case" className="text-xs text-slate-600">
          Case
        </label>
        <select
          id="walk-case"
          value={trail.kase}
          onChange={e => pick(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[13px]"
        >
          {options}
        </select>
        {switcher}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <Both shown={mine.status} hidden={theirs?.status} />
        <span className="flex-1" />
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={!now || now.done} onClick={later(1)} className={button}>
            +1 hour
          </button>
          <button type="button" disabled={!now || now.done} onClick={later(24)} className={button}>
            +1 day
          </button>
          {weeks && (
            <button type="button" disabled={!now || now.done} onClick={later(WEEK)} className={button}>
              +1 week
            </button>
          )}
          <button type="button" disabled={!now || now.done} onClick={next} className={button}>
            Next event
          </button>
          <button type="button" disabled={trail.ops.length === 0} onClick={back} className={button}>
            Back
          </button>
          <button type="button" onClick={() => pick(trail.kase)} className={button}>
            Start again
          </button>
        </div>
      </div>
      <Both shown={mine.alerts} hidden={theirs?.alerts} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,500px),1fr))] items-start gap-3">{groups}</div>
    </>
  );
}
