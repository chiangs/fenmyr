import { useId, useMemo, useState } from 'react';
import type { Flow } from '../engine/flow.ts';
import { type Checked, checkOwn, newOwnCase, type OwnCase } from '../engine/ownCases.ts';
import { endName } from '../engine/words.ts';
import { setOwnCases, tellMyra, useOwnCases } from '../ownCasesStore.ts';
import { CaseEditor } from './CaseEditor.tsx';
import { button, caption, heading, input, muted } from './look.ts';
import { lostLine, myraNote, pathText, verdictLine } from './ownWords.ts';

// The person's own cases, under the builder's in Cases: each with the end they expect, run on the flow as built and as the
// controls set it (`flow`), never with the changes being tried, since it checks how the board was read. Each says whether it
// went as they expect, the path it took and what it names that this version doesn't have. One that didn't can go to Myra's
// chat. Adding, changing and removing one keeps the list in the prototype's checks/cases.json, which no build writes.
export function OwnCases({ flow, trying }: { flow: Flow; trying: boolean }) {
  const own = useOwnCases();
  const checked = useMemo(() => checkOwn(flow, own), [flow, own]);
  const [picked, setPicked] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  const kase = own.find(k => k.id === picked);

  const add = () => {
    const added = newOwnCase(own);
    setOwnCases([...own, added]);
    setPicked(added.id);
    setFresh(added.id);
  };
  const change = (next: OwnCase) => setOwnCases(own.map(k => (k.id === next.id ? next : k)));
  const items = checked.map(c => (
    <Item
      key={c.own.id}
      flow={flow}
      c={c}
      on={c.own.id === picked}
      pick={() => {
        setPicked(c.own.id === picked ? null : c.own.id);
        setFresh(null);
      }}
      sent={sent.has(c.own.id)}
      send={note => {
        tellMyra(note);
        setSent(new Set([...sent, c.own.id]));
      }}
    />
  ));
  const editor = kase && (
    <CaseEditor
      key={kase.id}
      flow={flow}
      kase={kase}
      fresh={kase.id === fresh}
      change={next => change({ ...kase, ...next })}
      remove={() => {
        setOwnCases(own.filter(k => k.id !== kase.id));
        setPicked(null);
      }}
      close={() => setPicked(null)}
    >
      <Expected flow={flow} kase={kase} change={change} />
    </CaseEditor>
  );
  return (
    <section aria-labelledby="own-cases" className="grid gap-2.5 pt-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="own-cases" tabIndex={-1} className={`m-0 mr-auto ${heading} outline-none`}>
          Your own cases
        </h2>
        <button type="button" onClick={add} className={button}>
          Add your own case
        </button>
      </div>
      <p className={`m-0 text-[13px] ${muted}`}>
        A case you write with the end you expect checks how the board was read. Myra never writes or changes these.
        {trying && ' They run on the process as built, without the changes you’re trying.'}
      </p>
      {items.length > 0 && <ul className="m-0 grid list-none gap-2 p-0">{items}</ul>}
      {editor}
    </section>
  );
}

function Item(props: {
  flow: Flow;
  c: Checked;
  on: boolean;
  pick: () => void;
  sent: boolean;
  send: (note: string) => void;
}) {
  const { flow, c, on, pick, sent, send } = props;
  const verdict = verdictLine(flow, c);
  const lost = lostLine(flow, c.lost);
  const note = myraNote(flow, c);
  const unsaid = c.verdict.kind === 'unsaid';
  const tone = unsaid ? muted : verdict.ok ? 'text-green-700' : 'font-semibold text-red-700';
  const path = pathText(flow, c.run);
  return (
    <li
      className={`grid gap-1 rounded-[10px] border p-3 text-[13px] leading-5 ${verdict.ok ? 'border-slate-300' : 'border-red-200 bg-red-50'}`}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <button
          type="button"
          aria-pressed={on}
          onClick={pick}
          className={`cursor-pointer border-0 bg-transparent p-0 text-left text-[13px] font-semibold hover:underline ${on ? 'underline' : ''}`}
        >
          {c.own.name}
        </button>
        <span className={tone}>{verdict.text}</span>
      </div>
      {path !== '' && <span className={muted}>Path: {path}</span>}
      {lost && <span className="text-orange-800">{lost}</span>}
      {note !== undefined && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
          <button type="button" onClick={() => send(note)} className={button}>
            Send to Myra
          </button>
          {sent && <span className={`text-xs ${muted}`}>In Myra’s chat, for you to send.</span>}
        </div>
      )}
    </li>
  );
}

// the end the person expects the case to reach, and whether it should keep every rule
function Expected({ flow, kase, change }: { flow: Flow; kase: OwnCase; change: (next: OwnCase) => void }) {
  const end = useId();
  const rules = useId();
  const gone = kase.expect && !flow.ends.some(e => e.id === kase.expect?.end) ? kase.expect : undefined;
  const options = flow.ends.map(e => (
    <option key={e.id} value={e.id}>
      {e.name}
    </option>
  ));
  const choose = (id: string) => {
    const { expect: _, ...rest } = kase;
    change(id === '' ? rest : { ...rest, expect: { end: id, name: endName(flow, id) } });
  };
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      <div className="grid gap-1">
        <label htmlFor={end} className={caption}>
          The end you expect
        </label>
        <select id={end} value={kase.expect?.end ?? ''} onChange={e => choose(e.target.value)} className={input}>
          {!kase.expect && <option value="">Choose an end</option>}
          {gone && <option value={gone.end}>{gone.name} (not in this version)</option>}
          {options}
        </select>
      </div>
      {flow.rules.length > 0 && (
        <label htmlFor={rules} className="flex items-center gap-1.5 py-1.5 text-[13px]">
          <input
            id={rules}
            type="checkbox"
            checked={kase.keepsRules}
            onChange={e => change({ ...kase, keepsRules: e.target.checked })}
          />
          Keeps every rule
        </label>
      )}
    </div>
  );
}
