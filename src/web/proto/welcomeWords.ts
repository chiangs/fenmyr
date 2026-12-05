// Myra's notes on a new prototype board, top to bottom: what we build, what she sees of the board, and how to work with
// her. No DOM, so tests/myraSees.ts reads them in Node. Each note's height fits its words at the column's width in
// welcome.ts, and the column is as tall as a 1440 x 900 window can open at a zoom that can be read.

/** The note that says what Myra gets of the board, in the chat and in a build. Its picture and limit sentences follow
 *  `pictured` and `missed` in src/shared/cardTypes.ts, and tests/myraSees.ts fails when they part. */
export const WHAT_I_SEE = `Select what matters before you ask. In the chat I read the whole board, selected cards first. When I build, I get only what’s selected, or everything when nothing is. Selected pictures, sketches and wireframe screens come to me as pictures, so keep screens in view.

I can’t hear a voice memo, watch a video, play Spotify or open a link (yet), so I get a memo’s or video’s words once transcribed, and from a Spotify card, who made it, its album and year. Settings → Connections → Let Myra search the web lets me open links in the chat.

Labels like “reference: spacing” say what a card is for. Arrows give a flow its order.`;

const WHAT_WE_BUILD = `This is where ideas become things you can click. I write the code in a folder of your project’s repo, so nothing is locked inside Fenmyr.

I’m best at components, single screens and short flows you can click through. A whole app? Just because we could doesn’t mean we should 😅`;

const HOW_WE_WORK = `Ask for one thing at a time, like “build the sign-in screen from my wireframe”. Then tell me what’s wrong with the preview. I’ll take it well, mostly.

Want to fiddle with a colour, a size or some text yourself? Ask, and I’ll give it a control in the preview.

Got a feeling rather than a spec? Type /vibe and what to make, like /vibe landing page, and I’ll build from the mood of the cards.

I only write inside this prototype’s folder. Nothing is committed or pushed until you press the button ✦`;

export type WelcomeNote = { title: string; text: string; h: number; color: string; r: number; label?: string };

export const WELCOME_NOTES: readonly WelcomeNote[] = [
  { title: 'A new prototype? Exciting!', text: WHAT_WE_BUILD, h: 220, color: 'butter', r: -1, label: 'Welcome!' },
  { title: 'What I see, and what I don’t', text: WHAT_I_SEE, h: 368, color: 'sky', r: 0.5 },
  { title: 'Start small, then steer', text: HOW_WE_WORK, h: 345, color: 'mint', r: 1 },
];
