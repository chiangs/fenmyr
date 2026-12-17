// The bold line on Settings, General: how many boards there are. Where they are kept, and what reaches Claude or GitHub,
// are the fixed lines under it in index.html.
export function boardsSaved(boards: number) {
  return `${boards} board${boards === 1 ? '' : 's'}`;
}
