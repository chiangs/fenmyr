import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// The host starts only claude.exe on Windows, so the stand-in there is a real one: a few lines of C#, built by the
// compiler every Windows has, that run the script beside it with Node.js and hand on the arguments as they came. Stdin is
// copied across: the host's programs have no console, and a program started from one of those gets a new console's
// streams in place of the host's unless one is redirected.
const LAUNCHER = `
using System;
using System.Diagnostics;
using System.IO;
static class Claude {
  static int Main() {
    string line = Environment.CommandLine;
    int end = line[0] == '"' ? line.IndexOf('"', 1) + 1 : line.IndexOf(' ');
    string args = end <= 0 ? "" : line.Substring(end);
    string script = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "claude.js");
    ProcessStartInfo start = new ProcessStartInfo(NODE, "\\"" + script + "\\" " + args);
    start.UseShellExecute = false;
    start.RedirectStandardInput = true;
    using (Process p = Process.Start(start)) {
      Stream to = p.StandardInput.BaseStream;
      try {
        Console.OpenStandardInput().CopyTo(to);
        to.Close();
      } catch (IOException) {
        // the script ended without reading it all
      }
      p.WaitForExit();
      return p.ExitCode;
    }
  }
}
`;

function buildExe(bin: string) {
  const source = path.join(bin, 'claude.cs'),
    csc = path.join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  fs.writeFileSync(
    source,
    LAUNCHER.replace('NODE', () => `@"${process.execPath}"`),
  );
  execFileSync(csc, ['/nologo', `/out:${path.join(bin, 'claude.exe')}`, source], { stdio: 'inherit' });
}

/** Makes `home` this process's home and data folder, with a Claude Code in it that runs `script` (CommonJS). Call it
 *  before the host modules load: they read the home folder as they do. */
export function claudeStandIn(home: string, script: string) {
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  process.env.XDG_DATA_HOME = home;
  const bin = path.join(home, '.local', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  if (process.platform === 'win32') {
    fs.writeFileSync(path.join(bin, 'claude.js'), script);
    buildExe(bin);
  } else fs.writeFileSync(path.join(bin, 'claude'), `#!${process.execPath}\n${script}`, { mode: 0o755 });
}
