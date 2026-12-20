// What Myra is told about making boards, folders and projects: boards.create is in her reply format, and projects.create
// is said to open a dialog the person finishes, so she never claims to have made the project. Filing and moving make no
// project, and move's project is the only one looked in. A link's description is her description. A card's title is her
// title, a colour's, section's, collection's and screen's name is her name, the little label above a card is her label, a
// note's body and a doc's are her body, a font's sample is her sample, a voice memo's or a video's transcript is her
// transcript, and her text is only the text of a big title, a shape and a wireframe Text. A Spotify card is a feel she
// cannot hear, with what its page says of it. A Due is on notes and
// checklists, and every part is called as the parts table calls it, not by a retired phrase. The lines between cards are
// her wires, in the board she is shown, and she draws them with connect. Sketches or screens named alike before " · " are
// alternatives she asks about before a build. She may guess names for the sketches she is shown with none, stating them
// before a build.
import assert from 'node:assert';
import { ask } from '../src/host/prompts.ts';
import { MAX_MADE } from '../src/shared/myraReply.ts';

const prompt = ask({
  request: 'make a board called Backlog',
  boardJSON: '{}',
  style: { name: 'Myra', chat: 'normal', emoji: true },
  commands: [{ cmd: 'board', arg: '[name]', desc: 'Add a board to this folder and open it' }],
  confirmed: false,
  mobbin: false,
  higgs: false,
  web: false,
  vaultNotes: [],
  vaultTasks: undefined,
  canVault: false,
  prototype: false,
  files: [],
  plan: undefined,
});

for (const has of [
  '"boards": {"create": ["board name"]}',
  '"projects": {"create": ["project name"]',
  '"folders": {"create": [{"name": "folder name", "project": "project name or null"}]',
  '"file": [{"folder": "folder name", "project": "an existing project\'s name, or null to take it out of its project"}]',
  '"move": [{"board": "board id", "folder": "folder name, or null to take it out of its folder", "project": "optional: an existing project\'s name, the only one to look for the folder in"}]',
  '"description": "a link\'s description"',
  '"title": "a note\'s bold title, a checklist\'s title or a doc\'s title", "text": "the text of a big title", "sample": "a font card\'s sample"',
  '"body": "a note\'s or a doc\'s body, in Markdown"',
  '"title": "a new title, for a note, checklist, doc, canvas, link, voice memo, video or Spotify card", "text": "new text, for a big title, a shape or a wireframe Text card", "sample": "a new sample, for a font card", "transcript": "a new transcript, for a voice memo or a video", "body": "a new body, for a note or a doc"',
  '"due": "optional, notes and checklists only: when it is due,',
  '"due": "notes and checklists only: when it is due, same format as in add ("" removes it)"',
  '"hex": "#rrggbb for colour", "name": "a colour\'s name"',
  '"name": "a new name, for a colour, section, collection or screen"',
  '"label": "optional tiny handwritten label above the card (e.g. an issue number like #24)"',
  '"label": "the little handwritten label above a card ("" removes it)"',
  '"sample": "a short line in their product\'s voice", "label": "why it fits, 2 to 4 words"',
  '"wires" are the lines between cards: a pair [a, b] has no arrowhead and no words, and {"a", "b", "arrow", "label"} has an "arrow"',
  '"connect": [["card id or key", "card id or key"], {"a": "a card id, or the key of a card you add in this reply", "b": "a card id, or the key of a card you add in this reply", "arrow"',
  '"key": "optional: your name for this card, so connect can join it in this same reply"',
  'A card you add has no id yet: give it a "key" and use the key in "connect" to wire it up in the same reply.',
  '"charts": [{"shape": "flow for steps, laid out left to right, or tree for parts, laid out top down", "name": "optional: what the chart is of, which names the section round it", "cards": ["a key from add, or the id of a card already on the board"]}, {"shape": "lanes, for a process of people or teams", "name": "optional: what the process is, a title above the lanes", "lanes": [{"name": "the person or team, which names the lane\'s section", "cards": ["a key from add, or the id of a card already on the board: their steps"]}]}]',
])
  assert.ok(prompt.includes(has), `her reply format keeps ${has}`);
