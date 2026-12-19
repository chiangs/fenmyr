import { type KeyboardEvent, useMemo, useRef, useState } from 'react';
import { useBaseline } from './baseline.ts';
import { useCardNames } from './cardNames.ts';
import { setControl, useControls } from './controls.ts';
import type { Case, Flow } from './engine/flow.ts';
import { parseFlow } from './engine/parse.ts';
import type { Outcome } from './engine/run.ts';
import { specOf } from './engine/spec.ts';
import type { Try } from './engine/tries.ts';
import { withTweaks } from './engine/tweaks.ts';
import raw from './flow.json';
import { useSpecReply } from './specReply.ts';
import { Cases } from './views/Cases.tsx';
import { changeLines } from './views/compareWords.ts';
import { button, muted } from './views/look.ts';
import { Roles } from './views/Roles.tsx';
import { SimAssumes } from './views/SimAssumes.tsx';
import { SimSide } from './views/SimSide.tsx';
import { Simulate } from './views/Simulate.tsx';
import { Spec } from './views/Spec.tsx';
import type { Edits } from './views/simEdits.ts';
import { Time } from './views/Time.tsx';
import { TryPanel } from './views/TryPanel.tsx';
import { comparedWith, runAll, type Tried, type Trying, tryOut } from './views/tryRun.ts';
import { Walk } from './views/Walk.tsx';

// The flow read once. What the views draw is this flow as the prototype's controls set it and the changes the person is
// trying make it, with each of its cases run once. What is tried is kept here and never saved: a reload drops it.
const parsed = parseFlow(raw);

type Tab = 'walk' | 'cases' | 'time' | 'simulate' | 'roles' | 'spec';
const TABS: { id: Tab; label: string }[] = [
  { id: 'walk', label: 'Walk through' },
  { id: 'cases', label: 'Cases' },
  { id: 'time', label: 'Time' },
  { id: 'simulate', label: 'Simulate' },
  { id: 'roles', label: 'Roles' },
  { id: 'spec', label: 'Spec' },
];

const ARROWS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

export function App() {
  switch (parsed.kind) {
    case 'ok':
      return <Process flow={parsed.flow} />;
    case 'empty':
      return <Blank />;
    case 'bad':
      return <Problems errors={parsed.errors} />;
    default: {
      const unhandled: never = parsed;
      return unhandled;
    }
  }
}

