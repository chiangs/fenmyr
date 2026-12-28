import { isRecord } from './model.ts';

/** The src of each image in a doc, as the editor writes it. */
export function srcsIn(node: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) for (const n of node) srcsIn(n, found);
  else if (isRecord(node)) {
    if (node.type === 'image' && isRecord(node.attrs) && typeof node.attrs.src === 'string') found.add(node.attrs.src);
    srcsIn(node.content, found);
  }
  return found;
}
