// A page for a plain Node test that imports renderer modules: web/index.html parsed with linkedom, and the globals a
// module reads, so it can be imported and its parts called with no Electron. A test imports it first, as a bare
// `import './support/nodePage.ts'`: imports run in the order they are written, some modules of src/web read the page as
// they load, and Biome sorts named imports but leaves a bare one where it is. Nothing here lays out or paints; a test
// that needs that launches the app.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import * as linkedom from 'linkedom';

const ROOT = path.resolve(import.meta.dirname, '../..');
const dom = linkedom.parseHTML(fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8'));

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
    this.#items.set(k, String(v));
  }
  removeItem(k: string) {
    this.#items.delete(k);
  }
  clear() {
    this.#items.clear();
  }
}
const mediaList = (media: string) => ({
  matches: false,
  media,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
});
const observer = class {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
};

const page: Record<string, unknown> = {
  window: globalThis,
  self: globalThis,
  document: dom.document,
  customElements: dom.customElements,
  location: new URL(pathToFileURL(path.join(ROOT, 'web/index.html'))),
  localStorage: new Storage(),
  sessionStorage: new Storage(),
  innerWidth: 1280,
  innerHeight: 800,
  devicePixelRatio: 1,
  matchMedia: mediaList,
  getComputedStyle: () => new Proxy({ getPropertyValue: () => '' }, { get: (t, k) => Reflect.get(t, k) ?? '' }),
  getSelection: () => null,
  CSS: { supports: () => false, escape: (s: string) => s },
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent: () => true,
  requestAnimationFrame: (fn: (t: number) => void) => setTimeout(() => fn(performance.now()), 16),
  cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  ResizeObserver: observer,
  MutationObserver: observer,
  IntersectionObserver: observer,
};
// the element classes, for a module that subclasses one or tests an instance
for (const [name, value] of Object.entries(linkedom))
  if (/^[A-Z]/.test(name) && typeof value === 'function' && !(name in page) && !(name in globalThis))
    page[name] = value;
for (const [name, value] of Object.entries(page))
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true, enumerable: true });
// linkedom has no animations, and the away signal asks for the page's when it decides whether a frame is needed
Reflect.set(dom.document, 'getAnimations', () => []);
// the icon pack, a script the page loads before the app, which sets a global
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'web/icons/pack.js'), 'utf8'));

// The start-up steps the parts of the app a Node test reaches read: the icons, the page's elements, an empty selection,
// the browser's bridge (boards and the library in localStorage) and the library's row icons. Imported here rather than
// at the top, so the globals above are in place before any module of src/web runs.
export async function startPage() {
  const [{ initIcons }, { initDom }, { initSession }, { initBridge }, { initRowIcons }] = await Promise.all([
    import('../../src/web/icons.ts'),
    import('../../src/web/core/dom.ts'),
    import('../../src/web/core/base.ts'),
    import('../../src/web/bridge.ts'),
    import('../../src/web/library/sidebarRows.ts'),
  ]);
  initIcons();
  initDom();
  initSession();
  initBridge();
  initRowIcons();
}
