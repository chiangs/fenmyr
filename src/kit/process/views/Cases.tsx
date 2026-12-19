import { Fragment, useState } from 'react';
import type { Case, Field, Flow } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import { CaseEditor } from './CaseEditor.tsx';
import { newCase } from './caseEdits.ts';
import { caseRows, type Part, type Row, readFields, summaryParts } from './caseWords.ts';
import { type Place, placeLike } from './compareWords.ts';
import { button, heading, muted, rowHead, table, tableBox, td, th } from './look.ts';
import { OwnCases } from './OwnCases.tsx';
import { Scorecard } from './TryScore.tsx';
import { caseStandings, type Standing, standingPhrase, standingText, targetLabel } from './targetWords.ts';
import type { Trying } from './tryRun.ts';
import { caseNotes, type Note } from './tryWords.ts';

const TONE: Record<Part['kind'], string> = {
  count: heading,
  broke: 'font-semibold text-red-700',
  waited: 'text-orange-800',
};

const isNumeric = (f: Field): boolean => f.type === 'money' || f.type === 'number';
const alignOf = (right: boolean): string => (right ? ' text-right' : '');
// a line of a path breaks after an arrow, never before one, so each line begins with a step
const inline = (path: string): string => path.replaceAll(' → ', '\u00a0→ ');

// a case's row, and where it stands against the earlier version being compared with
type Shown = Row & { mark: Place['mark'] };

// With an earlier version to compare with the rows keep its order, so only what changed moves: the cases it had, then the
// ones only this one has, and a case this one has dropped stays where it was, from the earlier run.
function listed(flow: Flow, rows: Row[], was: Trying['trial']['before'] | undefined, fields: Field[]): Shown[] {
  if (!was) return rows.map(r => ({ ...r, mark: 'kept' }));
  const gone = caseRows(was.flow, was.runs, fields);
  return placeLike(
    was.flow.cases.map(k => k.id),
    flow.cases.map(k => k.id),
  ).flatMap(p => {
    const row = (p.mark === 'gone' ? gone : rows).find(r => r.id === p.id);
    return row ? [{ ...row, mark: p.mark }] : [];
  });
}

