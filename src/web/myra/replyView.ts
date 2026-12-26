// What shows under one of Myra's lines, in the chat and in her bubble alike: the change summary and rows of buttons,
// drawn from the acts the line still has.
import type { ChatAction, ChatMsg } from '../../shared/chat.ts';
import { save } from '../core/history.ts';
import { type Act, type After, type Button, type Piece, piecesOf, SLOTS, storedOf } from './acts.ts';
import { chatKeep } from './chatLog.ts';

// how many times each host has been drawn, so a click that drew something else there doesn't draw over it
const drawn = new WeakMap<HTMLElement, number>();

/** What a button's run resolves to when it is turned away only after the press, as by the host, so the press takes
 *  nothing away after all and the button comes back. */
export const HELD = Symbol('held');

// A used button doesn't come back when the chat opens again: a click takes what it takes off the message too.
export function spend(m: ChatMsg, used: readonly ChatAction[]) {
  if (!m.acts || !used.length) return;
  const left = m.acts.filter(a => !used.includes(a));
  if (left.length) m.acts = left;
  else delete m.acts;
  if (chatKeep() === 'board') save();
}

function summaryEl(p: Extract<Piece, { slot: 'summary' }>) {
  const box = document.createElement('div'),
    head = document.createElement('b'),
    list = document.createElement(p.numbered ? 'ol' : 'ul');
  box.className = p.cls ? `m-summary ${p.cls}` : 'm-summary';
  if (p.plan) box.dataset.plan = p.plan;
  head.textContent = p.head;
  const { hover } = p;
  p.lines.forEach((line, i) => {
    const li = list.appendChild(document.createElement('li')),
      mark = p.marks?.[i],
      tip = p.tips?.[i];
    li.textContent = line;
    li.classList.toggle('dim', !!p.dim?.has(i));
    if (mark) li.dataset.mark = mark;
    if (tip) {
      // Tab reaches it, since the tooltip shows on focus as well as hover, and a screen reader hears it as the
      // line's description
      li.dataset.tip = tip;
      li.dataset.tipAt = 'above';
      li.tabIndex = 0;
      li.setAttribute('aria-description', tip);
    }
    if (!hover) return;
    li.onmouseenter = () => hover(i);
    li.onmouseleave = () => hover(null);
  });
  box.append(head);
  if (p.busy) {
    const bar = box.appendChild(document.createElement('div'));
    bar.className = 'm-bar';
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', 'Building');
  }
  box.append(list);
  return box;
}

function sourcesEl(head: string) {
  const box = document.createElement('div');
  box.className = 'm-sources';
  box.appendChild(document.createElement('b')).textContent = head;
  return box;
}

// Draws `acts` into `host`. A click takes away what its button says, spends the stored ones on `m`, tells `onClick`,
// runs, and draws again from what is left, so a button that stays shows only while it still applies.
export function drawActs(
  host: HTMLElement,
  m: ChatMsg | undefined,
  acts: readonly Act[],
  onClick?: (after: After) => void,
) {
  const turn = (drawn.get(host) ?? 0) + 1;
  drawn.set(host, turn);
  host.replaceChildren();
  const pieces = acts.flatMap(a => piecesOf(a).map((p): [Act, Piece] => [a, p]));
  const button = (
    into: HTMLElement,
    { label, cls, quiet, title, after, live, held, run }: Button,
    a: Act,
    slotActs: readonly Act[],
  ) => {
    const b = into.appendChild(document.createElement('button'));
    b.textContent = label;
    b.className = cls || (quiet ? 'm-quiet' : '');
    if (title) b.dataset.tip = title;
    b.onclick = () => {
      if (held?.()) return;
      // one that stopped applying after it was drawn, such as an offer in her bubble once another board is open, takes
      // and runs nothing: it only draws again, and its view leaves it out
      if (live && !live()) return drawActs(host, m, acts, onClick);
      const gone = after === 'stay' ? [] : after === 'self' ? [a] : slotActs,
        had = m?.acts;
      if (m) spend(m, storedOf(gone));
      onClick?.(after);
      const ran = run();
      if (drawn.get(host) === turn)
        drawActs(
          host,
          m,
          acts.filter(x => !gone.includes(x)),
          onClick,
        );
      const redrawn = drawn.get(host);
      // turned away after the press, as by the host: what it spent comes back, and so do the buttons
      if (ran instanceof Promise)
        void ran.then(r => {
          if (r !== HELD) return;
          if (m && had && m.acts !== had) {
            m.acts = had;
            if (chatKeep() === 'board') save();
          }
          if (drawn.get(host) === redrawn) drawActs(host, m, acts, onClick);
        });
    };
  };
  for (const slot of SLOTS) {
    const here = pieces.filter(([, p]) => p.slot === slot),
      all = here.map(([x]) => x);
    const row = document.createElement('div');
    row.className = 'm-acts';
    for (const [a, p] of here) {
      if (p.slot === 'summary') {
        if (p.lines.length) host.appendChild(summaryEl(p));
      } else if (p.slot === 'sources') {
        const box = host.appendChild(sourcesEl(p.head));
        for (const l of p.links) button(box, { ...l, cls: 'm-link' }, a, all);
      } else button(row, p.button, a, all);
    }
    if (row.childElementCount) host.appendChild(row);
  }
}
