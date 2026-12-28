// The page and the host both refuse to link a repo on Windows, in these words, until git's C:/ paths and Node's C:\ ones
// are one form: a pull there can lose this computer's own edits.
export const NO_LINKING = 'Linking a project to a repo doesn’t work on Windows yet. It’s planned for a later beta.';
