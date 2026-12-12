// Myra's notes on a new prototype board, top to bottom: what we build, what she sees of the board, and how to work with
// her. No DOM, so tests/myraSees.ts reads them in Node. Each note's height fits its words at the column's width in
// welcome.ts, and the column is as tall as a 1440 x 900 window can open at a zoom that can be read.

/** The note that says what Myra gets of the board, in the chat and in a build. Its picture and limit sentences follow
 *  `pictured` and `missed` in src/shared/cardTypes.ts, and tests/myraSees.ts fails when they part. */
export const WHAT_I_SEE = `Select what matters before you ask. In the chat I read the whole board, selected cards first. When I build, I get only what’s selected, or everything when nothing is. Selected pictures, sketches and wireframe screens come to me as pictures, so keep screens in view.

I can’t hear a voice memo, watch a video, play Spotify or open a link (yet). I get a memo’s or video’s words once it’s transcribed, and a Spotify card’s artist, album and year. Settings → Connections → Let Myra search the web lets me open links in the chat.

Labels like “reference: spacing” say what a card is for. Arrows give a flow its order.`;

const WHAT_WE_BUILD = `This is where ideas become things you can click. I write the code in a folder of your project’s repo, so nothing is locked inside Fenmyr.

I’m best at components, single screens and short flows you can click through. A whole app? Just because we could doesn’t mean we should 😅`;

const HOW_WE_WORK = `Ask for one thing at a time, like “build the sign-in screen from my wireframe”. Then tell me what’s wrong with the preview. I’ll take it well, mostly.

Want to fiddle with a colour, a size or some text yourself? Ask, and I’ll give it a control in the preview.

Got a feeling rather than a spec? Type /vibe and what to make, like /vibe landing page, and I’ll build from the mood of the cards.

I only write inside this prototype’s folder. Nothing is committed or pushed until you press the button ✦`;

const PROCESS_WHAT_WE_BUILD = `This is where a process becomes something you can walk through. Draw it as notes, sections and wires, and I’ll write it into a flow that runs in the preview.

I’m best at people, steps, decisions and messages, like an expense claim or a leave request. I write the flow into a folder of your project’s repo, so nothing is locked inside Fenmyr.`;

const PROCESS_ON_THE_BOARD = `A note for each step, like “Manager approves”, and a section for each person or role, with their steps inside it.

A Flow wire from each step to the next. Put words on it where something decides the way on: a number, like “over £1,000”, or a decision, like Approve or Reject. A dashed wire is an optional path, taken only by choice. A Hierarchy wire hangs a part off a step, like a check inside it.

Rules in a note called Rules, or this prototype’s rules card below. Messages in a doc called Messages, with details in curly brackets, like {amount}. Say how long it should take, and how long it takes today, in any note.`;

const PROCESS_HOW_WE_WORK = `Start with the main path and one decision, then ask me to build it. Select what matters first: I build from what’s selected, or everything when nothing is.

First I’ll sum up the people, steps, decisions, messages and rules, and ask about anything I can’t read, like a step with nobody to do it.

Then run it and tell me what’s wrong: I’ll change the flow and nothing else. Want a wait or a limit you can move yourself? Ask, and I’ll give it a control.

Nothing is committed or pushed until you press the button ✦`;

export type WelcomeNote = { title: string; text: string; h: number; color: string; r: number; label?: string };

export const WELCOME_NOTES: readonly WelcomeNote[] = [
  { title: 'A new prototype? Exciting!', text: WHAT_WE_BUILD, h: 220, color: 'butter', r: -1, label: 'Welcome!' },
  { title: 'What I see, and what I don’t', text: WHAT_I_SEE, h: 368, color: 'sky', r: 0.5 },
  { title: 'Start small, then steer', text: HOW_WE_WORK, h: 345, color: 'mint', r: 1 },
];

export const PROCESS_NOTES: readonly WelcomeNote[] = [
  {
    title: 'A new process? Let’s map it',
    text: PROCESS_WHAT_WE_BUILD,
    h: 250,
    color: 'butter',
    r: -1,
    label: 'Welcome!',
  },
  { title: 'What to put on the board', text: PROCESS_ON_THE_BOARD, h: 382, color: 'sky', r: 0.5 },
  { title: 'Start small, then run it', text: PROCESS_HOW_WE_WORK, h: 368, color: 'mint', r: 1 },
];

// A process board's rules and design cards start as headings, each for what goes under it. A heading with nothing under
// it says nothing, which the builder is told.
const PROCESS_RULES = '## Words to use\n\n## Thresholds and limits\n\n## Who may know what';
const PROCESS_DESIGN = '## How the messages sound\n\n## How formal\n\n## The sign-off';

/** What a new prototype board starts with, by kind: Myra's notes, and the words each of its rules and design cards starts
 *  with (none for screens, whose cards start empty). */
export const welcomeFor = (kind?: 'process') =>
  kind === 'process'
    ? { notes: PROCESS_NOTES, rules: PROCESS_RULES, design: PROCESS_DESIGN }
    : { notes: WELCOME_NOTES, rules: '', design: '' };
