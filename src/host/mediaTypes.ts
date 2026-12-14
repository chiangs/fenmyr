// The kinds of file the media folder holds: what each is served as, and the ending each is saved with.
export const MIME: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  jpg: 'image/jpeg',
  png: 'image/png',
  apng: 'image/apng',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  weba: 'audio/webm',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
};

/** The ending for a picture or a sound, by its type. A video comes in pieces and keeps its own name's ending. */
export const EXT_OF: Record<string, string> = Object.fromEntries(
  Object.entries(MIME)
    .filter(([, type]) => !type.startsWith('video/'))
    .map(([ext, type]) => [type, ext]),
);
