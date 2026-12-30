// Takes the README's screenshots of the app into assets/readme/, in light and dark: the example board, "My first board",
// and the pictures that need a scene made first (tools/readme-scenes.ts): Myra's plan, the themes, the
// accessibility options and Point.
//
//   npm run build && node tools/readme-shots.ts [board plan themes access point]
//
// With names it takes only those. It needs ImageMagick. Each is shot at twice the size of a 1440 × 900 window and scaled to 1760 px wide, which
// is GitHub's README column at twice its pixels; a close-up is a part of that window, scaled the same.
//
// The prototype board's picture, proto-built-light.png and proto-built-dark.png, is the owner's own screenshots of a real
// build, retaken by hand, and this tool does not write over them. Each is a window screenshot made 1760 px wide, with the
// window's four rounded corners made transparent, so the desktop behind them does not show, and its metadata and
// timestamp dropped.
// With ImageMagick, for a shot of height H once scaled:
//
//   magick shot.png -filter Lanczos -resize 1760x -alpha off -strip -write mpr:img +delete mpr:img \
//     \( mpr:img -fill black -colorize 100 -fill white -draw "roundrectangle 0,0,1759,H-1 14,14" -alpha off \) \
//     -compose CopyOpacity -composite -define png:compression-level=9 -define png:exclude-chunk=time proto-built-light.png
import fs from 'node:fs';
import { MODES, OUT, repaintAll, save, withExample } from './readme-frame.ts';
import { SCENES } from './readme-scenes.ts';
import { removeProtoFolders } from './visual-proto.ts';

async function exampleBoard(theme: string) {
  const l = await withExample({ theme });
  try {
    await repaintAll(l.page);
    await save(l.page, `board-${theme}`);
  } finally {
    await l.close();
  }
}

const TAKES: Record<string, () => Promise<void>> = {
  board: async () => {
    for (const mode of MODES) await exampleBoard(mode);
  },
  ...SCENES,
};

const asked = process.argv.slice(2);
const unknown = asked.filter(n => !(n in TAKES));
if (unknown.length)
  throw new Error(`no picture called ${unknown.join(', ')}; there are ${Object.keys(TAKES).join(', ')}`);
fs.mkdirSync(OUT, { recursive: true });
try {
  for (const [name, take] of Object.entries(TAKES)) if (!asked.length || asked.includes(name)) await take();
} finally {
  removeProtoFolders();
}
