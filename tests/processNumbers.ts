// What the builder and Myra are told of the numbers a simulation is made from: where each is found and how it is written, that
// "takes" is the time a step takes and "handles" a limit, that work and a wait are told apart and people are a count, that
// nothing is made up, and that a number the request gave is no guess; Myra knows them in two sentences and asks for them in
// one question. The numbers a request says and the plain names of the controls are worked out here too. What a build
// does to them is in unaskedNumbers.ts. In Node, with no app.
import assert from 'node:assert';
import { MYRA_NUMBERS } from '../src/host/processNumbers.ts';
import { buildProcess } from '../src/host/processPrompt.ts';
import { ask } from '../src/host/prompts.ts';
import { hasFigure, hasShare, hasTime, numbersIn, timesIn } from '../src/kit/process/engine/requestNumbers.ts';
import { ownKnobLabel } from '../src/web/proto/knobNames.ts';
import { checks } from './support/checks.ts';

const c = checks();

const prompt = buildProcess({
  request: 'Build it.',
  purpose: '',
  cards: '[]',
  errors: '',
  design: '',
  myra: '',
  boardDesign: '',
  boardRules: '',
  ignoreRepo: { rules: false, design: false },
  pictures: '',
});

await c.check('the builder is told where each number is found and how it is written', () => {
  for (const says of [
    '"6 ideas a week" is "volume": {"perWeek": 6, "one": "idea", "many": "ideas", "cards": [the card\'s id]}',
    "with the board's own word for one and for several",
    '("Sent back, 35%": the move\'s "choice" is "Sent back", its "share" is {"of": 0.35, "cards": [the id of the card the wire is listed on]}',
    'its "label" keeps the wire\'s words "Sent back, 35%"',
    '("about a third are sent back": a "share" {"of": 0.33, "cards": [that card\'s id]}',
    'what the choices of a step say never adds up to more than 1',
    '("handles 3 a week", "can do 3 a day", "has time for 8 a week"): the person\'s "handles": {"cases": 3, "per": "week", "cards": [the card\'s id]}',
    '"meets": {"everyWeeks": 4, "upTo": 10, "cards": [the card\'s id]}',
    '("Legal has 2 people", "two reviewers"): "people": {"count": 2, "cards": [the card\'s id]}',
    '("works 08:00 to 16:00", "part-time, mornings only"): "hours": {"from": 8, "to": 16, "cards": [the card\'s id]}',
    'leave it out when none says (the app takes 09:00 to 17:00 and marks it a guess), and a day off is the step\'s "days"',
    'A person has one of the three, never two, and says nothing of any when no card does',
    '("claims are £20 to £900", "a third are urgent"): the field\'s "mix"',
    '{"from": 20, "to": 900, "cards": [the card\'s id]}',
    'A card that only says one of these is no step and no end',
  ])
    assert.ok(prompt.includes(says), `the builder is told: ${says}`);
});

await c.check('the builder is told when the cases come in, and whose hours the app takes when no card says', () => {
  for (const says of [
    '"round the clock", "24/7", "at any hour", "any time", "overnight", "at weekends") is the volume\'s "arrive": {"at": "always", "cards": [the card\'s id]}',
    '"in office hours" or "in the working day" is {"at": "office", "cards": [the card\'s id]}',
    'leave it out when no card says, and the app takes the hours of the first person on the main path who is not a system, or the office day when there is none, and marks it a guess',
    'A request that says it gives it "cards": [] and "source": "request", as it does for the other numbers',
  ])
    assert.ok(prompt.includes(says), `the builder is told: ${says}`);
});

