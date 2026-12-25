import { parseMacFonts } from './macFonts.ts';
import { run } from './util.ts';
import { answeredFonts, FONT_ARGS, powershell } from './winFonts.ts';

// the font families installed on this computer, for notes, docs and Myra's type specimens
let fontCache: Promise<string[]> | null = null;
// the fonts the app always has, listed even if the system doesn't report them
const withOwnFonts = (names: Iterable<string>) =>
  [...new Set([...names, 'DM Sans', 'Caveat'])].sort((a, b) => a.localeCompare(b));

// null when the system's lister failed or ran out of time, which is not the same as a computer with no fonts
async function installed(): Promise<string[] | null> {
  if (process.platform === 'darwin') {
    const r = await run('system_profiler', ['SPFontsDataType', '-json', '-detailLevel', 'mini'], 30);
    return r.code === 0 ? parseMacFonts(r.out.toString('utf8')) : null;
  }
  if (process.platform === 'win32') return answeredFonts(await run(powershell(), FONT_ARGS, 30));
  const r = await run('fc-list', [':', 'family'], 10);
  if (r.code !== 0) return null;
  return r.out
    .toString('utf8')
    .split('\n')
    .map(l => (l.split(',')[0] ?? '').replace(/\\-/g, '-').trim())
    .filter(n => n && !n.startsWith('.'));
}

export function fonts() {
  fontCache ??= installed().then(names => {
    // a failure isn't kept, so the next call asks again
    if (!names) fontCache = null;
    return withOwnFonts(names ?? []);
  });
  return fontCache;
}
