// What the selection bar's row tests read and do in the page: the bar's rows as the page shows them, the width each group has
// with room to spare, and the rows, tucks and name that src/web/selbar/rows.ts gives for those widths and the room.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { ORDER } from '../../src/web/selbar/order.ts';
import { rowsFor } from '../../src/web/selbar/rows.ts';
import { MIXED, SINGLES } from './barSelections.ts';
import type { launch } from './launch.ts';
import { settle } from './launch.ts';
import { quiet, still } from './settled.ts';

export type Layout = {
  /** The group keys in each row, in the page's order, and the sets they are in. */
  rows: { keys: string[]; sets: string[]; top: number }[];
  tucked: string[];
  bar: { x: number; y: number; w: number; h: number };
  side: string;
  stuck: string;
  gap: number;
  padding: number;
  dots: number;
  controls: number[];
  want: number;
  /** The board's free room between the side widgets and the tools, without the picker. */
  room: number;
};

// what the page shows of the bar, read in one pass
export const read = (page: Page): Promise<Layout | null> =>
  page.evaluate(() => {
    const bar = document.getElementById('selbar');
    if (!bar?.checkVisibility()) return null;
    const live = (e: Element) => !e.closest('.sb-pop') && e.getBoundingClientRect().width > 0;
    const shown = (g: Element) => getComputedStyle(g).display !== 'none' && [g, ...g.querySelectorAll('*')].some(live);
    // each row of a stacked bar is a panel with the padding, and the bar itself has none
    const style = getComputedStyle(bar),
      panel = getComputedStyle((bar.classList.contains('sb-stacked') && bar.querySelector(':scope > .sb-row')) || bar),
      more = bar.querySelector<HTMLElement>('[data-popw="more"]'),
      body = bar.querySelector('.sb-morebody');
    const rows = [...bar.querySelectorAll(':scope > .sb-row')].map(row => {
      const sets = [...row.querySelectorAll<HTMLElement>(':scope > .sb-set')],
        tops = [...row.querySelectorAll('*:not(.sb-plate)')].filter(live).map(e => e.getBoundingClientRect().top);
      return {
        keys: sets.flatMap(set =>
          [...set.children].filter(shown).map(g => (g instanceof HTMLElement ? (g.dataset.bar ?? 'name') : '?')),
        ),
        sets: sets.map(set => set.dataset.set ?? '?'),
        top: Math.min(...tops),
      };
    });
    const r = bar.getBoundingClientRect(),
      m = more && !more.hidden ? more.getBoundingClientRect().width : 0;
    return {
      rows,
      tucked: [...(body?.children ?? [])].map(g => (g instanceof HTMLElement ? (g.dataset.bar ?? '?') : '?')),
      bar: { x: r.x, y: r.y, w: r.width, h: r.height },
      side: bar.dataset.side ?? '',
      stuck: bar.dataset.stuck ?? '',
      gap: Number.parseFloat(style.columnGap) || 0,
      padding: (Number.parseFloat(panel.paddingLeft) || 0) + (Number.parseFloat(panel.paddingRight) || 0),
      dots: m,
      // a group's children, a dropdown by its trigger, as tests/barHeights.ts reads them
      controls: [...bar.querySelectorAll(':scope > .sb-row > .sb-set > .sb-g > *')]
        .filter(e => live(e) && !e.matches('.sb-gap, .sb-label'))
        .map(
          e =>
            (e.matches('.sb-popw') ? (e.querySelector(':scope > [data-pop]') ?? e) : e).getBoundingClientRect().height,
        ),
      want: Number.parseFloat(style.getPropertyValue('--sb-h')),
      room: (() => {
        const st = document.getElementById('stage')?.getBoundingClientRect();
        if (!st) return 0;
        const rects = (id: string) =>
          [...(document.getElementById(id)?.children ?? [])]
            .filter(el => el.checkVisibility() && !el.classList.contains('fold-out'))
            .map(el => el.getBoundingClientRect())
            .filter(b => b.width && b.height);
        const column = ['tools', 'modeCard']
          .map(id => document.getElementById(id))
          .filter((el): el is HTMLElement => !!el?.checkVisibility())
          .map(el => el.getBoundingClientRect())
          .filter(b => b.height);
        const l = Math.max(
            12,
            ...rects('side')
              .filter(b => b.right > st.left)
              .map(b => b.right - st.left + 12),
          ),
          r = Math.min(
            st.width - 12,
            ...[...rects('sideR'), ...column].filter(b => b.left < st.right).map(b => b.left - st.left - 12),
          );
        return r - l;
      })(),
    };
  });

