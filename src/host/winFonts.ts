import path from 'node:path';
import type { RunResult } from './util.ts';

// .NET lists families, where the registry lists faces ("Arial Bold"). The answer is written as UTF-8 bytes: Windows
// PowerShell writes text in the console's code page, and a program started without a console has none to set.
// Started from PowerShell 7, it inherits module folders it can't load Add-Type from, so it is given its own.
const SCRIPT = `$env:PSModulePath = $PSHOME + '\\Modules'
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore
$names = [Windows.Media.Fonts]::SystemFontFamilies | ForEach-Object { $_.Source }
$bytes = [Text.Encoding]::UTF8.GetBytes(($names -join [Environment]::NewLine))
$out = [Console]::OpenStandardOutput()
$out.Write($bytes, 0, $bytes.Length)
$out.Flush()`;

export const FONT_ARGS = ['-NoProfile', '-NonInteractive', '-Command', SCRIPT];

// by its full path, so nothing else called powershell.exe on the PATH is started
export const powershell = (env = process.env) =>
  path.win32.join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

// .NET's own fallback lists, which are not fonts
const MADE_UP = new Set(['Global Monospace', 'Global Sans Serif', 'Global Serif', 'Global User Interface']);

// A family can come as the place it was read from and its name: file:///C:/Fonts/#Name. A comma, a # or a % in the name
// itself is escaped, and the % is turned back last, or a name with %23 in it would change.
const familyOf = (source: string) =>
  source
    .replace(/^(?:.*[\\/].*)?#/, '')
    .replaceAll(',,', ',')
    .replaceAll('%23', '#')
    .replaceAll('%25', '%')
    .trim();

export const parseWinFonts = (out: string): string[] =>
  out
    .split('\n')
    .map(line => familyOf(line.trim()))
    .filter(name => name && !MADE_UP.has(name));

/** The families of an answer, or null when it isn't one. Windows always has fonts, and PowerShell started in a way it
 *  can't run in ends at once with code 0 and no output. */
export function answeredFonts({ code, out }: Pick<RunResult, 'code' | 'out'>): string[] | null {
  const names = code === 0 ? parseWinFonts(out.toString('utf8')) : [];
  return names.length ? names : null;
}
