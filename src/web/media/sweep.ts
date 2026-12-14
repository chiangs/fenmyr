// Has the host clear out the media files nothing uses, once the app has started.
const ADDRESS = /fenmyrmedia:\/\/media\/[^"\\\s)]+/g;

// The host reads the boards and the templates itself. What it can't see is what the page keeps: the cards last copied and
// the stamps on the wheel. Every value is read, so a part kept here later needs no line of its own.
export function clearUnusedMedia() {
  let keep: string[];
  try {
    keep = Object.values(localStorage).flatMap(v => String(v).match(ADDRESS) ?? []);
  } catch {
    // what it holds can't be known, so nothing is cleared
    return;
  }
  // ignores on purpose: the host logs a failed call, and the next start clears what this one left
  void Fenmyr.mediaSweep(keep).catch(() => {});
}
