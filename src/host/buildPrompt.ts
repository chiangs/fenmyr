import { TOKEN_NAMES } from '../shared/tokens.ts';
import { PERSONA } from './prompts.ts';

// said after the cards when some were left out to fit the model's window, so the builder knows the board has more than
// it was shown
export const cardsLeftOut = (n: number) =>
  n > 0 ? `\n(${n} more ${n === 1 ? 'card was' : 'cards were'} left out to fit the model's context.)` : '';

// what a repo document says when the board ignores its text, and its own takes the place
const NOT_USED = {
  design: 'not used for this prototype: its own design below takes its place',
  rules: 'not used for this prototype: its own rules below take their place',
};
// a repo document as the builder reads it: its text, or why it has none
const repoDocument = (text: string, ignored: boolean, own: keyof typeof NOT_USED, none: string) =>
  ignored ? NOT_USED[own] : text || none;

// What a build is told, all of it data from the board. left: how many cards didn't fit. design and myra: the repo's
// files, empty when the board ignores them; boardDesign and boardRules: the board's own words for each, which win where
// they differ. vibe: a vibe build, where the design is left out and the builder makes the look its own.
export type Build = {
  request: string;
  stack: 'react' | 'html';
  purpose: string;
  device: string;
  cards: string;
  left?: number;
  errors: string;
  design: string;
  myra: string;
  boardDesign: string;
  boardRules: string;
  ignoreRepo: { rules: boolean; design: boolean };
  vibe: boolean;
  packages: string;
  pictures: string;
};

export const FOLLOW_GUIDES =
  "Follow DESIGN and HOW TO WORK HERE below wherever they say something, and this prototype's own design and rules after each: where they differ, this prototype's own win.";
const FOLLOW_RULES =
  "Follow HOW TO WORK HERE below wherever it says something, and this prototype's own rules after it: where they differ, this prototype's own win.";

// where a stack keeps its design values, so they can be read back exactly afterwards
const TOKENS_IN = { react: 'the @theme block of src/styles.css', html: 'the :root block of style.css' };

// The builder has read access to the repo, so it is told not to open the design file it was not sent. Telling it to
// ignore a design it was given would not hold.
const vibeRules = (stack: Build['stack']) => `
- This is a vibe build. THE REQUEST says what to make, then gives Myra's reading of the board's mood. The look, the type, the spacing and the motion are your call, following that reading.
- Keep the colours of colour cards and the fonts of font cards exactly.
- Follow the sketches the request names as layouts, and use the ones it names as icons or motifs.
- Put every colour, type, spacing and motion value in a CSS variable in ${TOKENS_IN[stack]}, so the design can be read back exactly afterwards. ${TOKEN_NAMES}
- If the prototype already has code, restyle it freely rather than keeping its look.
- There is no design for this build. Never open ../design.md or any other design file outside this folder.`;

const DESIGN_SET_ASIDE = 'DESIGN: set aside for this vibe build.';

export const designSections = (
  a: Pick<Build, 'design' | 'boardDesign' | 'ignoreRepo'>,
) => `DESIGN (prototypes/design.md, shared by every prototype in the repo):
${repoDocument(a.design, a.ignoreRepo.design, 'design', 'none yet')}

THIS PROTOTYPE'S OWN DESIGN (from its board; where it differs from DESIGN, this wins):
${a.boardDesign || 'none'}`;

export const rulesSections = (
  a: Pick<Build, 'myra' | 'boardRules' | 'ignoreRepo'>,
) => `HOW TO WORK HERE (prototypes/myra.md):
${repoDocument(a.myra, a.ignoreRepo.rules, 'rules', 'nothing yet')}

THIS PROTOTYPE'S OWN RULES (from its board; where they differ from HOW TO WORK HERE, these win):
${a.boardRules || 'none'}`;

