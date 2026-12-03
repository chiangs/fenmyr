// The retired phrases tests/retiredPhrases.ts finds in the prose people read, and the name each part goes by instead.
// tests/tourSteps.ts holds the tour's words to them too.
type Rule = { id: string; pattern: RegExp; say: string; hits: readonly string[]; fine: readonly string[] };

export const RULES: readonly Rule[] = [
  {
    id: 'note-name',
    pattern:
      /\bnames? of (?:a|the|your|each|every|any) notes?\b|\bnote[’']s names?\b|\bnotes[’'] names?\b|\bnote names?\b/gi,
    say: 'a note is called by its Title. "Name" is for what you rename, such as a colour, a screen or a collection.',
    hits: ['the name of a note', "a note's name", 'note names', 'Name of each note'],
    fine: ["a note's title", 'name your colour'],
  },
  {
    id: 'connector',
    pattern: /\bconnectors?\b/gi,
    say: "the line between two cards is a Wire. Connectors are Claude's, in Settings → Connections.",
    hits: ['curved connectors', 'Connector bar'],
    fine: ['curved wires', 'connected cards'],
  },
  {
    id: 'caption',
    pattern: /\bcaptions?\b/gi,
    say: 'the pill on a card is its Label. "Caption" is only a paragraph style in a doc.',
    hits: ["a picture's caption", 'Captions'],
    fine: ['a label on an image'],
  },
  {
    id: 'due-date',
    pattern: /\bdue[ -]dates?\b/gi,
    say: 'the part is called Due.',
    hits: ['due dates', 'Due date', 'due-date'],
    fine: ['Overdue', 'what is due'],
  },
  {
    id: 'picture-card',
    pattern: /\bpicture cards?\b/gi,
    say: 'the card is an Image.',
    hits: ['Picture card', 'picture cards'],
    fine: ['a picture of the preview', 'Image card'],
  },
  {
    id: 'title-card',
    pattern: /\btitle cards?\b/gi,
    say: 'the card is a Big title.',
    hits: ['Title card', 'title cards'],
    fine: ['Big title', 'a note with a title'],
  },
  {
    id: 'note-words',
    pattern:
      /\bnote[’']s words\b|\bnotes[’'] words\b|\bwords (?:of|in|on|inside|from) (?:a|the|your|each|every|any) notes?\b/gi,
    say: "a note's words are its Body.",
    hits: ["a note's words", 'the words in a note', 'words of the note'],
    fine: ['the words you select in a doc', "a note's body"],
  },
  {
    id: 'tag-pill',
    pattern:
      /\btag pills?\b|\bcard[’']s tags?\b|\bcard tags?\b|\btags? (?:on|above|over) (?:a|the|each|every) card\b|\b(?:buttons|chips|badges|pills|tooltips),? (?:and )?tags\b|\btags,? (?:and )?(?:buttons|chips|badges|pills|tooltips)\b/gi,
    say: 'the pill on a card is its Label. Tags are the #hashtags on a note.',
    hits: ['the tag pill', "a card's tag", 'buttons, tags and tooltips', 'tags and tooltips', 'a tag on a card'],
    fine: ['tags and due dates', 'a git tag', 'tagged #idea', 'links, tags and a Due'],
  },
];
