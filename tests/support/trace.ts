// Chrome's own trace of a page, read through the DevTools protocol: the main thread's timeline and the compositor's
// DrawFrame, which is the one count that sees a CSS animation on `transform` or `opacity` running on the GPU, with no
// rAF, no Paint and no script behind it. tools/idle-probe.ts and tests/idleScenes.ts both read it.
import type { CDPSession, Page } from 'playwright';

// The timeline for the main thread, and its frame category for DrawFrame. The viz, cc and benchmark categories add
// nothing that is read and, switched on, make the page run about 80 more rAF callbacks a second.
const CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
].join(',');

// ts is in microseconds on the trace's clock. detail is what console.timeStamp was given, or the type of an event that
// was dispatched, and '' for any other event
export type TraceEvent = { name: string; ts: number; detail: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const text = (...values: unknown[]) => values.find((v): v is string => typeof v === 'string') ?? '';

function parseEvent(v: unknown): TraceEvent | null {
  if (!isRecord(v) || typeof v.name !== 'string') return null;
  const data = isRecord(v.args) && isRecord(v.args.data) ? v.args.data : {};
  return {
    name: v.name,
    ts: typeof v.ts === 'number' ? v.ts : Number.NaN,
    detail: text(data.message, data.type),
  };
}

/** Starts tracing; `stop()` ends it and gives every event it saw. */
export async function startTrace(cdp: CDPSession): Promise<{ stop: () => Promise<TraceEvent[]> }> {
  const events: TraceEvent[] = [];
  const onData = (d: { value: unknown[] }) => {
    for (const v of d.value) {
      const e = parseEvent(v);
      if (e) events.push(e);
    }
  };
  cdp.on('Tracing.dataCollected', onData);
  const complete = new Promise(done => cdp.once('Tracing.tracingComplete', done));
  await cdp.send('Tracing.start', { categories: CATEGORIES, transferMode: 'ReportEvents' });
  return {
    stop: async () => {
      await cdp.send('Tracing.end');
      await complete;
      cdp.off('Tracing.dataCollected', onData);
      return events;
    },
  };
}

/** Puts a named mark in the trace, for `between` to cut the events by. */
export const mark = (page: Page, message: string) => page.evaluate(m => console.timeStamp(m), message);

/** The events between two marks, by the trace's clock. */
export function between(events: TraceEvent[], from: string, to: string): TraceEvent[] {
  const at = (message: string) => {
    const found = events.find(e => e.name === 'TimeStamp' && e.detail === message);
    if (!found) throw new Error(`the trace holds no mark "${message}"`);
    return found.ts;
  };
  const [start, end] = [at(from), at(to)];
  return events.filter(e => e.ts >= start && e.ts <= end);
}