assert.ok(
  !prompt.includes('"links"'),
  'the lines between cards are her wires, and no key of the board she is shown is links',
);
assert.ok(!prompt.includes('"desc"'), 'a link’s note is her description, and no reply key is called desc');
const reply = prompt.slice(prompt.indexOf('Reply with ONLY one JSON object'), prompt.indexOf('PLANS:'));
assert.ok(!reply.includes('"name": "a note'), 'no reply key called name is a note’s title: it is title');
assert.ok(!reply.includes('"name": "optional bold name'), 'in an add either');
assert.ok(!reply.includes('"label": "swatch name"'), 'and no reply key called label is a colour’s name: it is name');
assert.ok(!prompt.includes('"tag":'), 'no reply key is called tag: the little label above a card is label');
assert.ok(
  !reply.includes("(a doc's title)") && !reply.includes('list heading'),
  'and text is not said to hold a doc’s title or a heading',
);
assert.ok(
  !prompt.includes('"text": "a note') &&
    !prompt.includes('"text": "new words (a note') &&
    !prompt.includes('a note\'s "text"'),
  'nor is text said to hold a note’s words, in a reply, in the board JSON or in her formatting rules: they are body',
);
assert.ok(
  !prompt.includes('or what a recording was written out as,') && !prompt.includes("a recording's text"),
  'nor is text said to hold what a recording was written out as, nor a font’s sample: they are transcript and sample',
);
for (const says of [
  'never send its whole "text", "sample", "transcript" or "body" in an "edit"',
  "a note's bold title above its body, the title of a checklist, doc, canvas or link, or what a memo, video or Spotify card is called.",
  'In the board JSON, in "add" and in "edit" it is always "title". "text" is never a title. It is only the text of a big title, a shape or a wireframe Text card: a font card\'s sample is its "sample", a voice memo\'s or a video\'s transcript is its "transcript", and a note\'s body and a doc\'s body are "body". "name" is never a title either.',
  'SPOTIFY: a Spotify card is a song, album, playlist, podcast or artist the person put on the board for its feel. Its "by", "album", "released" and "seconds" (its length) come from Spotify\'s own page and may be missing. Its "genres", "moodTags" and "about" (a short background from Wikipedia) are there only when the person had it looked up, and so are its "lyricThemes", the themes you took from its lyrics then. The lyrics are not kept, so never quote or guess a line of them. You can\'t hear it, so take its feel from those words and its title.',
  'DUE: a note or a checklist can have a "due" ("YYYY-MM-DD", or "YYYY-MM-DDTHH:MM" when a time matters)',
  'In the board JSON a card\'s "due" is that day or time.',
  'short keywords kept apart from its body (shown as #chips)',
  '"Image" {h, img: "what image goes here"}',
  "Keep a note's body short (under 20 words).",
  'FORMATTING: a note\'s "body" may use a little Markdown.',
  'a note\'s or a Doc\'s "tags" are its tags, not part of its "body"',
  'Never write #tags into a note\'s or a Doc\'s "body"; put them in "tags".',
  'In the board JSON a note\'s "body" shows its formatting the same way.',
  'put it on the board as one "doc" card, not only in the chat: its title in "title" and its body in "body"',
  'put the item\'s title in "title", the description in "body", its labels or tags in "tags", and its number or id in "label". In the board JSON, in "add" and in "edit", "label" is that little handwritten label above a card, and "tags" are the keywords: there is no "tag" key.',
  'NAMES: a colour, a section, a collection or a screen can have a "name": what a colour is called, the words on a section\'s tab, a collection\'s heading, a screen\'s name. In the board JSON, in "add", in "edit", in "collections" and in "screens" it is always "name". "text" is never a name, and "label" is never a colour\'s name: it is only the handwritten label (see TAGS). A card of any other kind has no "name".',
])
  assert.ok(prompt.includes(says), `she is told: ${says}`);

// when to answer with a chart: a note for each box with a key, wires of a kind, words only where the way splits, and the
// cards named in charts with a shape and no place
const chart = prompt.slice(prompt.indexOf('\nCHARTS:') + 1).split('\n')[0] ?? '';
assert.ok(chart.startsWith('CHARTS:'), 'she is told when to answer with a chart');
for (const says of [
  'when what they ask about is a process, a flow, how something moves or is approved, a team, a site map or anything made of parts, answer with a chart they can read and edit, all in this one reply',
  'Add a note for each box, each with a "key" and a short "title"',
  'Join them with "connect" by key: "kind": "flow" for a step to the next and "kind": "hierarchy" from the whole to its part',
  'Put words on a wire ("label") only where the way splits, such as the condition for each branch, and "dash": true for an optional path',
  'Then list the cards in "charts" with their shape and a name',
  'Give the cards of a chart no "x" and "y": the app lays them out evenly and puts a section with the name round them',
  'To tidy a chart that is already on the board, list its cards\' ids in "charts" with no "name", and move nothing yourself',
  'To add to a chart that is already on the board, give the new notes a "key", join each to the card it follows in "connect" (the key and the card\'s id), and list every card of the chart in "charts": the ids of the ones that are there and the keys of the new ones',
  'so the app lays all of them out again and its section grows to hold them',
  // swim lanes: when, who each lane is, where a step goes, what a handoff is, where the words and the dash go, what the name is
  'When it is a process, or work that passes between people or teams, draw it as swim lanes instead: "shape": "lanes"',
  'a lane for each person or team, in the order the work first reaches them, a lane that only some cases go through, such as an escalation, last, each with the "name" of who it is and the "cards" that are their steps',
  'The app draws each lane as a section named for them, all the same width',
  'so a handoff runs from one lane into the next column of another',
  'Put each step in the lane of whoever does it, once, a note titled Start first and one titled End last',
  'join the steps by key with "kind": "flow", across lanes wherever the work is handed over',
  'Put words on a wire only where the way splits, and make the wire to a step that can be skipped "dash": true',
  'A lanes chart\'s "name" is a title above the lanes, with no section round them',
  'A flow of steps nobody in particular does stays "flow"',
  'To redraw or add to lanes that are on the board, list a lane for each of its sections, named as it is, with the ids of every card in it, its steps and the parts hung from them, and the keys of the new ones, so no card is left outside the lane that held it, and the app moves each card into the lane you list it in',
  "a list, a plan or a moodboard is no chart, and nor are an app's screens, which are WIREFRAMES",
  'Draw only notes and wires, which they can change',
])
  assert.ok(chart.includes(says), `for a chart she is told: ${says}`);

