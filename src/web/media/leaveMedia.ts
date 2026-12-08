import { players } from './audio.ts';
import { camOff, cams, vids } from './video.ts';

/** Stops the players and cameras of the board being left. A player taken off the page keeps playing, and a card of the
 *  next board can have the same id (a copy, or a zip's), so each one stops before its entry goes. Its recordings have
 *  stopped by now, since leaving a board stops them first. */
export function stopBoardMedia() {
  for (const v of vids.values()) v.pause();
  vids.clear();
  for (const p of players.values()) p.pause();
  players.clear();
  for (const id of [...cams.keys()]) camOff(id);
}
