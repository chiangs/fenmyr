import fs from 'node:fs';
import path from 'node:path';

// The disk refuses to write or remove anything in a folder while run runs. Not chmod: CI's container runs as root,
// which a read-only folder doesn't stop.
export function refusing(dir: string, run: () => void) {
  const refuse = (p: unknown) => {
    if (typeof p === 'string' && (p === dir || p.startsWith(`${dir}${path.sep}`)))
      throw Object.assign(new Error(`EACCES: permission denied, '${p}'`), { code: 'EACCES' });
  };
  const { rmSync, writeFileSync, renameSync, copyFileSync } = fs;
  Object.assign(fs, {
    rmSync: (...a: Parameters<typeof rmSync>) => {
      refuse(a[0]);
      rmSync(...a);
    },
    writeFileSync: (...a: Parameters<typeof writeFileSync>) => {
      refuse(a[0]);
      writeFileSync(...a);
    },
    renameSync: (...a: Parameters<typeof renameSync>) => {
      refuse(a[0]);
      refuse(a[1]);
      renameSync(...a);
    },
    copyFileSync: (...a: Parameters<typeof copyFileSync>) => {
      refuse(a[1]);
      copyFileSync(...a);
    },
  });
  try {
    run();
  } finally {
    Object.assign(fs, { rmSync, writeFileSync, renameSync, copyFileSync });
  }
}
