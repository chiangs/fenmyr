import { type PreviewCheck, ranCheck, unbuiltCheck } from '../../shared/build.ts';
import type { Board } from '../../shared/model.ts';
import type { Capture, Proto } from '../../shared/repos.ts';
import { $ } from '../core/dom.ts';
import { setChatText } from '../myra/chatInput.ts';
import { say } from '../myra/say.ts';
import { rootOf } from '../repo/codeFolder.ts';
import { renderGitBar } from '../repo/gitbar.ts';
import { child, closestTo, esc, textField } from '../ui/dom.ts';
import { dragLoop } from '../ui/dragLoop.ts';
import { segHtml, setSeg } from '../ui/seg.ts';
import { checkNewest } from './buildCheck.ts';
import { type Built, buildPreview } from './bundle.ts';
import { takeCapture } from './capture.ts';
import { renderCode, showSource } from './code.ts';
import { compareHtml, lockCompare, lookAgain, sendBaseline, wireCompare } from './compare.ts';
import { fitPage } from './fit.ts';
import { wireKitOffer } from './kitOffer.ts';
import { loadKnobs, sendTweaks, showCaptured, tweakFromFrame } from './knobs.ts';
import { processFromFrame, tellProcessFrame } from './processFrame.ts';
import { askForSpec, SPEC_MAX, specReply } from './specAsk.ts';
import { clearWaits, toggleWaits, waitsButton } from './waits.ts';

// The preview pane: the prototype running in a frame that may run scripts and submit forms, and nothing else, at a
// device's width or any width dragged to, scaled down to fit when the pane is narrower. What happens inside comes back
// as a log.
type Device = NonNullable<Proto['device']>;
type Line = { kind: 'error' | 'log' | 'warn'; text: string };
const WIDTHS: Record<Device, number> = { phone: 390, tablet: 820, desktop: 1280 };
const DEVICES: Device[] = ['phone', 'tablet', 'desktop'];
const SPEC_TIP = 'Put a snapshot of this process on the board as a doc card, or refresh the one put there before';
const POINT_TIP = 'Click something in the preview to point Myra at it';

let board: Extract<Board, { kind: 'prototype' }> | null = null;
let root = '';
let width = WIDTHS.phone;
let html = '';
let pointing = false;
// a capture whose commit the preview shows instead of the files on disk, until Back to latest or the next build
let viewing: Capture | null = null;
// what went wrong and what was logged since the last build, newest last, trimmed to the newest lines
const log: Line[] = [];
// The last render's errors, counted as they arrive and the first of them kept, apart from the log, so a preview that
// logs a lot can't push them out of it.
const KEPT = 20;
let errors: { count: number; first: string[] } = { count: 0, first: [] };
function logged(line: Line) {
  log.push(line);
  if (log.length > 200) log.splice(0, log.length - 200);
  if (line.kind !== 'error') return;
  errors.count++;
  if (errors.first.length < KEPT) errors.first.push(line.text);
}
// Each render, counted, so a check reads only the render it waited on and a newer one, such as a newer build's, never
// answers for it. drawn: the render in flight, or the last, with the bundler's refusal, or what settles once its frame's
// scripts have run. ran: settles that, when the frame says so. overtaken: settles once a newer render begins, so a check
// waiting on the last one, for its scripts or through its 3 s, moves on to the newer one at once.
type Drawn = { kind: 'unbuilt'; board: string; error: string } | { kind: 'ran'; board: string; ran: Promise<void> };
let renders = 0;
let drawn: Promise<Drawn | null> = Promise.resolve(null);
let ran = () => {};
let overtake = () => {};
let overtaken = new Promise<void>(done => {
  overtake = done;
});
function nextRender() {
  overtake();
  clearWaits();
  overtaken = new Promise<void>(done => {
    overtake = done;
  });
  return ++renders;
}

// the errors, for Myra to fix with her next change
export const previewErrors = () => errors.first.join('\n');

// other parts of the page post messages too, so this can run before any preview exists
const frame = () => document.querySelector<HTMLIFrameElement>('#pr-preview iframe');

const deviceAt = (w: number) => DEVICES.find(d => WIDTHS[d] === w) ?? null;

function scale() {
  const stage = $('pr-preview').querySelector<HTMLElement>('.pv-stage'),
    box = $('pr-preview').querySelector<HTMLElement>('.pv-frame');
  if (!stage || !box) return;
  const { across, zoom, rest, down, tall } = fitPage(width, stage.clientWidth - 24, stage.clientHeight - 24),
    pct = Math.round(across * 100);
  const transform = rest < 1 ? `scale(${rest}, ${down})` : '';
  Object.assign(box.style, { width: `${width}px`, height: `${tall}px`, zoom: String(zoom), transform });
  const shown = pct < 100 ? `${width} px · ${pct}%` : `${width} px`;
  const readout = $('pr-preview').querySelector('.pv-w');
  if (readout) readout.textContent = shown;
  const bar = $('pr-preview').querySelector<HTMLElement>('[data-pv-dev]');
  // a width dragged to that is no device's leaves nothing chosen
  if (bar) setSeg(bar, deviceAt(width));
}

