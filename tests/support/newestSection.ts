/** The lines of WHATSNEW.md with everything blanked but its newest section, from its first "## " to its second. A line
 *  keeps its number, so a test can name `WHATSNEW.md:12`. Older sections stay as they were written. */
export function newestSection(body: string): string[] {
  const lines = body.split('\n');
  const starts = lines.flatMap((l, i) => (l.startsWith('## ') ? [i] : []));
  return lines.map((l, i) => ((starts[0] ?? 0) <= i && i < (starts[1] ?? lines.length) ? l : ''));
}
