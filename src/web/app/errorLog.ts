import { HostError } from '../../shared/hostError.ts';
import type { Ops } from '../../shared/ops.ts';
import { errorLimit } from './errorLimit.ts';

// Tells the host's log (src/host/log.ts) about a script error or a promise rejection nobody caught, so a bug report can
// say what the page did wrong. It sends the error's words, where it was thrown and its stack; the host cleans them
// (src/host/callLog.ts) and keeps no board or note. main.ts starts it first, so an error in any other module's start-up
// is caught too.
const BURST = 10;
const REFILL_MS = 20_000;
const limit = errorLimit(BURST, REFILL_MS);
// words and a stack, not a page's worth: the host keeps 300 characters and six frames
const CUT = 2000;

function send(event: Omit<Ops['log']['args'], 'dropped'>) {
  const go = limit.take(performance.now());
  if (!go.send) return;
  // a log that fails must not raise an error of its own, which would be sent here again
  // ignores on purpose: a log that fails must not raise an error of its own, which would be sent here again
  Fenmyr.log(go.dropped ? { ...event, dropped: go.dropped } : event).catch(() => {});
}

// the class and its words, as `String(err)` has them: an event's own message begins "Uncaught" and says the same again
const words = (err: Error) => `${err.name}: ${err.message}`.slice(0, CUT);

// The browser's note that a resize observer's callback changed what it watches. Nothing is lost, it comes with no error
// object, and any page that lays itself out from a size gets it, so it would only spend the burst below.
const RESIZE_NOTE = /^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/;

export function initErrorLog() {
  addEventListener('error', e => {
    const err: unknown = e.error;
    // tests the words on purpose: the browser's note has no error object and no code, only these words
    if (!err && RESIZE_NOTE.test(e.message)) return;
    send({
      kind: 'error',
      message: err instanceof Error ? words(err) : e.message.slice(0, CUT),
      source: e.filename,
      line: e.lineno,
      col: e.colno,
      stack: err instanceof Error ? err.stack?.slice(0, CUT) : undefined,
    });
  });

  addEventListener('unhandledrejection', e => {
    const why: unknown = e.reason;
    // a reason that isn't an Error could be any text, so only its type goes
    send(
      why instanceof Error
        ? {
            kind: 'rejection',
            message: words(why),
            stack: why.stack?.slice(0, CUT),
            ...(why instanceof HostError ? { code: why.code } : {}),
          }
        : { kind: 'rejection', message: `not an Error: ${typeof why}` },
    );
  });
}
