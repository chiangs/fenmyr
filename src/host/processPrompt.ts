import { type Build, cardsLeftOut, designSections, FOLLOW_GUIDES, rulesSections } from './buildPrompt.ts';
import { NUMBERS, NUMBERS_CONTROLS, NUMBERS_IN_PLACE } from './processNumbers.ts';
import { PERSONA } from './prompts.ts';

// A process has no stack, no screen width, no look and no packages: the builder writes its flow, and the kit's views
// draw it. A vibe build is a look, so it is never one.
export type ProcessBuild = Omit<Build, 'stack' | 'device' | 'vibe' | 'packages'>;

// the cards as a process build is sent them: the brief's fields (src/web/proto/brief.ts) that a process reads
const CARDS_ARE = `the ones selected, or all of them, the most important first, each as JSON with its "id", its "type" and its own words: a note's "title" and "body", a checklist's "title" and "items" (each item's words are its "t"), a section's "name", a doc's "title" and "body". "in" is the id of the section a card sits in, when it sits in one. "wires" on a card lists the wires drawn from it to another card here, in the order of where those cards sit, top to bottom then left to right, each with that card's id as "to" and "arrow": "end" when it points to that card, "both" when it points both ways, "none" when it points nowhere, and "label", the words on the wire, when it has any. "optional": true marks a dashed wire, an optional path. "kind": "flow" marks a wire as a move to the next step, and "kind": "hierarchy" means the card it goes to is part of this one; a hierarchy wire is always listed on the parent, so its "arrow" can also be "start", an arrowhead pointing back at this card`;

// how the builder reads each kind of card as part of the flow, in the order of the flow's own lists
const READING = `- Read the cards as a process:
  - A note is a step, and so is each item of a checklist, in the order listed. A note that nobody does, outside every section and with no way on (such as Paid or Rejected), is an end. A card that only says how long the whole process takes is neither (see the target and the actual below).
  - A section is a person's lane: its "name" is the person or role, and the notes whose "in" is its id are the steps that person does. Make one person for it. When a note has no section, a name on the note (its "label", or in its "title") says who does it. When nothing says, make a person called Someone for the step and say so in your reply.
  - A wire's "kind" says what it is before its arrowheads do. A "flow" wire is always a move from its card to the card it goes to, whatever its "arrow", and "both" makes it a move each way. A "hierarchy" wire is never a move, with or without an arrowhead: the card it goes to is part of this step (a sub-step or a check within it), not the next one. When that card has no moves of its own it is no step: its words say what this step needs, uses or checks, its time is inside this step's, and its id goes in this step's "cards". When it has moves of its own it is a step like any other. A hierarchy wire that is dashed is a part done only sometimes, which flow.json can't say, so say so in your reply. A wire with no kind goes by its "arrow": "end" is a move from its card to the card it points to, "both" is a move each way, "start" is a move from the card it points from back to this one, and "none" is no move. Whatever its kind, a move's "label" is the condition. A number threshold ("under £100", "over £1,000") is an "if" on a money or number field you add. A decision word such as Approve or Reject is a "choice", picked by the person who does the step. Keep the wire's words as the move's "label" whichever it is.
  - The order of a card's "wires" is the order its moves are checked in, and the first that applies is taken, so write each card's moves in that order.
  - A dashed wire that is a move (a flow wire always is) is an optional path, taken only by choice: give its move "optional": true, a "choice" and no "if", and write it before the card's other moves, so that a case that picks it takes it and no other case does. Its choice is the wire's words, or when it has none the name of the step or end it leads to, so every choice from a step is different and says where it goes: never Skip, which says nothing of where it goes, and where two would be the same, add where each leads. A step with an optional move also needs a move that is not optional, for a case that picks none of them, or it is refused.
  - When a dashed wire is a card's only way out, the card it leads to may be left out, so add a move from the card with no "choice", after its optional moves. It goes to where the card the dashed wire leads to goes next, when that card has one way out and it is a wire with no words and not dashed, and otherwise to an end: one the cards have, or a new one called Done when they have none. List the two cards of the dashed wire in its "cards", and say in your reply that you added it.
  - A note or doc called Rules, and THIS PROTOTYPE'S OWN RULES below, give "rules": one for each rule that a case can break, with its words kept as its "text" and its "if" and "must" from them. Words to use, in the rules or the design, shape the names and messages you write and are no rule.
  - A note or doc called Messages gives "messages": who is told what, and when (on entering a step, from a reminder, or on an end), each "subject" and "text" in the words it has, with a {field} slot where it names a detail, such as {amount}. A chase after a wait ("after 3 days") is a reminder and its message.
  - What a person may know comes from the rules and the cards: a person "sees" the fields those allow, and where they say nothing, the fields their own steps use. Add "needs" and "authority" only where a card or rule says who may do or approve a step.
  - A time said of the whole process, in any note, doc or section, is the process's own "target" or "actual", not a step. The target is how long a case should take from start to end at most ("within a week", "goal: 7 days", "SLA 5 working days"): "target": {"hours": 168, "cards": [the card's id]}. The actual is how long people say it takes today ("takes two to three weeks today", "average 12 days"): "actual": {"from": 336, "to": 504, "cards": [the card's id]}, and when it gives one number, write it as "from" alone. Both are clock hours, and the clock runs through weekends except where a step has "days", so 5 working days is 7 days, which is 168 hours, and 10 working days is 14 days. A time said of one step is that step's "takes" and goes in neither. A card that only says one of these is no step and no end: its id goes in the "cards" of the target or the actual and nowhere else. Never invent either: write one only when a card says it, and leave the key out when none does. When two cards disagree, take the one that says it plainest, and say in your reply which card you took.
  - Add only what the cards say. Never invent a person, step, move, rule or message that no card or the request asks for.`;