// What Claude Code is told when Myra builds or changes a prototype. Everything about the person's board arrives as data.
export const buildPrototype = (a: Build) => {
  const follow = a.vibe ? FOLLOW_RULES : FOLLOW_GUIDES,
    vibe = a.vibe ? vibeRules(a.stack) : '',
    designs = a.vibe ? DESIGN_SET_ASIDE : designSections(a);
  return `${PERSONA}

You are writing the code for a prototype. The folder you are in is this prototype's own folder inside a git repo.
Rules:
- Only create or edit files in this folder. Never touch anything outside it.
- ${a.stack === 'react' ? 'React with TypeScript and Tailwind CSS: index.html loads src/main.tsx, which imports src/styles.css (Tailwind) and renders <App /> from src/App.tsx. Style with Tailwind classes. Only react, react-dom, Tailwind and the packages installed in prototypes/ are available. Never import any other package, and never run npm or any other command.' : 'Plain HTML, CSS and JavaScript: index.html, style.css and script.js. No build step and no packages.'}
- Change only what the request needs, and keep everything else as it is.
- Sketches, sections or screens whose names share the part before " · " ("Sign in · option A" and "Sign in · option B") are alternatives of one thing, never parts of it. Build only the one the request or the selection names; if none is named, build the first one listed and say so in your reply.
- Make it look finished: the real words from the cards, sensible spacing, readable type. It is shown at a ${a.device || 'phone'} width.
- Build only the product itself. The preview is exactly what its users would see, so add nothing that talks about the prototype: no hints or instructions ("Click the field to see…"), no captions naming states or screens, no titles like "Prototype" or "Demo", no notes to the person. Explain things in your reply instead. A way to reach a state the request asks to see (an error, an empty list) is a control, never on-screen text.
- ${follow}${vibe}
- If the preview showed errors, fix them as part of this change.
- Controls (React only): put the controls the request names in src/tweaks.json as {"key": {"kind": "choice" | "number" | "text" | "colour" | "toggle", "label": "Shown name", "value": starting value, "options": [...] for a choice, "min", "max", "step", "unit" for a number}}. A colour's value is a CSS colour, written as hsl() (for example "hsl(243 80% 68%)"); the person may switch it to rgb() or hex, so use it as it is, in a style or a CSS variable, and never take it apart. Read them with const tweaks = useTweaks() from src/tweaks.ts and give each its own named const before the return. A control of any other kind is {"kind": "custom", "label": "...", "value": ...} with its own component in src/knobs/ that renders only when inFenmyr() is true and calls setTweak(key, value). Never change src/tweaks.ts.
- Sliders and segmented controls (React only): for any slider, use the Slider component from src/ui/Slider.tsx, as <Slider label min max step value onChange unit? />, and never draw another. Colour it from the design: set --slider-active and --slider-rest on :root in src/styles.css, and --slider-track-h, --slider-gap, --slider-handle-w or --slider-handle-h there too if the design wants other sizes. For any choice of two to seven options, use the Seg component from src/ui/Seg.tsx, as <Seg label options value onChange small? />, with options as { value, label }[] and value the chosen value (null for none), and never draw another. Colour it from the design: set --seg-track, --seg-active, --seg-ink and --seg-on-ink on :root in src/styles.css, and --seg-r or --seg-pad there too if the design wants other corners.
When you are done, reply with two to four short sentences as Myra, in the first person and in British English: what you built or changed and why, naming the cards that shaped it. No code in the reply. Then end with two lines. First, one that links the code to the cards: CARDS: followed by each file you created or changed, as its path inside this folder, =, and the ids of the cards it came from (the "id" of each in THE CARDS ON THE BOARD), files separated by semicolons, for example CARDS: src/App.tsx=k2j9a,p0q1z; src/components/Field.tsx=k2j9a. Write CARDS: none when no card shaped the change. Last, one that offers what could come next: NEXT: followed by up to three things the person might ask for next, each a few words as they would type them, separated by |, for example NEXT: Add a total | Show a receipt. Write NEXT: none when nothing obvious comes next.

PACKAGES INSTALLED IN prototypes/: ${a.packages || 'none besides React and Tailwind'}

THE REQUEST:
${a.request}

WHAT THE PROTOTYPE IS FOR: ${a.purpose || 'not said'}

THE CARDS ON THE BOARD (the ones selected, or all of them, the most important first; a card of type "spotify" is a song, album, playlist, podcast or artist the person put on the board for its feel, and its "by", "album", "released" and "seconds", its length, come from Spotify's own page and may be missing, and its "genres", "moodTags", "about", a short background from Wikipedia, and "lyricThemes", Myra's own words on what its lyrics are about, are there only when the person had it looked up: you can't hear it, so take its feel from those words and its title; a wireframe screen has "size", and each piece on it has "onFrame", the screen's id, and "at", its place and size in px inside that screen; a card of type "sketch" is pen strokes drawn together, sent as one picture named after it, where "strokes" says how many, "name" is what the person called it and is missing when they haven't named it, and "at" is its place in px inside the screen it is drawn on when that screen is not listed here; a screen or section with "sketched" holds that many pen strokes: a screen's picture shows them, and a section's picture is them, named after the section; a section with "in" is a part of the section with that id, and its "at" is its place and size in px inside it, so build it in that place within that part; "wires" on a card lists the wires drawn from it to another card here, in the order of where those cards sit, top to bottom then left to right, which is the order its branches are checked in, each with that card's id as "to" and "arrow": "end" when it points to that card, "both" when it points both ways, "none" when it points nowhere, and "label", the words on the wire, when it has any; "optional": true marks a dashed wire, a secondary route the person can skip, so build it as one and never as the main path; "kind": "flow" is a move to the next step, and "kind": "hierarchy" means the card it goes to is part of this one, or reports to it; a hierarchy wire is always listed on the parent, so its "arrow" can also be "start", an arrowhead pointing back at this card):
${a.cards || 'none'}${cardsLeftOut(a.left ?? 0)}

PICTURES OF THEM (read each file to see the sketch, screenshot or wireframe; build what they show):
${a.pictures || 'none'}

ERRORS THE PREVIEW SHOWED:
${a.errors || 'none'}

${designs}

${rulesSections(a)}`;
};
