import type { Smoke } from './kit.ts';

// A picture kept as a file of its own: named by its content, served as what it is, and left alone by a sweep told of it.
export async function mediaOps(t: Smoke) {
  const r = await t.page.evaluate(async () => {
    const dot = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
      first = await window.Fenmyr.mediaKeep(dot),
      second = await window.Fenmyr.mediaKeep(dot),
      served = await fetch(first),
      same = (await served.arrayBuffer()).byteLength === atob(dot.split(',')[1] ?? '').length,
      refused = await window.Fenmyr.mediaKeep('data:text/html,hello').then(
        () => '',
        (e: unknown) => String(Reflect.get(Object(e), 'code')),
      ),
      swept = await window.Fenmyr.mediaSweep([first]);
    return {
      first,
      second,
      type: served.headers.get('content-type'),
      same,
      refused,
      swept,
      after: (await fetch(first)).status,
    };
  });
  t.checkAll('mediaKept', {
    named: /^fenmyrmedia:\/\/media\/[0-9a-f]{64}\.gif$/.test(r.first),
    once: r.second === r.first,
    served: r.type === 'image/gif' && r.same,
    notPictureRefused: r.refused === 'bad-args',
    sweptAround: r.swept === true && r.after === 200,
  });
}
