import { useState } from 'react';
import type { Case, Flow } from '../engine/flow.ts';
import { act, advance, knowsAt, nextAt, type Outcome, type State, start } from '../engine/run.ts';
import { heading, muted } from './look.ts';
import { WalkPerson } from './WalkPerson.tsx';
import { brokenRules } from './walkBroke.ts';
import { clockText, endText, groupsOf, nowText, waitingLine } from './walkWords.ts';

const WEEK = 7 * 24;

// A case being walked: where it is now and every state before it, so Back can return to one
type Trail = { flow: Flow; kase: Case; now: State; before: State[] };
const begin = (flow: Flow, kase: Case): Trail => ({ flow, kase, now: start(flow, kase), before: [] });

const button =
  'cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-[7px] text-[13px] text-slate-900 hover:bg-slate-50 disabled:cursor-default disabled:text-slate-400 disabled:hover:bg-white';

// One case of the process walked through hour by hour: the clock, who the case is waiting on, and for each person what they
// know, were told and did, with the rules it breaks as they break.
export function Walk({ flow, runs }: { flow: Flow; runs: Outcome[] }) {
  const [first] = flow.cases;
  if (!first) return <p className={muted}>This process has no cases yet.</p>;
  return <Walker flow={flow} runs={runs} first={first} />;
}

function Walker({ flow, runs, first }: { flow: Flow; runs: Outcome[]; first: Case }) {
  const [trail, setTrail] = useState(() => begin(flow, first));
  // the flow was changed under the walk: start the case again from the new one, if it is still there
  if (trail.flow !== flow) setTrail(begin(flow, flow.cases.find(k => k.id === trail.kase.id) ?? first));
  const { now, kase } = trail;

  const go = (f: (s: State) => State) => setTrail(t => ({ ...t, before: [...t.before, t.now], now: f(t.now) }));
  const back = () =>
    setTrail(t => {
      const prev = t.before.at(-1);
      return prev ? { ...t, before: t.before.slice(0, -1), now: prev } : t;
    });
  const pick = (id: string) => setTrail(begin(flow, flow.cases.find(k => k.id === id) ?? first));
  const later = (hours: number) => () => go(s => advance(s, s.at + hours));
  const next = () => go(s => advance(s, nextAt(s) ?? s.at));

  const over = now.done;
  const knows = knowsAt(now);
  const nowLine = nowText(now);
  const end = endText(now);
  const weeks = runs.some(o => o.hours > WEEK);
  const options = flow.cases.map(k => (
    <option key={k.id} value={k.id}>
      {k.name}
    </option>
  ));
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
  const groups = groupsOf(flow).map(g => {
    const cards = g.people.map(p => (
      <WalkPerson
        key={p.id}
        s={now}
        person={p}
        index={flow.people.indexOf(p)}
        know={knows[p.id] ?? { knows: [], doing: [] }}
        choose={(step, choice) => go(s => act(s, step, choice))}
      />
    ));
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
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <label htmlFor="walk-case" className="text-xs text-slate-600">
          Case
        </label>
        <select
          id="walk-case"
          value={kase.id}
          onChange={e => pick(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[13px]"
        >
          {options}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <div role="status" className="grid gap-0.5">
          <span className="text-[22px] font-bold leading-7">{clockText(now.at)}</span>
          <span className="text-[12.5px] text-slate-600">{waitingLine(now)}</span>
        </div>
        {nowLine && (
          <span className="rounded-lg bg-sky-50 px-2.5 py-1 text-[12.5px] font-semibold text-sky-900">{nowLine}</span>
        )}
        <span className="flex-1" />
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={over} onClick={later(1)} className={button}>
            +1 hour
          </button>
          <button type="button" disabled={over} onClick={later(24)} className={button}>
            +1 day
          </button>
          {weeks && (
            <button type="button" disabled={over} onClick={later(WEEK)} className={button}>
              +1 week
            </button>
          )}
          <button type="button" disabled={over} onClick={next} className={button}>
            Next event
          </button>
          <button type="button" disabled={trail.before.length === 0} onClick={back} className={button}>
            Back
          </button>
          <button type="button" onClick={() => pick(kase.id)} className={button}>
            Start again
          </button>
        </div>
      </div>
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
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,500px),1fr))] items-start gap-3">{groups}</div>
    </>
  );
}
