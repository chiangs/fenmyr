---
name: fenmyr-add-op
description: Add or change a bridge operation in Fenmyr, something the page asks the host to do with files, programs or the network. Use when adding a key to src/shared/ops/, a handler in src/host/handlers/ or a method on window.Fenmyr, or when tsc, tests/opCoverage.ts, tests/hostTimeouts.ts or tests/bridgeFuzz.ts fails on an op. Covers every file an op touches, coded errors, argument checks, the call limit, the log and the tests that hold each.
---

# Add a bridge operation

CLAUDE.md's "Add a bridge operation" gives the five steps. This is what they leave implicit, in the order the files are
touched. `diagnostics` (Settings → About → Copy diagnostics) went in end to end in #784; read its lines in
`src/shared/ops/app.ts`, `src/host/handlers/app.ts`, `src/web/app/hostOps.ts`, `src/web/hostTimeouts.ts` and
`tests/smoke/system.ts` before writing a new one.

A push from the host to the page (a build's progress, the boards folder changing) is not an op: it is an entry in
`HostEvents` in `src/shared/ops.ts`.

## The files

1. **Contract.** Add `name: { args: {...}; result: ... }` to the area type in `src/shared/ops/` (`BoardOps`, `VaultOps`,
   `MyraOps`, `ProtoOps`, `RepoOps`, `AppOps`). An op with no arguments takes `args: None` from `ops/common.ts`. A comment
   above it says what the host does and what an empty or odd answer means. Re-export from `src/shared/ops.ts` only the
   types other files import. A result that can be busy or absent is a union with a `kind`, not `null` and a guess.
2. **Handler.** Add it to the area's object in `src/host/handlers/` (`appHandlers` and the others, each
   `satisfies Partial<Handlers>`). Its argument is `Untrusted<args>`: every field is `unknown`, and the handler narrows
   each one where it enters (below). Keep the handler to a line or two and put the work in a module next to
   `src/host/main.ts`. `OPS` in `main.ts` joins the areas, and `tsc` fails while an op has no handler.
3. **Page.** Add the method to the area's ops object in the file `src/web/bridge.ts` spreads (`app/hostOps.ts` and the
   others), as `name: (...) => call('name', {...})`, and its browser fallback to the matching `...Fallbacks` object:
   `desktopOnly` from `src/web/hostCall.ts` when a browser can't do it, or a harmless answer when it can.
4. **Limit.** Add a line to `TIMEOUTS` in `src/web/hostTimeouts.ts`, with a comment for anything that isn't plain
   `LOCAL`. `tsc` fails without it. Where the host has its own limit (a git call, Claude Code), use `after(seconds)` or
   `claude(seconds)` so the page waits longer and the host's error, which says more, arrives first. `'none'` is only for
   an op that waits on a person (a dialog, a picker); `tests/hostTimeouts.ts` lists those and fails on a new one that
   isn't added there, and on any limit under 15 s.
5. **Smoke check.** Call it from the section of `tests/smoke/` it belongs with, through `t.check(name, ok, seen)` or
   `t.checkAll`: `bridge.ts`, `system.ts`, `repoOps.ts` and `zipOps.ts` run in `tests/smoke.ts`, and `vaultOps.ts` in
   `tests/smokeLibrary.ts`.
   `tests/opCoverage.ts` fails when no test calls an op as `Fenmyr.name(...)`, `op('name', ...)` or `op: 'name'`. Only an
   op no test can drive (a browser sign-in that waits for a person) goes in `tests/opCoverage.json`, with the reason.
6. **Description.** A new module gets its line in `tools/code-map/descriptions.json`.

## Lists that hold some ops

`tsc` keeps each of these honest once the op is in it. Check whether the new op belongs:

- `LOCAL_JOBS` in `src/shared/localJobs.ts`: an op with a `myraModel` argument, and whether a local model can take it.
  `tsc` fails until it is listed, and `call()` then fills in Myra's chosen model, so no call site passes it. The handler
  gets its choice from `parseChoice(x, job)` in `src/host/models.ts`, and calls `refuseLocal(x, job)` first if it changes
  something before that. An op that runs Claude Code always takes `myraModel`: nothing fails when it doesn't.
- `BUILD_LOCKS` in `src/host/build.ts`: an op that changes files in a repo. The dispatcher refuses it while a build writes
  there. `answersBusy: true` only when the result has a `{ kind: 'busy' }` answer the window shows.
