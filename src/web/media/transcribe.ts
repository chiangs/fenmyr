import type { Card, CardOf } from '../../shared/model.ts';
import { renderCard } from '../canvas/render.ts';
import { save } from '../core/history.ts';
import { appState, byId, session } from '../core/state.ts';
import { changeBoard } from '../library/boardWrites.ts';
import { say } from '../myra/say.ts';
import { settings } from '../settings/settings.ts';
import { voiceMemoAct } from './devices.ts';
import { messageOf, videoAct } from './video.ts';
import { videoAudio } from './wav.ts';

type Recording = CardOf<'voiceMemo'> | CardOf<'video'>;
const isRecording = (c: Card): c is Recording => c.type === 'voiceMemo' || c.type === 'video';

// card id → the src being written out, so a recording made over is not taken for the one before it. Never saved: what
// was being written when the app closed is simply not written
const writing = new Map<string, string>();
const isWriting = (c: Recording) => !!c.src && writing.get(c.id) === c.src;

export function wordsOf(c: Recording) {
  const busy = isWriting(c);
  return {
    words: c.transcript || (busy ? 'Writing it out…' : c.txNote || 'Not written out yet.'),
    canWrite: !!c.src && !c.transcript && !busy,
  };
}

// The board can be left while this runs, so the words go to the card by its board and id, open or not.
export async function transcribe(c: Recording) {
  const { id, src } = c;
  if (!src || isWriting(c)) return;
  const board = session.board.id;
  writing.set(id, src);
  c.txNote = '';
  renderCard(c);
  let result: { transcript?: string; txNote: string };
  try {
    const text = await Fenmyr.transcribe(c.type === 'video' ? await videoAudio(c) : src),
      transcript = (text || '').trim();
    result = { transcript, txNote: transcript ? '' : "I couldn't make out any words in that one." };
  } catch (e) {
    result = { txNote: messageOf(e) };
  }
  if (writing.get(id) === src) writing.delete(id);
  let kept: Recording | undefined;
  await changeBoard(board, b => {
    // a card sent to Unsorted meanwhile is still this board's
    kept = [...b.cards, ...b.tray].filter(isRecording).find(x => x.id === id && x.src === src);
    if (kept) Object.assign(kept, result);
    return !!kept;
  });
  const done = kept;
  if (!done || session.board.id !== board) return;
  const shown = byId(id);
  if (shown) renderCard(shown);
  save();
  if (!result.transcript) return;
  const what = done.type === 'video' ? 'video' : 'voice memo';
  if (!settings.ai || appState.haveClaude === false) say(`Your ${what} is written out ✦`, 4000);
  else
    say(`Your ${what} is written out ✦ Want me to turn it into notes?`, 6000, [
      {
        label: 'Turn into notes',
        run: () => (done.type === 'video' ? videoAct(done, 'vd-notes') : voiceMemoAct(done, 'memo-notes')),
      },
      { label: 'Not now', ghost: true, run: () => {} },
    ]);
}
