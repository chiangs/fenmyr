import fs from 'node:fs';
import type { UsageSummary } from '../shared/ops.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import P from './paths.ts';
import { isRecord, readJSON } from './util.ts';

// rows of [seconds, tokens in, tokens out, cost in USD]
const readUsage = (): unknown[] => {
  const a = readJSON(P.usageFile);
  return Array.isArray(a) ? a : [];
};
const at = (row: unknown, i: number) => (Array.isArray(row) ? Number(row[i]) || 0 : 0);
// one call's tokens and cost, from Claude Code's result
export function noteUsage(j: Record<string, unknown>) {
  const u = isRecord(j.usage) ? j.usage : {},
    n = (k: string) => Number(u[k]) || 0;
  const all = readUsage();
  all.push([
    Date.now() / 1000,
    n('input_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens'),
    n('output_tokens'),
    Number(j.total_cost_usd) || 0,
  ]);
  if (all.length > 5000) all.splice(0, all.length - 5000);
  try {
    fs.writeFileSync(P.usageFile, JSON.stringify(all));
    // ignores on purpose: a figure missing from the usage list is not worth failing an answer that has been given
  } catch {}
}
// tokens in include the context Claude re-reads from its cache
export function usageSummary(): UsageSummary {
  const all = readUsage(),
    now = new Date(),
    day = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000,
    week = now.getTime() / 1000 - 7 * 86400;
  const sum = (since: number) => {
    const xs = all.filter(e => at(e, 0) >= since),
      f = (i: number) => xs.reduce((s: number, e) => s + at(e, i), 0);
    return { asks: xs.length, tokensIn: f(1), tokensOut: f(2), cost: f(3) };
  };
  return { today: sum(day), week: sum(week), all: sum(0), since: all.length ? at(all[0], 0) : 0 };
}
export function resetUsage(): true {
  try {
    fs.rmSync(P.usageFile, { force: true });
  } catch (e) {
    log('usage-reset-failed', thrownFields(e));
  }
  return true;
}
