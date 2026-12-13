// A binary min-heap, for the simulation to find the case whose next event is soonest without looking at every case. Two
// entries that `before` puts neither first can come out in either order, so it must break its own ties.
export class Heap<T> {
  private readonly items: T[] = [];
  private readonly before: (a: T, b: T) => boolean;

  constructor(before: (a: T, b: T) => boolean) {
    this.before = before;
  }

  peek(): T | undefined {
    return this.items[0];
  }

  push(item: T) {
    this.items.push(item);
    for (let i = this.items.length - 1; i > 0; ) {
      const up = (i - 1) >> 1;
      if (!this.first(i, up)) break;
      this.swap(i, up);
      i = up;
    }
  }

  pop(): T | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (last === undefined || this.items.length === 0) return top;
    this.items[0] = last;
    for (let i = 0; ; ) {
      let least = i;
      for (const child of [2 * i + 1, 2 * i + 2]) if (this.first(child, least)) least = child;
      if (least === i) break;
      this.swap(i, least);
      i = least;
    }
    return top;
  }

  private first(i: number, j: number): boolean {
    const [a, b] = [this.items[i], this.items[j]];
    return a !== undefined && b !== undefined && this.before(a, b);
  }

  private swap(i: number, j: number) {
    const [a, b] = [this.items[i], this.items[j]];
    if (a === undefined || b === undefined) return;
    this.items[i] = b;
    this.items[j] = a;
  }
}
