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
export type {
  GhAccount,
  GhState,
  GitChange,
  GitIdentity,
  GitSetup,
  GitStatus,
  Incoming,
  PackageManager,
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
  boardsChanged: null;
  // a screen reader or other assistive technology started or stopped: true while one is running
  assistiveTech: boolean;
  settings: null;
  // the window is closing: write the board before it does
  flushBeforeClose: null;
  ghLogin: { ok: boolean; message: string };
  protoBuild: BuildEvent;
};
