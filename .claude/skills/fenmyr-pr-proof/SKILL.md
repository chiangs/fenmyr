---
name: fenmyr-pr-proof
description: Prove a Fenmyr change before it is reported done or opened as a PR. Use when finishing a branch, preparing a PR, or when asked to verify, prove or run the gates on a change. Covers the check, test, visual and perf commands, the revert check for each claim, and the traps that break them.
---

# Prove a Fenmyr change

CLAUDE.md says what the rules are. This says how to show a branch obeys them. "It compiles" is not proof; each claim
needs a test that fails without the change.

## Base

Compare against `origin/main`, or against the branch the work stacks on when it stacks on another. Fetch first, and
say which base you used in the report.

## Gates, in this order

1. `npm run check:fast` after every hand edit. Type check, lint, knip and the budget, then the idle check
   (`tools/idle-check.ts`), the code map, and the checks that `web/themes.css`, the licence and `docs/shortcuts.md` are
   in step.
2. `node tools/touched-tests.ts --run` before pushing any change to markup, CSS or the script that draws them. It runs
   the tests that name a class or id on a line you changed, the ones nobody thought to run (#665, #690). Read the names
   it prints: a common one such as `on` lists many tests, and each line says why a test is there.
3. `npm test` once at the final head. It builds first.
4. `npm run visual -- <base>` for any renderer change. Look at every changed image yourself. Each changed state must be
   in `tools/visual-expected.json` with an accurate reason, and stale entries for changes already on the base must be
   removed.
5. `node tests/perf.ts <base>` for any renderer path change. Run it through
   `flock ~/.cache/fenmyr/perf.lock node tests/perf.ts <base>` when other agents may be running perf, since runs
   share one machine and disturb each other.
6. A change that adds motion, a loop or a timer runs `node tools/idle-probe.ts --away` after `npm run build`, and
   expects `DrawFrame` 0 and rAF callbacks 0: a window nobody is looking at draws nothing. A thing that is meant to keep
   going while away, such as a recording, has its reason in `tools/idle-allowed.json`, and the frames the probe still
   shows are that and nothing else.
7. Screenshots of what you changed, in light and dark and at phone width, taken through `tests/support/launch.ts`
   (headless Electron, no display needed).

## The test tools in full

- `node tools/run-tests.ts --lag 50` runs the tests with every CSS transition and animation starting 50 ms late (it
  sets `FENMYR_MOTION_DELAY`), so a test that waits a fixed time for motion instead of for the page to settle fails.
  `docs`, `smoke`, `theme` and `zoom` start Electron themselves and are not delayed. A change with no transition is
  delayed too, so a test that measures one at once cancels the delay for those elements, as `CHANGES_AT_ONCE` in
  `tests/modeBar.ts` does. The Stress workflow runs it nightly with `--host-lag 150` in four parts, lists the failing files in its summary,
  and turns red when any file fails.
- `node tools/run-tests.ts --affected <ref>` runs only the test files a change since `<ref>` can break (the ones that
  changed, import a changed file, name a changed class, id or file, or are named for a changed source file), or the
  whole suite when the change is to something every test needs, such as `web/style.css` or `tests/support/launch.ts`.
  `--with-node` adds the tests that start no window, and `--list --why` says what picked each file. A pull request into
  a `feat/*` branch runs this in place of the 12 parts and skips install, and runs visual only with the `full-ci` label
  (read at the next push) or a change under `web/` or a CSS file in `src/web/`; one into `main` runs everything, so it
  catches what the picking missed.
- `node tools/run-tests.ts --changed <ref> --repeat 5` runs only the test files added or changed since `<ref>`, each 5
  times in a row, and lists a file once with how many runs failed. CI's Burn-in job runs it with `--lag 50 --host-lag 150` on every
  pull request, in two parts (four for one into a `feat/*` branch), so a new test with a timing bug fails there.
  `--list --changed <ref>` prints the files it would run.
- `node tools/touched-tests.ts [ref]` lists the tests that name a class or id on a line your branch changed in `web/` or
  `src/web/`, since the merge base with `ref` (`origin/main` by default, uncommitted changes included), with the names
  that matched. A test that finds an element by name breaks when a change moves or hides it, whether or not the change
  mentions the test, as `tests/settingsFrame.ts` did twice. A class and an id on one element count for each other.
  `--run` runs them through `tools/run-tests.ts` and forwards `--lag n` and `--repeat n`, `--list` prints bare file
  names, and `--range a..b` reads those commits instead.
- `node tools/idle-probe.ts`, after `npm run build`, measures what an idle window does in a second: rAF callbacks by
  call site, canvas draws, running animations, main-thread work and compositor frames (`DrawFrame`). `--away` backdates
  the last input and waits for the pill and stamps to rest first, so it measures a window nobody is looking at, which
  should show `DrawFrame` 0 and rAF 0. `--display` opens on the real screen and GPU instead of the headless one and adds
  CPU % and wakeups a second for the renderer and GPU processes. `--variant`, `--secs` and `--json` are in its header.

## Revert check

For each claim the change makes:

1. Name the test that covers it.
2. Revert only the fix, keeping the test.
3. Run the test and copy the failing line.
4. Restore the fix and confirm it passes.

A test that passes with the fix reverted proves nothing. Rewrite it.

## Wiring a new test

A new test goes in a new file in `tests/` with its line in `tools/code-map/descriptions.json`, and nothing else.
`tools/run-tests.ts` finds it for `npm test` and for CI's parallel parts. Run it alone with `npm test -- <name>`.

When what it checks needs no window (a parse, a table, wording worked out from data), write it as a plain Node test
with `node:assert`, as `tests/boardFormat.ts` does. It can't race the app. Start Electron only for what has to be drawn,
clicked or measured.

Before pushing, run `node tools/run-tests.ts --changed origin/main --repeat 5 --lag 50 --host-lag 150`. CI's Burn-in job runs
the same on the pull request, and a test that passes once on this machine can still fail there.

## Traps

- **Update bar.** The app's update checker shows a bar when the branch's upstream has commits HEAD lacks. That breaks
  the phone drag check in `tests/contextBar.ts` and the `settings-about` visual state. Unset the upstream, or make sure
  it is not ahead, before running tests.
- **A rebased branch looks diverged too.** The update bar appears whenever the branch differs from its upstream, not only
  when it is ahead, so a freshly rebased branch shows a longer update line and `settings-about` differs by about
  137,000 px that no change of yours caused. Push (with `--force-with-lease`), then run `npm run visual`.
- **A single test runs the built bundle.** `npm test` builds first; `node tests/x.ts` does not. After a change under
  `src/web/`, run `npm run build` before running one test alone, or it tests the old code.
- **Measure a "within tolerance" claim.** `visual` only says that pixels changed. For a change that claims "no visible
  difference" (a colour moved onto a token), measure the largest per-pixel OKLab distance in each changed state and quote
  it; 0.02 is the line below which two colours look the same. List each state in `visual-expected.json` with its number.
- **Reading a computed colour in a test.** `getComputedStyle` returns `oklab(...)`, `oklch(...)` or `color(srgb ...)` for
  a `color-mix()` or `rgb(from ...)`, so do not parse numbers out of it. Call `installPaint(page)` from
  `tests/support/paint.ts`, then `window.__paint(css)` inside `page.evaluate`, which returns `[r, g, b, a]`.
- **Measuring after a state change.** Read after `still(page)`, or take the box with `rect(page, selector)`
  (`tests/support/settled.ts`), which wait for animations that have not started yet. A sleep does not: `node
  tools/run-tests.ts --lag 50 <test>` starts every transition 50 ms late and shows it.
- **Worktrees need `node_modules`.** Symlink the main checkout's `node_modules` or run `npm ci`. Without it
  `tools/build.ts` stops at the `esbuild.wasm` copy and tests see a half-built app.
- **Shared scratch.** Logs named `perf.log`, `visual.log` or `test.log` get mixed when agents share a folder. Keep
  logs in a folder named for your branch.
- **Shared files.** `tools/code-map/descriptions.json` and `tools/visual-expected.json` are touched by every PR.
  Add only your own lines so parallel branches merge cleanly.
- **Idle check.** `tools/idle-check.ts` fails on a repeating animation, a self-scheduling frame loop or a `setInterval`
  under a second that neither rests while away (the table in `src/web/ui/awayRests.ts`, with a `body.away` rule) nor has
  a reason in `tools/idle-allowed.json`. It matches names and lines, not elements, so a green check does not show that a
  rule reaches its element: the probe above and `tests/away.ts` do.
- **Budget.** `npm run budget` prints each count beside its limit in `tools/budget.json`, and fails when one rises.
  `casts`, `darkRules` and `fixedSleeps` are being paid down. The others stay 0: `uncheckedFiles`, `anys`, `longFiles`
  (a file over 400 lines, or 500 in `tests/`, by the budget's count), `markupLogic`, `rawColours`, `sliders`, `segs`, `unexplainedSleeps`,
  `asyncWaits`, `jsMotion`, `silentCatches` and `unexplainedCatches`. After paying a count down, run `node tools/budget.ts --write` to lower its limit.
- **Paying down `fixedSleeps`.** `node tools/sleep-migrate.ts --top 20` swaps the fixed sleeps in the 20 test files with
  the most for a wait on the page's state: `page.waitForTimeout(ms)` becomes `quiet(page, { motion: false })` (no short
  timer of the app pending, no change waiting to be written; `tests/support/settled.ts`) and `settle(page, ms)` becomes
  `settle(page, { motion: false })`, and where a test needs it, the same without `motion: false`, which also waits for
  animations to end. It runs each file with `--repeat 5 --lag 50` with every swap in, then in halves down to single
  sleeps, keeps what stays green, puts back what fails and prints the line it failed on, then runs
  `node tools/budget.ts --write`. It leaves a sleep marked `// sleeps on purpose`, and holds back one above an assertion
  that something did not happen, which quiet() would stop waiting for. `--dry` lists what it would try, `--jobs n` runs
  n files at once, and named files replace `--top`.

## In the cloud container

Things that are true of the sandbox a Claude Code session runs in, not of the code:

- **The real `claude` hides the test stand-in.** `findClaude()` in `src/host/claudePath.ts` falls back to a login shell,
  which here finds the real binary on `~/.local/bin`. Prototype states in `visual`, `tests/buildBlock.ts`, `tests/build.ts`
  and `tests/richIntegration.ts` then fail with "the stand-in never wrote App.tsx". Run them with `SHELL` set to a script
  that execs `bash --noprofile --norc` with `-l` and `-i` dropped, and `PATH` without `~/.local/bin`:
  `SHELL=/path/plainshell PATH=/opt/node22/bin:/usr/local/bin:/usr/bin:/bin node tests/x.ts`.
- **Known failure on a clean `main` here:** `tests/chatSees.ts` (it hides `claude` from `PATH` and the login shell finds it
  anyway). Check against a clean worktree of `origin/main` before calling any other failure yours.
- **Flakes that pass on a rerun alone:** `tests/buildBlock.ts` under load; a 9 px scrollbar strip in `settings-helpers`;
  `PERF WORSE: mainMB` when anything else is running. Run perf and the full suite one after the other, never together.
- **PRs.** `gh pr create` uses GraphQL, which the sandbox blocks. Write the body to a file and use
  `gh api repos/OWNER/REPO/pulls --input pr.json`. Merge only when the user asks.

## Report

Give: the head SHA; each commit and what it proves; each claim with its test and its revert failure line; each
command's outcome line; perf medians if run; screenshot paths; every departure from the brief and why; defaults you
chose, in plain words.
