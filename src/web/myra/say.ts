import { $ } from '../core/dom.ts';
import { settings } from '../settings/settings.ts';
import type { Act } from './acts.ts';
import { addMsg } from './chatLog.ts';
import { chatOpen } from './chatWindow.ts';
import { hopMyra } from './goos.ts';
import { drawActs } from './replyView.ts';

let sayT: ReturnType<typeof setTimeout> | undefined;

// What say() has shown, in order, for a test (window.__fenmyr.said), each with the labels of its buttons. Kept only in a
// test run.
type Said = { text: string; acts: string[] };
const said: Said[] = [];
export const saidLines = (): Said[] => said.map(s => ({ ...s, acts: [...s.acts] }));

// the little extras: skipped when she's set to Quiet
export const reply = (text: string, ms?: number, acts?: Act[]) => say(text, ms, acts, true);

export function chirp(text: string, ms?: number, acts?: Act[]) {
  if (settings.chat !== 'quiet') say(text, ms, acts);
}

export function tip(text: string) {
  if (settings.chat === 'chatty') say(text, 6000);
}

// a button under one of Myra's lines. held: true when it can't run yet, once it has said why; that press then takes
// nothing away, so it works later. A run turned away only after the press resolves to HELD (replyView.ts) instead.
// stays: a press takes nothing away, so it can be pressed again, as for stepping through things one at a time.
export type SayAction = {
  label: string;
  cls?: string;
  quiet?: boolean;
  held?: () => boolean;
  stays?: boolean;
  run: () => unknown;
};

// a prototype board shows everything in its docked chat, never in the bubble
export const inChat = () => chatOpen() || document.body.classList.contains('proto');

// keep: an answer to something you asked, so it also goes into the chat even when the chat window is closed
export function say(text: string, ms = 6000, acts: Act[] = [], keep = false) {
  if (text && window.fenmyrHost?.test) said.push({ text, acts: acts.map(a => ('label' in a ? a.label : a.kind)) });
  $('mBubble').classList.remove('party');
  if (inChat()) {
    if (text) addMsg('myra', text, acts);
    return;
  }
  const kept = keep && text ? addMsg('myra', text, acts) : undefined;
  $('mSay').textContent = text;
  drawActs($('mActs'), kept, acts, after => {
    if (after !== 'stay') $('mBubble').classList.remove('on');
  });
  $('mBubble').classList.add('on');
  hopMyra();
  clearTimeout(sayT);
  if (ms) sayT = setTimeout(() => $('mBubble').classList.remove('on'), ms);
}
