import type { AskFile } from '../askFiles.ts';
import type { ModelChoice, ProviderId, ProviderModels } from '../models.ts';
import type { Swatch } from '../palette.ts';
import type { None } from './common.ts';
import type { VaultTaskForMyra } from './vault.ts';

/** The whisper.cpp program found on this computer, and where its speech model has got to. */
export type SpeechStatus = { program: string | null; model: 'ready' | 'downloading' | 'missing' };

/** What a card looks like, as a data: URL, named as a build names it: "image <label>", "screen <name>", "sketch <name>". */
export type CardPicture = { id: string; name: string; data: string };
/** Card ids whose picture didn't go: screens out of view, pictures too big to send, and cards past the most pictures.
 *  sketched: the screens out of view whose sketch went, as one of the message's sketches. */
export type NoPicture = { unseen: string[]; sketched: string[]; tooBig: string[]; over: string[] };

/** Claude's figures, and beside them those of the models on this computer, which cost nothing. */
export type UsageTotals = {
  asks: number;
  tokensIn: number;
  tokensOut: number;
  cost: number;
  local: { calls: number; read: number; wrote: number };
};
export type UsageSummary = { today: UsageTotals; week: UsageTotals; all: UsageTotals; since: number };

export type Connections = { claude: boolean; mobbin: boolean; higgsfield: boolean };

export type Chattiness = 'quiet' | 'normal' | 'chatty';
export type MyraStyle = { name: string; chat: Chattiness; emoji: boolean };
export type SlashCommand = { cmd: string; arg?: string; desc: string; ex?: string | string[]; opts?: string[] };
/** A plan of Myra's waiting when a message was sent: the question it answered, her held reply as JSON without her
 *  words, and its steps as the chat shows them. */
export type PlanAsk = { request: string; reply: string; steps: string[] };
/** The main colours measured from the picture of an image card the reading reads, with the card's id and the name the
 *  reading calls it by. */
export type VibePalette = { card: string; name: string; colours: Swatch[] };
/** One song's lyrics, as they come to her for a reading: the song card's id, its name, and the words. They go with the one
 *  ask that follows Look it up and are kept nowhere. */
export type SongLyrics = { card: string; name: string; lyrics: string };
/** The /vibe a message is part of: what the person asked her to make (the words after /vibe) and, for a correction or a
 *  question, the reading of hers that is waiting behind Build it, as the chat shows it. '' for a fresh /vibe. The
 *  palettes are measured on this computer from the cards' pixels, and left out when no picture gave one. `lyrics` is only
 *  on the re-read that Look it up makes, for the songs it found them for. */
export type VibeAsk = { what: string; waiting: string; palettes?: VibePalette[]; lyrics?: SongLyrics[] };

export type VaultNoteForMyra = { vault: string; path: string; title: string; tags: string[]; text: string };

type ImageJob = { id: string; label: string };

/** `models`: how many of its models Myra can use, which is 0 too when it doesn't answer. */
export type LocalServer = { address: string; answers: boolean; models: number };

export type MyraOps = {
  usage: { args: None; result: UsageSummary };
  resetUsage: { args: None; result: true };
  ask: {
    args: {
      prompt: string;
      board: { myraStyle?: MyraStyle; commands?: SlashCommand[]; [key: string]: unknown };
      confirmed: boolean;
      mobbin?: boolean;
      higgs?: boolean;
      web?: boolean;
      canVault?: boolean;
      vaultNotes?: VaultNoteForMyra[];
      vaultTasks?: { items: VaultTaskForMyra[]; summary: string };
      /** Pictures and text files added to this message; the host checks them against src/shared/askFiles.ts. */
      files?: AskFile[];
      /** Pictures of the pen strokes the question is about, each named after its sketch, up to MAX_CHAT_SKETCHES; the app
       *  made them, so the host leaves out one that isn't a PNG within the size limit without telling the person. */
      sketches?: AskFile[];
      /** Pictures of the selected image cards and wireframe screens, made as a build makes them, up to MAX_PICTURES; id:
       *  the card's. The app made them, so the host leaves out one that isn't a picture within the size limit unsaid. */
      cardPictures?: CardPicture[];
      /** The selected cards whose picture didn't go, by why, so she can say so. */
      noPicture?: NoPicture;
      plan?: PlanAsk;
      vibe?: VibeAsk;
      /** Made by the window, so askStop can name this ask. Without one it can't be stopped. */
      id?: string;
      /** Myra's model and effort for this call. Without one, or with one of Claude's that isn't listed, Claude Code uses its
       *  own default. One that names another provider never runs on Claude Code. The other calls that take it do the same. */
      myraModel?: ModelChoice;
    };
    result: string;
  };
  // kills the Claude Code running the ask with this id; false when none is running. That ask still ends, with an error
  askStop: { args: { id: string }; result: boolean };
  rewrite: {
    // around: the selected words with some on each side, for Claude. before and after: each side alone, for a local model.
    // id: the page's own, which askStop takes
    args: {
      text: string;
      how: string;
      title: string;
      around: string;
      before: string;
      after: string;
      id?: string;
      myraModel?: ModelChoice;
    };
    result: string;
  };
  // claudeWhy: why the Claude Code that is here can't be used, in words for the person
  connections: { args: None; result: Connections & { claudeWhy?: string } };
  /** Every provider's models, or only the one's named. */
  models: { args: { provider?: ProviderId }; result: ProviderModels[] };
  /** The Ollama server on this computer, asked now. */
  localServer: { args: None; result: LocalServer };
  /** Sets where it is. An empty address is the usual one, and one that isn't on this computer is `bad-args`. */
  localServerSet: { args: { address: string }; result: LocalServer };
  // model: the Higgsfield image model; myraModel: Myra's own, which only Claude Code can be here
  higgsQuote: { args: { model?: string; myraModel?: ModelChoice }; result: string };
  higgsMake: {
    args: { model?: string; style?: string; images: (ImageJob & { aspect: string })[]; myraModel?: ModelChoice };
    result: string;
  };
  drawFill: {
    args: { style?: string; images: (ImageJob & { w: number; h: number })[]; myraModel?: ModelChoice };
    result: string;
  };
  speechStatus: { args: None; result: SpeechStatus };
  transcribe: { args: { audio: string }; result: string };
};
