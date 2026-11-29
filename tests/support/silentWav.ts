// A voice memo is stored as a data: URL and played from one, and a video's sound is read from one, so a test gives them this. It
// is silent and tiny: a 44-byte header, then the samples.
export function silentWav(samples: number) {
  const bytes = samples * 2,
    head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + bytes, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24);
  head.writeUInt32LE(16000, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(bytes, 40);
  return `data:audio/wav;base64,${Buffer.concat([head, Buffer.alloc(bytes)]).toString('base64')}`;
}
