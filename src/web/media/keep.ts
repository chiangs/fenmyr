// Gives a picture or a sound just made a file of its own, so the board that shows it holds only its address, and reads one
// back whole for what takes the picture or the sound itself.

/** The address to put on a card for a data: URL. Anything else is handed back as it is, and so is a data: URL the host
 *  couldn't keep: the card then holds the picture itself, as it does in a browser, and nothing is lost. */
export async function keptSrc(src: string): Promise<string> {
  if (!src.startsWith('data:')) return src;
  return Fenmyr.mediaKeep(src).catch(() => src);
}

/** The picture or the sound at a card's address, as a base64 data: URL. */
export async function dataOf(src: string): Promise<string> {
  if (src.startsWith('data:')) return src;
  const r = await fetch(src);
  if (!r.ok) throw new Error('That file isn’t on this computer any more.');
  const blob = await r.blob();
  return new Promise((res, rej) => {
    const read = new FileReader();
    read.onload = () => res(String(read.result));
    read.onerror = () => rej(read.error);
    read.readAsDataURL(blob);
  });
}
