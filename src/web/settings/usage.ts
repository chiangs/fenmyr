import type { UsageTotals } from '../../shared/ops.ts';
import { $ } from '../core/dom.ts';
import { plural } from '../repo/states.ts';

// Claude usage (desktop app): Myra's own tally, plus a door to the plan limits page
const kTok = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n));

const usLine = (u: UsageTotals | undefined) =>
  !u?.asks ? 'No asks yet' : `${plural(u.asks, 'ask')} · ${kTok(u.tokensIn + u.tokensOut)} tokens`;

export async function showUsage() {
  if (!Fenmyr.native) return;
  let u = null;
  try {
    u = await Fenmyr.usage();
    // ignores on purpose: the usage lines stay as they were, and the host logs a call that fails
  } catch (_e) {}
  if (!u) return;
  $('usToday').textContent = usLine(u.today);
  $('usWeek').textContent = usLine(u.week);
  $('usAll').textContent = usLine(u.all);
  $('usNote').textContent = `${
    u.week.cost >= 0.01
      ? `About $${u.week.cost.toFixed(2)} this week if you paid per request (on a Pro or Max plan you don't). `
      : ''
  }Just Myra's share, counted on this computer. Your plan's limits cover everything you do with Claude.`;
  const { calls, read, wrote } = u.all.local;
  $('usLocal').hidden = !calls;
  $('usLocal').textContent =
    `Local models: ${plural(calls, 'ask')} and ${kTok(read + wrote)} tokens since you started, at no cost.`;
}

export function initUsage() {
  $('usLimits').onclick = () => Fenmyr.openURL('https://claude.ai/settings/usage');
  $('usReset').onclick = async () => {
    await Fenmyr.resetUsage();
    void showUsage();
  };
}