- `QUIET_OPS` in `src/host/callLog.ts`: an op called for every board or card on screen, or many times a second. It is then
  logged only when it fails or takes over two seconds.

## Errors

- A failure the page acts on is `throw new HostError(code, words)` with a code from `ERROR_CODES` in
  `src/shared/hostError.ts`. Any other throw reaches the page as `failed`.
- The page branches on `codeOf(e)` and shows `messageOf(e)`, both from `src/web/core/base.ts`. Never test the words:
  `tests/errorWords.ts` fails on a regex, `includes`, `startsWith` or `===` against them in `src/web`.
- A new code goes in `ERROR_CODES` and in `OUR_WORDS` in `src/host/callLog.ts` (a `Record`, so `tsc` asks). `true` means
  its words are fixed text the app wrote, and the log keeps them.
- The words of a `missing`, `bad-args`, `timeout` or `no-claude` error go into the log as they are. Never put a file's
  name, a path, a board's text or a prompt in them; name the argument or the thing instead ("That note is not in the
  vault.").

## Arguments

`tests/bridgeFuzz.ts` calls every op wrongly by itself, from its arguments in `src/shared/ops/`: no arguments, each
argument as a number, an object, a list, null, a very long string and `"../x"`, and a call that isn't an object. Each must
answer within 10 s with a value or a known code, and nothing may crash, write a board or reach npm.

- Narrow each argument with `need` from `src/host/util.ts`: `need.id` for a board, template or file name, `need.path` for
  a full path, `need.rel` for a path inside a folder, `need.strings` for a list of names, `need.text` for free text. Each
  throws `bad-args` naming the argument. `text()` and `strings()` turn a wrong value into `''` or `[]`; use them only
  where blank is a real call, and never for what names a place.
- Name the argument as the others are (`id`, `file`, `path`, `root`, `dir`, `rel`, `allow`): `NAMED` in
  `tests/support/fuzzInputs.ts` maps those names to what must be refused. A new name that names a place goes in `NAMED`;
  an id under another name goes in `IDS`; an optional path the host still checks goes in `OPTIONAL_PATHS`.
- A value of the wrong type must answer `bad-args`, not `failed`: the fuzz test's last checks fail on either.
- What the op reaches outside (a dialog, a program, a page on the network) is stood in for in
  `tests/support/fuzzWorld.ts`, with a value that would do in its `values` table when the default (`"fuzz"`, 10, false, an
  empty list or object) can't run.

## The log

Every call already gets a line in `logs/fenmyr.log` from `logCall` in `src/host/callLog.ts`: its name, how long it took
and, when it failed, its code. It never holds an op's arguments or result, and a person sends the file with a bug report.
A handler that wants more calls `log(kind, fields)` from `src/host/log.ts`, whose `Fields` takes only strings, numbers
and booleans, so an object can't go in by mistake. Never log a board, a note, a path in the home folder, a prompt or a
token.

## Proof

1. `npm run check:fast`: the handler, the limit, `LOCAL_JOBS` and `OUR_WORDS` fail `tsc` when missing.
2. `node tests/opCoverage.ts`, `node tests/hostTimeouts.ts` and `node tests/errorWords.ts` (no window).
3. `npm run build`, then `node tests/bridgeFuzz.ts <op>` for only the new op, and `node tests/smoke.ts`.
4. The revert check from `fenmyr-pr-proof`: drop a `need` check and see the fuzz test name the op; drop the smoke call and
   see `opCoverage` name it.

## Mistakes already made

- **An id read with `text()`.** `load({ id: 5 })` asked storage for the board `''`, and `remove({ id: '../x' })` removed
  `x.json`, because storage strips slashes (#777). Ids, paths and lists go through `need`.
- **The page tested the words.** `src/web/vault/notes.ts` matched `/missing/` against the message, so rewording the host's error
  would have marked a card blocked and saved it so (#775). It reads `codeOf(e) === 'missing'` now.
- **No limit.** A call the host's sender check dropped, or a handler that hung, was never answered, and the page held a
  spinner that never cleared (#779).
- **A new section nothing runs.** `tests/smoke.ts` is the installed-app check and runs only the bridge sections; the UI
  sections run from the `tests/smoke*.ts` files beside it. A new file in `tests/smoke/` is imported by one of them, or
  its calls count for `opCoverage` and never run.
