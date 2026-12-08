// One module of tools/import-check.ts, loaded in a worker of its own so nothing another module did can hide what this one
// does. It builds a page from web/index.html with linkedom, swaps in recorders for everything that starts work (listeners,
// observers, timers, frames, custom elements, storage writes, the network), imports the module, waits for its promises
// to settle, and sends back what it did, with the line that did it, and anything it threw.

import fs from 'node:fs';
import { enableCompileCache } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parentPort, workerData } from 'node:worker_threads';
import * as linkedom from 'linkedom';

export type Effect = { what: string; where: string };
export type Outcome = { file: string; effects: Effect[]; error?: Effect };

// the stripped and compiled modules are kept between runs, which takes about a tenth off the next one
enableCompileCache();
// deep enough to climb out of linkedom to the line that called it
Error.stackTraceLimit = 50;
const ROOT = path.resolve(import.meta.dirname, '..');
const SELF = import.meta.filename;
const effects: Effect[] = [];

// the first frame of the stack that is in the repo, not in this file and not in linkedom: the line that did it
function where(stack: string | undefined): string {
  for (const line of (stack ?? '').split('\n').slice(1)) {
    const m = /(file:\/\/[^\s)]+|\/[^\s)]+):(\d+):\d+/.exec(line);
    if (!m?.[1]) continue;
    const file = m[1].startsWith('file://') ? new URL(m[1]).pathname : m[1];
    // linkedom is the page here, so its lines are the browser's, not the culprit's
    if (file === SELF || file.includes('/node_modules/linkedom/')) continue;
    // node_modules may be a link to another checkout's, so a library's line is named from node_modules on
    const lib = file.lastIndexOf('/node_modules/');
    if (lib >= 0) return `${file.slice(lib + 1)}:${m[2]}`;
    if (file.startsWith(ROOT)) return `${path.relative(ROOT, file)}:${m[2]}`;
  }
  return 'an unknown line';
}
const note = (what: string) => effects.push({ what, where: where(new Error().stack) });

const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
const dom = linkedom.parseHTML(html);
const { document } = dom;

// listeners on the page and on every element, and on the window and media queries below
const domTarget: object = Object.getPrototypeOf(linkedom.Node.prototype);
const addListener: unknown = Reflect.get(domTarget, 'addEventListener');
if (typeof addListener === 'function')
  Reflect.set(domTarget, 'addEventListener', function (this: unknown, type: string, ...rest: unknown[]) {
    note(`adds a '${type}' listener`);
    return Reflect.apply(addListener, this, [type, ...rest]);
  });

// Writes to an element in the page, with the line that made them. The page is compared before and after too, for a way
// in that isn't wrapped here (style.color = …), which can name only the module imported.
const inPage = (n: unknown) => n instanceof linkedom.Node && Reflect.get(n, 'isConnected') === true;
const owners = new WeakMap<object, unknown>();
let writing = 0;
function recordWrites(proto: object, names: string[], ownerOf: (self: unknown) => unknown) {
  for (const name of names) {
    const d = Object.getOwnPropertyDescriptor(proto, name);
    if (!d) continue;
    // one write is noted once, not again for the writes it makes inside linkedom
    const wrap = (fn: Parameters<typeof Reflect.apply>[0]) =>
      function (this: unknown, ...args: unknown[]) {
        if (writing === 0 && inPage(ownerOf(this))) note(`changes the page (${name})`);
        writing++;
        try {
          return Reflect.apply(fn, this, args);
        } finally {
          writing--;
        }
      };
    const value: unknown = d.value;
    if (typeof value === 'function') d.value = wrap(value);
    if (d.set) d.set = wrap(d.set);
    Object.defineProperty(proto, name, d);
  }
}
const TREE = [
  ...['before', 'after', 'replaceWith', 'remove', 'prepend', 'append', 'replaceChildren'],
  ...['appendChild', 'insertBefore', 'removeChild', 'replaceChild'],
  ...['insertAdjacentElement', 'insertAdjacentHTML', 'insertAdjacentText'],
  ...['className', 'innerText', 'textContent', 'innerHTML', 'outerHTML', 'title'],
  ...['setAttribute', 'setAttributeNS', 'setAttributeNode', 'toggleAttribute', 'removeAttribute', 'removeAttributeNS'],
];
for (const start of [linkedom.Element.prototype, linkedom.Document.prototype]) {
  for (let p: object | null = start; p && p !== Object.prototype; p = Object.getPrototypeOf(p))
    recordWrites(p, TREE, self => self);
}
// classList and style write through objects of their own, which remember their element here
for (const [key, names] of [
  ['classList', ['add', 'remove', 'toggle', 'replace', 'value']],
  ['style', ['setProperty', 'removeProperty', 'cssText']],
] as const) {
  const getter = Object.getOwnPropertyDescriptor(linkedom.Element.prototype, key)?.get;
  if (!getter) continue;
  Object.defineProperty(linkedom.Element.prototype, key, {
    configurable: true,
    get(this: object) {
      const part: unknown = Reflect.apply(getter, this, []);
      if (typeof part === 'object' && part !== null) owners.set(part, this);
      return part;
    },
  });
  const sample: unknown = Reflect.get(document.documentElement, key);
  const proto: unknown = typeof sample === 'object' && sample !== null ? Object.getPrototypeOf(sample) : null;
  if (typeof proto === 'object' && proto !== null)
    recordWrites(proto, [...names], self => (typeof self === 'object' && self !== null ? owners.get(self) : undefined));
}

