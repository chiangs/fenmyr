import { execFile } from 'node:child_process';
import { parseMacFonts } from './macFonts.ts';

// the font families installed on this computer, for notes, docs and Myra's type specimens
let fontCache: Promise<string[]> | null = null;
// the fonts the app always has, listed even if the system doesn't report them
const withOwnFonts = (names: Iterable<string>) =>
  [...new Set([...names, 'DM Sans', 'Caveat'])].sort((a, b) => a.localeCompare(b));

export function fonts() {
  if (process.platform === 'darwin') {
    fontCache ??= new Promise(res => {
      const ask = ['SPFontsDataType', '-json', '-detailLevel', 'mini'];
      execFile('system_profiler', ask, { maxBuffer: 256 << 20, timeout: 30000 }, (_err, out) =>
        res(withOwnFonts(parseMacFonts(String(out)))),
      );
    });
    return fontCache;
  }
  fontCache ??= new Promise(res => {
    execFile('fc-list', [':', 'family'], { maxBuffer: 16 << 20 }, (_err, out) => {
      const names = String(out || '')
        .split('\n')
        .map(l => (l.split(',')[0] ?? '').replace(/\\-/g, '-').trim())
        .filter(n => n && !n.startsWith('.'));
      res(withOwnFonts(names));
    });
  });
  return fontCache;
}
