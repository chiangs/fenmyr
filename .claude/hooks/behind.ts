// As a session starts, say how far this checkout is behind origin/main, so nothing is read, planned or built from old
// code without the session being told. It only says: what it prints goes into the session's context.
import { behindOf, behindWords } from '../../tools/behind.ts';

const dir = process.env.CLAUDE_PROJECT_DIR;
const b = dir ? behindOf(dir) : null;
if (b && b.behind > 0) console.log(behindWords(b));
