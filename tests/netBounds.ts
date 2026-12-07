// Every network read is bounded: a body that trickles for ever, one that is huge, and a download that stalls or grows past its
// cap each end soon, and a download leaves no half-written file. A plain Node test against a local server.
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { download, fetchImage, getBytes, linkPreview } from '../src/host/net.ts';

// a call that goes past its limit would leave the test waiting for ever, so it is failed after five seconds instead
async function guard<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('went past its time limit')), 5000);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
const settles = async (work: Promise<unknown>) => {
  const before = performance.now();
  const outcome = await guard(work).then(
    () => 'returned',
    (e: unknown) => (e instanceof Error ? e.message : 'rejected'),
  );
  return { outcome, ms: performance.now() - before };
};

const timers = new Set<NodeJS.Timeout>();
// pages the client left before the server had sent all of it
const leftEarly: string[] = [];
const server = http.createServer((req, res) => {
  const stop = () => {
    for (const t of timers) clearInterval(t);
    timers.clear();
  };
  res.on('close', () => {
    stop();
    if (!res.writableFinished && req.url) leftEarly.push(req.url);
  });
  if (req.url === '/trickle') {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.write('x');
    timers.add(setInterval(() => res.write('x'), 1000));
  } else if (req.url === '/stall') {
    res.writeHead(200);
    res.write('0123456789');
  } else if (req.url === '/page' || req.url === '/image' || req.url === '/big') {
    const total = req.url === '/page' ? 20_000_000 : req.url === '/image' ? 30_000_000 : 3_000_000;
    // no content-length, so the cap has to be what stops it
    res.writeHead(200, { 'content-type': req.url === '/image' ? 'image/png' : 'text/html' });
    const chunk = Buffer.alloc(64 * 1024, 'a');
    let left = total;
    const pump = () => {
      while (left > 0) {
        const piece = chunk.subarray(0, Math.min(left, chunk.length));
        left -= piece.length;
        if (!res.write(piece)) return void res.once('drain', pump);
      }
      res.end();
    };
    pump();
  } else res.writeHead(404).end();
});
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
assert(address && typeof address === 'object');
const at = (p: string) => `http://127.0.0.1:${address.port}${p}`;

try {
  // 1. headers arrive, then a byte a second for ever: the one deadline ends it
  const trickle = await settles(getBytes(at('/trickle'), 1, 1e6));
  assert.notStrictEqual(trickle.outcome, 'returned', 'a body that never ends is not returned as if it had');
  assert(trickle.outcome !== 'went past its time limit', 'a trickling body ends at its deadline');
  assert(trickle.ms < 2500, `and soon after it (${Math.round(trickle.ms)} ms)`);

  // 2. a body bigger than the cap is read only up to the cap
  const cut = await guard(getBytes(at('/page'), 5, 400_000));
  assert(cut.cut && cut.bytes.length === 400_000, 'a body past the cap is cut to it');
  await guard(
    new Promise<void>(resolve => {
      const look = setInterval(() => leftEarly.includes('/page') && (clearInterval(look), resolve()), 20);
    }),
  );
  const preview = await guard(linkPreview(at('/page')));
  assert.strictEqual(typeof preview.title, 'string', 'a preview of a huge page still comes back');

  // 3. a picture past the cap is no picture, not half of one
  assert.strictEqual(await guard(fetchImage(at('/image'))), null, 'a 30 MB image is refused');

  // 4. a download that stalls or grows too big ends and leaves nothing behind
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'netbounds-'));
  const stalled = path.join(dir, 'stalled.bin');
  const stall = await settles(download(at('/stall'), stalled, 1, 1e6));
  assert(stall.outcome !== 'returned' && stall.outcome !== 'went past its time limit', 'a stalled download rejects');
  assert(stall.ms < 2500, `and soon after its idle time (${Math.round(stall.ms)} ms)`);
  assert(!fs.existsSync(stalled) && !fs.existsSync(`${stalled}.part`), 'with no file or .part left');

  const over = path.join(dir, 'over.bin');
  const grew = await settles(download(at('/big'), over, 5, 1_000_000));
  assert(grew.outcome !== 'returned' && grew.outcome !== 'went past its time limit', 'a download past its cap rejects');
  assert(!fs.existsSync(over) && !fs.existsSync(`${over}.part`), 'with no file or .part left');

  const fine = path.join(dir, 'fine.bin');
  await guard(download(at('/big'), fine, 5, 5_000_000));
  assert.strictEqual(fs.statSync(fine).size, 3_000_000, 'a download inside its cap arrives whole');
  assert(!fs.existsSync(`${fine}.part`), 'and only under its own name');
  fs.rmSync(dir, { recursive: true });
} finally {
  for (const t of timers) clearInterval(t);
  server.closeAllConnections();
  server.close();
}
console.log('netBounds ok');
