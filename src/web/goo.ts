import { busyEyes, busySway, drawBusy, type Look } from './gooBusy.ts';
import { blinking, gooLoop } from './gooLoop.ts';
import { grid } from './gooPixels.ts';
import { drawHat, drawPoseExtras } from './gooPoses.ts';
import { mix } from './gooShapes.ts';
import { isAway } from './ui/away.ts';
import { muteHex } from './ui/color.ts';

// Myra in pixels: a little cloudberry (a bumpy cluster of golden beads with a leafy crown, ink eyes and blush).
// She breathes, blinks, glances around, hops when she does something, and has a look of her own for each kind of work.
// The art is Myra's own (see TRADEMARKS.md). The API is the one the app has always used: Goo(canvas, opts) → { hop, busy, room, wiggle, pose, hat, lively, setColors, draw }.

export type Pixel = 'B' | 'S' | 's' | 'D' | 'd' | 'L' | 'l';
export type GooColors = { B: string; S: string; D: string; L?: string; l?: string };
export type Pose = 'sleepy' | 'shook' | 'sigh' | 'happy' | 'love' | 'dizzy' | 'curious';
// headroom: rows of room above her; manual: the caller draws her
type GooOptions = { headroom?: number; colors?: GooColors; manual?: boolean };

function context2d(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d');
  if (!g) throw new Error('no 2D canvas for Myra');
  return g;
}