const define = dom.customElements.define.bind(dom.customElements);
dom.customElements.define = (
  name: string,
  ...rest: Parameters<typeof define> extends [string, ...infer R] ? R : never
) => {
  note(`defines the element <${name}>`);
  define(name, ...rest);
};

const recorder = (what: string) =>
  class {
    constructor() {
      note(what);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  };

class Storage {
  #items = new Map<string, string>();
  get length() {
    return this.#items.size;
  }
  key(i: number) {
    return [...this.#items.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.#items.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    note(`writes '${k}' to storage`);
    this.#items.set(k, String(v));
  }
  removeItem(k: string) {
    note(`removes '${k}' from storage`);
    this.#items.delete(k);
  }
  clear() {
    note('clears storage');
    this.#items.clear();
  }
}

const mediaList = (query: string) => ({
  matches: false,
  media: query,
  addEventListener: (type: string) => note(`adds a '${type}' listener to the media query '${query}'`),
  removeEventListener() {},
  addListener: () => note(`adds a listener to the media query '${query}'`),
  removeListener() {},
});

const style = () => new Proxy({ getPropertyValue: () => '' }, { get: (t, k) => Reflect.get(t, k) ?? '' });
let timer = 0;
const later = (what: string) => () => {
  note(what);
  return ++timer;
};

const realImmediate = setImmediate;
const page: Record<string, unknown> = {
  window: globalThis,
  self: globalThis,
  top: globalThis,
  parent: globalThis,
  document,
  customElements: dom.customElements,
  location: new URL(pathToFileURL(path.join(ROOT, 'web/index.html'))),
  navigator: { userAgent: 'import-check', platform: 'Linux x86_64', language: 'en-GB', languages: ['en-GB'] },
  localStorage: new Storage(),
  sessionStorage: new Storage(),
  innerWidth: 1280,
  innerHeight: 800,
  devicePixelRatio: 1,
  screen: { width: 1280, height: 800 },
  matchMedia: mediaList,
  getComputedStyle: style,
  getSelection: () => null,
  CSS: { supports: () => false, escape: (s: string) => s },
  addEventListener: (type: string) => note(`adds a '${type}' listener to the window`),
  removeEventListener() {},
  dispatchEvent: () => true,
  postMessage: () => note('posts a message'),
  setTimeout: later('starts a timer'),
  setInterval: later('starts an interval'),
  clearTimeout() {},
  clearInterval() {},
  requestAnimationFrame: later('asks for an animation frame'),
  cancelAnimationFrame() {},
  requestIdleCallback: later('asks for an idle callback'),
  cancelIdleCallback() {},
  queueMicrotask: (fn: () => void) => {
    note('queues a microtask');
    realImmediate(fn);
  },
  fetch: () => {
    note('fetches');
    return new Promise(() => {});
  },
  ResizeObserver: recorder('creates a ResizeObserver'),
  MutationObserver: recorder('creates a MutationObserver'),
  IntersectionObserver: recorder('creates an IntersectionObserver'),
  PerformanceObserver: recorder('creates a PerformanceObserver'),
  BroadcastChannel: recorder('opens a BroadcastChannel'),
  WebSocket: recorder('opens a WebSocket'),
  Worker: recorder('starts a Worker'),
  AudioContext: recorder('creates an AudioContext'),
};
// the element classes, for a module that subclasses one or reads a prototype
for (const [name, value] of Object.entries(linkedom)) {
  if (/^[A-Z]/.test(name) && typeof value === 'function' && !(name in page)) page[name] = value;
}
for (const [name, value] of Object.entries(page))
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true, enumerable: true });

// A global set by assignment finds no property of its own on globalThis and asks the prototype, so a proxy there sees it
// with the line that did it.
const proto: object | null = Object.getPrototypeOf(globalThis);
if (proto)
  Object.setPrototypeOf(
    globalThis,
    new Proxy(proto, {
      set(target, key, value, receiver) {
        if (receiver !== globalThis) return Reflect.set(target, key, value, receiver);
        note(`sets the global '${String(key)}'`);
        return Reflect.defineProperty(globalThis, key, { value, writable: true, configurable: true, enumerable: true });
      },
    }),
  );

const settle = () => new Promise(done => realImmediate(done));
const file: unknown = workerData;
if (typeof file !== 'string') throw new Error('import-check-world takes a file path as its workerData');

const before = document.documentElement.outerHTML;
const outcome: Outcome = { file, effects };
try {
  await import(pathToFileURL(path.join(ROOT, file)).href);
  await settle();
  await settle();
} catch (e) {
  outcome.error =
    e instanceof Error
      ? { what: `${e.name}: ${e.message}`, where: where(e.stack) }
      : { what: String(e), where: 'an unknown line' };
}
const named = effects.some(e => e.what.startsWith('changes the page'));
if (!named && document.documentElement.outerHTML !== before)
  effects.push({ what: 'changes the page, by a way this check cannot name the line of', where: file });
parentPort?.postMessage(outcome);