export type Box = { l: number; t: number; r: number; b: number };
export const meets = (a: Box, b: Box) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

/** The bar, the open Pieces picker if there is one and the card of this id, as boxes on the window. */
export const boxesOf = (page: Page, id: string) =>
  page.evaluate((id): { bar: Box; picker: Box | null; piece: Box } | null => {
    const box = (el: Element | null | undefined): Box | null => {
      const r = el?.getBoundingClientRect();
      return r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
    };
    const picker = document.getElementById('piecePick');
    const bar = box(document.getElementById('selbar')),
      piece = box(document.querySelector(`#cards [data-id="${id}"]`));
    return bar && piece ? { bar, picker: picker?.hidden ? null : box(picker), piece } : null;
  }, id);

export const keysOf = (l: Layout) => l.rows.flatMap(r => r.keys);
export const shape = (l: Layout) => ({ rows: l.rows.map(r => r.keys), tucked: l.tucked });
export const ORDER_AT = new Map<string, number>(ORDER.map((r, i) => [r.key, i]));

export const SELECTIONS: [string, string[]][] = [
  ...SINGLES.map((id): [string, string[]] => [id, [id]]),
  ...Object.entries(MIXED),
  ['connector', []],
];

/** The page of a launch, and what the row tests do and read in it. */
export function barRowsPage(l: Awaited<ReturnType<typeof launch>>) {
  const { page, app } = l;
  const frames = (n = 2) =>
    page.evaluate(
      n =>
        new Promise<void>(done => {
          const next = (left: number) => (left ? requestAnimationFrame(() => next(left - 1)) : done());
          next(n);
        }),
      n,
    );
  const resize = async (width: number, height: number) => {
    await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]?.setSize(s.width, s.height), {
      width,
      height,
    });
    await page.waitForFunction(w => innerWidth === w, width);
    await settle(page, { motion: false });
  };
  const select = async (ids: string[], wire = 'l1') => {
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
    await frames();
    if (ids.length) await page.evaluate(ids => window.__fenmyr.selectOnly(ids), ids);
    else await page.evaluate(w => window.__fenmyr.selectWire(w), wire);
    await quiet(page, { motion: false });
    await frames();
    // a row of a stacked bar takes its padding, height and shadow once the bar stacks, and the lag run delays that change
    await still(page);
  };
  const view = async (x: number, y: number) => {
    await page.evaluate(
      v => {
        Object.assign(window.__fenmyr.view, v);
        window.__fenmyr.applyView();
      },
      { x, y, z: 1 },
    );
    await page.waitForFunction(() => !document.getElementById('stage')?.classList.contains('moving'));
    await frames();
  };
  const layoutOf = async (what: string) => {
    const got = await read(page);
    assert.ok(got, `the bar for ${what} is up`);
    return got;
  };
  // Every group and the name as the page measures them, in the bar's sets: those on the bar, and the tucked ones put back in
  // their set for the length of the read, so each has the width it has with room to spare. ··· is measured too.
  const measured = (): Promise<{ sets: { key: string; width: number }[][]; dots: number }> =>
    page.evaluate(
      home => {
        const bar = document.getElementById('selbar');
        const sets = [...(bar?.querySelectorAll<HTMLElement>(':scope > .sb-row > .sb-set') ?? [])];
        const more = bar?.querySelector<HTMLElement>('[data-popw="more"]');
        // a group is as wide as its own controls, which a group's popups and hidden helpers don't add to
        const width = (el: Element) => {
          const rs = (el.classList.contains('sb-g') ? [...el.children] : [el])
            .filter(e => !e.matches('[data-popw="more"]') && e.getBoundingClientRect().width > 0)
            .map(e => e.getBoundingClientRect());
          return rs.length ? Math.max(...rs.map(r => r.right)) - Math.min(...rs.map(r => r.left)) : 0;
        };
        let dots = 0;
        if (more) {
          const was = more.hidden;
          more.hidden = false;
          dots = more.getBoundingClientRect().width;
          more.hidden = was;
        }
        const tucked = [...(bar?.querySelectorAll<HTMLElement>('.sb-morebody > .sb-g') ?? [])].map(g => ({
          g,
          parent: g.parentElement,
          next: g.nextSibling,
          set: home[g.dataset.bar ?? ''] ?? '',
        }));
        for (const t of tucked) sets.find(x => x.dataset.set === t.set)?.append(t.g);
        const out = sets.map(set =>
          [...set.children].flatMap(el => {
            if (!(el instanceof HTMLElement) || getComputedStyle(el).display === 'none') return [];
            const was = el.hidden;
            el.hidden = false;
            const w = width(el);
            el.hidden = was;
            return w ? [{ key: el.dataset.bar ?? 'name', width: w }] : [];
          }),
        );
        for (const t of tucked.reverse()) t.parent?.insertBefore(t.g, t.next);
        return { sets: out, dots };
      },
      Object.fromEntries(ORDER.map(r => [r.key, r.set])),
    );

  // what the rule says for the widths the page measured and the room it had: the same rows, the same tucks, the same name
  const wanted = async (got: Layout, room: number, maxRows: number) => {
    const m = await measured();
    const parts = m.sets.map(set =>
      set
        .map(p => ({ key: p.key, width: p.width, rank: ORDER.find(r => r.key === p.key)?.rank ?? null }))
        .sort((a, b) => (ORDER_AT.get(a.key) ?? 0) - (ORDER_AT.get(b.key) ?? 0)),
    );
    const out = rowsFor({ sets: parts, gap: got.gap, padding: got.padding, more: m.dots, room, maxRows });
    let i = 0;
    const made = got.rows.map(r => r.sets.map(() => i++));
    return {
      out,
      made,
      hiddenName: got.rows.every(r => !r.keys.includes('name')),
      widths: JSON.stringify(parts.map(set => set.map(p => `${p.key}:${Math.round(p.width)}`))),
    };
  };
  const isTheRule = async (what: string, got: Layout, room: number, maxRows: number) => {
    const w = await wanted(got, room, maxRows);
    assert.deepStrictEqual(
      { rows: w.made, tucked: got.tucked, hideName: w.hiddenName },
      { rows: w.out.rows, tucked: w.out.tucked, hideName: w.out.hideName },
      `${what}: the page has the rule's rows, tucks and name for ${w.widths} in ${room} px`,
    );
  };

  // 20 frames in a row with the same rows, the same tucks and the bar in the same place
  const settles = (what: string) =>
    page
      .evaluate(
        () =>
          new Promise<string[]>(done => {
            const seen: string[] = [];
            const next = () => {
              const bar = document.getElementById('selbar');
              const rows = [...(bar?.querySelectorAll(':scope > .sb-row') ?? [])].map(r =>
                [...r.querySelectorAll(':scope > .sb-set > .sb-g')]
                  .map(g => (g instanceof HTMLElement ? g.dataset.bar : ''))
                  .join(),
              );
              const tucked = [...(bar?.querySelectorAll('.sb-morebody > .sb-g') ?? [])].map(g =>
                g instanceof HTMLElement ? g.dataset.bar : '',
              );
              const r = bar?.getBoundingClientRect();
              seen.push(JSON.stringify([rows, tucked, r?.x, r?.y, r?.width, r?.height]));
              if (seen.length < 20) requestAnimationFrame(next);
              else done(seen);
            };
            requestAnimationFrame(next);
          }),
      )
      .then(seen =>
        assert.deepStrictEqual(
          [...new Set(seen)].length,
          1,
          `${what} keeps one layout for 20 frames: ${[...new Set(seen)].join('  ')}`,
        ),
      );

  // the room on a phone is the strip beside Myra's pill: from the stage's edge to the pill, 16 px in from both
  const stripRoom = () =>
    page.evaluate(() => {
      const s = document.getElementById('stage')?.getBoundingClientRect(),
        m = document.getElementById('mPill')?.getBoundingClientRect();
      return s ? Math.max(260, (m && m.left > s.left ? m.left - 16 : s.right - 16) - (s.left + 16)) : 0;
    });
  return { page, app, frames, resize, select, view, layoutOf, measured, isTheRule, settles, stripRoom };
}
