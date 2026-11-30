// A drawing card's pen widths in board units. The widths sit in shared because the page draws with them and the code that
// gathers strokes into sketches measures with them, and neither may import the other.
export const PEN_SIZE: Record<string, Record<string, number>> = {
  pen: { s: 5, m: 9, l: 16 },
  marker: { s: 4, m: 8, l: 14 },
  hi: { s: 14, m: 24, l: 38 },
};

export const penW = (tool: string | undefined, size: number | string | undefined) =>
  typeof size === 'number' ? size : (PEN_SIZE[tool ?? 'pen'] || PEN_SIZE.pen)?.[size ?? 'm'] || 9;