function Process({ flow: written }: { flow: Flow }) {
  const [tab, setTab] = useState<Tab>('cases');
  const controls = useControls();
  const { flow: set, ignored } = useMemo(() => withTweaks(written, controls), [written, controls]);
  const before = useMemo(() => runAll(set), [set]);
  // what Simulate's panel changes a number with: the flow as written, as the controls set it, and the controls themselves
  const edits: Edits = { written, base: set, controls, ignored };
  const names = useCardNames();
  // Fenmyr's preview can ask for the spec, to put it on the board: the flow as the controls set it, without what is only
  // being tried, since the board doesn't say that yet
  useSpecReply(useMemo(() => specOf(before.flow, before.runs), [before]));
  const [tried, setTried] = useState<Tried[]>([]);
  const keys = useRef(0);
  // The version Fenmyr's bar has chosen to compare with, run on its own cases, and what differs in its flow from this one's
  // with the controls set and with nothing tried: what is tried is listed on its own.
  const baseline = useBaseline();
  const was = useMemo(
    () =>
      baseline?.kind === 'ok'
        ? { label: baseline.label, run: runAll(baseline.flow), lines: changeLines(baseline.flow, before.flow) }
        : null,
    [baseline, before],
  );
  const tried0 = useMemo(() => tryOut(before, tried), [before, tried]);
  const trial = useMemo(() => (was ? comparedWith(tried0, was.label, was.run, was.lines) : tried0), [tried0, was]);
  const { flow, runs } = trial.after;
  const trying: Trying = {
    trial,
    built: before,
    ...(baseline?.kind === 'bad' ? { problem: { label: baseline.label, why: baseline.problem } } : {}),
    add: (t: Try) => {
      const key = keys.current++;
      setTried(list => [...list, { key, try: t, withRule: false }]);
    },
    undo: key => setTried(list => list.filter(t => t.key !== key)),
    withRule: key => setTried(list => list.map(t => (t.key === key ? { ...t, withRule: true } : t))),
  };
  const side = tab === 'cases' || tab === 'time' || tab === 'roles' || tab === 'simulate';
  const applied = trial.entries.filter(e => e.why === undefined).length;
  // the views say what the changes tried and the earlier version being compared with do to the cases
  const shown = applied > 0 || trial.compared !== undefined;

  // With nothing tried or compared the panel is a button, so Cases, Time and Roles have the whole width. It stays open while a change
  // is listed and while an earlier version is compared with.
  const [asked, setAsked] = useState(false);
  const open = asked || trial.entries.length > 0 || baseline !== null;
  // the button and the panel's Close each take away the control the keyboard was on, so it goes to the one that comes
  const moved = useRef<'in' | 'out' | null>(null);
  const arrive = (el: HTMLElement | null, to: 'in' | 'out') => {
    if (!el || moved.current !== to) return;
    moved.current = null;
    el.focus();
  };
  const ask = (to: boolean) => {
    moved.current = to ? 'in' : 'out';
    setAsked(to);
  };

  // beside the tab's views, or in the column Simulate keeps for it and What this assumes
  const panel = side && open && (
    <TryPanel ref={el => arrive(el, 'in')} trying={trying} close={() => ask(false)} onSimulate={tab === 'simulate'} />
  );

  // Simulate's way to the person's own cases opens Cases with the keyboard on their heading, which brings it into view: Cases'
  // tab is drawn after the heading is, so its ref is where it is known to be there
  const toCasesTab = useRef(false);
  const toCases = () => {
    toCasesTab.current = true;
    setTab('cases');
  };

  // the arrow keys move between the tabs, and only the open one is in the tab order
  const move = (e: KeyboardEvent<HTMLElement>) => {
    const step = ARROWS[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const at = TABS.findIndex(t => t.id === tab);
    const next = TABS[(at + step + TABS.length) % TABS.length];
    if (!next) return;
    setTab(next.id);
    e.currentTarget.querySelector<HTMLElement>(`#tab-${next.id}`)?.focus();
  };
  const tabs = TABS.map(t => {
    const on = t.id === tab;
    const look = on ? 'bg-slate-900 font-semibold text-white' : 'text-slate-700 hover:bg-slate-100';
    return (
      <button
        key={t.id}
        ref={el => {
          if (!el || t.id !== 'cases' || !toCasesTab.current) return;
          toCasesTab.current = false;
          document.getElementById('own-cases')?.focus();
        }}
        type="button"
        role="tab"
        id={`tab-${t.id}`}
        aria-selected={on}
        aria-controls={`panel-${t.id}`}
        tabIndex={on ? 0 : -1}
        onClick={() => setTab(t.id)}
        className={`cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-[13px] sm:px-3 ${look}`}
      >
        {t.label}
      </button>
    );
  });
  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-300 px-5 py-3">
        <h1 className="m-0 text-[15px] font-bold">{flow.name}</h1>
        <div role="tablist" aria-label="Views" onKeyDown={move} className="flex flex-wrap gap-1">
          {tabs}
        </div>
        {side && !open && (
          <button ref={el => arrive(el, 'out')} type="button" onClick={() => ask(true)} className={`${button} ml-auto`}>
            Try a change
          </button>
        )}
      </header>
      <div className="flex flex-1 flex-wrap">
        <div
          role="tabpanel"
          id={`panel-${tab}`}
          aria-labelledby={`tab-${tab}`}
          className="grid min-w-0 flex-1 basis-[560px] content-start gap-3.5 px-5 pb-5 pt-4"
        >
          {!side && applied > 0 && <Applied n={applied} />}
          <View
            tab={tab}
            flow={flow}
            runs={runs}
            trying={shown ? trying : undefined}
            onTry={trying.add}
            edits={edits}
            toCases={toCases}
          />
        </div>
        {tab === 'simulate' ? (
          <SimSide>
            {panel}
            <SimAssumes flow={flow} edits={edits} names={names} />
          </SimSide>
        ) : (
          panel
        )}
      </div>
      {ignored.length > 0 && <Ignored list={ignored} />}
    </div>
  );
}

