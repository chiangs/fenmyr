import { startedBuilds } from '../../shared/chat.ts';
import type { Board } from '../../shared/model.ts';
import { readCapture } from '../../shared/repos.ts';
import { session } from '../core/state.ts';
import { esc } from '../ui/dom.ts';
import { FLOW_FILE, HEAD_ID, NOTHING, TWEAKS_FILE, type Version, versionsOf } from './compareVersions.ts';

// "Compare with" in a process prototype's preview bar: the process as built now against an earlier version of it, read from
// git. The earlier version's flow and controls are posted into the preview's frame (the kit's baseline.ts), which runs
// both on the same cases and draws the difference. Nothing is stored and nothing is written: the choice is kept for as long
// as the board's preview is drawn, and a preview drawn anew starts on Nothing.
type Prototype = Extract<Board, { kind: 'prototype' }>;
type Where = {
  b: Prototype;
  root: string;
  frame: () => HTMLIFrameElement | null;
  select: HTMLSelectElement;
  // Myra's line, given by the preview so this module does not import her and join its import cycle
  tell: (words: string, ms: number) => unknown;
};

const FILES = [FLOW_FILE, TWEAKS_FILE];
const TIP = 'Run an earlier version of this process on the same cases and show what changed';

let where: Where | null = null;
// the version chosen, '' for none, and what was posted for it, so a frame drawn again can be told
let chosen = NOTHING;
let known = new Map<string, Version>();
let sent: { label: string; flow: string; tweaks: string } | null = null;
// the version last compared with, kept to list it while it is chosen, though it is no longer offered
let kept: Version | undefined;
// a look at the versions, and a choice, are each counted so that an answer that comes late, after another began, is dropped
let looks = 0;
let choices = 0;
let watching = false;

/** The dropdown for the bar, for a process prototype only. */
export function compareHtml(b: Board): string {
  if (b.kind !== 'prototype' || b.proto.kind !== 'process') return '';
  const tip = esc(TIP);
  const nothing = '<option value="">Nothing</option>';
  const select = `<select class="dev-sel" data-pv-compare aria-label="Compare with">${nothing}</select>`;
  return `<span class="pv-cmp" data-tip="${tip}"><span>Compare with</span>${select}</span>`;
}

function post(to: Window | null | undefined) {
  if (!to) return;
  const m = sent ?? { label: '', flow: null, tweaks: '' };
  to.postMessage({ fenmyrBaseline: true, ...m }, '*');
}

/** A frame that has just loaded is told what to compare with, which it lost with the page it replaces. */
export function sendBaseline(f: HTMLIFrameElement) {
  if (sent) post(f.contentWindow);
}

/** While a capture is in the preview the dropdown is off, as Point is, and shows no comparison. */
export function lockCompare(on: boolean) {
  const s = where?.select;
  if (!s) return;
  s.disabled = on;
  s.value = on ? NOTHING : chosen;
}

function optionOf(v: Version) {
  const id = esc(v.id);
  const label = esc(v.label);
  return `<option value="${id}">${label}</option>`;
}

function fill(s: HTMLSelectElement, offered: Version[]) {
  // the one being compared with stays listed, though it is no longer offered
  const held = chosen !== NOTHING && kept?.id === chosen && !offered.some(v => v.id === chosen) ? [kept] : [];
  const list = [...offered, ...held.flatMap(v => (v ? [v] : []))];
  known = new Map(list.map(v => [v.id, v]));
  const options = list.map(optionOf).join('');
  const html = `<option value="">Nothing</option>${options}`;
  // a list that is as it was is left alone, so a menu being looked at doesn't close under the pointer
  if (s.dataset.listed !== html) {
    s.dataset.listed = html;
    s.innerHTML = html;
  }
  s.value = s.disabled ? NOTHING : chosen;
}
// the process's files as a commit has them, or null when it has none or the commit is gone
async function filesAt(w: Where, commit: string): Promise<Record<string, string> | null> {
  const files = await Fenmyr.protoAtCommit({ root: w.root, dir: w.b.proto.dir, commit, only: FILES }).catch(() => null);
  return files && FLOW_FILE in files ? files : null;
}

