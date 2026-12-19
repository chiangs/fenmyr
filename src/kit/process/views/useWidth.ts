import { type RefObject, useLayoutEffect, useRef, useState } from 'react';

/** The width of the element the returned ref is given, measured before it is first painted and again whenever it changes,
 *  for a chart drawn in px as wide as its box. 0 until it is measured. */
export function useWidth(): [RefObject<HTMLDivElement | null>, number] {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [box, width];
}
