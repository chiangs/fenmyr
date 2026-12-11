import { Fragment, useState } from 'react';
import type { Case, Field, Flow } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import { CaseEditor } from './CaseEditor.tsx';
import { newCase } from './caseEdits.ts';
import { caseRows, type Part, type Row, readFields, summaryParts } from './caseWords.ts';
import { button, heading, muted, rowHead, table, tableBox, td, th } from './look.ts';

const TONE: Record<Part['kind'], string> = {
  count: heading,
  broke: 'font-semibold text-red-700',
  waited: 'text-orange-800',
};

const isNumeric = (f: Field): boolean => f.type === 'money' || f.type === 'number';
const alignOf = (right: boolean): string => (right ? ' text-right' : '');

// Every case of the flow, run once: where it went, how it ended, and whether it kept the board's rules. Choosing one shows
// what it did that broke a rule, with each move it took and the condition that let it through, and lets the person change
// it, or remove it; a new one is added from here too. `onCases` takes the flow's cases as the person now has them.
export function Cases({ flow, runs, onCases }: { flow: Flow; runs: Outcome[]; onCases: (cases: Case[]) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  // the case just added, whose name is ready to be typed over
  const [fresh, setFresh] = useState<string | null>(null);
  const fields = readFields(flow);
  const rows = caseRows(flow, runs);
  const chosen = rows.find(r => r.id === picked);
  const kase = flow.cases.find(k => k.id === picked);

  const add = () => {
    const added = newCase(flow);
    onCases([...flow.cases, added]);
    setPicked(added.id);
    setFresh(added.id);
  };
  const adder = (
    <button type="button" onClick={add} className={button}>
      Add a case
    </button>
  );
  const kept = (
    <span className="text-xs text-slate-600">Cases you add or change here are kept with Keep these values.</span>
  );
  if (rows.length === 0)
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className={`m-0 mr-auto ${muted}`}>This process has no cases yet.</p>
        {kept}
        {adder}
      </div>
    );

  const summary = summaryParts(rows).map((p, i) => (
    <Fragment key={p.kind}>
      {i > 0 && ' · '}
      <span className={TONE[p.kind]}>{p.text}</span>
    </Fragment>
  ));
  const columns = fields.map(f => (
    <th key={f.id} scope="col" className={th + alignOf(isNumeric(f))}>
      {f.label}
    </th>
  ));
  const lines = rows.map(row => (
    <Line
      key={row.id}
      row={row}
      right={fields.map(isNumeric)}
      on={row.id === picked}
      pick={() => {
        setPicked(row.id === picked ? null : row.id);
        setFresh(null);
      }}
    />
  ));
  const detail = chosen && chosen.broke.length > 0 ? <Detail row={chosen} /> : null;
  const editor = kase && (
    <CaseEditor
      key={kase.id}
      flow={flow}
      kase={kase}
      fresh={kase.id === fresh}
      change={next => onCases(flow.cases.map(k => (k.id === kase.id ? next : k)))}
      remove={() => {
        onCases(flow.cases.filter(k => k.id !== kase.id));
        setPicked(null);
      }}
      close={() => setPicked(null)}
    />
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="m-0 mr-auto text-[13px]">{summary}</p>
        {kept}
        {adder}
      </div>
      <div className={tableBox}>
        <table className={table}>
          <thead>
            <tr>
              <th scope="col" className={th}>
                Case
              </th>
              {columns}
              <th scope="col" className={th}>
                What people chose
              </th>
              <th scope="col" className={th}>
                Path
              </th>
              <th scope="col" className={th}>
                Outcome
              </th>
              <th scope="col" className={th + alignOf(true)}>
                Took
              </th>
              <th scope="col" className={th}>
                Check
              </th>
            </tr>
          </thead>
          <tbody>{lines}</tbody>
        </table>
      </div>
      {detail}
      {editor}
    </>
  );
}

function Line({ row, right, on, pick }: { row: Row; right: boolean[]; on: boolean; pick: () => void }) {
  const broke = row.broke.length > 0;
  const tone = broke ? (on ? 'bg-red-100' : 'bg-red-50') : on ? 'bg-slate-100' : '';
  const name = broke ? 'text-red-900' : '';
  const values = row.values.map((v, i) => (
    <td key={`${i}:${v}`} className={td + alignOf(right[i] === true)}>
      {v}
    </td>
  ));
  const chose = row.choices.map(c => (
    <span key={c} className="block">
      {c}
    </span>
  ));
  return (
    <tr className={tone}>
      <th scope="row" className={rowHead}>
        <button
          type="button"
          aria-pressed={on}
          onClick={pick}
          className={`cursor-pointer text-left font-semibold hover:underline ${name} ${on ? 'underline' : ''}`}
        >
          {row.name}
        </button>
      </th>
      {values}
      <td className={td}>{row.choices.length > 0 ? chose : <span className={muted}>None</span>}</td>
      <td className={td}>{row.path}</td>
      <td className={td}>{row.outcome}</td>
      <td className={`${td} whitespace-nowrap text-right`}>{row.took}</td>
      <td className={td}>
        <Check row={row} />
      </td>
    </tr>
  );
}

function Check({ row }: { row: Row }) {
  const holds = row.broke.length === 0 && row.waited === undefined;
  return (
    <>
      {row.broke.length > 0 && (
        <span className="block whitespace-nowrap font-semibold text-red-700">Breaks a rule</span>
      )}
      {row.waited !== undefined && <span className="block text-orange-800">{row.waited}</span>}
      {holds && <span className="text-green-700">Holds</span>}
    </>
  );
}

function Detail({ row }: { row: Row }) {
  const shown = row.values.filter(v => v !== '').join(', ');
  const who = shown === '' ? row.name : `${row.name}, ${shown}`;
  const rules = row.broke.map(b => (
    <div key={b.rule} className="grid gap-1">
      <b className="text-red-900">
        {who}: {b.went}
      </b>
      <span>The board says: “{b.rule}”</span>
    </div>
  ));
  const moves = row.moves.map((m, i) => (
    <li key={`${i}:${m.path}`}>
      <span className="font-medium">{m.path}</span>
      {m.how !== '' && <span className={muted}>, {m.how}</span>}
    </li>
  ));
  return (
    <section
      aria-label={`What went wrong in ${row.name}`}
      className="grid gap-2.5 rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] leading-[19px]"
    >
      {rules}
      <div className="grid gap-1">
        <span className={muted}>Each move it took</span>
        <ol className="m-0 grid list-decimal gap-0.5 pl-5">{moves}</ol>
      </div>
    </section>
  );
}
