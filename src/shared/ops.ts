import type { BuildEvent } from './build.ts';
import type { AppOps, CaelestiaScheme } from './ops/app.ts';
import type { BoardOps } from './ops/board.ts';
import type { MyraOps } from './ops/myra.ts';
import type { ProtoOps } from './ops/proto.ts';
import type { RepoOps } from './ops/repo.ts';
import type { VaultOps } from './ops/vault.ts';

export type { CaelestiaScheme, LinkPreview, SongDetails, SongFound, UpdateInfo } from './ops/app.ts';
export type { Board, BoardSummary, KeptAside, Template } from './ops/board.ts';
export type {
  CardPicture,
  Chattiness,
  Connections,
  LocalServer,
  MyraStyle,
  NoPicture,
  PlanAsk,
  SlashCommand,
  SongLyrics,
  SpeechStatus,
  UsageSummary,
  UsageTotals,
  VaultNoteForMyra,
  VibeAsk,
  VibePalette,
} from './ops/myra.ts';
export type { KitState } from './ops/proto.ts';
export type {
  Cloned,
  GhAccount,
  GhRepo,
  GhState,
  GhUse,
  GitChange,
  GitIdentity,
  GitSetup,
  GitStatus,
  Incoming,
  PackageManager,
  RepoHolds,
  RepoSuggestion,
} from './ops/repo.ts';
export type {
  NoteProps,
  Vault,
  VaultHit,
  VaultListItem,
  VaultNote,
  VaultPatch,
  VaultScan,
  VaultTask,
  VaultTaskForMyra,
  VaultTasks,
} from './ops/vault.ts';

export type Ops = BoardOps & VaultOps & MyraOps & ProtoOps & RepoOps & AppOps;

export type HostEvents = {
  caelestia: CaelestiaScheme | null;
  // outside: the boards in a linked repo whose file another program changed, such as git in a terminal
  boardsChanged: { outside: string[] };
  // a screen reader or other assistive technology started or stopped: true while one is running
  assistiveTech: boolean;
  settings: null;
  // the window is closing: write the board before it does
  flushBeforeClose: null;
  ghLogin: { ok: boolean; message: string };
  protoBuild: BuildEvent;
  // a local model has to be loaded before it can answer, which can take a minute, and then it has been
  localModel: { state: 'loading' | 'ready'; model: string };
};
