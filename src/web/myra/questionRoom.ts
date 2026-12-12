import { checklistHeight } from '../../shared/checklistFit.ts';
import { nearestEmptySpot } from '../canvas/emptySpot.ts';

type Point = { x: number; y: number };
type Box = Point & { w: number; h: number };

// How wide the card of questions about a process's missing time is drawn: wide enough that each question takes two lines.
export const QUESTIONS_WIDE = 360;

// Where the card of questions she writes for the gap in a process's time goes, and how big it is: as tall as its questions
// need, and in the empty space nearest where she put it, or where the person is looking when she didn't say, clear of every
// card, a section's lane too, so it hides none of the process and sits in no one's lane.
export function roomForQuestions(
  asked: { title?: string | undefined; x?: number | undefined; y?: number | undefined },
  items: readonly string[],
  open: Point,
  others: readonly Box[],
): Box {
  const size = { w: QUESTIONS_WIDE, h: checklistHeight(asked.title, items, QUESTIONS_WIDE) },
    centre = asked.x != null && asked.y != null ? { x: asked.x + size.w / 2, y: asked.y + size.h / 2 } : open;
  return { ...size, ...nearestEmptySpot(size, centre, [...others]) };
}
