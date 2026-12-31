/** Goes in the environment of every app a test starts, after the computer's own. The app looks for Claude Code in the
 *  test's own folders first and then asks the login shell, which finds the one of whoever runs the tests; this shell
 *  knows of none, so a test with a stand-in of its own names it with `launch({ claude })`. One in a system folder such as
 *  /usr/bin is still found, since the app looks there itself, and so is one on PATH on Windows.
 *  `tests/noRealClaude.ts` fails when something starts the app without it. */
export const NO_REAL_CLAUDE = { SHELL: '/usr/bin/false' };
