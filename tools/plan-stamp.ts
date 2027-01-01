// Prints the last line of a plan, "Plan checked against main at <commit> (<date>).", and only from a checkout that has
// every commit of origin/main, fetched now. The fenmyr-issue skill takes the line from here and never writes it by
// hand, so a plan can't carry main's commit unless it was read there. `--base feat/<name>` stamps a part of a feature
// against its branch.
import { behindOf, behindWords } from './behind.ts';

const at = process.argv.indexOf('--base'),
  branch = (at > 0 && process.argv[at + 1]) || 'main';
const b = behindOf(process.cwd(), branch);
if (!b) {
  console.error(`plan-stamp: git can't compare this checkout with origin/${branch}`);
  process.exit(1);
}
if (b.behind > 0) {
  console.error(`plan-stamp: no stamp. ${behindWords(b, branch)}`);
  process.exit(1);
}
console.log(`Plan checked against ${branch} at ${b.tip} (${new Date().toISOString().slice(0, 10)}).`);
