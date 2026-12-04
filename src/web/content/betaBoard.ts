import { type AppBuild, systemOf } from '../../shared/buildStamp.ts';
import { renewAll } from '../../shared/freshIds.ts';
import { type Card, parseBoard } from '../../shared/model.ts';
import type { UpdateChannel } from '../../shared/updateChannel.ts';
import file from './betaBoard.json' with { type: 'json' };

// The Beta testing board, as the owner finished it by hand in the app. tools/beta-board.ts carries it between the app and
// betaBoard.json, a stored board such as boards/<id>.json holds, so it is read through parseBoard() like any board file and
// a later board-format step upgrades it as it would a saved board.

// the note whose words are filled in when the board is made
const THIS_BUILD = 'This build';

const CHANNELS: Record<UpdateChannel, string> = { stable: 'Stable', beta: 'Beta', main: 'Every change' };

/** What the This build note says: the version, the commit, the channel and the system, on one line. */
export function thisBuildLine(b: AppBuild, channel: UpdateChannel) {
  const commit = b.short && (b.changes ? `Commit ${b.short} with uncommitted changes` : `Commit ${b.short}`);
  return [`Fenmyr ${b.version}`, commit, `Channel: ${CHANNELS[channel]}`, systemOf(b)].filter(Boolean).join(' · ');
}

/** The board's cards, wires and Unsorted cards, each with an id of its own, and the This build note filled in. With no
 *  build known yet the note keeps the words it was written with. */
export function betaBoard(build: AppBuild | null, channel: UpdateChannel, mint: () => string) {
  const stored = parseBoard(file);
  if (!stored) throw new Error('betaBoard.json is not a board file');
  const made = renewAll({ cards: stored.cards ?? [], wires: stored.wires, tray: stored.tray ?? [] }, mint);
  if (!build) return made;
  const body = thisBuildLine(build, channel);
  const fill = (c: Card): Card => (c.type === 'note' && c.title === THIS_BUILD ? { ...c, body } : c);
  return { ...made, cards: made.cards.map(fill), tray: made.tray.map(fill) };
}