function View(props: {
  tab: Tab;
  flow: Flow;
  runs: Outcome[];
  trying: Trying | undefined;
  onTry: (t: Try) => void;
  edits: Edits;
  toCases: () => void;
}) {
  const { tab, flow, runs, trying, onTry, edits, toCases } = props;
  switch (tab) {
    case 'walk': {
      const compared = trying?.trial.compared;
      const was = trying?.trial.before;
      return <Walk flow={flow} runs={runs} against={compared && was ? { label: compared.label, ...was } : undefined} />;
    }
    case 'cases':
      return (
        <Cases
          flow={flow}
          built={edits.base}
          runs={runs}
          onCases={(cases: Case[]) => setControl('cases', cases)}
          trying={trying}
        />
      );
    case 'time':
      return <Time flow={flow} runs={runs} trying={trying} onTry={onTry} />;
    case 'simulate':
      return <Simulate flow={flow} edits={edits} trying={trying} onTry={onTry} toCases={toCases} />;
    case 'roles':
      return <Roles flow={flow} runs={runs} trying={trying} />;
    case 'spec':
      return <Spec flow={flow} runs={runs} />;
    default: {
      const unhandled: never = tab;
      return unhandled;
    }
  }
}

// Walk through and Spec draw the process with the changes being tried, which Cases, Time, Roles and Simulate list and undo, so
// they say so
function Applied({ n }: { n: number }) {
  return (
    <p className="m-0 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">
      Showing the process with {n === 1 ? 'the change' : `the ${n} changes`} you’re trying. Cases, Time, Roles and
      Simulate list {n === 1 ? 'it' : 'them'}.
    </p>
  );
}

// The controls that changed nothing in the flow, and why: the builder's to fix, so said quietly under the views
function Ignored({ list }: { list: string[] }) {
  const items = list.map(i => <li key={i}>{i}</li>);
  return (
    <aside
      aria-label="Controls that changed nothing"
      className="border-t border-slate-200 px-5 py-3 text-xs text-slate-600"
    >
      <p className="m-0">
        {list.length} {list.length === 1 ? 'control changes' : 'controls change'} nothing in this flow:
      </p>
      <ul className="m-0 mt-1 grid list-disc gap-0.5 pl-5">{items}</ul>
    </aside>
  );
}

// A new process prototype's flow.json is a name and nothing else: there is no process to run until a build writes it from the
// cards, so the preview says what to do in place of the views. The spec is none, and the board is told it is for that.
function Blank() {
  useSpecReply('', true);
  return (
    <main className="mx-auto grid min-h-screen max-w-md content-center justify-items-center gap-2 p-6 text-center">
      <h1 className="m-0 text-[17px] font-bold">Nothing to run yet</h1>
      <p className={`m-0 text-sm leading-5 ${muted}`}>
        Put the process on the board as notes, sections and wires, then ask Myra to build it.
      </p>
    </main>
  );
}

// flow.json is not a flow yet: what is wrong with it, and no views
function Problems({ errors }: { errors: string[] }) {
  // there is no spec to put on the board, and the preview is told so rather than left waiting
  useSpecReply('');
  const items = errors.map(e => (
    <li key={e} className="text-sm text-red-700">
      {e}
    </li>
  ));
  return (
    <main className="mx-auto grid max-w-xl content-start gap-4 p-6">
      <h1 className="text-2xl font-semibold">flow.json has problems</h1>
      <ul className="grid gap-2">{items}</ul>
    </main>
  );
}
