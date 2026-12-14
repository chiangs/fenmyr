import fs from 'node:fs';
import path from 'node:path';
import { HostError } from '../shared/hostError.ts';
import { PROTO_DIR } from '../shared/repos.ts';

// A deleted board's code, moved to the trash. It asks nothing of git, so a board whose repo or git has gone can still be
// deleted, and a second call finds nothing left to do.
export async function removeProto(root: string, dir: string, toTrash: (at: string) => Promise<void>) {
  if (!PROTO_DIR.test(dir)) throw new HostError('bad-args', "That isn't a prototype's folder.");
  const at = path.join(root, dir);
  if (!fs.existsSync(at)) return { kind: 'gone' } as const;
  try {
    await toTrash(at);
  } catch {
    throw new Error(`${dir} couldn’t be moved to the trash, so its board is still here.`);
  }
  return { kind: 'removed' } as const;
}
