import type { Hours, WorkingHours } from './flow.ts';
import { readSource } from './volume.ts';

// A person's working hours as flow.json writes them, `"hours": {"from": 8, "to": 16, "cards": [...]}`, read and said in words.
// Hours of the day run from 0 to 24 and a day's hours don't run past midnight. Pure.

type Raw = Record<string, unknown>;
type Say = (at: string, what: string) => void;
type Cards = (o: Raw, key: string, at: string) => string[];

const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isHour = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 24;

/** A person's `hours` of a flow.json object, left out when it has none, and what is wrong with them by `say`. */
export function readHours(raw: Raw, at: string, say: Say, cards: Cards): { hours?: WorkingHours } {
  const h = raw.hours;
  if (h === undefined) return {};
  const about = `${at}.hours`;
  if (!isRecord(h) || !isHour(h.from) || !isHour(h.to) || h.from >= h.to) {
    say(
      at,
      'hours must be {"from": 8, "to": 16}, hours of the day from 0 to 24 with from before to (24 hours is 0 to 24), or left out when nobody said',
    );
    return {};
  }
  return { hours: { from: h.from, to: h.to, cards: cards(h, 'cards', about), ...readSource(h, about, say) } };
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** An hour of the day as a clock says it: 8.5 is "08:30", and 24 is "24:00". */
export function hourText(h: Hours): string {
  const minutes = Math.round(h * 60);
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** "08:00 to 16:00", or "round the clock" for 0 to 24. */
export const spanOfDay = (h: { from: Hours; to: Hours }): string =>
  h.from === 0 && h.to === 24 ? 'round the clock' : `${hourText(h.from)} to ${hourText(h.to)}`;
