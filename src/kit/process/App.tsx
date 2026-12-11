import { type KeyboardEvent, useMemo, useState } from 'react';
import { setControl, useControls } from './controls.ts';
import type { Case, Flow } from './engine/flow.ts';
import { parseFlow } from './engine/parse.ts';
import { type Outcome, runCase } from './engine/run.ts';
import { withTweaks } from './engine/tweaks.ts';
import raw from './flow.json';
import { Cases } from './views/Cases.tsx';
import { Roles } from './views/Roles.tsx';
import { Spec } from './views/Spec.tsx';
import { Walk } from './views/Walk.tsx';

// The flow read once. What the views draw is this flow as the prototype's controls set it, with each of its cases run once.
const parsed = parseFlow(raw);

type Tab = 'walk' | 'cases' | 'roles' | 'spec';
const TABS: { id: Tab; label: string }[] = [
  { id: 'walk', label: 'Walk' },
  { id: 'cases', label: 'Cases' },
  { id: 'roles', label: 'Roles' },
  { id: 'spec', label: 'Spec' },
];

const ARROWS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

export function App() {
  return parsed.kind === 'bad' ? <Problems errors={parsed.errors} /> : <Process flow={parsed.flow} />;
}

function Process({ flow: written }: { flow: Flow }) {
  const [tab, setTab] = useState<Tab>('cases');
  const controls = useControls();
  const { flow, ignored } = useMemo(() => withTweaks(written, controls), [written, controls]);
  const runs = useMemo(() => flow.cases.map(k => runCase(flow, k)), [flow]);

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
        type="button"
        role="tab"
        id={`tab-${t.id}`}
        aria-selected={on}
        aria-controls={`panel-${t.id}`}
        tabIndex={on ? 0 : -1}
        onClick={() => setTab(t.id)}
        className={`cursor-pointer rounded-lg border-0 px-3 py-1.5 text-[13px] ${look}`}
      >
        {t.label}
      </button>
    );
  });
  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-300 px-5 py-3">
        <h1 className="m-0 text-[15px] font-bold">{flow.name}</h1>
        <div role="tablist" aria-label="Views" onKeyDown={move} className="flex gap-1">
          {tabs}
        </div>
      </header>
      <div
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className="grid content-start gap-3.5 px-5 pb-5 pt-4"
      >
        <View tab={tab} flow={flow} runs={runs} />
      </div>
      {ignored.length > 0 && <Ignored list={ignored} />}
    </div>
  );
}

function View({ tab, flow, runs }: { tab: Tab; flow: Flow; runs: Outcome[] }) {
  switch (tab) {
    case 'walk':
      return <Walk flow={flow} runs={runs} />;
    case 'cases':
      return <Cases flow={flow} runs={runs} onCases={(cases: Case[]) => setControl('cases', cases)} />;
    case 'roles':
      return <Roles flow={flow} runs={runs} />;
    case 'spec':
      return <Spec flow={flow} runs={runs} />;
    default: {
      const unhandled: never = tab;
      return unhandled;
    }
  }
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

// flow.json is not a flow yet: what is wrong with it, and no views
function Problems({ errors }: { errors: string[] }) {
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
