import type { PackageManager } from '../../shared/ops.ts';

// The one command that installs each tool here, where there is one. On a Mac, git comes with Apple's command line tools.
const COMMANDS: Record<'git' | 'gh' | 'ghUpdate' | 'whisper', Record<PackageManager, string | null>> = {
  git: {
    pacman: 'sudo pacman -S git',
    apt: 'sudo apt install git',
    dnf: 'sudo dnf install git',
    zypper: 'sudo zypper install git',
    brew: 'xcode-select --install',
    winget: 'winget install --id Git.Git -e --scope user',
  },
  gh: {
    pacman: 'sudo pacman -S github-cli',
    apt: 'sudo apt install gh',
    dnf: 'sudo dnf install gh',
    zypper: 'sudo zypper install gh',
    brew: 'brew install gh',
    winget: 'winget install --id GitHub.cli -e',
  },
  // Debian's and Ubuntu's own gh lags far behind, so apt has no command that brings it up to date
  ghUpdate: {
    pacman: 'sudo pacman -Syu github-cli',
    apt: null,
    dnf: 'sudo dnf upgrade gh',
    zypper: 'sudo zypper update gh',
    brew: 'brew upgrade gh',
    winget: 'winget upgrade --id GitHub.cli -e',
  },
  // apt has whisper.cpp only on newer releases, Fedora's package has no program and openSUSE's main repository has none
  whisper: {
    pacman: 'sudo pacman -S whisper-cpp',
    apt: null,
    dnf: null,
    zypper: null,
    brew: 'brew install whisper.cpp',
    winget: null,
  },
};

export async function installCommand(tool: keyof typeof COMMANDS) {
  const pm = await Fenmyr.packageManager().catch(() => null);
  return pm ? COMMANDS[tool][pm] : null;
}