export function Goo(canvas: HTMLCanvasElement, opts: GooOptions = {}) {
  const GW = 16,
    GH = 15,
    W = canvas.width,
    H0 = canvas.height,
    px0 = Math.max(1, Math.floor(Math.min(W / (GW + 1), H0 / (GH + 1))));
  if (opts.headroom) {
    // rows of room above her (kept so callers that ask for it still line up)
    const cs = getComputedStyle(canvas),
      k = (parseFloat(cs.height) || H0) / H0,
      extra = opts.headroom * px0;
    canvas.height = H0 + extra;
    canvas.style.height = `${(H0 + extra) * k}px`;
    canvas.style.marginTop = `calc(${cs.marginTop || '0px'} - ${extra * k}px)`;
  }
  const g = context2d(canvas),
    H = canvas.height;
  let col: GooColors = opts.colors || { B: '#f6a63c', S: '#ffe0a0', D: '#de8526' },
    pal: Record<Pixel, string> | null = null;
  const palette = (): Record<Pixel, string> =>
    pal ||
    (pal = {
      B: col.B,
      S: col.S,
      s: mix(col.B, col.S, 0.45),
      D: col.D,
      d: mix(col.D, '#000000', 0.22),
      L: col.L || '#7cc95e',
      l: col.l || '#3f8f3c',
    }); // a color can bring its own leaves (a green Myra gets teal ones, so the crown still shows);
  let hopT = -9,
    // the work she is busy with, the one before it (whose prop is being put away) and when it changed
    busy: Look | null = null,
    busyWas: Look | null = null,
    busyAt = -9,
    // room for a prop; a narrow docked chat has none
    room = true,
    // when her hammer last struck, on performance.now()'s clock in seconds
    strikeAt = -9,
    look = 0,
    lookTo = 0,
    nextLook = 0,
    pose: Pose | null = null,
    showOff = false,
    wiggleUntil = 0,
    // She holds still while nobody is looking, once she has settled. Her breath and her pose's motion then stop, and when
    // she moves again they go on from the moment they stopped (restedAt, on her own clock, which runs shift behind the
    // page's), so the frame she wakes on is the frame she held.
    rested = false,
    restedAt = 0,
    // her own clock at the last frame, to tell when her breath has passed its rest since
    lastPt = 0,
    shift = 0,
    hatOn = false; // pose: 'sleepy' | 'shook' | 'sigh' | 'happy' | 'love' | 'dizzy' | 'curious' | null; showOff: move even in calm mode (when someone asked her to)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // calm and the system's reduced motion both keep her still, apart from blinking; a prop stays, still
  const calmNow = () => (window.myraCalm || reduced.matches) && !showOff;
  // She can rest between blinks only when nothing she draws follows the clock. Calm stills her body and her props, but
  // every pose keeps something moving (a question mark bobs, hearts rise, a puff of air comes and goes) and the
  // painting look changes its brush colour every 1.2 s.
  const isStill = () => calmNow() && !pose && busy !== 'painting';
  // Calmest and hidden: her colors softened toward a gentle gray (kept light so she still reads as her color)
  const mutedCache = new Map<string, string>();
  const mute = (hex: string) => {
    if (!window.myraMuted) return hex;
    const known = mutedCache.get(hex);
    if (known) return known;
    const out = muteHex(hex);
    mutedCache.set(hex, out);
    return out;
  };
  function frame(now: number) {
    const t = now / 1000,
      px = px0,
      P = palette();
    if (rested) shift = t - restedAt;
    const away = isAway();
    let pt = t - shift;
    g.clearRect(0, 0, W, H);
    // her glance goes back to the middle while nobody is looking, so she can rest facing front
    if (away) lookTo = 0;
    else if (t > nextLook) {
      lookTo = [-1, 0, 0, 1][Math.floor(Math.random() * 4)] ?? 0;
      nextLook = t + 1.5 + Math.random() * 2.5;
    }
    look += (lookTo - look) * 0.2;
    const calm = calmNow(),
      slid = calm ? 1 : Math.min(1, (t - busyAt) / 0.25),
      hp = t - hopT,
      hopping = !calm && hp < 0.45,
      wiggling = t * 1000 < wiggleUntil && !calm,
      lift = hopping ? Math.sin((hp / 0.45) * Math.PI) * 3 : 0; // calm: she sits still (she still blinks)
    const sighPh = pose === 'sigh' ? Math.floor((t % 0.78) / 0.26) : 0; // the sigh runs normal, sigh, normal at 260 ms a frame, like her stamp
    // each face has its own motion: shook trembles, sleepy breathes slow and deep, and she deflates a little mid-sigh
    const wig = wiggling
      ? Math.sin(t * 14) * 0.6
      : busy && !pose
        ? busySway(busy, t, calm)
        : pose === 'shook' && !calm
          ? Math.sin(t * 38) * 0.55
          : pose === 'dizzy'
            ? Math.sin(t * 5) * 0.8
            : 0;
    if (calm) look = 0;
    // Settled, but for her breath: her eyes are open and forward, and nothing she does is under way. She rests as her
    // breath passes zero, twice in each, on the frame that passes it: a slow machine's frames are far enough apart to
    // step over the moment itself, and she then went on drawing for seconds.
    const settled =
        away &&
        !busy &&
        !(busyWas && slid < 1) &&
        !hopping &&
        !wiggling &&
        (!pose || pose === 'sleepy') &&
        !blinking(t) &&
        Math.abs(look) < 0.05,
      pace = pose === 'sleepy' ? 1.3 : 2.4,
      zero = (Math.floor((pt * pace) / Math.PI) * Math.PI) / pace,
      passed = !calm && lastPt < zero;
    rested = settled && (calm || passed || Math.abs(Math.sin(pt * pace)) < 0.05);
    if (rested && passed) pt = zero;
    lastPt = pt;
    restedAt = pt;
    const breathe = calm
      ? 0
      : pose === 'sleepy'
        ? Math.sin(pt * pace) * 0.07
        : pose === 'sigh' && sighPh === 1
          ? -0.06
          : pose === 'happy'
            ? Math.abs(Math.sin(pt * 7)) * 0.07
            : Math.sin(pt * pace) * 0.04;
    const ox = (W - GW * px) / 2 + wig * px * 0.5,
      oy = H - GH * px - Math.round(lift) * px;
    g.save();
    g.translate(W / 2, H);
    if (pose === 'curious') g.rotate(Math.sin(t * 2.4) * 0.1);
    g.scale(1 - breathe * 0.5, 1 + breathe);
    g.translate(-W / 2, -H); // curious: her head tilts one way and the other
    grid.forEach((row, y) => {
      row.forEach((c, x) => {
        if (c) {
          g.fillStyle = mute(P[c]);
          g.fillRect(ox + x * px, oy + y * px, px, px);
        }
      });
    });
    const blink = blinking(t),
      ex = Math.round(look),
      ink = mute('#2a1708');
    const closed = pose === 'sleepy' || (pose === 'sigh' && sighPh === 1);
    if (pose === 'shook') {
      // wide white eyes, a round open mouth, a sweat drop
      g.fillStyle = mute('#ffffff');
      [3, 10].forEach(c => {
        g.fillRect(ox + c * px, oy + 7 * px, px * 2, px * 3);
      });
      g.fillStyle = ink;
      [4, 11].forEach(c => {
        g.fillRect(ox + c * px, oy + 8 * px, px, px);
      });
      g.fillRect(ox + 7 * px, oy + 11 * px, px * 2, px * 2);
      g.fillStyle = mute('#c8dcf0');
      g.fillRect(ox + 14.5 * px, oy + (3.5 + Math.sin(t * 5) * 0.4) * px, px * 1.3, px * 2.4);
    } else if (pose === 'curious') {
      // eyes looking up and over, at the question mark
      g.fillStyle = ink;
      [4, 11].forEach(c => {
        g.fillRect(ox + (c + 1) * px, oy + 7.2 * px, px, px * 2);
      });
    } else if (pose === 'happy') {
      // beaming: eyes as arches
      g.fillStyle = ink;
      [4, 11].forEach(c => {
        g.fillRect(ox + (c - 1) * px, oy + 9 * px, px, px);
        g.fillRect(ox + c * px, oy + 8 * px, px, px);
        g.fillRect(ox + (c + 1) * px, oy + 9 * px, px, px);
      });
    } else if (pose === 'love') {
      // heart eyes
      g.fillStyle = mute('#e5586d');
      [3, 10].forEach(c => {
        g.fillRect(ox + c * px, oy + 7.5 * px, px, px);
        g.fillRect(ox + (c + 2) * px, oy + 7.5 * px, px, px);
        g.fillRect(ox + c * px, oy + 8.5 * px, px * 3, px);
        g.fillRect(ox + (c + 1) * px, oy + 9.5 * px, px, px);
      });
    } else if (pose === 'dizzy') {
      // x eyes
      g.fillStyle = ink;
      [4, 11].forEach(c => {
        const crosses: [number, number][] = [
          [-1, 7],
          [1, 7],
          [0, 8],
          [-1, 9],
          [1, 9],
        ];
        crosses.forEach(([dx, r]) => {
          g.fillRect(ox + (c + dx) * px, oy + r * px, px, px);
        });
      });
    } else if (closed) {
      // eyes shut: sleepy, or mid-sigh
      g.fillStyle = ink;
      [3, 10].forEach(c => {
        g.fillRect(ox + c * px, oy + 8.5 * px, px * 3, px * 0.9);
      });
    } else {
      const e = (busy && busyEyes(busy, t, calm)) || { dx: ex, dy: 0 };
      g.fillStyle = ink;
      [4, 11].forEach(c => {
        g.fillRect(ox + (c + e.dx) * px, oy + (blink ? 8.5 : 8 + e.dy) * px, px, blink ? px * 0.4 : px * 2);
      });
    }
    g.fillStyle = mute('#ff8fa8');
    [2, 13].forEach(c => {
      g.fillRect(ox + c * px, oy + 10 * px, px, px);
    });
    if (pose === 'curious') {
      g.fillStyle = ink;
      g.fillRect(ox + 7.5 * px, oy + 11 * px, px, px);
    } // a small round mouth
    else if (pose === 'happy') {
      g.fillStyle = ink;
      g.fillRect(ox + 6 * px, oy + 11 * px, px * 4, px);
      g.fillRect(ox + 7 * px, oy + 12 * px, px * 2, px);
    } // a big open smile
    else if (pose === 'dizzy') {
      g.fillStyle = mute(P.d);
      [6, 8, 10].forEach((c, i) => {
        g.fillRect(ox + (c - 0.5) * px, oy + (11 + (i % 2) * 0.6) * px, px * 1.3, px * 0.8);
      });
    } // a wobbly mouth
    else if (pose !== 'shook') {
      g.fillStyle = mute(P.d);
      if (pose === 'sigh') g.fillRect(ox + 6.5 * px, oy + 11 * px, px * 3, px);
      else g.fillRect(ox + 7 * px, oy + 11 * px, px * 2, px);
    } // a small smile
    const paint = { g, t, ox, oy, px, mute };
    if (pose) drawPoseExtras(pose, { ...paint, t: pt, sighPh });
    if (room) {
      if (busy) drawBusy(busy, { ...paint, still: calm, out: 1 - slid, struck: t - strikeAt });
      if (busyWas && slid < 1) drawBusy(busyWas, { ...paint, still: calm, out: slid, struck: t - strikeAt });
    }
    if (hatOn) drawHat(paint);
    g.restore();
  }
  // manual: no loop, because the caller draws her at times it picks (the README art, the Myra sheet and the tests)
  const loop = opts.manual ? null : gooLoop(canvas, frame, isStill, () => rested);
  const poke = () => loop?.poke();
  reduced.addEventListener('change', poke);
  return {
    hop() {
      hopT = performance.now() / 1000;
      poke();
    },
    /** Her look: the work she is busy with or what the person has in hand, or null for none. */
    busy(look: Look | null) {
      if (look === busy) return;
      busyWas = busy;
      busy = look;
      busyAt = performance.now() / 1000;
      poke();
    },
    busyLook: () => busy,
    room(on: boolean) {
      room = on;
      poke();
    },
    roomy: () => room,
    /** Brings her hammer down once, as a screen lands. */
    strike() {
      strikeAt = performance.now() / 1000;
      poke();
    },
    wiggle(ms: number) {
      wiggleUntil = performance.now() + ms;
      poke();
    },
    lively(on: boolean) {
      showOff = !!on;
      poke();
    },
    pose(p?: Pose | null) {
      pose = p || null;
      poke();
    },
    hat(on: boolean) {
      hatOn = !!on;
      poke();
    },
    setColors(c: GooColors) {
      col = c;
      pal = null;
      poke();
    },
    /** Whether nothing she shows follows the clock, so she is drawn only at a blink or a change. */
    isStill,
    // at: a time on performance.now()'s clock, for a frame that is the same every time it is drawn
    draw(at = performance.now()) {
      frame(at);
    },
  };
}

// the tests and the art tools draw her through the window
export function initGoo() {
  window.Goo = Goo;
}
