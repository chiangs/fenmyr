// A new card or wire id: random, 8 base36 characters, the shape the renderer's `uid` makes. Never built from a position, a
// name or a time, so two devices can't mint the same one by taking the same turn.
export const mintId = () => Math.random().toString(36).slice(2, 10);
