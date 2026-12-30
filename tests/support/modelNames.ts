// The models Myra's menu lists, as the tests name them: each is one of Claude's families, by its name in the menu and its
// name to Claude Code. The one place in the tests that writes them, so a change to the list is made here.
type Named = { name: string; id: string };
export const FABLE: Named = { name: 'Fable', id: 'fable' };
export const OPUS: Named = { name: 'Opus', id: 'opus' };
export const SONNET: Named = { name: 'Sonnet', id: 'sonnet' };
export const HAIKU: Named = { name: 'Haiku', id: 'haiku' };
/** Every model under Default, in the menu's order. */
export const MODELS = [FABLE, OPUS, SONNET, HAIKU];

/** The versions the menu listed before it listed families, each with the family it is now. */
export const RETIRED: { id: string; now: Named }[] = [
  { id: 'claude-fable-5-2', now: FABLE },
  { id: 'claude-opus-5-5', now: OPUS },
  { id: 'claude-sonnet-5-5', now: SONNET },
  { id: 'claude-haiku-5-5', now: HAIKU },
];

/** A version of a family, as Claude Code names the one it ran in its answer and as people call it. */
export const versionOf = ({ name, id }: Named, major = 5, minor = 6): Named => ({
  name: `${name} ${major}.${minor}`,
  id: `claude-${id}-${major}-${minor}`,
});
