// The one place script motion starts from: a spring step and a frame loop that stop at once when motion is off, and wait out the tests' lag run.
export type Spring = { k: number; c: number };

export function stepSpring(x: number, v: number, goal: number, s: Spring, dt: number): [x: number, v: number] {
  const nv = v + (-s.k * (x - goal) - s.c * v) * dt;
  return [x + nv * dt, nv];
}

// Settings' motion switch is body.calm. Myra's own calm settings are a different thing and are not read here.
export const motionOff = () =>
  document.body.classList.contains('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;

// What script motion is under way, by name. document.getAnimations() cannot see it, so a test's still() reads these
// names through window.__fenmyr and waits for them as it waits for CSS.
const moving = new Map<object, string>();

// Marks script motion that moves or redraws something a person can press or read, until the returned function is
// called, which the motion calls as it ends or is stopped. Call it when the motion is asked for, not at its first frame,
// so a start delayed by the lag run or by the browser is already counted. Nothing checks that a new loop does.
export function scriptMotion(name: string, key: object = {}): () => void {
  moving.set(key, name);
  return () => void moving.delete(key);
}

export const scriptMoving = () => [...moving.values()];

// Calls tick every frame with the seconds since the last one (never more than 32 ms, so a stalled tab doesn't fling a
// spring) until it returns true; the first call has dt 0. A tick that already has a loop running is left to it. `name`
// says what moves, for a test that waits for it.
// data-motion-delay on <html> is set only by tests, which delay every CSS transition the same way.
export function frameLoop(tick: (dt: number) => boolean, name: string): void {
  if (moving.has(tick)) return;
  const end = scriptMotion(name, tick);
  let last = 0;
  const frame = (now: number) => {
    const dt = Math.min(32, now - (last || now)) / 1000;
    last = now;
    if (tick(dt)) end();
    // animates in JS: the shared frame loop for springs and other script motion, so each one waits out the lag run the same way
    else requestAnimationFrame(frame);
  };
  const delay = Number(document.documentElement.dataset.motionDelay) || 0;
  if (delay > 0) setTimeout(() => requestAnimationFrame(frame), delay);
  else requestAnimationFrame(frame);
}
