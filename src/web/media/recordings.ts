// What is recording right now, in one place, so leaving a board can ask each recording to finish into its own card first
// instead of letting its recorder's stop handler save into whichever board is open by then.
type Running = {
  card: string;
  // the board it records on, as it was when the recording began
  board: string;
  kind: 'voiceMemo' | 'video';
  // stops it. Resolves once the card holds the recording and save() has been called, or, when it was stopped before it
  // began, once the card is back to ready.
  stop: () => Promise<void>;
  // stops every track and drops what was recorded; saves nothing
  discard: () => void;
};

const running = new Map<string, Running>();

export const addRecording = (r: Running) => {
  running.set(r.card, r);
};
export const dropRecording = (card: string) => {
  running.delete(card);
};
export const recordingsRunning = () => [...running.values()];
export const stopRecordings = async () => {
  await Promise.all(recordingsRunning().map(r => r.stop()));
};
export const discardRecordings = () => {
  for (const r of recordingsRunning()) r.discard();
};
