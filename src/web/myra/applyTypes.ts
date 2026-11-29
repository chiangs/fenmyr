import type { ContextUse } from '../../shared/contextFit.ts';
import type { Card, Wire } from '../../shared/model.ts';
import type { MyraReply } from '../../shared/myraReply.ts';
import type { NoteProps, Template } from '../../shared/ops.ts';
import type { VaultTasksUsed } from '../vault/ask.ts';
import type { Sees } from './sees.ts';

// the kinds of card she can add; anything else she names becomes a note
export const MYRA_ADDS = ['checklist', 'bigTitle', 'colour', 'doc', 'font'] as const;

// her actions: say, add cards, move cards, place unsorted ideas, add titles, connect cards
export type NoteUsed = {
  vault: string;
  vaultId: string;
  rel: string;
  title: string;
  tags: string[];
  props: NoteProps | undefined;
  excerpt: string;
  text: string;
};
// `web`: the web was on for this request, so pages she says she read can be real. `sees`: what the question was sent
// with, so a button that asks it again sends the same. `use`: how much of the model's window the board took, and what
// was left out of it to fit.
export type Picked = {
  asked: boolean;
  used: NoteUsed[];
  tasks?: VaultTasksUsed | null;
  web?: boolean;
  sees: Sees;
  use?: ContextUse;
};

// a picture she fetched, sized for its card
export type Picture = {
  src: string;
  w: number;
  h: number;
  x: number | undefined;
  y: number | undefined;
  caption: string;
};
// A reply with everything from outside the board in hand, so applying it waits for nothing. Holding it changes nothing.
export type HeldReply = {
  reply: MyraReply;
  q: string;
  ctx: Picked;
  pictures: Picture[];
  template: { mode: 'add'; name: string; cards: Card[]; wires: Wire[] } | { mode: 'new'; template: Template } | null;
  notes: NoteUsed[];
};
