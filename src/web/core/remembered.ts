/** A set of ids kept in localStorage under `key`, the newest `cap` of them, for what is offered once and not again, even
 *  after a restart. A browser that won't store them still gets the set for as long as the page lives. */
export function rememberedIds(key: string, cap: number) {
  let ids: Set<string> | null = null;
  const read = () => {
    if (ids) return ids;
    ids = new Set();
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (Array.isArray(saved)) for (const id of saved) if (typeof id === 'string') ids.add(id);
      // ignores on purpose: storage can be blocked or hold something unreadable; nothing is remembered then
    } catch {}
    return ids;
  };
  return {
    has: (id: string) => read().has(id),
    add(...added: string[]) {
      const kept = [...new Set([...read(), ...added])].slice(-cap);
      ids = new Set(kept);
      try {
        localStorage.setItem(key, JSON.stringify(kept));
        // ignores on purpose: storage can be blocked or full; what was added stays in memory until the app closes
      } catch {}
    },
  };
}
