import { placeInView, showPlaced } from '../canvas/handles.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { save } from '../core/history.ts';
import { session, stillOn } from '../core/state.ts';
import { openDoc, docCard as openedDoc } from '../docs/editor.ts';
import { card } from '../model/boards.ts';
import { say } from '../myra/say.ts';
import { type Prototype, SPEC_MAX, whenSpecAsked } from './specAsk.ts';

// A process prototype's spec on the board as one doc card, kept up to date. The preview frame writes the spec as its views
// show it (the kit's specReply.ts); this makes the card from what it sends, through save(), so Undo takes a press back and
// the board file is written as for any other change.

// The spec's own first heading, written by the kit with a backslash before any \, | or < in the name.
const nameOf = (spec: string) =>
  (spec.match(/^#[ \t]+(.+)$/m)?.[1] ?? '').replace(/\\([\\|<])/g, '$1').trim() || 'Process';

function put(spec: string) {
  const b = session.board;
  if (b.kind !== 'prototype') return;
  const title = `${nameOf(spec)} spec`,
    have = b.cards.find(c => c.id === b.proto.spec);
  if (have?.type === 'doc') {
    have.title = title;
    have.body = spec;
    // the card's own words are the spec now; what the editor kept of the last one would be shown in their place
    delete have.doc;
    renderCard(have, true);
    if (openedDoc === have) openDoc(have);
    save();
    // out of sight, it comes into the part of the view the panels leave free, without a change of zoom
    showPlaced([have], have);
    selectOnly([have.id]);
    return;
  }
  const made = card('doc', { title, body: spec });
  b.cards.push(made);
  renderCard(made, true);
  placeInView([made]);
  b.proto = { ...b.proto, spec: made.id };
  save();
  selectOnly([made.id]);
}

function answered(b: Prototype, spec: string | null) {
  // a spec of another board's process doesn't belong on this one
  if (!stillOn(b.id)) return;
  if (spec === null) return say('The preview didn’t send a spec in time, so the board is as it was.', 5000);
  if (spec.length > SPEC_MAX) return say('That spec is too long to put on the board.', 5000);
  if (!spec.trim()) return say('There’s no spec to put on the board while flow.json has problems.', 5000);
  put(spec);
}

export function initSpecCard() {
  whenSpecAsked(answered);
}
