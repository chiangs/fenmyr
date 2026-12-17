import type { Smoke } from './kit.ts';

// A picture kept as a file of its own: named by its content, served as what it is, and left alone by a sweep told of it.
// One this computer lacks, with no repo holding a note for it, is missing for no known reason, and a folder that isn't a
// linked project's repo has nothing for the commit question.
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
      swept = await window.Fenmyr.mediaSweep([first]),
      gone = await window.Fenmyr.pictureGone('0000.png'),
      notes = await window.Fenmyr.commitNotes('/nowhere');
    return {
      first,
      second,
      type: served.headers.get('content-type'),
      same,
      refused,
      swept,
      after: (await fetch(first)).status,
      gone: gone.kind,
      notes: notes.tooBig.length + notes.firstTime.length,
    };
  });
  t.checkAll('mediaKept', {
    named: /^fenmyrmedia:\/\/media\/[0-9a-f]{64}\.gif$/.test(r.first),
    once: r.second === r.first,
    served: r.type === 'image/gif' && r.same,
    notPictureRefused: r.refused === 'bad-args',
    sweptAround: r.swept === true && r.after === 200,
    lackedForNoKnownReason: r.gone === 'unknown',
    noNotesOutsideARepo: r.notes === 0,
  });
}
