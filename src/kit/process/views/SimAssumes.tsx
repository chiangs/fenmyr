import type { ReactNode, Ref } from 'react';
import type { CardNames } from '../engine/cardNames.ts';
import type { Flow } from '../engine/flow.ts';
import { applyTo, GiveLimit, link, NumberBox, PER, TimeBoxes, UnitSelect } from './AssumeBoxes.tsx';
import { GuessBoard, GuessList, Mark } from './Guesses.tsx';
import { muted } from './look.ts';
import { DayBoxes, RangeBoxes } from './SpanBoxes.tsx';
import { assumedOf, type Edit, type Row } from './simAssume.ts';
import {
  awayUpdate,
  type Edits,
  limitUpdate,
  peopleUpdate,
  putBackUpdate,
  shareUpdate,
  volumeUpdate,
} from './simEdits.ts';
import { useGuessed } from './useGuesses.ts';

// What Simulate assumes: each number the runs are made from with its value, where it came from, a number nobody said marked as
// a guess with why, and who has no limit that is no guess in one line at the end. It is the column beside Simulate, which the line about guesses
// takes the keyboard to. Each number can be changed where it is shown, and a number the person set says so, what it was and
// has a way back; someone with no limit can be given one, and a limit can be taken away. What is set is kept with Keep these
// values. A number a change being tried sets is shown and left to that change.

const words = 'text-[12px] text-slate-700';
const percentText = (of: number): string => String(Math.round(of * 1000) / 10);

function Controls({ row, edit, edits }: { row: Row; edit: Edit; edits: Edits }) {
  switch (edit.kind) {
    case 'volume': {
      const { perWeek, weeks, one, many } = edit;
      return (
        <>
          <NumberBox
            label={`How many ${many} a week`}
            shown={String(perWeek)}
            kind="perWeek"
            take={v => applyTo(edits, volumeUpdate('perWeek', v))}
          />
          <span className={words}>{perWeek === 1 ? one : many} a week for</span>
          <NumberBox
            label="How many weeks"
            shown={String(weeks)}
            kind="weeks"
            take={v => applyTo(edits, volumeUpdate('weeks', v))}
          />
          <span className={words}>{weeks === 1 ? 'week' : 'weeks'}</span>
        </>
      );
    }
    case 'takes':
    case 'work':
      return (
        <>
          {edit.kind === 'work' && edit.hours === undefined && <span className={words}>all of it, or</span>}
          <TimeBoxes edits={edits} step={edit.step} name={edit.name} hours={edit.hours} part={edit.kind} />
        </>
      );
    case 'spread':
      return <RangeBoxes edits={edits} step={edit.step} name={edit.name} from={edit.from} to={edit.to} />;
    case 'hours':
      return (
        <DayBoxes
          edits={edits}
          person={edit.person}
          name={edit.name}
          from={edit.from}
          to={edit.to}
          office={edit.office === true}
        />
      );
    case 'people':
      return (
        <>
          <span className={words}>has</span>
          <NumberBox
            label={`${edit.name}, how many people`}
            shown={String(edit.count)}
            kind="cases"
            take={v => applyTo(edits, peopleUpdate(edit.person, v))}
          />
          <span className={words}>{edit.count === 1 ? 'person' : 'people'}</span>
        </>
      );
    case 'nolimit':
      return <GiveLimit edits={edits} person={edit.person} name={edit.name} />;
    case 'share':
      return (
        <>
          <NumberBox
            label={`${row.label}, per cent`}
            shown={percentText(edit.of)}
            kind="percent"
            take={v => applyTo(edits, shareUpdate(edits, edit, v))}
          />
          <span className={words}>%</span>
        </>
      );
    case 'handles':
      return (
        <>
          <span className={words}>handles</span>
          <NumberBox
            label={`${edit.name} handles, cases`}
            shown={String(edit.cases)}
            kind="cases"
            take={v => applyTo(edits, limitUpdate(edit.person, 'handles', v, edit.per))}
          />
          <span className={words}>a</span>
          <UnitSelect
            label={`${edit.name} handles, a day or a week`}
            value={edit.per}
            options={PER}
            change={per => applyTo(edits, limitUpdate(edit.person, 'handles', edit.cases, per))}
          />
        </>
      );
    case 'meets':
      return (
        <>
          <span className={words}>meets every</span>
          <NumberBox
            label={`${edit.name} meets every, weeks`}
            shown={String(edit.everyWeeks)}
            kind="everyWeeks"
            take={v => applyTo(edits, limitUpdate(edit.person, 'meets', v, edit.upTo))}
          />
          <span className={words}>weeks, up to</span>
          <NumberBox
            label={`${edit.name} takes up to, cases`}
            shown={String(edit.upTo)}
            kind="upTo"
            take={v => applyTo(edits, limitUpdate(edit.person, 'meets', edit.everyWeeks, v))}
          />
        </>
      );
    default: {
      const unhandled: never = edit;
      return unhandled;
    }
  }
}

