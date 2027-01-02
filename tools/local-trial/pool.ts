/** Does `one` for each of `items`, a few at once. When one fails, no more are begun, the ones under way end, and it throws. */
export async function atOnce<T>(few: number, items: readonly T[], one: (item: T) => Promise<void>) {
  const queue = [...items];
  const work = async () => {
    try {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await one(item);
    } catch (e) {
      queue.length = 0;
      throw e;
    }
  };
  for (const end of await Promise.allSettled(Array.from({ length: few }, work)))
    if (end.status === 'rejected') throw end.reason;
}
