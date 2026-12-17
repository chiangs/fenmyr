import fs from 'node:fs';

/** The lines a stand-in has finished appending to its log. A run may be writing its line as the test reads, so the part
 *  after the last newline is left for the next read. */
export const logLines = (file: string): string[] =>
  fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').slice(0, -1) : [];