await c.check(
  'the builder is told every step has a time, and writes who gave it only when a card or the request did',
  () => {
    for (const says of [
      'every step has a "takes" in hours',
      'When a card gives it, in the step\'s own card or a note about it, write which card gave it beside the time: "takesSaid": {"cards": [that card\'s id]}',
      'When nothing gives it, write the "takes" you think likely and leave "takesSaid" out, so the app marks the time a guess',
      'The Start step\'s "takes" of 0 is given by the card titled Start: "takesSaid": {"cards": [its id]}',
      '"Triage takes 2 hours" is "takes": 2 on the step, with "takesSaid" naming that card',
    ])
      assert.ok(prompt.includes(says), `the builder is told: ${says}`);
  },
);

await c.check(
  'the builder is told "takes" is how long a step takes and "handles" a limit, with an example of each',
  () => {
    for (const says of [
      '"Takes a day" and "turnaround is a day" are how long a step takes, its "takes" in hours (24), with no "work", and never a limit',
      '"Handles", "can do" and "has time for" so many a day or a week is a limit, which is the person\'s "handles"',
      '"Triage takes 2 hours" is "takes": 2 on the step',
      '"Triage handles 3 a day" is "handles": {"cases": 3, "per": "day", "cards": [...]} on the person, and no "takes"',
    ])
      assert.ok(prompt.includes(says), `the builder is told: ${says}`);
  },
);

await c.check(
  'the builder is told work from a wait, and to write work and people only when a card or the request does',
  () => {
    for (const says of [
      'How much of a step is work, when a card says it: "work" in hours, with "workSaid": {"cards": [that card\'s id]} as for "takes"',
      '"Triage takes 2 hours of work" or "2 hours of someone\'s time" is "work": 2, and "takes": 2 when nothing else says how long the step takes',
      '"Waits two days for the supplier" is "takes": 48 and "work": 0, a wait that keeps nobody busy',
      'A card that says all of a step is someone\'s work ("all of the review is work", "someone is on it the whole two days") is "allWork": true with "workSaid": {"cards": [that card\'s id]}, and never with "work"',
      'one of the role\'s people is busy for all of the step\'s "takes", whatever it is',
      'A request that says all of a step is work ("assume the review is all work", or "all of it" for how much of the review is work) gives "allWork": true in the same way',
      'Leave these out when no card or the request says how much is work, as "people" when none says how many',
      '("assume 6 a week", "triage takes 2 hours", "2 hours of work")',
      '("takesSaid": {"cards": [], "source": "request"} for a step\'s time, and "workSaid" the same for its work)',
      'a number that no card and nothing in the request gave is taken off the file, a "work" of 0, an "allWork" and a "takesRange" too',
    ])
      assert.ok(prompt.includes(says), `the builder is told: ${says}`);
    assert.ok(!prompt.includes('waits two days" are how long a step waits'), 'a wait is no longer only a time');
  },
);

await c.check(
  'the builder is told never to make a number up, and how a number only the request gave is written',
  () => {
    for (const says of [
      'Write a number only when a card or the request says it, and leave its key out when none does',
      'the app works out what is missing and marks it a guess, so never write one to fill a gap',
      '"cards": [] and "source": "request", so it is not called a guess',
      'and only when the request says that figure',
      'never write "source" for one a card says, and never invent a number for either',
      'and a step\'s time keeps its "takes" and loses its "takesSaid"',
    ])
      assert.ok(prompt.includes(says), `the builder is told: ${says}`);
  },
);

await c.check('a change build keeps the numbers in place, and the controls that set them are named', () => {
  assert.ok(
    prompt.includes(
      'The numbers are parts here too ("volume", every step\'s "takes", "takesSaid", "takesRange", "work", "allWork" and "workSaid", every "mix", "share", "handles", "meets", "people" and "hours")',
    ),
  );
  for (const key of [
    'flow.volume.perWeek',
    'flow.moves.<id>.share',
    'flow.people.<id>.handles.cases',
    'flow.people.<id>.meets.upTo',
  ])
    assert.ok(prompt.includes(key), key);
  assert.ok(prompt.includes('add one only when the request names it'));
});

