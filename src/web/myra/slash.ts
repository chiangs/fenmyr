import { queryWords } from '../core/base.ts';
import { session } from '../core/state.ts';
import { matchesSearch, tagOf, templateEntries } from '../features/templateList.ts';
import { timer } from '../features/timer.ts';
import { closestTo, elementById, esc } from '../ui/dom.ts';
import { ANIMS } from './anim.ts';
import { setChatText } from './chatInput.ts';
import type { BoxState, MenuKey } from './chatKeys.ts';
import { addMsg } from './chatLog.ts';
import { chatOpen, myraOpen } from './chatWindow.ts';
import { helpText, SLASH, SLASH_GROUPS, type SlashEntry } from './greet.ts';
import { reply } from './say.ts';

// one row of the menu: a command to start, or ready-made words (a /timer preset, an /animate name, a template). group:
// the heading above the first of a run of ready-made rows that share one.
type SlashRow = { key: string; title: string; desc: string } & (
  | { kind: 'cmd'; cmd: SlashEntry }
  | { kind: 'fill'; fill: string; group?: string }
);

const box = () => elementById('mcInput', HTMLTextAreaElement);

export function slash(text: string) {
  if (!session.board) return;
  if (!chatOpen()) myraOpen(true);
  const m = /^\/(\w*)\s*(.*)$/s.exec(text.trim()),
    name = m?.[1] ?? '',
    c = m && SLASH.find(x => x.cmd === name.toLowerCase());
  if (!c) {
    addMsg('me', text);
    return reply(helpText(`I don't know /${name}. Here is what I can do:`));
  }
  if (!c.quiet) addMsg('me', text);
  c.run(m?.[2] ?? '');
}

let sel = 0;
let menu: HTMLElement;

const hide = () => {
  menu.hidden = true;
};

export function boxState(value: string): BoxState {
  if (!menu.hidden) return 'menu';
  const name = /^\/(\w+)(\s|$)/.exec(value)?.[1]?.toLowerCase();
  return !value.includes('\n') && SLASH.some(c => c.cmd === name) ? 'command' : 'text';
}

export function menuKey(k: MenuKey) {
  switch (k.type) {
    case 'move': {
      const n = rows(box().value).length;
      if (!n) return hide();
      sel = (sel + k.by + n) % n;
      return show();
    }
    case 'pick':
      return pick(k.how, rows(box().value)[sel]);
    case 'close':
      return hide();
    default: {
      const unhandled: never = k;
      return unhandled;
    }
  }
}

// typing just /timer lists ready-made timers instead of commands
const TIMER_PRESETS = [
  { fill: '/timer 15 break', title: '15 min break', desc: 'A short break' },
  { fill: '/timer 50 focus', title: '50 min focus', desc: 'A long stretch of focus' },
  { fill: '/timer 5 breather', title: '5 min breather', desc: 'Stand up, look away, stretch' },
];

// read when asked, not when the file loads, because greet.ts and this file import each other
const groupAt = (group: string) => Object.keys(SLASH_GROUPS).indexOf(group);

function rows(value: string): SlashRow[] {
  if (/^\/timer *$/i.test(value) && !timer)
    return TIMER_PRESETS.map((p): SlashRow => {
      const name = esc(p.title);
      return { kind: 'fill', key: p.fill, title: `<b>/timer</b> ${name}`, desc: p.desc, fill: p.fill };
    });
  if (/^\/animate *$/i.test(value))
    return [
      { kind: 'fill', key: '/animate', title: '<b>/animate</b> Surprise me', desc: 'A random one', fill: '/animate' },
      ...ANIMS.map(
        (a): SlashRow => ({
          kind: 'fill',
          key: `/animate ${a.name}`,
          title: `<b>/animate</b> ${a.name}`,
          desc: a.desc,
          fill: `/animate ${a.name}`,
        }),
      ),
    ];
  // /template lists the picker's templates, and the words after it filter them as the picker's search does
  const tpl = /^\/template(?: +(.*))?$/i.exec(value);
  if (tpl) {
    const words = queryWords(tpl[1]);
    return templateEntries()
      .filter(e => matchesSearch(words, e.name, e.line))
      .map((e): SlashRow => {
        const name = esc(e.name),
          tag = esc(tagOf(e));
        return {
          kind: 'fill',
          key: `${e.kind}:${e.key}`,
          group: e.group,
          title: `<b>${name} <i>${tag}</i></b>`,
          desc: e.line,
          fill: `/template ${e.name}`,
        };
      });
  }
  const typed = /^\/(\w*)$/.exec(value)?.[1];
  if (typed === undefined) return [];
  // a stable sort, so the registry's order holds inside each group
  return SLASH.filter(c => c.cmd.startsWith(typed.toLowerCase()))
    .sort((a, b) => groupAt(a.group) - groupAt(b.group))
    .map((c): SlashRow => {
      const words = esc(c.arg),
        arg = c.arg ? ` <i>${words}</i>` : '';
      return { kind: 'cmd', key: c.cmd, title: `<b>/${c.cmd}${arg}</b>`, desc: c.desc, cmd: c };
    });
}

