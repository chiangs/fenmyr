import type { Hours } from '../engine/flow.ts';
import { button, caption, muted } from './look.ts';
import { SimColumnChart } from './SimColumnChart.tsx';
import { SimDots } from './SimDots.tsx';
import type { ColumnFigures } from './simColumnFigures.ts';
import type { Scale } from './simDots.ts';
import type { Line } from './simLines.ts';
import type { Sure } from './simPaired.ts';

// One column of the side by side: what it is and what it does to the queue, how long a typical case takes (the range 8 in 10
// runs fall in, every case one by one as dots on the scale every column shares, then the middle run's) and how sure that is
// against the process as it is now, with a line under it for the slowest tenth when that goes another way, the share that
// meet the target, the slowest tenth, how many reach the end and how many were cut off, the waiting lines on the scale every
// column shares, and, for a change on its own, a button that puts that one on the board. Every column has the same seven
// parts in the same rows of its list, so the figures line up across a row of columns however many words each has.
export type ColumnProps = {
  name: string;
  said: string;
  was: string;
  // what the change does to the queue, and the changes that could not be made on their own, each with why
  queue: string;
  apart: { what: string; why: string }[];
  // none while its first runs are being made
  figures: ColumnFigures | undefined;
  // the scale the strips of dots of every column share, and those strips, with the line under this one's that says what a dot
  // is, none when the columns say it once for them all
  scale: Scale;
  strips: Hours[][];
  caption: string | undefined;
  // what to say when there are no times: no case reaches the end, the runs are being made, or there is nothing to run
  nothing: string;
  sure: Sure | undefined;
  // what the slowest tenth does, when it goes another way from a typical case (simColumns.ts says when)
  tail: Sure | undefined;
  // the cases cut off for reaching one step too often, as the tab with nothing tried counts them; empty when none was
  cut: string;
  lines: Line[];
  top: number;
  ticks: number[];
  waiting: string;
  // the change is the best one, its runs are being made, and what puts it on the board
  best: boolean;
  working: boolean;
  put: (() => void) | undefined;
};

// The big figure of a column, the size of the figures with nothing tried. A column is about 220 px wide and the page is in the
// system's own font, so in a wide one "7.8 to 10.9 weeks" may not fit: it then breaks between its two figures, never inside one.
function Range({ text }: { text: string }) {
  const [from, to] = text.split(' to ');
  return (
    <span className="text-[22px] font-bold leading-7">
      {to === undefined ? (
        text
      ) : (
        <>
          <span data-figure="" style={{ whiteSpace: 'nowrap' }}>
            {from} to
          </span>{' '}
          <span data-figure="" style={{ whiteSpace: 'nowrap' }}>
            {to}
          </span>
        </>
      )}
    </span>
  );
}

const sureLook: Record<Sure['kind'], string> = {
  faster: 'font-semibold text-green-800',
  slower: 'font-semibold text-red-800',
  same: muted,
  unknown: muted,
};

export function SimColumn(c: ColumnProps) {
  const { figures, sure, tail } = c;
  const apart = c.apart.map(a => (
    <p key={a.what} className={`m-0 text-xs leading-[17px] ${muted}`}>
      “{a.what}” can’t be made on its own, since it {a.why}, so it is only here.
    </p>
  ));
  const edge = c.best ? 'border-blue-600' : 'border-slate-300';
  return (
    <li
      aria-busy={c.working}
      className={`row-span-7 grid min-w-0 grid-rows-subgrid rounded-xl border p-3 ${edge} ${c.working && figures ? 'opacity-60' : ''}`}
    >
      <div className="grid content-start gap-1">
        <h3 className="m-0 text-[15px] font-bold leading-5">{c.name}</h3>
        {c.said && <p className="m-0 text-[12.5px] leading-[18px]">{c.said}</p>}
        {c.was && <p className={`m-0 text-xs ${muted}`}>{c.was}</p>}
        {c.queue && <p className="m-0 text-[12.5px] leading-[18px]">{c.queue}</p>}
        {apart}
      </div>
      <div className="grid content-start gap-0.5">
        {figures?.times ? (
          <>
            <span className={`text-xs ${muted}`}>Typically</span>
            <Range text={figures.times.range} />
            {figures.times.dots && (
              <div className="min-w-0 pt-1.5">
                <SimDots dots={figures.times.dots} scale={c.scale} strips={c.strips} caption={c.caption} />
              </div>
            )}
            {figures.times.middle && <span className={`text-xs ${muted}`}>{figures.times.middle}</span>}
          </>
        ) : (
          <p className={`m-0 text-[13px] ${muted}`}>{c.nothing}</p>
        )}
        {sure && <p className={`m-0 text-[13px] ${sureLook[sure.kind]}`}>{sure.words}</p>}
        {tail && <p className={`m-0 text-[13px] ${sureLook[tail.kind]}`}>{tail.words}</p>}
      </div>
      <Row label={figures?.target?.label} value={figures?.target?.value} />
      <Row label={figures?.times && 'Slowest tenth take over'} value={figures?.times?.slow} />
      <div className="grid content-start gap-0.5">
        <p className={`m-0 text-xs ${muted}`}>{figures?.reach}</p>
        {c.cut && <p className={`m-0 text-xs ${muted}`}>{c.cut}</p>}
      </div>
      <div className="grid content-start gap-1">
        {c.lines.length > 0 && figures && (
          <>
            <span className={caption}>{c.waiting}</span>
            <SimColumnChart lines={c.lines} top={c.top} ticks={c.ticks} title={`${c.waiting} in “${c.name}”`} />
          </>
        )}
      </div>
      <div className="flex items-end">
        {c.put && (
          <button type="button" onClick={c.put} className={button}>
            Put this one on the board
          </button>
        )}
      </div>
    </li>
  );
}

function Row({ label, value }: { label: string | undefined; value: string | undefined }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-[12.5px] leading-[18px]">
      <span className={muted}>{label}</span>
      <b>{value}</b>
    </div>
  );
}