const base = {
  request: 'what do you read here?',
  boardJSON: '{"prototype":{"stack":"react","kind":"process"}}',
  style: { name: 'Myra', chat: 'normal' as const, emoji: true },
  commands: undefined,
  confirmed: false,
  mobbin: false,
  higgs: false,
  web: false,
  vaultNotes: [],
  vaultTasks: undefined,
  canVault: false,
  files: [],
  plan: undefined,
  prototype: true,
  process: true,
};

await c.check(
  'Myra knows the numbers for what they are in two sentences, may ask for them once, and builds without them',
  () => {
    assert.equal(MYRA_NUMBERS.trim().split(/\.\s+(?=[A-Z])/).length, 2, 'two sentences');
    const on = ask(base);
    const reading = on.slice(on.indexOf('PROCESS BOARD:'), on.indexOf('\nGIT:', on.indexOf('PROCESS BOARD:')));
    for (const says of [
      'how many come in and what they are called ("6 ideas a week")',
      'how long a step takes ("triage takes 2 hours")',
      'how often a choice is made (on a wire, "Sent back, 35%", or in a card about the step)',
      '("Legal handles 3 a week", "can do 3 a day")',
      '("every 4 weeks, up to 10 ideas")',
      'how many people they are ("Legal has 2 people")',
      'how much of a step is work ("triage is 2 hours of work", all of it in "someone is on it the whole two days", and none in "waits two days for the supplier")',
      '"takes a day" is how long a step takes and never a limit',
      'before a first build, when people share cases and no card says how many come in, what they can take on, how many people do a step or how much of it is work, ask for them once, in one question and never as a list of demands',
      'put what they answer in the build request as theirs, and build without them when they let it go',
    ])
      assert.ok(reading.includes(says), `Myra is told: ${says}`);
    assert.ok(
      !ask({ ...base, process: false }).includes('how many come in and what they are called'),
      'a screens board is not',
    );
  },
);

await c.check('the numbers of a request are read in digits, words, percentages and parts of a whole', () => {
  const said = numbersIn('Assume 6 ideas a week, £1,200 claims, 2.5 a day, 35% sent back and about a third declined');
  for (const n of [6, 1200, 2.5, 0.35])
    assert.ok(
      said.some(x => Math.abs(x - n) < 1e-9),
      `${n}`,
    );
  assert.ok(hasShare(said, 0.35) && hasShare(said, 0.33) && !hasShare(said, 0.5));
  assert.ok(hasFigure(numbersIn('six a week, a dozen a day'), 6) && hasFigure(numbersIn('a dozen'), 12));
  assert.ok(hasFigure(numbersIn('they meet monthly'), 4) && hasFigure(numbersIn('every other week'), 2));
  assert.ok(hasShare(numbersIn('half are sent back'), 0.5) && hasShare(numbersIn('two thirds'), 0.667));
  assert.ok(hasShare(numbersIn('35 per cent'), 0.35) && !hasFigure(numbersIn('constructor'), 0));
  assert.ok(!hasFigure(numbersIn('Build it'), 6));
});

await c.check('the lengths of time a request says are read in hours, each way they could be meant', () => {
  const said = (text: string, hours: number) => hasTime(timesIn(text), hours);
  assert.ok(said('triage takes 2 hours', 2) && said('takes a day', 24) && said('48h', 48));
  assert.ok(said('triage is 2 hours of work', 2) && said('2 hours of someone’s time', 2), 'a length of work');
  assert.ok(said('half a day’s work', 12) && said('90 minutes of work', 1.5));
  assert.ok(said('half an hour', 0.5) && said('about 1.5 days', 36) && said('a fortnight', 336));
  assert.ok(said('two to three weeks', 336) && said('two to three weeks', 504), 'both ends of a range');
  assert.ok(said('5 working days', 120) && said('5 working days', 168), 'the clock runs through the weekend');
  assert.ok(said('3 working days', 101), 'to within a hundredth');
  assert.ok(!said('takes 2 days', 2) && !said('Build it', 24) && !said('6 ideas a week', 6));
});

