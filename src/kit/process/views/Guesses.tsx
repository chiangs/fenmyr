import type { Flow } from '../engine/flow.ts';
import { guessesOf } from '../engine/guesses.ts';
import { inFenmyr } from './gapFacts.ts';
import { askAbout, guessFacts } from './guessFacts.ts';
import type { Guessed } from './guessMoves.ts';
import { capLine, effectLine, jointLine, jointName, MARK, matterLine, noneLine } from './guessWords.ts';
import { button, muted } from './look.ts';
import type { Row } from './simAssume.ts';
import type { Done } from './simDone.ts';
import { useGuessed, useGuessRuns } from './useGuesses.ts';

// What trying the guesses found, in the three places a person looks for it: the line beside the headline that says which guess
// moves the result most and what it does, the list in What this assumes of the guesses that could change the result, the
// biggest first, then the biggest tried together when that could, and the button under it that puts the guesses on the
// board as questions, in Fenmyr's preview. The runs that find it start once the result is shown (useGuesses.ts).

/** The line beside the headline: the guess that moves the result most, and what it does. */
export function GuessLine({ done, working }: { done: Done; working: boolean }) {
  useGuessRuns(done, working);
  const { guessed } = useGuessed(done.flow);
  const line = guessed && matterLine(done.flow, guessed);
  return line ? <div className="text-[13px] font-semibold text-amber-900">{line}</div> : null;
}

/** The mark on the row of a guess that could change the result. */
export const Mark = () => (
  <span className="rounded-full bg-amber-900 px-2 py-0.5 text-[11px] font-semibold text-amber-50">{MARK}</span>
);

/** The guesses that could change the result, the biggest first, each with what its biggest change does; or that the runs are
 *  being made, or that none could. Nothing before they are. They are of the process as it is now, which the list says while
 *  changes are being tried. */
export function GuessList(props: {
  flow: Flow;
  rows: Row[];
  guessed: Guessed | undefined;
  working: boolean;
  trying: boolean;
}) {
  const { flow, rows, guessed, working, trying } = props;
  // the panel's work also settles a stated count in progress, which a flow with no guess to try says nothing of here
  if (working && guessesOf(flow).length > 0)
    return <div className={`text-xs ${muted}`}>Trying each guess lower and higher…</div>;
  if (!guessed?.effects.some(e => e.tried.length > 0)) return null;
  const could = guessed.effects.filter(e => e.matters);
  const joints = guessed.together.filter(j => j.matters);
  const cap = capLine(guessed);
  if (could.length === 0 && joints.length === 0)
    return <div className={`text-xs ${muted}`}>{cap ? `${noneLine(guessed)} ${cap}` : noneLine(guessed)}</div>;
  const items = could.map(e => {
    const row = rows.find(r => r.key === e.key);
    return (
      <li key={e.key}>
        <span className="block font-semibold">{row ? `${row.label}: ${row.value}` : e.key}</span>
        <span className={`block ${muted}`}>{effectLine(flow, e)}</span>
      </li>
    );
  });
  const together = joints.map(j => (
    <li key={j.side}>
      <span className="block font-semibold">{jointName(j)}</span>
      <span className={`block ${muted}`}>{jointLine(flow, j)}</span>
    </li>
  ));
  return (
    <div className="grid gap-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[12px] leading-[17px]">
      <h3 className="m-0 text-[13px] font-bold text-amber-950">{MARK}, biggest first</h3>
      {trying && <div className={muted}>For the process as it is now, without the changes.</div>}
      <ol aria-label="Guesses that could change the result" className="m-0 grid list-decimal gap-1.5 pl-5">
        {items}
        {together}
      </ol>
      {cap && <div className={muted}>{cap}</div>}
    </div>
  );
}

/** The button that puts the guesses on the board, in Fenmyr's preview only, once the runs say which come first. */
export function GuessBoard(props: { flow: Flow; guessed: Guessed | undefined; any: boolean }) {
  const { flow, guessed, any } = props;
  if (!inFenmyr() || !any) return null;
  const facts = guessed ? guessFacts(flow, guessed.effects) : null;
  const left = facts?.more ?? 0;
  return (
    <div className="grid justify-items-start gap-1 border-t border-slate-200 pt-3">
      <button
        type="button"
        disabled={!facts}
        onClick={() => facts && askAbout(facts)}
        className={`${button} disabled:cursor-default disabled:opacity-50`}
      >
        Put the guesses on the board
      </button>
      <span className={`text-xs ${muted}`}>
        An answer goes on the step’s card or the wire, and the next build reads it.
      </span>
      {!facts && <span className={`text-xs ${muted}`}>It is ready once the guesses are tried.</span>}
      {left > 0 && (
        <span className={`text-xs ${muted}`}>
          Only the 12 that move the result most go on the board, not the other {left}.
        </span>
      )}
    </div>
  );
}
