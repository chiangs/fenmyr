import { selectOnly } from '../canvas/selection.ts';
import { byId } from '../core/state.ts';
import { bringIntoView } from '../myra/showMade.ts';
import { child, closestTo, esc } from '../ui/dom.ts';
import { showDialog } from '../ui/popover.ts';
import { recordingsRunning, stopRecordings } from './recordings.ts';

// What the person is about to do while something records: open another board, close Fenmyr (which quitting ends in too),
// or update it.
type Leaving = { type: 'open'; name: string } | { type: 'close' } | { type: 'update' };
type Running = ReturnType<typeof recordingsRunning>;

// one question at a time: a second way out of the board while this one is up leaves the first question as it is
let asking = false;

function stopWords(going: Leaving): string {
  switch (going.type) {
    case 'open':
      return `Stop and open “${esc(going.name)}”`;
    case 'close':
      return 'Stop and close Fenmyr';
    case 'update':
      return 'Stop and update';
    default: {
      const unhandled: never = going;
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

function doing(going: Leaving): string {
  switch (going.type) {
    case 'open':
      return 'Leaving this board';
    case 'close':
      return 'Closing Fenmyr';
    case 'update':
      return 'Updating Fenmyr';
    default: {
      const unhandled: never = going;
      return unhandled;
    }
  }
}

const line = (running: Running, going: Leaving) =>
  running.length === 1
    ? `${doing(going)} stops it and saves what’s been recorded to its card.`
    : `${doing(going)} stops them and saves what’s been recorded to their cards.`;

// Before the open board is left, Fenmyr is closed or an update starts. True when it can be: nothing records, or the person
// chose to stop what does, and those recordings are in their cards by then. False when they chose to stay, or a question
// is already up.
export function askToLeave(going: Leaving): Promise<boolean> {
  const running = recordingsRunning();
  if (!running.length) return Promise.resolve(true);
  if (asking) return Promise.resolve(false);
  asking = true;
  const title = heading(running),
    words = line(running, going),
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
        // ignores on purpose: every stop settles, so this is not expected; the person asked to leave, and a dialog that
        // never closes would trap them here
      } catch (_e) {}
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
