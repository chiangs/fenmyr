---
name: fenmyr-issue
description: Take a Fenmyr issue from an idea to a plan that can be built. Use when asked to open an issue for an idea, to pick up, start, review, plan or implement an issue, or when an issue's plan may be out of date with main. Covers what a new issue holds, attacking the premise of an unplanned one, checking a planned one against main, the plan's shape, and how its work is split between the main session, builders and the verifier.
---

# An issue, from idea to plan

There are three moments, and each one ends by itself. The next starts when the maintainer asks for it. The plan lives
in the issue's body, so a session that builds it needs nothing from the session that wrote it.

## Read main, not the checkout

Everything an issue or a plan says is true of `origin/main` as it is now, never of the checkout the session started in,
which can be days behind. That holds in all three moments below: opening an issue, planning one, and starting to build
a plan. Before reading, searching, building or trying anything for any of them:

1. `git fetch origin main`, then `git rev-list --count HEAD..origin/main`.
2. If that is not 0, work in a worktree of `origin/main` (`git worktree add --detach .claude/worktrees/<name> origin/main`,
   with `node_modules` as CLAUDE.md's worktree rule says), and read, search, build and try there.
3. The commit in "Read at" and "Tried in a build of" is the one the files were read at, from
   `git rev-parse --short HEAD` in that worktree, not the one `origin/main` printed.
4. The plan's last line is what `node tools/plan-stamp.ts` prints, run in the tree the plan was read in. It fetches and
   prints the line only when that tree has all of `main`. Never write the line by hand.

A part of a feature on `feat/<name>` is read the same way against `origin/feat/<name>` (`fenmyr-feature-branch`), and
stamped with `node tools/plan-stamp.ts --base feat/<name>`.

Two things hold this. A hook tells every session, as it starts, how far its checkout is behind `main`
(`.claude/hooks/behind.ts`), and the stamp tool refuses the plan's last line from a tree that is behind.
`tests/planStamp.ts` tests both. Neither can see whether the files were really read in the tree that earned the stamp.
They are here because a plan was once written from a checkout 39 commits behind `main`, with `main`'s commit on its
last line.

## 1. An idea becomes an issue

Write enough to pick it up later, and no more. It is not a plan yet.

- **Goal.** What the person is trying to do, and why.
- **Scope.** What is in, and what is not.
- **What is true today**, with the file and line, when it is cheap to find.
- **Still to define.** What a plan would have to work out.
- **Open questions**, under "Decide in the plan". Don't settle one by guessing.

Search for a duplicate first. Label it as CLAUDE.md's Issues rule says.

## 2. An issue is picked up

It is **planned** when its body has every part of the plan's shape below, no open question, and the line that says
which commit of `main` it was checked against. Anything less is **not planned**.

### Not planned: attack the premise, then plan

1. Say the goal back in one sentence. If you can't, ask.
2. Attack the premise, with evidence from the code and the app, not from the issue's own words:
   - **Is it already true, or was it never true?** Search the code and the history, and try it in the app.
   - **Is the problem real?** Who meets it, how often, and what they do today.
   - **Is there a smaller change** that gives most of it, or something the app already does?
   - **What does it cost beyond the build?** A board-format step, a bridge operation, what a linked project's repo
     and an older build make of it, the idle and import rules, a screen to keep up.
   - **What does it clash with?** Open issues, pull requests and `feat/` branches in the same files.
3. Give a verdict: as asked, smaller, not now, or not at all, with the reason. "No" is an answer. Unless the verdict
   is "as asked", stop here for the maintainer's call.
4. Settle the open questions with the maintainer. Where trying it would settle one, try it and show the result.
5. Write the plan into the issue's body, keeping the idea's own words above it.

### Planned: check it against main, then say how it is built

1. Read the line that names the commit. List what changed since in the files the plan names
   (`git log <commit>..origin/main -- <files>`), and what happened to each issue under "Depends on". With no such
   line, check every file, function and "true today" the plan names.
2. Update the plan where `main` moved: a file renamed or split, a part already done, a rule or a budget count added
   to CLAUDE.md since. If `main` changed the need itself, attack the premise again.
3. Write or refresh "How it is built".
4. Replace the line with what `node tools/plan-stamp.ts` prints now. Tell the maintainer what changed in the plan, and wait for the
   go-ahead to build.

## The plan's shape

- **Summary and goal.**
- **Decisions.** Each settled question, with why.
- **Parts.** For each: the files it may change, the behaviour, the tests that prove it (each fails without the
  change), and the commands to run. A worker has nothing left to decide.
- **Not here**, **Depends on** and **Done when**.
- **How it is built:**
  - One pull request, or parts on a `feat/` branch (`fenmyr-feature-branch`) when it is more than one pull
    request's worth.
  - The order, and what lands first because the other parts read it.
  - A table of the parts: who builds each (the main session or `fenmyr-builder`), the files, what it waits for.
  - **Stays with the main session:** judgement. A contract other parts read, a privacy or security rule, a prompt,
    words people see.
  - **Suits a builder:** work the plan has made mechanical, such as fixtures, plain Node tests, wiring to an agreed
    shape.
  - **Side by side:** only parts that change different files. A file two parts want gets one owner.
  - **Needs the maintainer or their machine:** a GPU, a signed-in Claude Code, a board designed by hand.
  - **Proof:** the gates for each part, what runs once at the end, and where the verifier looks hardest.
- Last line: `Plan checked against main at <commit> (<date>).`, as `node tools/plan-stamp.ts` prints it.

## 3. The plan is built

When the maintainer says to build it:

1. Fetch, and build from `origin/main` as it is now, in a new worktree (Read main, not the checkout, above). If the
   line is missing, or `main` has moved in the plan's files since its commit, do the check above first.
2. Build it as CLAUDE.md's Models and workers says: the main session and builders as the plan's table has them, then
   `fenmyr-verifier`, then a fix round. Prove it with `fenmyr-pr-proof`. Open a pull request only when asked.
3. When the plan turns out wrong, stop, say so, and update the issue. Don't build something else quietly.
4. Tick each part in the issue as it merges.
