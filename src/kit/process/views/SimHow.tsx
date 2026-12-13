import { heading, muted } from './look.ts';
import { barsOf } from './simBars.ts';
import type { Done } from './simDone.ts';
import type { Unit } from './simTime.ts';
import { AIM_LINE } from './Timeline.tsx';

const swatch = 'inline-block h-2.5 w-3 flex-none rounded-[3px]';

// How long cases take, as bars of the share of cases that took each length of time, over every run together. The target is a
// dashed line, the cases within it are blue and the later ones grey, and the same is said in words under the chart. Each bar
// carries its words for a screen reader and a tooltip.
export function SimHow({ done, end, unit }: { done: Done; end: string | null; unit: Unit }) {
  const chart = barsOf(done, end, unit);
  if (!chart) return null;
  const { bars, aim, ticks, peak } = chart;
  const at = (n: number) => `${Math.round((n / chart.end) * 1e4) / 100}%`;
  // a bar that has any cases shows, however few
  const sized = (share: number) => ({ height: `${(share / peak) * 100}%`, minHeight: share > 0 ? 2 : 0 });
  const later = aim ? 'bg-slate-400' : 'bg-blue-600';
  const columns = bars.map(b => (
    <div
      key={b.from}
      role="img"
      aria-label={b.words}
      title={b.words}
      className="flex h-full min-w-0 flex-1 flex-col justify-end px-px"
    >
      <span className={later} style={sized(b.later)} />
      <span className="bg-blue-600" style={sized(b.within)} />
    </div>
  ));
  // the first label starts at the axis and the last ends at it, so neither is cut off; the others are centred on their tick
  const labels = ticks.map((t, i) => (
    <span
      key={t.at}
      className={`absolute top-0 whitespace-nowrap ${i === 0 ? '' : i === ticks.length - 1 && t.at >= chart.end ? '-translate-x-full' : '-translate-x-1/2'}`}
      style={{ left: at(t.at) }}
    >
      {t.label}
    </span>
  ));
  const where = aim ? Math.round((aim.at / chart.end) * 100) : 0;
  const edge = where > 80 ? { right: `${100 - where}%`, paddingRight: 3 } : { left: `${where}%`, paddingLeft: 3 };
  return (
    <section aria-label="How long it takes" className="grid gap-2">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className={`${heading} mr-auto`}>How long it takes</h3>
        {aim && (
          <ul className={`m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs ${muted}`}>
            <li className="flex items-center gap-1.5">
              <span aria-hidden className={`${swatch} bg-blue-600`} />
              Within the target
            </li>
            <li className="flex items-center gap-1.5">
              <span aria-hidden className={`${swatch} bg-slate-400`} />
              Later
            </li>
          </ul>
        )}
      </div>
      <div className="relative">
        {aim && (
          <div aria-hidden className="relative h-5 text-[11px] font-semibold">
            <span className="absolute top-0 whitespace-nowrap bg-white" style={edge}>
              {aim.label}
            </span>
          </div>
        )}
        <div className="relative h-40 border-b border-slate-300">
          {aim && <span aria-hidden className={AIM_LINE} style={{ left: at(aim.at) }} />}
          <div className="relative flex h-full items-end">{columns}</div>
        </div>
        <div aria-hidden className={`relative h-5 text-[11px] ${muted}`}>
          {labels}
        </div>
      </div>
      <p className="m-0 text-[13px]">{chart.said}</p>
    </section>
  );
}
