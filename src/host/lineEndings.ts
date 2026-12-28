// The .gitattributes Fenmyr keeps in prototypes/, so a file git puts back has the same line endings on any system.
import fs from 'node:fs';
import path from 'node:path';
import { SHARED } from '../shared/repos.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import { ATTRIBUTES } from './protoStarter.ts';

// Whether the person's own .gitattributes at the top of the repo says how some files' lines end, or has git keep some in
// another form (a filter, $Id$, an encoding). Ours in prototypes/ would
// win over it there, so theirs is left to decide alone. `* text=auto`, which GitHub offers, and
// what Git LFS writes for the files it keeps ask for nothing ours undoes.
function ownEndings(repo: string) {
  const file = path.join(repo, '.gitattributes');
  if (!fs.existsSync(file)) return false;
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .map(line => line.trim())
    .some(
      line =>
        !/^(#|\*\s+text=auto(\s+eol=lf)?$)|\sfilter=lfs\b/.test(line) &&
        /\s[-!]?(text|eol|binary|crlf|filter|ident|working-tree-encoding)\b/.test(line),
    );
}

// prototypes/.gitattributes where the repo has none, and none of the other shared files: a repo whose prototypes were made
// before the file came, or by someone else, would otherwise have git change their line endings when it puts a file back.
// A person's own is never written over. One that can't be written is logged, and the work goes on without it.
export function keepEndings(repo: string) {
  try {
    const file = path.join(repo, SHARED.attributes);
    if (ownEndings(repo) || fs.existsSync(file)) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, ATTRIBUTES);
  } catch (e) {
    log('attributes-not-written', thrownFields(e));
  }
}
