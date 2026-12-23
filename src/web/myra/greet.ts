import type { SlashCommand } from '../../shared/ops.ts';
import { startTourHere } from '../app/tour.ts';
import { type Bounds, fit } from '../canvas/handles.ts';
import { applyView, glideView } from '../canvas/view.ts';
import { $ } from '../core/dom.ts';
import { appState, session } from '../core/state.ts';
import { type DueItem, dueAnnounce, dueDate, dueHeld, dueJump, dueText, readIndex, slashDue } from '../features/due.ts';
import { slashFind, slashTag } from '../features/find.ts';
import { slashTemplate, templateEntries } from '../features/templateList.ts';
import { slashTimer } from '../features/timer.ts';
import { zoomFit } from '../panels/zoomMenu.ts';
import { settings } from '../settings/settings.ts';
import { ANIMS, slashAnimate } from './anim.ts';
import { bdNow, dayKey, slashBirthday } from './birthday.ts';
import type { SayAction } from './say.ts';
import { reply, say } from './say.ts';
import { slashBoard, slashFolder, slashProject } from './slashMake.ts';
import { tidyNotes } from './tidyNotes.ts';
import { slashVibe } from './vibe.ts';

type GreetContext = { why: string; firstToday: boolean; now: Date; name: string };
type GreetLine = { text: string; acts?: SayAction[] } | null;
type Greeter = { id: string; order: number; line: (ctx: GreetContext) => GreetLine };

// ---------- Myra's greeting: a small registry, so a feature can add a line to it without its own timer ----------
// greeter(id, order, ctx => ({ text, acts? }) | null): lines are quick and read only what is already in memory (never scan boards). greet() runs when the app opens, and again on the first focus after midnight.
// ctx: { why: 'start' | 'newday', firstToday: true on the first greeting of a calendar day, now: Date, name }. daily(id) is true once per calendar day, for anything that should only be said once a day.
const GREETERS: Greeter[] = [];
export const greeter = (id: string, order: number, line: Greeter['line']) => GREETERS.push({ id, order, line });

export function daily(id: string) {
  const k = `fenmyr:daily:${id}`,
    t = dayKey(bdNow());
  try {
    if (localStorage.getItem(k) === t) return false;
    localStorage.setItem(k, t);
    // ignores on purpose: storage can be blocked or full; a daily line then shows again, rather than never
  } catch (_e) {}
  return true;
}

let greetDay = '';

export function greet(why: string) {
  const ctx = { why, firstToday: daily('open'), now: bdNow(), name: settings.name || '' };
  greetDay = dayKey(ctx.now);
  const lines: NonNullable<GreetLine>[] = [];
  GREETERS.slice()
    .sort((a, b) => a.order - b.order)
    .forEach(g => {
      try {
        const l = g.line(ctx);
        if (l?.text) lines.push(l);
        // ignores on purpose: a greeter that throws leaves its own line out, and the others still speak
      } catch (_e) {}
    });
  // a prototype board's chat is kept with it and starts with her own welcome, so hellos would pile up there
  const shown = settings.greet && settings.chat !== 'quiet' && lines.length && session.board?.kind !== 'prototype';
  if (shown)
    say(
      lines
        .slice(0, 3)
        .map(l => l.text)
        .join('\n'),
      9000,
      lines.find(l => l.acts)?.acts || [],
      true,
    );
  setTimeout(
    () => {
      appState.dueHold = false;
      if (dueHeld.length) {
        const its = dueHeld.splice(0);
        dueAnnounce(its);
      }
    },
    shown ? 10000 : 0,
  ); // what came due while the app was closed is said after the greeting, not over it
}
// the slash menu's groups, in the order it lists them; every command names one, so a new command can't go unplaced
export const SLASH_GROUPS = { board: 'On this board', make: 'Make something', chat: 'In this chat' } as const;
// dev: only listed in development builds; quiet: the command doesn't echo into the chat
export type SlashEntry = SlashCommand & {
  group: keyof typeof SLASH_GROUPS;
  dev?: boolean;
  quiet?: boolean;
  run: (arg: string) => unknown;
};
export let SLASH: SlashEntry[];

export const helpText = (lead = 'Here is what I can do right here, no thinking needed:') =>
  lead +
  '\n' +
  SLASH.filter(c => c.cmd !== 'help' && !c.dev)
    .map(c => `/${c.cmd}${c.arg ? ` ${c.arg}` : ''}  ${c.desc}`)
    .join('\n') +
  '\nAsk me anything else in your own words ✦';

export function glideTo(cs: readonly Bounds[]) {
  const from = { ...session.view };
  fit(cs, 200, 1.2);
  const to = { ...session.view };
  Object.assign(session.view, from);
  applyView();
  glideView(to);
}
// /learn is app/learn.ts's, which imports the tour and so can't be imported here without joining its import cycle
type Learn = { words: () => string[]; open: (asked: string) => void };
let learn: Learn | null = null;
/** Sets what /learn does: the words of the open board's chapters, and opening one or their list. */
export const whenLearn = (l: Learn) => {
  learn = l;
};
const onPrototype = () => session.board?.kind === 'prototype';
const slashClear = () =>
  onPrototype()
    ? reply('I keep one chat for each prototype, so how it was built stays in one place.')
    : $('mcNew').click();

