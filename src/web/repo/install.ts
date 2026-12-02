import type { PackageManager } from '../../shared/ops.ts';

// The one command that installs each tool here, where there is one. On a Mac, git comes with Apple's command line tools.
const COMMANDS: Record<'git' | 'gh' | 'whisper', Record<PackageManager, string | null>> = {
  git: {
    pacman: 'sudo pacman -S git',
    apt: 'sudo apt install git',
    dnf: 'sudo dnf install git',
    zypper: 'sudo zypper install git',
    brew: 'xcode-select --install',
  },
  gh: {
    pacman: 'sudo pacman -S github-cli',
    apt: 'sudo apt install gh',
    dnf: 'sudo dnf install gh',
    zypper: 'sudo zypper install gh',
    brew: 'brew install gh',
  },
  // apt has whisper.cpp only on newer releases, Fedora's package has no program and openSUSE's main repository has none
  whisper: {
    pacman: 'sudo pacman -S whisper-cpp',
    apt: null,
    dnf: null,
    zypper: null,
    brew: 'brew install whisper.cpp',
  },
};

export async function installCommand(tool: keyof typeof COMMANDS) {
  const pm = await Fenmyr.packageManager().catch(() => null);
  return pm ? COMMANDS[tool][pm] : null;
}