// Every case of the flow, run once: where it went, how it ended, and whether it kept the board's rules. Choosing one shows
// what it did that broke a rule, with each move it took and the condition that let it through, and lets the person change
// it, or remove it; a new one is added from here too. `onCases` takes the flow's cases as the person now has them. While the
// person is trying changes (`trying`) the flow and runs are with them, and each case says what they did to it. Under them
// are the person's own cases, run on the flow as built (`built`).
export function Cases(props: {
  flow: Flow;
  built: Flow;
  runs: Outcome[];
  onCases: (cases: Case[]) => void;
  trying?: Trying;
}) {
  const { flow, built, runs, onCases, trying } = props;
  const [picked, setPicked] = useState<string | null>(null);
  // the case just added, whose name is ready to be typed over
  const [fresh, setFresh] = useState<string | null>(null);
  const fields = readFields(flow);
  const rows = caseRows(flow, runs, fields);
  const notes = trying && caseNotes(trying.trial);
  const standings = caseStandings(
    flow.target?.hours,
    flow.cases.flatMap((k, i) => (runs[i] ? [{ id: k.id, run: runs[i] }] : [])),
    trying?.trial,
  );
  const shown = listed(flow, rows, trying?.trial.compared ? trying.trial.before : undefined, fields);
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
  const yours = <OwnCases flow={built} trying={trying !== undefined} />;
  if (rows.length === 0)
    return (
      <>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className={`m-0 mr-auto ${muted}`}>This process has no cases yet.</p>
          {kept}
          {adder}
        </div>
        {yours}
      </>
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
  const lines = shown.map(row => (
    <Line
      key={row.id}
      row={row}
      note={notes?.get(row.id)}
      standing={standings.get(row.id)}
      column={flow.target !== undefined}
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
      {trying && <Scorecard trying={trying} />}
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
                {trying ? 'Path with changes' : 'Path'}
              </th>
              <th scope="col" className={th}>
                Outcome
              </th>
              <th scope="col" className={`${th}${alignOf(true)} w-[1%] whitespace-nowrap`}>
                Took
              </th>
              {flow.target && (
                <th scope="col" className={`${th} whitespace-nowrap`}>
                  {targetLabel(flow.target)}
                </th>
              )}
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
      {yours}
    </>
  );
}

function Line(props: {
  row: Shown;
  note: Note | undefined;
  // where the case stands against the target, when it has one, and whether there is a column for it
  standing: { now: Standing; was?: Standing } | undefined;
  column: boolean;
  right: boolean[];
  on: boolean;
  pick: () => void;
}) {
  const { row, note, standing, column, right, on, pick } = props;
  const gone = row.mark === 'gone';
  const broke = row.broke.length > 0 && !gone;
  // a row that changed or is new is blue, one that breaks a rule red, and the one chosen a shade darker; a case the earlier
  // version had and this one has dropped is struck through and quiet
  const [rest, picked] =
    note?.changed || row.mark === 'new'
      ? ['bg-blue-50', 'bg-blue-100']
      : broke
        ? ['bg-red-50', 'bg-red-100']
        : [gone ? 'text-slate-500' : '', 'bg-slate-100'];
  const tone = on ? picked : rest;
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
        {gone ? (
          <s className="font-semibold">
            {row.name}
            <span className="sr-only"> (not in this version)</span>
          </s>
        ) : (
          <button
            type="button"
            aria-pressed={on}
            onClick={pick}
            className={`cursor-pointer text-left font-semibold hover:underline ${name} ${on ? 'underline' : ''}`}
          >
            {row.name}
          </button>
        )}
        {row.mark === 'new' && (
          <>
            {' '}
            <span className="rounded bg-blue-100 px-1 text-[11px] text-blue-900">new</span>
          </>
        )}
      </th>
      {values}
      <td className={td}>{row.choices.length > 0 ? chose : <span className={muted}>None</span>}</td>
      <td className={td}>
        {inline(row.path)}
        {note?.path && <span className={muted}> {inline(note.path)}</span>}
      </td>
      <td className={td}>
        {row.outcome}
        {note?.outcome && <span className={muted}> (was {note.outcome})</span>}
      </td>
      <td className={`${td} whitespace-nowrap text-right`}>
        {note?.took ? (
          <>
            <s className={`block ${muted}`}>{note.took}</s>
            <b className="block text-blue-900">{row.took}</b>
          </>
        ) : (
          row.took
        )}
      </td>
      {column && <td className={td}>{standing && <Against stand={standing} />}</td>}
      <td className={td}>{note ? <Said note={note} /> : <Check row={row} />}</td>
    </tr>
  );
}

// what the rules say of a case now, against what they said before, and a wait past a reminder when there was one
function Said({ note }: { note: Note }) {
  const tone = note.check.tone === 'good' ? 'text-green-700' : 'font-semibold text-red-700';
  const lines = note.check.lines.map(l => (
    <span key={l} className={`block ${tone}`}>
      {l}
    </span>
  ));
  return (
    <>
      {lines}
      {note.waited !== undefined && <span className="block text-orange-800">{note.waited}</span>}
    </>
  );
}

// where a case stands against the target in words, and where it stood before the changes tried when that is not the same
function Against({ stand }: { stand: { now: Standing; was?: Standing } }) {
  const tone = stand.now.kind === 'met' ? 'text-green-700' : 'font-semibold text-red-700';
  const was = stand.was && standingPhrase(stand.was) !== standingPhrase(stand.now) ? stand.was : undefined;
  return (
    <>
      <span className={`block ${tone}`}>{standingText(stand.now)}</span>
      {was && <span className={`block ${muted}`}>was {standingPhrase(was)}</span>}
    </>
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
