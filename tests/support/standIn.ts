import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The host starts only an .exe on Windows, so a stand-in program there is a real one: a few lines of C#, built by the
// compiler every Windows has, that run the script beside it with Node.js or with git's sh and hand on the arguments as
// they came. The script is found by the launcher's own name (`gh.exe` runs `gh.js` or `gh.sh`), so one build serves every
// program. Stdin is copied across: the host's programs have no console, and a program started from one of those gets a
// new console's streams in place of the host's unless one is redirected.
// It is copied on a thread of its own, so a script that ends before its caller closes stdin still ends the program, and
// each part is handed on as it comes: git talks with ssh in turns, and waits for the answer before it says more.
const LAUNCHER = `
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;
static class StandIn {
  static int Main() {
    string line = Environment.CommandLine;
    int end = line[0] == '"' ? line.IndexOf('"', 1) + 1 : line.IndexOf(' ');
    string args = end <= 0 ? "" : line.Substring(end);
    string own = Assembly.GetExecutingAssembly().Location;
    string script = Path.ChangeExtension(own, ".js");
    string program = NODE;
    if (!File.Exists(script)) {
      script = Path.ChangeExtension(own, ".sh").Replace('\\\\', '/');
      program = "sh";
    }
    ProcessStartInfo start = new ProcessStartInfo(program, "\\"" + script + "\\" " + args);
    start.UseShellExecute = false;
    start.RedirectStandardInput = true;
    using (Process p = Process.Start(start)) {
      Stream to = p.StandardInput.BaseStream;
      Thread copy = new Thread(() => {
        try {
          Stream from = Console.OpenStandardInput();
          byte[] part = new byte[8192];
          for (int n; (n = from.Read(part, 0, part.Length)) > 0; to.Flush()) to.Write(part, 0, n);
          to.Close();
        } catch (IOException) {
          // the script ended without reading it all
        } catch (ObjectDisposedException) {
          // and this program is ending with it
        }
      });
      copy.IsBackground = true;
      copy.Start();
      p.WaitForExit();
      return p.ExitCode;
    }
  }
}
`;

// The built launcher, kept in a folder of its own for the rest of this process, so each program is a copy
let built: string | null = null;

function launcher() {
  if (built && fs.existsSync(built)) return built;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-standin-')),
    source = path.join(dir, 'standin.cs'),
    csc = path.join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(
    source,
    LAUNCHER.replace('NODE', () => `@"${process.execPath}"`),
  );
  built = path.join(dir, 'standin.exe');
  execFileSync(csc, ['/nologo', `/out:${built}`, source], { stdio: 'inherit' });
  return built;
}

/** Makes the program `name` in `dir`, which runs `script`: CommonJS for 'node', shell for 'sh' (git's, on Windows).
 *  Elsewhere it is the script, with a line that names its interpreter, made executable. On Windows it is `name.exe` with
 *  the script beside it. Returns the program's path, as the host finds it. */
export function standIn(dir: string, name: string, kind: 'node' | 'sh', script: string) {
  fs.mkdirSync(dir, { recursive: true });
  if (process.platform !== 'win32') {
    const program = path.join(dir, name);
    fs.writeFileSync(program, `#!${kind === 'node' ? process.execPath : '/bin/sh'}\n${script}`, { mode: 0o755 });
    return program;
  }
  fs.writeFileSync(path.join(dir, `${name}.${kind === 'node' ? 'js' : 'sh'}`), script);
  const program = path.join(dir, `${name}.exe`);
  fs.copyFileSync(launcher(), program);
  return program;
}