// what Put back is called, so that two rows of one step, or of one role, are told apart
function putBackLabel(label: string, edit: Edit): string {
  if (edit.kind === 'work') return `Put back the work of ${label}`;
  if (edit.kind === 'spread') return `Put back how much ${label} varies`;
  if (edit.kind === 'hours' && edit.office === true) return 'Put back the office day';
  if (edit.kind === 'hours') return `Put back when ${label} ${edit.person === '' ? 'work' : 'works'}`;
  return `Put back ${label}`;
}

function RowItem({ row, edits, could }: { row: Row; edits: Edits; could: boolean }) {
  const { edit } = row;
  const away = edit && (edit.kind === 'handles' || edit.kind === 'meets' || edit.kind === 'people') ? edit : undefined;
  const control: ReactNode = edit ? (
    <Controls row={row} edit={edit} edits={edits} />
  ) : (
    <span className="rounded-xl border border-slate-300 bg-white px-2 py-0.5 text-right text-[12px] font-semibold">
      {row.value}
    </span>
  );
  return (
    <li className="grid gap-1 border-t border-slate-200 py-2 first:border-t-0">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 flex-1 text-[13px] leading-[18px]">{row.label}</span>
        <span className="flex flex-none flex-wrap justify-end gap-1">
          {row.guess && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
              Guess
            </span>
          )}
          {could && <Mark />}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">{control}</div>
      <span className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs ${muted}`}>
        {row.where}
        {away && (
          <button
            type="button"
            aria-label={`Take away ${away.name}’s limit`}
            onClick={() => applyTo(edits, awayUpdate(away.person, away.kind))}
            className={link}
          >
            Take away
          </button>
        )}
      </span>
      {row.was && (
        <span className={`flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs ${muted}`}>
          {row.was}
          {edit && (
            <button
              type="button"
              aria-label={putBackLabel(row.label, edit)}
              onClick={() => applyTo(edits, putBackUpdate(edits, edit))}
              className={link}
            >
              Put back
            </button>
          )}
        </span>
      )}
    </li>
  );
}

export function SimAssumes(props: { flow: Flow; edits: Edits; names: CardNames | null; ref?: Ref<HTMLElement> }) {
  const { flow, edits, names, ref } = props;
  const { top, rows, nolimit, free } = assumedOf(flow, { names, written: edits.written, base: edits.base });
  // the guesses are those of the process as it is, since that is what the board says: not of a change only being tried
  const { base } = edits;
  const { guessed, working } = useGuessed(base);
  const asItIs = assumedOf(base, { names, written: edits.written, base }).rows;
  const trying = JSON.stringify(flow) !== JSON.stringify(base);
  const could = new Set(guessed?.effects.flatMap(e => (e.matters ? [e.key] : [])));
  const items = rows.map(r => <RowItem key={r.key} row={r} edits={edits} could={r.guess && could.has(r.key)} />);
  const nobody = free.map(f => (
    <li key={f.id} className="grid justify-items-start gap-0.5">
      {f.was && (
        <span className={`flex flex-wrap items-baseline gap-x-3 text-xs ${muted}`}>
          {f.was}
          <button
            type="button"
            aria-label={`Put back ${f.name}’s limit`}
            onClick={() => applyTo(edits, putBackUpdate(edits, { kind: 'limit', person: f.id }))}
            className={link}
          >
            Put back
          </button>
        </span>
      )}
      <GiveLimit edits={edits} person={f.id} name={f.name} />
    </li>
  ));
  return (
    <aside
      id="assumes"
      ref={ref}
      tabIndex={-1}
      aria-label="What this assumes"
      className="w-full flex-none border-t border-slate-300 bg-slate-50 outline-none min-[880px]:w-[300px] min-[880px]:border-l min-[880px]:border-t-0"
    >
      <div className="grid content-start gap-2 p-4">
        <h2 className="m-0 text-sm font-bold">What this assumes</h2>
        <p className={`m-0 text-xs ${muted}`}>
          {rows.length > 0 ? top : 'There is nothing to assume until it knows how many come in.'}
        </p>
        {rows.length > 0 && (
          <p className={`m-0 text-xs ${muted}`}>
            Change a number to see what follows. What you set is kept with Keep these values.
          </p>
        )}
        <GuessList flow={base} rows={asItIs} guessed={guessed} working={working} trying={trying} />
        <ul aria-label="Numbers" className="m-0 grid list-none p-0">
          {items}
        </ul>
        {nolimit && (
          <div className="grid gap-1.5 border-t border-slate-200 pt-2">
            <p className={`m-0 text-xs ${muted}`}>{nolimit}</p>
            <ul aria-label="Give a limit" className="m-0 grid list-none gap-1.5 p-0">
              {nobody}
            </ul>
          </div>
        )}
        <GuessBoard flow={base} guessed={guessed} any={asItIs.some(r => r.guess)} />
      </div>
    </aside>
  );
}
