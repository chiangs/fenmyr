import type { Hours } from './flow.ts';
import type { Made } from './madeCases.ts';
import { busyShare, canTake, type Role } from './queues.ts';
import type { Queue } from './simulate.ts';

// The line in front of one person with a limit over a run (simulate.ts `Queue`): how many wait at the end of each week, how
// many reach them and how many they can take on in one, and how busy they are over the weeks after the queues fill. Pure.

const WEEK = 168;

// how many of a list in order are no later than `at`
function upTo(sorted: readonly Hours[], at: Hours): number {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((sorted[mid] ?? Number.POSITIVE_INFINITY) <= at) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** The `Queue` of `role` in a run of `made` cases over `weeks` weeks, how busy over those after the first `warm`. */
export function queueOf(role: Role, made: readonly Made[], weeks: number, warm: number): Queue {
  const reachedAt = role.all.map(x => x.since).toSorted((a, b) => a - b);
  const begunAt = role.all.flatMap(x => (x.began === undefined ? [] : [x.began])).toSorted((a, b) => a - b);
  const waitingAt = (at: Hours) => upTo(reachedAt, at) - upTo(begunAt, at);
  const last = Math.max(0, ...made.map(m => m.at));
  // cases in progress as the run began reach a person once and no more of them come, so they say nothing of how many do in a week
  const came = role.all.flatMap(x => (x.going ? [] : [x.since])).toSorted((a, b) => a - b);
  const first = came[0];
  const { limit } = role;
  const busy = busyShare(role, warm * WEEK, weeks * WEEK);
  const people =
    limit.kind === 'people'
      ? {
          people: limit.free.length,
          doneAt: role.all.flatMap(x => (x.done === undefined ? [] : [x.done])).toSorted((a, b) => a - b),
        }
      : {};
  return {
    person: role.person,
    // the end of week k is the Sunday midnight before hour 168k, the clock starting on a Monday
    waiting: Array.from({ length: weeks + 1 }, (_, k) => waitingAt(k * WEEK - 9)),
    // a week at least, so that a few reaching a person late don't read as a flood
    reachedPerWeek: first === undefined ? 0 : upTo(came, last) / Math.max(1, (last - first) / WEEK),
    canTakePerWeek: canTake(role),
    waitingAtLast: waitingAt(last),
    reachedAt,
    begunAt,
    ...people,
    ...(busy === undefined ? {} : { busy }),
  };
}
