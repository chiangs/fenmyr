// Whether a screen reader or other assistive technology is running, which the host knows (Electron's
// app.isAccessibilitySupportEnabled) and the page can't. Anything that leaves cards, rows or words out of the page to save
// work reads this first: while it is on, nothing is left out.
const listeners: Array<(on: boolean) => void> = [];
let on = false;
// an event is newer than the answer to the question asked at start-up, so once one has come the answer is ignored
let heard = false;

export const assistiveOn = () => on;

export function onAssistive(fn: (on: boolean) => void) {
  listeners.push(fn);
}

function set(next: boolean) {
  if (next === on) return;
  on = next;
  for (const fn of listeners) fn(on);
}

// The host's `assistiveTech` event, which the page's one host-event listener (initLicences) passes on.
export function assistiveChanged(data: unknown) {
  if (typeof data !== 'boolean') return;
  heard = true;
  set(data);
}

export function initAssistive() {
  Fenmyr.assistiveTech()
    .then(answer => {
      if (!heard) set(answer);
    })
    // ignores on purpose: the page then takes it as off, as it does until the answer comes, and the host logs a call that fails
    .catch(() => {});
}