// the two lines either side of it say what a chart is not: "screens" is for an app's screens and how a person moves between
// them, not for any flow, and "steps" are a chart's, so no collection is offered for them
assert.ok(
  prompt.includes(
    'when they ask for wireframes, screens, mockups, an app\'s screens and how a person moves from one to the next, or an app layout, ALWAYS use "screens"',
  ),
  "screens are for an app's screens",
);
assert.ok(!prompt.includes('mockups, a flow or an app layout'), 'a flow is no longer a wireframe');
assert.ok(
  prompt.includes('Prefer collections for grouping (screen states, themes)'),
  'collections group states and themes',
);
assert.ok(!prompt.includes('themes, steps'), 'and no longer steps');

// two sketches, sections or screens that share the part of their name before " · " are alternatives: asked about before a
// build, with a button for each, and a selection of one of them answers it
const alternatives = prompt.slice(prompt.indexOf('\nALTERNATIVES:') + 1).split('\n')[0] ?? '';
assert.ok(alternatives.startsWith('ALTERNATIVES:'), 'she is told of alternatives');
for (const says of [
  'sketches, sections or screens whose names share the part before " · " ("Sign in · option A" and "Sign in · option B") are alternatives of one thing',
  'When they ask you to build or prototype and neither the request nor the selected cards say which one, don\'t build and don\'t guess: ask in "say" which one, with a "next" button for each',
  'Selecting one of them answers it.',
])
  assert.ok(alternatives.includes(says), `for alternatives she is told: ${says}`);

// she may guess names for sketches she was shown a picture of that have none: at most three, only ones she was shown, said
// in her words (the app offers one button for them all), and before a build she also asks for
assert.ok(
  prompt.includes('"nameSketches": [{"strokes": ["the ids of one sketch\'s strokes, exactly as listed"], "name":'),
  'the reply format has the key',
);
const names = prompt.slice(prompt.indexOf('\nSKETCH NAMES:') + 1).split('\n')[0] ?? '';
assert.ok(names.startsWith('SKETCH NAMES:'), 'she is told of sketch names');
for (const says of [
  'an entry of type "sketch" with no "name", or a section with "strokes" and an empty name',
  'you may guess what it is in "nameSketches" (at most 3): that sketch\'s "strokes" exactly as listed, and a short name',
  "A picture is named after its sketch, or after its first stroke's id when it has no name.",
  'Never guess for a sketch you were not shown.',
  'Say in "say" what you guessed, as a guess',
  'the app offers one button that names them all',
  'don\'t name it yourself with "edit" unless they ask.',
  'When you also build, say your guesses in "say" before you build.',
])
  assert.ok(names.includes(says), `for sketch names she is told: ${says}`);

const library = prompt.slice(prompt.indexOf('"library" is their whole Fenmyr'));
for (const says of [
  `"boards": {"create"} makes an empty board for each name (up to ${MAX_MADE})`,
  'cards in the same reply still go on the board they asked from',
  '"projects": {"create"} only opens the New project dialog',
  'nothing exists until they do, so say you have opened it, never that you made the project',
  'The app adds a line saying what it made',
  'Moving a board into a folder that doesn\'t exist yet creates it, in the project you name in the move\'s "project"',
  '"file" and "move" never make a project: one you name must already be in "library"',
  'offer to start it; a yes leads to "projects": {"create"}',
  "a folder that isn't there is left out, never made",
  'in "move" a project you name is the only one looked in, and the folder is made there when it is missing',
])
  assert.ok(library.includes(says), `she is told: ${says}`);
assert.ok(!library.includes('creates the project'), 'filing a folder into a project is no longer said to make it');
assert.ok(
  prompt.includes('("timer", "stopTimer", "animate", "boards", "folders", "projects"), just do it'),
  'she makes them herself rather than pointing at the slash commands that do the same',
);
const git = prompt.slice(prompt.indexOf('\nGIT:'), prompt.indexOf('\nCONTROLS ON PROTOTYPES:'));
for (const says of [
  'when "git" is missing say you can\'t see that repo\'s state yet, never guess',
  'with "project" when it is not this board\'s project',
  "all the project's prototypes and its boards, except the boards in its Not synced folder, which stay on this computer",
  'any picture over 25 MB, which stays on the computer it was added on',
  '"boardsToCommit" (how many of its boards changed',
  "never say it's done",
])
  assert.ok(git.includes(says), `on a board that is no prototype she is told of git: ${says}`);
assert.ok(!git.includes('never takes a board'), 'a project’s commit is no longer said to leave its boards out');
console.log('myraPrompt: ok');
