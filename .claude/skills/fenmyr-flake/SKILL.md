---
name: fenmyr-flake
description: Find and fix a Fenmyr test that fails now and then, in CI or locally, and passes on a rerun. Use when a CI run needed a rerun, tools/flakes.ts lists a test, Burn-in or the nightly Stress run fails, or a test fails under --lag, --repeat or --jobs. Covers reading the failure, the classes of flake seen in this repo and the tool that fixes each, and the proof that it stays fixed.
---

# Fix a flaky test

A flake is a bug in the test or in the app that only a slow or busy machine shows. Find the cause before changing
anything. Raising a timeout alone is not a fix: when a window is legitimately wider on a busy runner, say why in a
comment, and keep the wait ending as soon as the state arrives.

## Read the failure

1. `node tools/flakes.ts --days 14` first lists every push to `main` that was red on its first try, with what failed
   and the share of pushes that was; a push nobody reran is there too. Then it lists every CI run that needed a rerun,
   the test or job that failed on the first attempt with its first failing line, and whether the same commit then
   passed. Its last lines count the pull request runs that failed once and were never rerun. Those are not flakes until
   you read one: the change may have been at fault. The usual run list hides a failed first attempt, so this is the
   count to trust.
2. Find the failed job of that attempt and read its whole log:

   ```sh
   gh run view <run> --attempt 1 --json jobs --jq '.jobs[] | select(.conclusion=="failure") | "\(.databaseId) \(.name)"'
   gh api --allow-escape-sequences repos/chiangs/fenmyr/actions/jobs/<job id>/logs > job.log
   ```

   Look for `failed (exit`, `##[error]` and `FAILED` (from `checks()`). Read the lines before it, and which other file ran
   beside it: CI runs two files at a time in each part.
3. Playwright's call log after a click timeout says what the target was doing on each try. "not stable", then "another
   element intercepts", then "detached", then "not visible" means the thing moved, was covered and was drawn again under
   the press.
4. Reproduce before fixing. Try, in this order: `node tools/run-tests.ts <name> --repeat 20 --lag 50`; the same with
   `--host-lag 150`, which makes the host answer every call 150 ms late (a test that reads the page before the host's
   answer has reached it fails every time, as on a busy runner); the same with `--jobs 8`, which runs copies side by
   side to load the machine (not for a file that runs alone, below); `FENMYR_CPU_SLOW=4 node tests/<name>.ts` (after
   `npm run build`), which slows the page's CPU through the DevTools protocol.
5. If it won't reproduce and the log doesn't say enough, add what the next failure needs to the assertion's message (the
   state read, the events a button saw) and say in the commit that it is instrumentation, not a fix.

## Classes seen here, and the fix for each

