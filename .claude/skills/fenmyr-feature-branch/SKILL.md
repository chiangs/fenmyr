---
name: fenmyr-feature-branch
description: Run a Fenmyr feature that lands in several parts on a feat/<name> branch, each part a pull request into it and one final pull request into main. Use when asked to build something in phases, parts or waves, to set up a feat/ branch, to open, rebase or merge a part, or to open the feature's final pull request. Covers the worktrees, the lighter CI a part gets, when a part may merge, the files parts clash on, and the full proof the final pull request needs.
---

# A feature on a feat/ branch

A feature too big for one pull request lands on `feat/<name>` in parts. Each part is reviewed and tested on its own with
a lighter CI tier, and the final pull request, `feat/<name>` into `main`, runs everything once. The maintainer merges
every pull request into `main`.

## Set up

1. Make the branch from `origin/main` without checking it out, so the main checkout (which may be running the app) is
   left alone:

   ```sh
   git fetch origin
   git push origin origin/main:refs/heads/feat/<name>
   ```

2. Each part gets its own worktree and branch from the feature branch, with the main checkout's `node_modules`:

   ```sh
   git worktree add --no-track .claude/worktrees/<part> -b <part-branch> origin/feat/<name>
   ln -s <main checkout>/node_modules .claude/worktrees/<part>/node_modules
   ```

   `--no-track` keeps the part from tracking the feature branch. The app's update checker shows its bar when a branch
   differs from its upstream, and that bar breaks `tests/contextBar.ts` and the `settings-about` visual state.

3. Two parts that touch the same files run one after the other, not side by side.

## A part

1. Work and prove it as `fenmyr-pr-proof` says, against `origin/feat/<name>`, not `origin/main`:
   `npm run check:fast`, `node tools/run-tests.ts --affected origin/feat/<name> --with-node`, and
   `node tools/run-tests.ts --changed origin/feat/<name> --repeat 5 --lag 50 --host-lag 150`. Run `npm run visual -- origin/feat/<name>`
   for a renderer change.
2. Push and open the pull request into the feature branch: `gh pr create --base feat/<name>`. Its title and body become a
   bullet of the final commit on `main`, so write them as carefully as a pull request into `main`.
3. CI for a pull request into `feat/*` (`.github/workflows/ci.yml`, read back by `tests/ciTiers.ts`):
   - `checks`: types, lint, knip and the budget.
   - `Plan`, then `Affected tests`: only the tests the change can break (`tools/affected-tests.ts`) and every test that
     starts no window, in place of the 12 parts. A change under `src/kit/process/` also picks every Electron test that
     makes a process prototype, since each one runs a copy of the kit that no import shows.
   - `Burn-in`: each added or changed test 5 times with the 50 ms lag, in 4 parts.
   - `visual` against the feature branch, only with the `full-ci` label or a change under `web/` or to a CSS file in
     `src/web/`. The label counts from the next push, since a rerun reads the labels its run began with.
   - No `install` and no full suite. Pushing to `feat/<name>` itself runs nothing: only pull requests and `main` run CI.
4. Before each push to a part's branch, `gh pr view <n> --json state`: it may already be merged, and a push to a merged
   branch reaches nothing.

## Merging a part

A part merges into `feat/<name>` (`gh pr merge <n> --squash`) only when every check at its head is green.

- **CI ran on the merge with the base as it was.** A part green alone can fail once another part lands. When the
  feature branch has moved since the part's last run, bring it up to date (`gh pr update-branch <n>`, or rebase onto
  `origin/feat/<name>` and push with `--force-with-lease`, since the part's branch is yours) and wait for the new run.
  Rerunning the old jobs reuses the old merge.
- **A new budget count fails parts that were green.** When a part adds a count to `tools/budget.ts` (#797 added
  `longLines`), every part after it is held to it. Rebase, run `npm run check:fast` again, and fix what it finds before
  merging.
- **Files parts clash on.** `package.json`, `CLAUDE.md`, `tools/code-map/descriptions.json`, `tools/budget.json`,
  `tools/visual-expected.json` and `tools/test-times.json`. Each part adds only its own lines. Resolve a clash by keeping
  both sides; in `tools/budget.json`, keep every key from both and the lower limit on each, then run `npm run budget`.
- **The process kit's stamp.** Two parts that change `src/kit/process/` both raise `v` in `src/kit/process/kit.json`
  and clash there when the second is rebased. Take either side, then run `node tools/kit-stamp.ts`: it sets `v` to the
  feature branch's plus one, however often the part was stamped before, so `v` is never set by hand.

## The final pull request

1. Bring the feature branch up to date with `main` by merging, never by rebasing: other worktrees and pull requests stand
   on it, so it is never force-pushed. `gh pr update-branch` on the final pull request merges `main` into it.
2. Open it: `gh pr create --base main --head feat/<name>`. The body lists each part's pull request with one line on what
   it did, and links the issue.
3. It runs the whole of CI: the 12 test parts, `install`, Burn-in in 2 parts on every test the feature changed, and `visual` against
   `main` in 3 parts. Every changed visual state is in `tools/visual-expected.json` with an accurate reason, and entries the parts
   added for states `main` already has are removed.
4. The rest of the proof from `fenmyr-pr-proof`, run at the feature branch's head: `node tests/perf.ts origin/main` for
   any renderer change, `node tools/idle-probe.ts --away` for new motion, loops or timers, and the screenshots.
5. The maintainer reviews and merges it.

## Clean up

Once a part merges, remove its worktree and branch: `git worktree remove .claude/worktrees/<part>` and
`git branch -D <part-branch>`. Once the final pull request merges, do the same for any left, and delete
`feat/<name>` on GitHub if it wasn't deleted with the merge.