await c.check(
  'a day or a week of work is also the role’s working day or week, and a step’s time is only the clock’s',
  () => {
    const office = { day: 8, week: 40 };
    const said = (text: string, hours: number, units?: { day: number; week: number }) =>
      hasTime(timesIn(text, units), hours);
    assert.ok(said('Legal review is 2 days of work', 16, office) && said('Legal review is 2 days of work', 48, office));
    assert.ok(said('half a day of work', 4, office) && said('a week of work', 40, office));
    assert.ok(
      said('two to three weeks', 80, office) && said('two to three weeks', 336, office),
      'both ends of a range',
    );
    assert.ok(said('2 hours of work', 2, office) && !said('2 hours of work', 16, office), 'hours are not scaled');
    assert.ok(!said('Legal review is 2 days of work', 16), 'with no role’s hours, the clock’s alone');
    assert.ok(!said('Legal review is 2 days of work', 16, { day: 24, week: 168 }), 'a system’s day is the clock’s');
  },
);

await c.check(
  'the builder is told a day of work is the person’s working day and a day a step takes is the clock’s',
  () => {
    for (const says of [
      'A day or a week of work is the working day or week of the person who does it, 8 and 40 hours for someone who works 09:00 to 17:00 on weekdays',
      'a system\'s is a clock day: "2 days of work" by an office role is "work": 16 and "a week of work" is 40, while "takes 2 days" is still "takes": 48',
    ])
      assert.ok(prompt.includes(says), `the builder is told: ${says}`);
  },
);

await c.check('the controls that set the numbers are named plainly, and a key that is not one has no name', () => {
  assert.equal(ownKnobLabel('flow.target.hours'), 'Target, in hours');
  assert.equal(ownKnobLabel('flow.volume.perWeek'), 'How many come in a week');
  assert.equal(ownKnobLabel('flow.volume.weeks'), 'How many weeks they come in');
  assert.equal(ownKnobLabel('flow.moves.triage-detail.share'), 'How often triage detail is chosen');
  assert.equal(ownKnobLabel('flow.people.legal.handles.cases'), 'Legal: cases handled');
  assert.equal(ownKnobLabel('flow.people.legal.handles.per'), 'Legal: handled a day or a week');
  assert.equal(ownKnobLabel('flow.people.lane-hr.meets.everyWeeks'), 'Hr: weeks between meetings');
  assert.equal(ownKnobLabel('flow.people.board.meets.upTo'), 'Board: cases taken at a meeting');
  // and those What this assumes sets beside them
  assert.equal(ownKnobLabel('flow.steps.triage.takes'), 'Triage: hours it takes');
  assert.equal(ownKnobLabel('flow.steps.triage.work'), 'Triage: how much of it is work');
  assert.equal(ownKnobLabel('flow.steps.triage.takesRange.from'), 'Triage: quickest of 8 in 10 visits, in hours');
  assert.equal(ownKnobLabel('flow.steps.triage.takesRange.to'), 'Triage: slowest of 8 in 10 visits, in hours');
  assert.equal(ownKnobLabel('flow.people.legal.people.count'), 'Legal: how many people');
  assert.equal(ownKnobLabel('flow.people.legal.hours.from'), 'Legal: starts work, hour of the day');
  assert.equal(ownKnobLabel('flow.people.legal.hours.to'), 'Legal: stops work, hour of the day');
  assert.equal(ownKnobLabel('flow.office.from'), 'Office day starts, hour of the day');
  assert.equal(ownKnobLabel('flow.office.to'), 'Office day ends, hour of the day');
  for (const key of [
    'flow.volume',
    'flow.steps.a.by',
    'flow.steps.a.constructor',
    'flow.office',
    'flow.people.a.handles',
    'flow.moves..share',
    'cases',
    'flow.constructor',
    'flow.people.a b.handles.cases',
  ])
    assert.equal(ownKnobLabel(key), undefined, key);
});

c.done();
