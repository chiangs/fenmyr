// How many errors the page may send the host's log: a burst up to `burst`, then one more every `refillMs`. A loop that
// throws on every frame would otherwise fill the log with itself and push out the lines that came before it.
export function errorLimit(burst: number, refillMs: number) {
  let room = burst;
  let at = 0;
  let held = 0;
  return {
    /** Whether an error at time `now` (ms) may go, and how many were held back since the last one that did. */
    take(now: number): { send: false } | { send: true; dropped: number } {
      room = Math.min(burst, room + (now - at) / refillMs);
      at = now;
      if (room < 1) {
        held += 1;
        return { send: false };
      }
      room -= 1;
      const dropped = held;
      held = 0;
      return { send: true, dropped };
    },
  };
}