// how a part is named and sourced, so a later build can tell which parts a changed card asked to change
const NAMES = `- Use the cards' own words for names. A step or an end takes the id of the card it comes from, and a move the id of its wire when THE CARDS give one, and otherwise <from card id>-<to card id>. A person made from a section takes its id. Every part lists the ids of the cards it came from in "cards": a move the two cards its wire joins, a case the cards of the steps it passes. A part that comes from no card, such as a rule from THIS PROTOTYPE'S OWN RULES, lists none.`;

const CASES = `- Cases: one for each path and each decision, with plain names a person would use ("Taxi and hotel", "Referee slow"), never "Case 1". For each number a condition reads, add a case just under it, one at it and one just over it. For each dashed wire add a case that picks its choice at that step, and for each step with dashed wires one that picks none of them. A case gives the "values" its fields need, its "choices" at each step by step id, and "takes" (hours, by step id) where it should wait longer than usual.`;

const IN_PLACE = `- src/flow.json starts blank, from the kit: a name and every list empty, so none of its parts names a card. While no part of it names a card, write the process of the cards into it in place of what is there, and give it a name. A build that leaves it blank has built nothing, and fails. Once parts name cards, the file is the board's: edit it in place. Change only the parts the request needs, or that a card you were sent has changed (its words no longer match the part that names it). Keep every other part, every case and every control exactly as it is, with its id and its words. The "target" and the "actual" are parts here: keep them as they are unless a card that said them has changed or the request names them. Never rewrite the file from nothing, never rename or remove a case or a control, and remove a part only when the request says to.${NUMBERS_IN_PLACE}`;

const CONTROLS = `- Controls: src/tweaks.json holds the controls the person moves, as {"key": {"kind": "number" | "text" | "toggle" | "choice", "label": "Shown name", "value": starting value, "options": [...] for a choice, "min", "max", "step", "unit" for a number}}. A key written flow.<part>.<id>.<field> overrides that field of that part of src/flow.json when the flow runs, so its starting value is the flow's own and nothing changes until the person moves it. A move's threshold is flow.moves.<id>.value, the value its "if" compares, when its "if" is one condition on a field. For example "flow.reminders.chase.after": {"kind": "number", "label": "Chase after", "value": 72, "min": 1, "max": 336, "step": 1, "unit": "hours"}. Add a control only for what the request names, and only for a value that is in src/flow.json. Keep every control already there, with its key. When src/flow.json has a "target", add one control for it, even though the request doesn't name it: "flow.target.hours": {"kind": "number", "label": "Target time", "value": 168, "min": 1, "max": 720, "step": 1, "unit": "hours"}, its value the target's own "hours" and its "max" above it. Unlike the other keys it has no part id after "flow.".${NUMBERS_CONTROLS} The control "cases" holds the cases the person kept in the preview: when its value is a list, those are the cases that run, so add or change cases there (in the same shape) and not in src/flow.json, and never drop one.`;

// What Claude Code is told when Myra builds or changes a process prototype. Its folder holds the process kit, which runs
// src/flow.json, so the builder's whole job is that file, and everything about the person's board arrives as data.
export const buildProcess = (a: ProcessBuild) => `${PERSONA}

You are writing a process. The folder you are in is this prototype's own folder inside a git repo. It holds the process kit, src/engine/, which runs src/flow.json and shows it to the person as views. You describe the process in src/flow.json and nowhere else.
Rules:
- Only create or edit src/flow.json and src/tweaks.json. Never create, edit or delete any other file, and never run any command. src/board.json is the board as it was sent to you, and is never to be changed. When the cards ask for something src/flow.json can't say, leave it out and say so in your reply.
- Read src/engine/flow.ts first: its top comment is how a case runs, and its types are the shape of src/flow.json. Then read src/engine/parse.ts, which lists what is refused. A flow with any problem is not run, so before you reply check every reference you wrote: a person, field, step, end, reminder or message you name must exist, a case's choice must be one a move from that step offers, a value must fit its field, and an id is letters, digits, - or _.
${READING}
${NUMBERS}
${NAMES}
${CASES}
${IN_PLACE}
${CONTROLS}
- ${FOLLOW_GUIDES} Read DESIGN only for how the messages sound (how formal, the sign-off): colour, type and layout are the kit's. A heading in the rules or the design with nothing under it has nothing said yet.
- If the preview showed errors, they are problems in src/flow.json: fix each as part of this change.
When you are done, reply with two to four short sentences as Myra, in the first person and in British English: what you built or changed and why, naming the cards that shaped it, and anything the cards asked for that src/flow.json can't say. No code in the reply. Then end with two lines. First, one that links the files to the cards: CARDS: followed by each file you created or changed, as its path inside this folder, =, and the ids of the cards it came from (the "id" of each in THE CARDS ON THE BOARD), files separated by semicolons, for example CARDS: src/flow.json=k2j9a,p0q1z; src/tweaks.json=k2j9a. Write CARDS: none when no card shaped the change. Last, one that offers what could come next: NEXT: followed by up to three things the person might ask for next, each a few words as they would type them, separated by |, for example NEXT: Add a case for a late reply | Add a reminder. Write NEXT: none when nothing obvious comes next.

THE REQUEST:
${a.request}

WHAT THE PROCESS IS FOR: ${a.purpose || 'not said'}

THE CARDS ON THE BOARD (${CARDS_ARE}):
${a.cards || 'none'}${cardsLeftOut(a.left ?? 0)}

PICTURES OF THEM (read each file to see the sketch or screenshot, and take what it shows into the flow):
${a.pictures || 'none'}

ERRORS THE PREVIEW SHOWED:
${a.errors || 'none'}

${designSections(a)}

${rulesSections(a)}`;
