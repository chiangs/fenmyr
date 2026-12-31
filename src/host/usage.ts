import fs from 'node:fs';
import type { UsageSummary } from '../shared/ops.ts';
import { type LocalCall, localFields, thrownFields } from './callLog.ts';
import { log } from './log.ts';
import P from './paths.ts';
import { isRecord, readJSON } from './util.ts';

// rows of [seconds, tokens in, tokens out, cost in USD], and for a local model a fifth, who ran it
const readUsage = (): unknown[] => {
  const a = readJSON(P.usageFile);
  return Array.isArray(a) ? a : [];
};
const at = (row: unknown, i: number) => (Array.isArray(row) ? Number(row[i]) || 0 : 0);
const isLocal = (row: unknown) => Array.isArray(row) && typeof row[4] === 'string' && row[4] !== '';
const MOST = 5000;
// each kind has a limit of its own, so many local answers never push Claude's out
function add(row: (number | string)[]) {
  const rows = [...readUsage(), row],
    sameKind = (r: unknown) => isLocal(r) === isLocal(row);
  let over = rows.filter(sameKind).length - MOST;
  const all = rows.filter(r => !sameKind(r) || over-- <= 0);
  try {
    fs.writeFileSync(P.usageFile, JSON.stringify(all));
    // ignores on purpose: a figure missing from the usage list is not worth failing an answer that has been given
  } catch {}
}
// one call's tokens and cost, from Claude Code's result
export function noteUsage(j: Record<string, unknown>) {
  const u = isRecord(j.usage) ? j.usage : {},
    n = (k: string) => Number(u[k]) || 0;
  add([
    Date.now() / 1000,
    n('input_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens'),
    n('output_tokens'),
    Number(j.total_cost_usd) || 0,
  ]);
}
/** Counts one answer from a local model, and gives it its line in the log. */
export function noteLocal(call: LocalCall) {
  add([Date.now() / 1000, call.read, call.wrote, 0, call.provider]);
  log('local-call', localFields(call));
}
// tokens in include the context Claude re-reads from its cache
export function usageSummary(): UsageSummary {
  const all = readUsage(),
    now = new Date(),
    day = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000,
    week = now.getTime() / 1000 - 7 * 86400;
  const sum = (since: number) => {
    const recent = all.filter(e => at(e, 0) >= since),
      claude = recent.filter(e => !isLocal(e)),
      local = recent.filter(isLocal),
      f = (rows: unknown[], i: number) => rows.reduce((s: number, e) => s + at(e, i), 0);
    return {
      asks: claude.length,
      tokensIn: f(claude, 1),
      tokensOut: f(claude, 2),
      cost: f(claude, 3),
      local: { calls: local.length, read: f(local, 1), wrote: f(local, 2) },
    };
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
