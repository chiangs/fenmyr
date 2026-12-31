import type { ChatMsg } from '../../shared/chat.ts';
import { ask } from './chat.ts';
import { chatLog, markStopped, paintEdit, removeMsg } from './chatLog.ts';
import { dropSent, editOf, keepSent, type Line, type Sent, sameLine } from './editSent.ts';
import type { Sees } from './sees.ts';
import { slash } from './slash.ts';
import type { Job } from './status.ts';
import { addStoppable } from './stop.ts';

// a question asked again on another model may no longer be the person's last
const isNewest = (mine: Line) => {
  const last = chatLog().findLast(m => m.who === 'me');
  return !!last && sameLine(last, mine);
};

/** One question to Claude, from the moment it is asked until its answer starts to land, as far as stopping goes. It is
 *  listed as stoppable at once, so a question still waiting behind another counts. `mine`: the person's line in the
 *  chat, which is marked when this is stopped. */
export class AskRun {
  /** Names this question to the host, which stops its Claude Code by it. */
  readonly id = crypto.randomUUID();
  #stopped = false;
  #sent = false;
  #job: Job | null = null;
  readonly #off: () => void;
  readonly #board: string;

  /** The person's line for this question in the chat, which the board it is sent goes without: the question goes as itself. */
  readonly mine: ChatMsg | undefined;

  constructor(asked: { board: string; words: string; sees: Sees }, mine: ChatMsg | undefined) {
    this.mine = mine;
    this.#board = asked.board;
    this.#off = addStoppable({
      board: asked.board,
      stop: () => {
        if (mine) markStopped(mine);
        this.#halt();
      },
    });
    // only the person's own words can be edited, not those of a starter
    if (!mine || !asked.words || !isNewest(mine)) return;
    const { t, text } = mine;
    keepSent(asked.board, {
      line: { t, text },
      words: asked.words,
      sees: asked.sees,
      withdraw: () => this.#withdraw(),
    });
    paintEdit();
  }

  #halt() {
    this.#stopped = true;
    this.#job?.end();
    // before the call is made there is nothing to kill, and `sent` is never called once this is stopped
    // ignores on purpose: the person has stopped waiting, and the host logs a call that fails
    if (this.#sent) Fenmyr.askStop(this.id).catch(() => {});
  }

  // sent again in other words, which stops this one as Stop does, but without a mark or a line
  #withdraw() {
    this.#off();
    if (!this.#stopped) this.#halt();
  }

  /** True once the person has stopped it, and then nothing it was waiting for is to be used. */
  get stopped() {
    return this.#stopped;
  }

  /** The job showing that she is thinking on it, which stopping ends along with the request. */
  working(job: Job) {
    this.#job = job;
  }

  /** The call to Claude Code has been made, so stopping has a process to kill. */
  sent() {
    this.#sent = true;
  }

  /** Her answer is about to land, so it is too late to stop the question or to edit it. */
  landed() {
    this.#off();
    if (this.mine) dropSent(this.#board, this.mine);
    paintEdit();
  }

  /** Not stoppable any more. A question that got no answer has been given back to the box, so it can't be edited too,
   *  unless it was stopped or is being edited, when it was not. */
  end() {
    this.#off();
    if (this.#stopped || editOf(this.#board, this.mine)) return;
    this.landed();
  }
}

/** Sends a message again in other words, with all that went with it, in the place of the one it was, which she stops
 *  working on. `late`: it is too late for that, so it goes as a new message. */
export function resend(sent: Sent, words: string, late: boolean) {
  if (!late) {
    sent.withdraw();
    removeMsg(sent.line);
  }
  if (words[0] === '/') slash(words);
  else void ask(words, false, sent.sees, true);
}
