import { session } from '../core/state.ts';
import { whenLearn } from '../myra/greet.ts';
import { reply } from '../myra/say.ts';
import { PROCESS_CHAPTERS } from '../proto/learnProcess.ts';
import { SCREENS_CHAPTERS } from '../proto/learnScreens.ts';
import type { ListRow } from './coachCard.ts';
import { startTour } from './tour.ts';
import { type Chapter, chapterAfter, chapterNamed, type TourStep } from './tourPlan.ts';

// /learn: a prototype board's chapters, each a walk in the tour's card, and the list they start from and go back to. It
// shows in the card and not in her chat, which is kept with the prototype and sent to her.

const ELSEWHERE =
  'My chapters are about prototypes, so open a prototype board and type /learn there. /tour shows you around this one ✦';
const LIST: readonly TourStep[] = [{ id: 'chapters', el: null, text: 'What would you like to learn?' }];

function chaptersHere(): readonly Chapter[] {
  const b = session.board;
  if (b?.kind !== 'prototype') return [];
  return b.proto.kind === 'process' ? PROCESS_CHAPTERS : SCREENS_CHAPTERS;
}

function openList() {
  const b = session.board,
    unbuilt = b.kind === 'prototype' && !b.proto.build;
  const rows = chaptersHere().map(
    (c): ListRow => ({ name: c.name, note: c.built && unbuilt ? 'Best after a build' : '', run: () => openChapter(c) }),
  );
  startTour(LIST, { kind: 'list', rows });
}

function openChapter(c: Chapter) {
  const next = chapterAfter(chaptersHere(), c);
  startTour(c.steps, { kind: 'chapter', list: openList, next: next ? () => openChapter(next) : null });
}

function learn(asked: string) {
  const chapters = chaptersHere();
  if (!chapters.length) return reply(ELSEWHERE);
  const chapter = chapterNamed(chapters, asked);
  if (chapter) openChapter(chapter);
  else openList();
}

export function initLearn() {
  whenLearn({ words: () => chaptersHere().map(c => c.word), open: learn });
}
