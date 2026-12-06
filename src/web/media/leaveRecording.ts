import { selectOnly } from '../canvas/selection.ts';
import { bringIntoView } from '../core/history.ts';
import { byId } from '../core/state.ts';
import { child, closestTo, esc } from '../ui/dom.ts';
import { showDialog } from '../ui/popover.ts';
import { recordingsRunning, stopRecordings } from './recordings.ts';

// Where the person is going while something records. Opening another board is the only way so far.
type Leaving = { type: 'open'; name: string };
type Running = ReturnType<typeof recordingsRunning>;

// one question at a time: a second way out of the board while this one is up leaves the first question as it is
let asking = false;

function stopWords(going: Leaving): string {
  switch (going.type) {
    case 'open':
      return `Stop and open “${esc(going.name)}”`;
    default: {
      const unhandled: never = going.type;
      return unhandled;
    }
  }
}

function heading(running: Running): string {
  const [only] = running;
  if (running.length !== 1 || !only) return `${running.length} recordings are still running`;
  switch (only.kind) {
    case 'voiceMemo':
      return 'A voice memo is still recording';
    case 'video':
      return 'A video is still recording';
    default: {
      const unhandled: never = only.kind;
      return unhandled;
    }
  }
}

const line = (running: Running) =>
  running.length === 1
    ? 'Leaving this board stops it and saves what’s been recorded to its card.'
    : 'Leaving this board stops them and saves what’s been recorded to their cards.';

// Before the open board is left. True when it can be: nothing records, or the person chose to stop what does, and those
// recordings are in their cards by then. False when they chose to stay, or a question is already up.
export function askToLeave(going: Leaving): Promise<boolean> {
  const running = recordingsRunning();
  if (!running.length) return Promise.resolve(true);
  if (asking) return Promise.resolve(false);
  asking = true;
  const title = heading(running),
    words = line(running),
    stopLabel = stopWords(going);
  return new Promise(resolve => {
    const d = showDialog(
      `<div class="tdlg rleave" role="dialog" aria-modal="true" aria-labelledby="recLeaveHead"><h3 id="recLeaveHead">${title}</h3><p class="pn-say">${words}</p><div class="tdlg-btns"><button type="button" class="set-btn" data-leave="keep">Keep recording</button><button type="button" class="set-btn hot" data-leave="stop">${stopLabel}</button></div></div>`,
      'recLeave',
    );
    let stopping = false;
    const close = (leave: boolean) => {
      d.remove();
      asking = false;
      resolve(leave);
    };
    const keep = () => {
      const first = running[0],
        card = first && byId(first.card);
      if (card) {
        selectOnly([card.id]);
        bringIntoView([card]);
      }
      close(false);
    };
    const stop = async () => {
      stopping = true;
      for (const b of d.querySelectorAll('button')) b.disabled = true;
      try {
        await stopRecordings();
      } catch (_e) {
        // every stop settles, so this is not expected; the person asked to leave, and a dialog that never closes would trap them here
      }
      close(true);
    };
    d.onclick = e => {
      if (stopping) return;
      if (e.target === d) return keep();
      const choice = closestTo(e.target, '[data-leave]')?.dataset.leave;
      if (choice === 'keep') keep();
      if (choice === 'stop') void stop();
    };
    d.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Escape' && !stopping) keep();
    };
    child(d, '[data-leave="keep"]').focus();
  });
}
