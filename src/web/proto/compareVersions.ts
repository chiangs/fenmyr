import type { Capture } from '../../shared/repos.ts';

// The earlier versions of a process prototype that its preview bar can compare the process as built now with, and what
// each is called there. Git holds every one of them, so only a commit is kept: a build's snapshot, the last commit or the
// commit a capture was taken at. Pure, so Node can test it.
export type Version = { id: string; label: string; commit: string };

/** The file the process is in, and the one holding its controls' values, by path inside the prototype's folder. */
export const FLOW_FILE = 'src/flow.json';
export const TWEAKS_FILE = 'src/tweaks.json';

export const NOTHING = '';
export const BUILD_ID = 'build';
export const HEAD_ID = 'head';

/** "Capture, 11 Dec 14:05": a capture card's time, as its picture was taken. */
export function captureName(at: number): string {
  const d = new Date(at);
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `Capture, ${day} ${time}`;
}

/** What may be compared with, in the order the bar lists it: the version before the newest build, the last commit, then
 *  each capture on the board, the newest first. Whether each has a process in it, and whether the last commit differs from
 *  the folder, is for the host to say. */
export function versionsOf(input: {
  // the snapshot the newest build began from, when there is a newest build that was not undone
  snapshot: string | null;
  head: string | null;
  captures: { card: string; capture: Capture }[];
}): Version[] {
  const { snapshot, head, captures } = input;
  return [
    ...(snapshot ? [{ id: BUILD_ID, label: 'Before the last build', commit: snapshot }] : []),
    ...(head ? [{ id: HEAD_ID, label: 'Last commit', commit: head }] : []),
    ...captures
      .toSorted((a, b) => b.capture.at - a.capture.at)
      .map(c => ({ id: `capture:${c.card}`, label: captureName(c.capture.at), commit: c.capture.commit })),
  ];
}