export function initGreeting() {
  addEventListener('focus', () => {
    if (greetDay && dayKey(bdNow()) !== greetDay) greet('newday');
  });
  // the first focus after midnight
  greeter('hello', 0, c =>
    c.why === 'start'
      ? { text: `Hi${c.name ? ` ${c.name}` : ''}, it's Myra! Dump ideas with ⌘K, then ask me to sort them ✦` }
      : null,
  );

  greeter('due', 10, c => {
    // what is still due today
    if (!c.firstToday) return null;
    const day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`,
      its = Object.values(readIndex())
        .filter(it => {
          const t = dueDate(it.d);
          return t && t >= c.now && day(t) === day(c.now);
        })
        .sort((a, b) => a.t - b.t);
    const first = its[0];
    if (!first) return null;
    const bit = (it: DueItem) =>
      `“${it.n.slice(0, 40)}” ${it.d.length > 10 ? `at ${dueText(it.d).split(' · ')[1]}` : 'by tonight'}`;
    return {
      text: `${c.why === 'newday' ? `Good morning${c.name ? ` ${c.name}` : ''}! ` : ''}Due today: ${its.slice(0, 3).map(bit).join(', ')}${its.length > 3 ? ` and ${its.length - 3} more` : ''} ✦`,
      acts: [{ label: 'Show me', run: () => dueJump(first) }],
    };
  });

  SLASH = [
    // every command here is handed to Myra in her instructions (see snapshot()), so a new one only needs a desc (and an ex / opts if they help her explain it)
    {
      cmd: 'find',
      group: 'board',
      arg: '<words>',
      desc: 'Find cards that mention something',
      ex: '/find berries',
      run: slashFind,
    },
    { cmd: 'tag', group: 'board', arg: '<tag>', desc: 'Show the cards with a tag', ex: '/tag food', run: slashTag },
    {
      cmd: 'tidy',
      group: 'board',
      desc: 'Line the loose notes up in rows',
      run: () => {
        const n = tidyNotes();
        reply(n ? `Lined ${n} notes up in tidy rows ✦` : 'No loose notes to tidy ✦');
      },
    },
    {
      cmd: 'due',
      group: 'board',
      arg: '[overdue|today]',
      desc: 'List what is overdue and coming up on every board. Use /due overdue or /due today to narrow it.',
      ex: ['/due', '/due overdue', '/due today'],
      opts: ['overdue', 'today'],
      run: a => slashDue(a),
    },
    {
      cmd: 'fit',
      group: 'board',
      desc: 'Zoom to see everything',
      run: () => {
        zoomFit();
        reply('Everything is in view ✦');
      },
    },
    {
      cmd: 'timer',
      group: 'board',
      arg: '<minutes> <purpose>',
      desc: 'Start a timer, with an optional purpose. /timer stop cancels it, and /timer shows the time left.',
      ex: ['/timer 25 write the intro', '/timer 2m10s tea', '/timer 1h30'],
      opts: ['15 break', '50 focus', '5 breather'],
      run: slashTimer,
    },
    {
      cmd: 'template',
      group: 'board',
      arg: '<name>',
      desc: 'Add a template, or start a board from one',
      ex: '/template kanban',
      get opts() {
        return templateEntries().map(e => e.name);
      },
      run: slashTemplate,
    },
    {
      cmd: 'project',
      group: 'make',
      arg: '[name]',
      desc: 'Start a project and choose how its first board begins',
      ex: '/project Garden',
      run: slashProject,
    },
    {
      cmd: 'folder',
      group: 'make',
      arg: '[name]',
      desc: 'Add a folder to this project',
      ex: '/folder Ideas',
      run: slashFolder,
    },
    {
      cmd: 'board',
      group: 'make',
      arg: '[name]',
      desc: 'Add a board to this folder and open it',
      ex: '/board Backlog',
      run: slashBoard,
    },
    // quiet: a reading's ask puts the person's line in the chat itself, and the instant answers do the same.
    {
      cmd: 'vibe',
      group: 'make',
      arg: '<what to make>',
      desc: 'Make a prototype from the mood of the board',
      ex: '/vibe landing page',
      quiet: true,
      run: slashVibe,
    },
    {
      cmd: 'birthday',
      group: 'chat',
      desc: '(demo, temporary) play the birthday celebration; /birthday belated plays the belated one',
      dev: true,
      run: a => slashBirthday(a),
    },
    {
      cmd: 'animate',
      group: 'chat',
      arg: '<name>',
      desc: 'Make me move: a surprise, or pick one',
      ex: '/animate love',
      get opts() {
        return ANIMS.map(a => a.name);
      },
      run: slashAnimate,
    },
    {
      cmd: 'clear',
      group: 'chat',
      get desc() {
        return onPrototype() ? 'Clears nothing, since a prototype keeps one chat' : 'Start a fresh chat';
      },
      // on a prototype she answers it, and her answer reads only under the /clear it answers
      get quiet() {
        return !onPrototype();
      },
      run: slashClear,
    },
    // the tour closes the chat, so the command isn't left in it
    {
      cmd: 'tour',
      group: 'chat',
      desc: 'Take the tour: I show you around in about a minute',
      quiet: true,
      run: startTourHere,
    },
    {
      cmd: 'learn',
      group: 'chat',
      // no arg, though it takes a chapter's word: a row with one waits for words, and /learn alone opens the list
      get desc() {
        return onPrototype()
          ? 'Learn to get the best from this prototype, in short chapters'
          : 'Short chapters on prototypes, for a prototype board';
      },
      get ex() {
        return `/learn ${learn?.words().at(-1) ?? 'preview'}`;
      },
      get opts() {
        return learn?.words() ?? [];
      },
      // the chapters leave nothing in the chat; elsewhere she answers it, under the /learn it answers
      get quiet() {
        return onPrototype();
      },
      run: asked => learn?.open(asked),
    },
    { cmd: 'help', group: 'chat', desc: 'What I can do without thinking', run: () => reply(helpText()) },
  ];
}
