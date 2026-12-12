import type { ReactNode } from 'react';
import type { Against } from './againstWords.ts';
import { heading, muted } from './look.ts';
import { AIM_LINE } from './Timeline.tsx';
import { percent } from './timeScale.ts';

const BAR = 'absolute top-1/2 -mt-2 h-4 min-w-[3px]';
// a white ground keeps the target's line from running through the words
const NUMBER = 'absolute top-1/2 -mt-2 whitespace-nowrap bg-white pl-1.5 text-xs leading-4';

// Every case's time as a bar, longest first, against the target as a dashed line across them and what people say it takes
// as an outlined bar from the shortest time to the longest. The case the Time view is showing is dark and the rest grey. Each
// bar has its number at its end and carries its words for a screen reader. The names go beside the bars, or above them
// where there is no room for both, and the numbers have a gutter on the right so the longest bar's stays inside.
export function CasesAgainst({ against }: { against: Against }) {
  const { bars, more, actual, target, total } = against;
  const at = (h: number) => `${percent(h, total)}%`;
  const line = target && <span aria-hidden className={AIM_LINE} style={{ left: at(target.hours) }} />;
  const rows = bars.map(b => (
    <Row key={b.id} name={b.name} bold={b.chosen} behind={line}>
      {b.hours > 0 && (
        <span
          role="img"
          aria-label={b.words}
          title={b.words}
          className={`${BAR} rounded ${b.chosen ? 'bg-slate-900' : 'bg-slate-400'}`}
          style={{ left: 0, width: at(b.hours) }}
        />
      )}
      <span className={NUMBER} style={{ left: at(b.hours) }}>
        {b.text}
      </span>
    </Row>
  ));
  const outline = 'border border-slate-500';
  const said = actual && (
    <Row name="What people say it takes" bold={false} behind={line}>
      <span
        role="img"
        aria-label={actual.words}
        title={actual.words}
        className={`${BAR} ${outline} bg-white ${actual.to > actual.from ? 'rounded-l' : 'rounded'}`}
        style={{ left: 0, width: at(actual.from) }}
      />
      {actual.to > actual.from && (
        <span
          aria-hidden
          className={`${BAR} ${outline} rounded-r border-l-0 border-dashed`}
          style={{ left: at(actual.from), width: at(actual.to - actual.from) }}
        />
      )}
      <span className={NUMBER} style={{ left: at(actual.to) }}>
        {actual.text}
      </span>
    </Row>
  );
  const title = target ? 'Every case against the target' : 'Every case against what people say';
  const key = `Dark: the case shown above.${actual ? ' Outlined: what people say.' : ''}`;
  const where = target ? percent(target.hours, total) : 0;
  const edge = where > 80 ? { right: `${100 - where}%`, paddingRight: 3 } : { left: `${where}%`, paddingLeft: 3 };
  return (
    <section aria-label={title} className="grid gap-2">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className={`${heading} mr-auto`}>{title}</h3>
        <span className={`text-xs ${muted}`}>{key}</span>
      </div>
      <div className="grid gap-y-1 sm:grid-cols-[minmax(9rem,15rem)_minmax(0,1fr)] sm:gap-x-3 sm:gap-y-0">
        {target && (
          <>
            <div aria-hidden className="hidden sm:block" />
            <div aria-hidden className="relative h-5 text-[11px] font-semibold">
              <Plot>
                {line}
                <span className="absolute top-0 whitespace-nowrap bg-white" style={edge}>
                  {target.label}
                </span>
              </Plot>
            </div>
          </>
        )}
        {rows}
        {said}
      </div>
      {more > 0 && <p className={`m-0 text-xs ${muted}`}>and {more} more in Cases</p>}
    </section>
  );
}

// the part of a row's track the hours are measured along, with a gutter after it for the number at the end of the longest bar
function Plot({ children }: { children: ReactNode }) {
  return <div className="absolute inset-y-0 left-0 right-24">{children}</div>;
}

function Row(props: { name: string; bold: boolean; behind: ReactNode; children: ReactNode }) {
  const { name, bold, behind, children } = props;
  return (
    <>
      <div className="min-w-0 text-[13px] leading-[18px] sm:flex sm:items-center sm:border-b sm:border-slate-100 sm:py-1">
        <span className={bold ? 'font-semibold' : ''}>{name}</span>
      </div>
      <div className="relative min-h-7 border-b border-slate-100">
        <Plot>
          {behind}
          {children}
        </Plot>
      </div>
    </>
  );
}
