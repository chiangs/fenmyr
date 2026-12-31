import type { ChildProcess } from 'node:child_process';
import path from 'node:path';
import { FOLDER_ONLY, hookArgs } from './claude.ts';
import { claudePath, onlyNpmClaude } from './claudePath.ts';
import type { CodeAgent } from './codeAgent.ts';
import { gitPath } from './inside.ts';
import { modelArgs, noteRan } from './models.ts';
import { noteUsage } from './usage.ts';
import { env, isRecord, spawnTracked, stopGroup, text } from './util.ts';

// Claude Code works in the prototype's folder with file tools only: no shell, no web, no other agents. Claude Code keeps
// writes inside its working folder, and Fenmyr checks afterwards that nothing outside changed. Each run is offered its
// file tools alone, with every other tool left out and turned down, and no MCP servers, whose tools could write or
// reach the network. A run that only reads has the reading tools. Each names its permission mode, so the person's own
// default, which may skip every permission check, never applies. A process build edits src/flow.json and src/tweaks.json
// by a rule for each, and a tool no rule allows is refused: there is nobody to ask. Only an Edit(path) rule counts, and
// it covers every tool that edits that file; a Write(path) rule is ignored. A process runs in the prototype's folder, so
// the paths are relative to it.
const READS = ['Read', 'Glob', 'Grep'];
const FILES = ['Read', 'Write', 'Edit', 'MultiEdit', 'Glob', 'Grep'];
const EDITS = new Set(['Write', 'Edit', 'MultiEdit']);
const NEVER = ['Bash', 'WebFetch', 'WebSearch', 'Task'];
const ACCESS = {
  edit: [
    '--permission-mode',
    'acceptEdits',
    '--tools',
    FILES.join(','),
    '--allowedTools',
    FILES.join(','),
    '--disallowedTools',
    NEVER.join(','),
    '--strict-mcp-config',
  ],
  process: [
    '--permission-mode',
    'default',
    '--tools',
    FILES.join(','),
    '--allowedTools',
    [...READS, 'Edit(src/flow.json)', 'Edit(src/tweaks.json)'].join(','),
    '--disallowedTools',
    NEVER.join(','),
    '--strict-mcp-config',
  ],
  read: [
    '--permission-mode',
    'default',
    '--tools',
    READS.join(','),
    '--allowedTools',
    READS.join(','),
    '--disallowedTools',
    [...EDITS, 'NotebookEdit', ...NEVER].join(','),
    '--strict-mcp-config',
  ],
};

// Every Claude Code still running. It outlives Fenmyr unless it's stopped, and would keep changing files no one sees, or
// answer no one.
const running = new Set<ChildProcess>();
let stopped = false;
/** Stops every run as Fenmyr quits. */
export function stopCodeAgents() {
  stopped = true;
  for (const p of running) stopGroup(p);
}
/** True once Fenmyr is quitting. A run cut off then didn't fail, so nothing is said of how it ended. */
export const quitting = () => stopped;

export const claudeCode: CodeAgent = async ({ cwd, prompt, readable, access, model, signal }, edited) => {
  const claude = await claudePath();
  if (!claude)
    throw (
      onlyNpmClaude() ??
      new Error(
        `I need Claude Code to ${access === 'read' ? 'read' : 'write'} code. Settings → Connections shows how to set it up.`,
      )
    );
  const args = [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    ...hookArgs({ permissions: FOLDER_ONLY }),
    ...ACCESS[access],
    ...modelArgs(model),
  ];
  for (const d of readable) args.push('--add-dir', d);
  // a stop that came while Claude Code was being found must not start it
  signal?.throwIfAborted();
  return new Promise((res, rej) => {
    const p = spawnTracked(claude, args, { cwd, env: env(), stdio: ['pipe', 'pipe', 'pipe'] });
    running.add(p);
    // The prompt goes on stdin: one command-line argument can't pass 128 KiB on Linux. A Claude Code that exits without
    // reading it fails the write with EPIPE, and a stream error nobody listens to would crash the host.
    p.stdin.on('error', () => {});
    p.stdin.end(prompt);
    let buf = '',
      said = '',
      failed = '',
      err = '';
    const kill = () => stopGroup(p);
    const late = setTimeout(kill, 15 * 60 * 1000);
    signal?.addEventListener('abort', kill, { once: true });
    const over = () => {
      clearTimeout(late);
      signal?.removeEventListener('abort', kill);
      running.delete(p);
    };
    // one JSON event per line: tool calls as they happen, and the result at the end
    const hear = (line: string) => {
      let j: unknown;
      try {
        j = JSON.parse(line);
      } catch {
        return;
      }
      if (!isRecord(j)) return;
      const content = isRecord(j.message) && Array.isArray(j.message.content) ? j.message.content : [];
      for (const c of content)
        if (isRecord(c) && c.type === 'tool_use' && EDITS.has(text(c.name)) && isRecord(c.input))
          edited(gitPath(cwd, path.resolve(cwd, text(c.input.file_path))));
      if (j.type !== 'result') return;
      noteUsage(j);
      noteRan(j, model);
      if (j.is_error === true) failed = text(j.result) || 'Claude Code stopped before it finished.';
      else said = text(j.result);
    };
    p.stdout.on('data', (d: Buffer) => {
      buf += d.toString('utf8');
      for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
        hear(buf.slice(0, i));
        buf = buf.slice(i + 1);
      }
    });
    p.stderr.on('data', (d: Buffer) => {
      err = (err + d.toString('utf8')).slice(-2000);
    });
    p.on('error', e => {
      over();
      rej(e);
    });
    p.on('close', () => {
      over();
      hear(buf);
      if (failed) rej(new Error(failed.slice(0, 300)));
      else if (said) res(said);
      else rej(new Error(err.trim().split('\n').pop() || 'Claude Code stopped before it finished.'));
    });
  });
};