// the process's files in the folder, as the preview runs them
async function filesNow(w: Where): Promise<Record<string, string>> {
  const read = (file: string) => Fenmyr.protoRead({ root: w.root, dir: w.b.proto.dir, file }).catch((): string => '');
  const [flow, tweaks] = await Promise.all([read(FLOW_FILE), read(TWEAKS_FILE)]);
  return { [FLOW_FILE]: flow, [TWEAKS_FILE]: tweaks };
}

/** Lists the versions that can be compared with: a version with no process in it is left out, and so is the last commit
 *  when it is the folder as it is. */
async function look() {
  const w = where;
  if (!w) return;
  const read = ++looks;
  const board = session.board.id === w.b.id && session.board.kind === 'prototype' ? session.board : w.b;
  const last = startedBuilds(board.chat ?? []).at(-1);
  const status = await Fenmyr.gitStatus(w.root).catch(() => null);
  const head = status?.kind === 'repo' ? status.head : null;
  const offered = versionsOf({
    snapshot: last?.start && !last.undone ? last.start.snapshot : null,
    head,
    captures: board.cards.flatMap(c => {
      const capture = c.type === 'image' ? readCapture(c.capture) : null;
      return capture ? [{ card: c.id, capture }] : [];
    }),
  });
  const [now, ...at] = await Promise.all([filesNow(w), ...offered.map(v => filesAt(w, v.commit))]);
  if (read !== looks || where !== w) return;
  const list = offered.filter((v, i) => {
    const files = at[i];
    if (!files) return false;
    return v.id !== HEAD_ID || FILES.some(f => (files[f] ?? '') !== (now[f] ?? ''));
  });
  fill(w.select, list);
}

async function choose(id: string) {
  const w = where;
  if (!w) return;
  const read = ++choices;
  chosen = id;
  if (id === NOTHING) {
    sent = null;
    post(w.frame()?.contentWindow);
    return;
  }
  const v = known.get(id);
  const files = v ? await filesAt(w, v.commit) : null;
  if (read !== choices || where !== w) return;
  const flow = files?.[FLOW_FILE];
  if (!(v && files && flow !== undefined)) {
    chosen = NOTHING;
    w.select.value = NOTHING;
    w.tell('That version isn’t in this repo any more, or has no process in it.', 5000);
    return;
  }
  kept = v;
  sent = { label: v.label, flow, tweaks: files[TWEAKS_FILE] ?? '' };
  post(w.frame()?.contentWindow);
}

/** Wires the dropdown once the bar is drawn: it starts on Nothing, and lists what there is to compare with. */
export function wireCompare(el: HTMLElement, b: Board, root: string, frame: Where['frame'], tell: Where['tell']) {
  const select = el.querySelector<HTMLSelectElement>('[data-pv-compare]');
  if (!select || b.kind !== 'prototype') {
    where = null;
    return;
  }
  looks++;
  choices++;
  chosen = NOTHING;
  sent = null;
  kept = undefined;
  where = { b, root, frame, select, tell };
  select.onchange = () => void choose(select.value);
  // The list is read again as the dropdown is reached, for a commit or a capture made since it was drawn, and the menu opens
  // once it has been, so it is never the one from before.
  select.onfocus = () => void look();
  select.onpointerdown = e => {
    if (e.button !== 0 || select.disabled) return;
    e.preventDefault();
    select.focus();
    void look().then(() => {
      try {
        select.showPicker();
        // ignores on purpose: a menu that can't open now opens on the next press, and the keys still work
      } catch {}
    });
  };
  // files change outside Fenmyr too, so coming back to the window reads the repo again
  if (!watching) {
    watching = true;
    addEventListener('focus', () => void look());
  }
  void look();
}

/** Reads the versions again, after something that may have added one: a build, a commit, a capture. */
export function lookAgain() {
  void look();
}