| Class | Seen in | Fix |
|---|---|---|
| A wait on one sign, then a read of the whole state | layout (tabs drawn, dropdown class a frame later), modeCard, boardGuides (`saved` brought by an earlier write), zipFolders (first line in her bubble) | `eventually(read, expected)` from `tests/support/eventually.ts` on the whole state; `savedAfter`, `saveWatch` or `savesQuiet` from `tests/support/saves.ts` for a write; `saidMark` and `heardLine` from `tests/support/said.ts` for what Myra says |
| A fixed sleep | most of `tests/` until #792 | `quiet(page)` or `still(page)`; `tools/sleep-migrate.ts` swaps them and keeps a swap only if it passes `--repeat 5 --lag 50` |
| Script motion `still()` missed | link (click on Myra mid-hop) | register the motion with `scriptMotion(name)` or `frameLoop(tick, name)` in `src/web/ui/motion.ts`, so `still()` sees it through `window.__fenmyr.scriptMoving()` |
| A press that lands mid-scroll or mid-animation | pieceBarFit, colourGlyphs (Playwright's fourth try scrolled the stage), sync (a new chat line scrolled the button away between down and up) | fix the app when a person could hit it too (`#stage` is `overflow: clip` now); press after `still()`; `locator.dispatchEvent('click')` when what is checked is the press's effect, not the aim (`tests/sync.ts`) |
| Answers that arrive out of order | the git bar (an older `gitStatus` drew last and closed More) | fix the app: count reads and draw only the newest (`renderGitBar` in `src/web/proto/gitbar.ts`); `tests/gitBarOrder.ts` forces the order |
| A read before the host's answer | github, imageActions, richLinks, setup (a click, then `quiet()` or a read, with the call still on its way) | `--host-lag 150` shows it every time. `quiet()` waits for the host's answer to each call, so a test that read after `quiet()` is fixed by it; for a call it leaves out (`LONG_CALLS`) or work the host does after answering, wait on what it will show (`eventually()`) |
| A late timer from an earlier step | smokeCards tags (the first note's 120 ms close shut the second's pop), partNames (a 20 ms focus took the keyboard back) | fix the app so the timer checks it still owns what it acts on; the test waits out the timer so the old code fails every time (`tests/tagPopStale.ts`) |
| A window a busy runner closes | buildQueueStatus (the line names the build only between a note ending and the build ending) | widen the window the test sets up (the stand-in build takes 20 s) with a comment saying why, and keep the wait ending as soon as the line changes |
| A wait cut short | twoComputers on Windows, buildQueue, processKitUpdate (a loop that said 15 or 20 s ended at the 5 s of the `quiet()` inside it, on one slow answer from the host) | `untilOn()` from `tests/support/until.ts`, which gives `quiet()` the time that is left; `tests/untilCopies.ts` fails on a loop of a test's own |
| Wall-clock timing | planGlide (60 ms between wheel notches) | the fake clock in `tests/support/clock.ts`: `installClock`, `freeze`, `tick`, `skip` |
| A neighbour under `--jobs 2` | panelGone, updateNow | a reason in `SERIAL` in `tools/test-parts.ts`; a file that matches `MEASURES_TIME` (rAF, `performance.now`, frames, a trace) runs alone already |

## What each wait can and can't see

- `still(page)` (`tests/support/settled.ts`): no CSS transition or animation running or waiting out its delay, and no
  registered script motion, two frames in a row. It does not see timers, saves, or motion that isn't registered.
- `quiet(page)`: `still()`, plus no app timer under 1.5 s pending (`window.__pendingTimers`, polls left out), no change
  waiting to be written, and no call to the host without its answer (`window.__fenmyr.pendingOps()`). It leaves out the
  ops that wait on Claude, a long transcription or a sign-in (`LONG_CALLS` in `tests/support/settled.ts`), and a timeout
  names the call it waited for, such as `the host's answer to gitStatus`. It can't see a promise that waits on something
  else, work the page has not begun, or what the host does after it has answered (a file it writes, a program it starts):
  wait for those on what they will show. `still()` does not wait for calls. `{ motion: false }` skips the motion part.
  Above an assertion that something did *not* happen, `quiet()` proves nothing: it stops waiting when nothing is pending.
- `settle(page)` (`tests/support/launch.ts`): the top bars' saving words gone, fonts and view at rest, then `quiet()`.
  `settle(page, ms)` sleeps first and is counted by the budget.
- `rect(page, selector)`: a box read after `still()`.
- `eventually()` and `eventuallyFind()`: read again every 50 ms until the value matches; the failure prints the last value
  against the expected one. Use them for anything outside the page too: a file, a stand-in's log, a count.
- `untilOn(page, ms, seen)` (`tests/support/until.ts`): makes the `until(check, what)` a test waits with. It reads the
  check again each time the page is quiet, for all of `ms`; the failure says what the page shows and what it still waited
  for.
- `checks()` (`tests/support/checks.ts`): each check runs alone and a failure is named in CI and in the flakes ledger.
  Move a test with its own `failed` list onto it when you touch it.

## Proof

1. With the fix: `node tools/run-tests.ts <name> --repeat 20 --lag 50`, all 20 green.
2. The revert check: revert only the fix, keep the test, and show it fails, at the rate it did or, better, every time. A
   test that makes the race certain (it waits out the late timer, or forces the older answer to land last) proves more
   than a rate. Copy the failing line into the commit or PR.
3. When the fix is in a test's waits, show the old test failing under `--lag 50`, `--jobs 8 --repeat 16` or
   `FENMYR_CPU_SLOW=4`, with the numbers ("9 of 16 runs failed; 0 of 16 with the fix").
4. Before pushing, `node tools/run-tests.ts --changed origin/main --repeat 5 --lag 50 --host-lag 150`, which is what CI's Burn-in runs.

## Traps

- **A single test runs the built bundle.** `node tests/x.ts` does not build; run `npm run build` after a change under
  `src/web/`.
- **`--lag` and `--host-lag` skip some files.** `docs`, `smoke`, `theme` and `zoom` start Electron themselves and are
  not delayed. A change with no transition is delayed too, so a test that measures one at once lists it in a
  `CHANGES_AT_ONCE` style (`tests/bottomBar.ts`).
- **A file the host writes is read once.** A read straight after the click that saves it fails on a busy runner with
  `ENOENT`; read it with `eventually()`.
- **A covered card.** `#stage` can't be scrolled, so a press on a card under Myra's pill, the chat or the tray hits
  them. Pan to it with `tests/support/reveal.ts` first.
- **Ctrl+Home in a doc just opened.** For 200 ms after a doc gets the focus, ProseMirror takes a cursor that jumps to its
  very start for a browser's slip and puts it back, unless there was a click. A test that presses Ctrl+Home there passes
  only while its next key comes soon enough. Click the line and press Home (`toLine()` in `tests/rewriteTyping.ts`).
- **Waiting on the word saved.** The top bar's word can be there before your change. Use the save counts.
