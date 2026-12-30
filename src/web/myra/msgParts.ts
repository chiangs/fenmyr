// Her file names, in backticks, show in code font, as when she explains a prototype's code. Built as text nodes, so
// nothing she says is read as markup. Her bubble lays its children out as a column (it shares .myra with her figure), so
// a line with code is one span, or each piece would sit on a line of its own.
export function withCode(d: HTMLElement, text: string) {
  const pieces = text.split(/`([^`\n]+)`/);
  if (pieces.length === 1) return void (d.textContent = text);
  const line = d.appendChild(document.createElement('span'));
  for (const [i, piece] of pieces.entries())
    if (i % 2) line.appendChild(document.createElement('code')).textContent = piece;
    else if (piece) line.append(piece);
}

// the small word under a question that was stopped before she answered
export function stoppedMark(d: HTMLElement) {
  const mark = d.appendChild(document.createElement('small'));
  mark.className = 'mc-stopped';
  mark.textContent = 'Stopped';
}