function showLog() {
  const el = $('pr-preview').querySelector('.pv-log');
  if (!el) return;
  const rows = log
    .slice(-30)
    .map(l => {
      const text = esc(l.text),
        kind = l.kind;
      return `<div class="pv-line ${kind}">${text}</div>`;
    })
    .join('');
  el.innerHTML = rows;
  el.scrollTop = el.scrollHeight;
}

// the banner over a capture's commit, and what's off while it shows: pointing, and the controls, which show the capture's
function showViewing(problem: string) {
  const el = $('pr-preview'),
    then = el.querySelector<HTMLElement>('.pv-then'),
    point = el.querySelector<HTMLButtonElement>('[data-pv="point"]');
  if (point) point.disabled = !!viewing;
  lockCompare(!!viewing);
  if (!then) return;
  then.hidden = !viewing;
  const when = viewing ? new Date(viewing.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '',
    words = viewing
      ? `Showing ${viewing.commit.slice(0, 7)} with the controls as they were, captured ${when}. Your files are unchanged.`
      : '';
  child(then, 'span').textContent = problem || words;
}

// The host keeps the built page and serves it to the frame from an origin of its own, so the app page's policy, which a
// srcdoc frame would inherit, doesn't reach it.
type Served = (Extract<Built, { kind: 'ok' }> & { url: string }) | Extract<Built, { kind: 'error' }>;
const served = (built: Built): Promise<Served> =>
  built.kind === 'error'
    ? Promise.resolve(built)
    : Fenmyr.previewPage({ html: built.html }).then(
        ({ url }) => ({ ...built, url }),
        (e: unknown) => ({ kind: 'error', message: e instanceof Error ? e.message : String(e) }),
      );

function refreshPreview() {
  drawn = draw(nextRender());
  return drawn;
}

// a draw's reader, which stops once a newer draw has begun: a process has over 150 files, and that one reads them too
const untilOvertaken = <T>(gen: number, read: (file: string) => Promise<T>) => {
  return (file: string) =>
    gen === renders ? read(file) : Promise.reject(new Error('A newer preview is being drawn.'));
};

// A render a newer one has overtaken stops at its next step, so it can't draw over the newer one's frame.
async function draw(gen: number): Promise<Drawn | null> {
  if (!board || !root) return null;
  const { dir, stack } = board.proto;
  const then = viewing ? await Fenmyr.protoAtCommit({ root, dir, commit: viewing.commit }).catch(() => null) : null;
  if (gen !== renders) return null;
  if (viewing && !then) {
    showViewing('That version isn’t in this repo any more.');
    return null;
  }
  showViewing('');
  const id = board.id;
  const files = then ? Object.keys(then) : await Fenmyr.protoFiles({ root, dir }).catch((): string[] => []);
  const built = await served(
    await buildPreview(
      stack,
      files,
      untilOvertaken(gen, file => (then ? Promise.resolve(then[file] ?? '') : Fenmyr.protoRead({ root, dir, file }))),
      untilOvertaken(gen, file => Fenmyr.protoModule({ root, file })),
    ),
  );
  if (gen !== renders) return null;
  log.length = 0;
  errors = { count: 0, first: [] };
  const problem = $('pr-preview').querySelector<HTMLElement>('.pv-error');
  if (built.kind === 'error') {
    logged({ kind: 'error', text: built.message });
    if (problem) {
      problem.hidden = false;
      problem.textContent = `The preview couldn’t be built. ${built.message}`;
    }
    showLog();
    return { kind: 'unbuilt', board: id, error: built.message };
  }
  if (problem) problem.hidden = true;
  html = built.html;
  const f = frame(),
    knobs = child($('pr-preview'), '.pv-knobs');
  if (then) showCaptured(knobs, then['src/tweaks.json'] ?? '{}');
  else
    await loadKnobs(knobs, { root, dir, files }, frame, () => {
      if (board) void renderGitBar();
    });
  if (gen !== renders) return null;
  // With no frame, a check waits out its cap. The frame says it ran once its own scripts have, so an image or a font
  // still loading doesn't hold the check.
  const running = new Promise<void>(done => {
    ran = () => done();
    if (!f) return;
    // A fresh frame starts with the saved values, so it's given the ones moved but not yet kept. A capture's frame starts
    // with its commit's values, and today's would overwrite them.
    f.onload = then
      ? null
      : () => {
          sendTweaks(f);
          sendBaseline(f);
          if (board) void tellProcessFrame(board, root, f);
        };
    f.src = built.url;
  });
  showLog();
  return { kind: 'ran', board: id, ran: running };
}

// how long a check gives the frame's scripts to run, and then to show their errors (owner decision 7)
const RUN_MS = 15000;
const WATCH_MS = 3000;
const after = (ms: number) => new Promise<false>(done => setTimeout(() => done(false), ms));

/** What the preview of `id`, the open prototype, does as it stands: whether it bundled, and the errors it logged by 3 s
 *  after its frame's scripts ran. A render that begins meanwhile is checked in its place, so what is read is one
 *  render's. Null while the preview shows a capture or another board. */
export async function previewCheck(id: string): Promise<PreviewCheck | null> {
  for (;;) {
    const gen = renders,
      newer = overtaken,
      d = await drawn;
    if (gen !== renders) continue;
    if (!d || viewing || d.board !== id) return null;
    if (d.kind === 'unbuilt') return unbuiltCheck(d.error);
    const started = await Promise.race([d.ran.then(() => true), after(RUN_MS), newer.then(() => false)]);
    if (gen !== renders) continue;
    if (started) await Promise.race([after(WATCH_MS), newer]);
    if (gen !== renders) continue;
    const { count, first } = errors;
    return started ? ranCheck(first, count) : ranCheck(['The preview didn’t finish loading.', ...first], count + 1);
  }
}

function setPointing(on: boolean) {
  pointing = on;
  frame()?.contentWindow?.postMessage({ fenmyrPoint: on }, '*');
  $('pr-preview').querySelector('[data-pv="point"]')?.classList.toggle('on', on);
}

// what the frame reports, and only from the frame
function fromFrame(e: MessageEvent) {
  const f = frame();
  if (!f || e.source !== f.contentWindow || typeof e.data !== 'object' || e.data === null) return;
  const d: Record<string, unknown> = e.data;
  if (d.fenmyrPreview !== true) return;
  // a spec is a whole document, so it has a cap of its own, one longer than it may be so that a longer one shows
  const text = String(d.text ?? '').slice(0, d.type === 'spec' ? SPEC_MAX + 1 : 2000);
  if (d.type === 'ran') ran();
  if (d.type === 'error') logged({ kind: 'error', text: d.where ? `${text} (${String(d.where)})` : text });
  if (d.type === 'console') logged({ kind: d.level === 'error' ? 'error' : d.level === 'warn' ? 'warn' : 'log', text });
  if (d.type === 'tweak' && !viewing)
    tweakFromFrame(child($('pr-preview'), '.pv-knobs'), String(d.key), String(d.value), d.own === true);
  // only one that a press of Put spec on board is waiting for is taken; one nobody asked for, or a second, is ignored
  if (d.type === 'spec' && specReply(text, d.blank === true) && text.length > SPEC_MAX)
    logged({ kind: 'warn', text: 'The spec is over 200 KB, which is too long to put on the board.' });
  // What a process's frame says of it, the changes tried, the facts to put questions on the board and the waits to draw on its
  // cards: only a process's frame, and not one showing a capture, which isn't this board as it is
  const refused = board?.proto.kind === 'process' && !viewing ? processFromFrame(board, d) : undefined;
  if (refused) logged({ kind: 'warn', text: refused });
  // only while pointing, which only a Point button turns on, so a process's frame, which has none, can't fill the input
  if (d.type === 'point' && pointing) {
    const field = textField('mcInput'),
      said = text ? ` “${text}”` : '';
    const where = d.at ? ` at ${String(d.at)}` : '';
    setChatText(`${field.value}${field.value ? ' ' : ''}[this: ${String(d.selector)}${said}${where}] `);
    field.focus();
    setPointing(false);
    if (d.at) void showSource(String(d.at));
  }
  showLog();
}

// The preview runs in a frame of its own, which takes the pointer from a drag passing over it, even a captured one, so
// the drag would stop and never end. A drag turns the frame's pointer off until it's done. A width follows the pointer
// as it goes, so one the system takes back is kept as it shows.
export function dragOverFrame(el: HTMLElement, e: PointerEvent, move: (e: PointerEvent) => void, end?: () => void) {
  document.body.classList.add('pr-dragging');
  dragLoop(e, {
    capture: el,
    move,
    end: () => {
      document.body.classList.remove('pr-dragging');
      end?.();
    },
  });
}

function dragWidth(handle: HTMLElement) {
  handle.onpointerdown = e => {
    const start = width,
      x0 = e.clientX,
      s = Math.min(1, ((handle.closest<HTMLElement>('.pv-stage')?.clientWidth ?? width) - 24) / width);
    dragOverFrame(handle, e, m => {
      width = Math.round(Math.max(240, Math.min(1920, start + (m.clientX - x0) / s)));
      scale();
    });
  };
}

// a capture's commit in the preview, at the width it was taken at
export async function showCommit(c: Capture) {
  viewing = c;
  if (c.width) width = c.width;
  setPointing(false);
  scale();
  await refreshPreview();
}

// what a capture takes: the part of the preview that shows, at which device and width
export function previewShot() {
  const f = frame()?.getBoundingClientRect(),
    stage = $('pr-preview').querySelector('.pv-stage')?.getBoundingClientRect();
  if (!f || !stage) return null;
  const x = Math.max(f.left, stage.left),
    y = Math.max(f.top, stage.top),
    rect = { x, y, w: Math.min(f.right, stage.right) - x, h: Math.min(f.bottom, stage.bottom) - y };
  return { rect, width, device: DEVICES.find(d => WIDTHS[d] === width) ?? 'custom' };
}

// one watch on the stage the preview is drawn in, moved to each render's; made at the first, so importing starts nothing
let watcher: ResizeObserver | undefined;
const stageWatch = () => (watcher ??= new ResizeObserver(() => scale()));

export async function renderPreview(b: Board) {
  const el = $('pr-preview');
  watcher?.disconnect();
  viewing = null;
  root = rootOf(b) ?? '';
  if (b.kind !== 'prototype' || !root) {
    nextRender();
    drawn = Promise.resolve(null);
    board = null;
    el.innerHTML = '<p class="pr-note">This prototype’s project isn’t linked to a repo, so there’s nothing to run.</p>';
    return;
  }
  if (board?.id !== b.id) width = WIDTHS[b.proto.device ?? (b.proto.stack === 'html' ? 'desktop' : 'phone')];
  board = b;
  const devices = segHtml({
    label: 'Device',
    small: true,
    value: deviceAt(width),
    options: DEVICES.map(d => ({ value: d, text: `${d.charAt(0).toUpperCase()}${d.slice(1)}` })),
    attrs: 'data-pv-dev',
  });
  const camera = Icon('camera', { size: 15 });
  const spec =
    b.proto.kind === 'process'
      ? `<button class="pv-btn" data-pv="spec" data-tip="${SPEC_TIP}">Put spec on board</button>`
      : '';
  // Pointing names an element of the page's own code, which a process's builder doesn't change: its view is the kit's
  const point =
    b.proto.kind === 'process' ? '' : `<button class="pv-btn" data-pv="point" data-tip="${POINT_TIP}">Point</button>`;
  const compare = compareHtml(b),
    waits = waitsButton(b);
  el.innerHTML = `<div class="pv-bar">${devices}<span class="pv-w"></span>${compare}<button class="pv-btn pv-ic" data-pv="capture" data-tip="Put a capture of the preview on the board" aria-label="Put a capture of the preview on the board">${camera}</button>${point}${spec}${waits}<button class="pv-btn" data-pv="refresh">Refresh</button><button class="pv-btn" data-pv="open">Open in browser</button></div><div class="pv-then" hidden><span></span><button class="pv-btn" data-pv="latest">Back to latest</button></div><div class="pv-knobs" hidden></div><div class="pv-stage"><div class="pv-frame"><iframe sandbox="allow-scripts allow-forms" title="Prototype preview"></iframe><div class="pv-handle" data-tip="Drag to any width"></div></div><p class="pv-error" hidden></p></div><div class="pv-log"></div>`;
  el.onclick = e => {
    const dev = closestTo(e.target, '[data-pv-dev] [data-v]')?.dataset.v,
      act = closestTo(e.target, '[data-pv]')?.dataset.pv;
    const d = DEVICES.find(x => x === dev);
    if (d) {
      width = WIDTHS[d];
      scale();
    }
    if (act === 'point') setPointing(!pointing);
    if (act === 'capture') void takeCapture(b);
    if (act === 'waits') toggleWaits(b.id);
    if (act === 'spec') void askForSpec(b, frame()?.contentWindow);
    // back on the live preview, a newest build left unchecked while a capture showed is checked
    if (act === 'latest') {
      viewing = null;
      void refreshPreview().then(checkNewest);
    }
    // Refresh reads the files again everywhere, for changes made outside Fenmyr
    if (act === 'refresh') {
      void refreshPreview().then(checkNewest);
      lookAgain();
      void renderCode(b);
      void renderGitBar();
    }
    if (act === 'open' && html) Fenmyr.previewOpen({ html, name: b.name || 'prototype' });
  };
  wireCompare(el, b, root, frame, say);
  wireKitOffer(el, b, root);
  dragWidth(child(el, '.pv-handle'));
  // listened for once there is a frame to hear from; adding the same listener again changes nothing
  addEventListener('message', fromFrame);
  stageWatch().observe(child(el, '.pv-stage'));
  pointing = false;
  scale();
  await refreshPreview();
}