function groupOf(r: SlashRow | undefined) {
  if (r?.kind === 'cmd') return SLASH_GROUPS[r.cmd.group];
  return r?.kind === 'fill' ? r.group : undefined;
}

// the group's name above its first row; ready-made rows with no group, such as /timer's presets, have no headers
function groupHead(r: SlashRow, prev: SlashRow | undefined) {
  const label = groupOf(r);
  if (!label || label === groupOf(prev)) return '';
  const text = esc(label);
  return `<div class="slash-group">${text}</div>`;
}

function show() {
  const el = box(),
    list = rows(el.value);
  if (!list.length) return hide();
  sel = Math.min(sel, list.length - 1);
  menu.innerHTML = list
    .map((r, i) => {
      const head = groupHead(r, list[i - 1]),
        key = esc(r.key),
        on = i === sel ? 'on' : '',
        title = r.title,
        desc = esc(r.desc);
      return `${head}<button type="button" data-key="${key}" class="${on}">${title}<span data-tip="${desc}">${desc}</span></button>`;
    })
    .join('');
  const f = (el.form ?? el).getBoundingClientRect();
  menu.hidden = false;
  menu.style.left = `${f.left}px`;
  menu.style.width = `${Math.max(260, f.width)}px`;
  menu.style.bottom = `${innerHeight - f.top + 6}px`;
  // it grows upward from the box, so it is held to the room above the box and scrolls when it has more rows than that
  menu.style.maxHeight = `${Math.max(120, f.top - 16)}px`;
  menu.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}

// the form changed size under an open menu
export function replaceMenu() {
  if (!menu.hidden) show();
}

// Enter and a click run a row, Tab fills it in. A command that takes words is filled in either way, to wait for them,
// and setChatText's input event reopens the menu on what comes next, such as /timer's presets.
function pick(how: 'run' | 'fill', r: SlashRow | undefined) {
  hide();
  if (!r) return;
  const run = () => box().form?.requestSubmit();
  switch (r.kind) {
    case 'fill':
      setChatText(r.fill);
      if (how === 'run') run();
      return;
    case 'cmd':
      setChatText(`/${r.cmd.cmd}${r.cmd.arg ? ' ' : ''}`);
      if (how === 'run' && !r.cmd.arg) run();
      return;
    default: {
      const unhandled: never = r;
      return unhandled;
    }
  }
}

export function initSlashMenu() {
  menu = document.createElement('div');
  menu.className = 'slash-menu';
  menu.hidden = true;
  document.body.appendChild(menu);
  // keep the focus in the box
  menu.addEventListener('pointerdown', e => e.preventDefault());
  menu.onclick = e => {
    const key = closestTo(e.target, '[data-key]')?.dataset.key;
    if (key !== undefined)
      pick(
        'run',
        rows(box().value).find(r => r.key === key),
      );
  };
  const el = box();
  el.addEventListener('input', () => {
    sel = 0;
    show();
  });
  // not if it has the cursor again by then
  el.addEventListener('blur', () =>
    setTimeout(() => {
      if (document.activeElement !== el) hide();
    }, 120),
  );
}
