// What an icon fills with on hover: the outer closed shapes of its outline drawing, so a ring fills as a disc, and its
// tone paths. Worked out here at build time so the app draws the fill with no path work.
type Point = readonly [x: number, y: number];
type Subpath = { d: string[]; pts: Point[] };
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

const TOKEN = /[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g;
const LETTER = /^[a-zA-Z]$/;
// a box inside another by less than this still counts as inside it, so a stroke's rounding doesn't make a second shape
const TOLERANCE = 0.5;

const fmt = (n: number) => String(Number(n.toFixed(3)));
const pair = (x: number, y: number) => `${fmt(x)},${fmt(y)}`;

// every subpath of one `d`, made absolute; its points are the endpoints, the control points and an arc's endpoint ± radii
function subpaths(d: string): Subpath[] {
  const toks = d.match(TOKEN) ?? [];
  const out: Subpath[] = [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let cur: Subpath | null = null;
  const num = () => {
    const v = Number(toks[i++]);
    if (Number.isNaN(v)) throw new Error(`a number was expected in path "${d}"`);
    return v;
  };
  const begin = () => {
    const sub: Subpath = { d: [`M${pair(x, y)}`], pts: [[x, y]] };
    out.push(sub);
    return sub;
  };
  while (i < toks.length) {
    const tok = toks[i] ?? '';
    if (LETTER.test(tok)) {
      cmd = tok;
      i++;
    }
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    const op = cmd.toUpperCase();
    if (op === 'Z') {
      cur?.d.push('Z');
      cur = null;
      x = startX;
      y = startY;
      // a number after Z has no command to belong to
      if (i < toks.length && !LETTER.test(toks[i] ?? '')) throw new Error(`numbers follow Z in path "${d}"`);
      continue;
    }
    if (op === 'M') {
      x = startX = num() + ox;
      y = startY = num() + oy;
      cur = begin();
      // numbers after the first pair of a move are line-tos
      cmd = rel ? 'l' : 'L';
      continue;
    }
    const sub: Subpath = cur ?? begin();
    cur = sub;
    switch (op) {
      case 'L': {
        x = num() + ox;
        y = num() + oy;
        sub.d.push(`L${pair(x, y)}`);
        sub.pts.push([x, y]);
        break;
      }
      case 'H': {
        x = num() + ox;
        sub.d.push(`L${pair(x, y)}`);
        sub.pts.push([x, y]);
        break;
      }
      case 'V': {
        y = num() + oy;
        sub.d.push(`L${pair(x, y)}`);
        sub.pts.push([x, y]);
        break;
      }
      case 'T': {
        x = num() + ox;
        y = num() + oy;
        sub.d.push(`T${pair(x, y)}`);
        sub.pts.push([x, y]);
        break;
      }
      case 'C': {
        const [x1, y1, x2, y2, ex, ey] = [num() + ox, num() + oy, num() + ox, num() + oy, num() + ox, num() + oy];
        sub.d.push(`C${pair(x1, y1)},${pair(x2, y2)},${pair(ex, ey)}`);
        sub.pts.push([x1, y1], [x2, y2], [ex, ey]);
        x = ex;
        y = ey;
        break;
      }
      case 'S':
      case 'Q': {
        const [x1, y1, ex, ey] = [num() + ox, num() + oy, num() + ox, num() + oy];
        sub.d.push(`${cmd.toUpperCase()}${pair(x1, y1)},${pair(ex, ey)}`);
        sub.pts.push([x1, y1], [ex, ey]);
        x = ex;
        y = ey;
        break;
      }
      case 'A': {
        const [rx, ry, turn, large, sweep] = [num(), num(), num(), num(), num()];
        x = num() + ox;
        y = num() + oy;
        sub.d.push(`A${fmt(rx)},${fmt(ry)},${fmt(turn)},${fmt(large)},${fmt(sweep)},${pair(x, y)}`);
        sub.pts.push([x, y], [x - rx, y - ry], [x + rx, y + ry]);
        break;
      }
      default:
        throw new Error(`unknown path command "${cmd}" in path "${d}"`);
    }
  }
  return out;
}

const boxOf = (s: Subpath): Box => {
  const xs = s.pts.map(p => p[0]);
  const ys = s.pts.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const holds = (outer: Box, inner: Box) =>
  outer[0] <= inner[0] + TOLERANCE &&
  outer[1] <= inner[1] + TOLERANCE &&
  outer[2] >= inner[2] - TOLERANCE &&
  outer[3] >= inner[3] - TOLERANCE;

// the smallest box round everything a fragment draws, undefined when it draws nothing
export function drawnBox(svg: string): Box | undefined {
  const boxes = [...svg.matchAll(/\sd="([^"]+)"/g)].flatMap(m => subpaths(m[1] ?? '').map(boxOf));
  if (!boxes.length) return undefined;
  return [
    Math.min(...boxes.map(b => b[0])),
    Math.min(...boxes.map(b => b[1])),
    Math.max(...boxes.map(b => b[2])),
    Math.max(...boxes.map(b => b[3])),
  ];
}

// the subpaths of every `d="…"` in a fragment that no other subpath's box contains, each as a `<path d="…"/>`, absolute only
export function outerShapes(svg: string): string {
  const subs = [...svg.matchAll(/\sd="([^"]+)"/g)].flatMap(m => subpaths(m[1] ?? ''));
  const boxes = subs.map(boxOf);
  // two shapes with the same box hold each other: the first one stays
  const covered = (k: number) =>
    boxes.some((b, j) => {
      const mine = boxes[k];
      if (j === k || !mine || !holds(b, mine)) return false;
      return !holds(mine, b) || j < k;
    });
  const shown = subs.filter((_, k) => !covered(k));
  return shown
    .map(s => {
      const d = s.d.join('');
      return `<path d="${d}"/>`;
    })
    .join('');
}

// the paths of a fragment marked as the duotone tint (class t, or t2 on Myra's own icons), without their class, so the
// fill's own colour applies
export function tonePaths(svg: string): string {
  return [...svg.matchAll(/<path\b[^>]*>/g)]
    .flatMap(m => {
      const tag = m[0];
      const classes = /\sclass="([^"]*)"/.exec(tag)?.[1]?.split(/\s+/) ?? [];
      const d = /\sd="([^"]+)"/.exec(tag)?.[1];
      return d && (classes.includes('t') || classes.includes('t2')) ? [`<path d="${d}"/>`] : [];
    })
    .join('');
}
