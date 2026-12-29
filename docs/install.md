# Installing Fenmyr

The [README](../README.md#install) has the short version. This page has every way in, the installer's options, how updates work for each, and how to remove Fenmyr.

## What you need

- **Linux**. Fenmyr is made for Arch and CachyOS on Wayland, and runs on Hyprland, KDE Plasma, GNOME, Sway and niri. Or a **Mac**, Apple Silicon or Intel. Or **Windows 11** on x64, as an [early version](#windows).
- **Node.js 22.18 or newer** and npm, to install from the code. The installer offers to install them with pacman, or with Homebrew on a Mac. On Windows it gets a copy of its own.
- **FUSE 2** for the AppImage, which is built for x86-64 (`sudo pacman -S fuse2` on Arch).
- **[Claude Code](https://docs.claude.com/en/docs/claude-code)**, signed in, for Myra and prototyping. Without it, the canvas works and Myra's AI parts don't. See [Connections](../README.md#connections).
- **git**, to install from the code, and for prototypes. A prototype's project keeps its code and its boards in a git repo on your computer, and GitHub is optional. Before a prototype is made, Fenmyr checks that Myra's thinking is on and that Claude Code is found. If either is missing, a dialog says which, and nothing is made.

## From the code (Linux)

```bash
git clone https://github.com/chiangs/fenmyr.git
cd fenmyr
./install.sh
```

The installer:

1. Finds Electron. Fenmyr needs the major version of Electron that its `package.json` names. It uses Arch's Electron when it is that version (for Electron 45, `electron45`, or `electron` when it is 45), and offers to install the versioned package with pacman when Arch has one. Otherwise, on other distros, or if you say no, it downloads a private copy of that version, and replaces a copy of another version.
2. Builds Fenmyr with Node.js and npm, and offers to install them with pacman if they're missing.
3. Puts Fenmyr in `~/.local/lib/fenmyr`, the `fenmyr` command in `~/.local/bin`, and an entry in your app launcher.
4. Opens Fenmyr. The first time, Myra walks you through setup and a short tour.

### Installer options

| | |
|---|---|
| `./install.sh --update` | Get the newest version from GitHub first |
| `./install.sh --update --to v1.1.0` | Move to that release instead (what **Update now** does on Stable and Beta) |
| `./install.sh --to v1.1.0-beta.6` | Install that release on a fresh clone, as the [beta](#the-beta) does |
| `./install.sh --yes` | No questions: installs what's missing with pacman (Homebrew on a Mac) when it can |
| `./install.sh --no-open` | Install without opening it |

## AppImage (Linux)

The AppImage, `Fenmyr-x86_64.AppImage`, comes with the first stable release, on the [releases page](https://github.com/chiangs/fenmyr/releases). A beta has no AppImage, so see [The beta](#the-beta).

```bash
chmod +x Fenmyr-x86_64.AppImage
./Fenmyr-x86_64.AppImage
```

To add it to your app launcher, use [Gear Lever](https://flathub.org/apps/it.mijorus.gearlever) or AppImageLauncher, or keep it in `~/Applications`.

## Mac

Fenmyr isn't signed with a paid Apple Developer ID, so macOS is wary of a downloaded copy. A copy you build on your own Mac isn't marked as downloaded, so it opens with no warning. That's the recommended way.

### Build it on your Mac (recommended)

```bash
xcode-select --install    # once, if you don't have Apple's command line tools yet
git clone https://github.com/chiangs/fenmyr.git
cd fenmyr
./install.sh
```

The installer:

1. Checks for Node.js 22.18 or newer, and offers to install it with Homebrew (`brew install node`).
2. Builds `Fenmyr.app` for your Mac, Apple Silicon or Intel. The first build takes a few minutes, since it downloads Electron and the build tools.
3. Puts it in `/Applications`, or in `~/Applications` if you can't write to `/Applications`.
4. Opens it.

The options are the same as on Linux.

### A downloaded .dmg

If someone sent you a `.dmg` (the **Mac build** in the Actions tab makes one), drag Fenmyr to Applications. The first time you open it, macOS says it can't check Fenmyr for malicious software, or that Fenmyr is damaged. It isn't: that's how macOS treats any app that isn't signed with a paid Apple Developer ID. To open it, do one of these once:

- Open it, close the warning, then go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. On macOS 14 and earlier you can instead right-click Fenmyr in Applications and choose **Open**, then **Open** again.
- Or, in Terminal, run `xattr -cr /Applications/Fenmyr.app`. This also fixes the "damaged" message.

A copy from a `.dmg` doesn't update itself. To get updates, build it on your Mac as above.

## Windows

This is an early version, for **Windows 11 on x64**. Like the Mac's, it is built on your own computer from the code, and there is nothing to download ready made. In PowerShell:

```powershell
winget install --id Git.Git -e --scope user    # once, if you don't have git; then open a new PowerShell
cd ~
git clone https://github.com/chiangs/fenmyr.git
cd fenmyr
.\install.cmd
```

The installer:

1. Looks for Node.js 22.18 or newer, and gets a copy of its own from nodejs.org if there is none. It also offers to install Claude Code. None of it asks for an administrator.
2. Builds Fenmyr for your computer. The first build takes a few minutes, since it downloads Electron and the build tools.
3. Puts it in `%LOCALAPPDATA%\Programs\Fenmyr`, with an entry in the Start Menu.
4. Opens it.

Keep the `fenmyr` folder, since updates are built from it. It can be anywhere except in the folders Fenmyr uses itself, and the installer says so if it is in one.

| | |
|---|---|
| `.\install.cmd -Update` | Get the newest version from GitHub first |
| `.\install.cmd -To v1.2.0` | Move to that release instead (what **Update now** does on Stable and Beta). Releases from before Fenmyr ran on Windows are refused |
| `.\install.cmd -Yes` | No questions: installs what's missing |
| `.\install.cmd -NoOpen` | Install without opening it |

### If Windows stops it

Fenmyr isn't signed with a paid certificate, and Windows can hold that against it in two ways:

- **"Windows protected your PC"** is SmartScreen, which is wary of files marked as downloaded. A copy you built yourself has no such mark, so you shouldn't see this. If you do, choose **More info**, then **Run anyway**.
- **Smart App Control** blocks apps it doesn't know, wherever they came from, and has no exception for a single app. To see whether it's on, open **Windows Security → App & browser control → Smart App Control**. It may let Fenmyr through, since the program that starts is Electron's own file, unchanged. If it doesn't, Fenmyr can't run on that computer yet. Don't turn Smart App Control off for Fenmyr's sake, as it protects everything else on your computer.

If only the installer is stopped, or its build fails, run Fenmyr from its folder instead. This needs [Node.js](https://nodejs.org) 22.18 or newer:

```powershell
npm.cmd ci
node node_modules/electron/install.js
npm.cmd start
```

To update that copy, run `git pull` and then the same three lines.

### Moving the window

Fenmyr has no title bar. Drag the window by the empty space along its top, beside or above the board's name, or use **⊞ Win** with an arrow key to snap it to a side.

### Linked repos and prototypes

They work as they do on Linux and the Mac. Three things to know:

- **Git and GitHub's `gh`** come from winget. Settings → Connections → Git and GitHub gives the command for each.
- **A linked project's folder can't be renamed or moved while Fenmyr is open**, since Windows holds on to a folder an app is watching. Close Fenmyr first.
- **Line endings.** Fenmyr adds a small `prototypes/.gitattributes` to the repo, on every system, so prototype files are the same on each computer. It leaves it out when your own `.gitattributes` at the top of the repo sets its own rules for them. The `* text=auto` that GitHub offers doesn't count as one.

### What doesn't work on Windows yet

- **Windows 10 and ARM64** aren't tested.
- **Follow Caelestia** is for Linux.

Tell us [what else goes wrong](https://github.com/chiangs/fenmyr/issues/new/choose).

## Updates

| Installed with | How it updates | Channels |
|---|---|---|
| `install.sh` (Linux or Mac) | A bar at the top of the board and a dot on the ⚙ show when a new version is ready, and Settings → About lists what's new with **Update now**. That pulls from GitHub, rebuilds, reinstalls and reopens, and doesn't touch your boards. Or run `./install.sh --update`. | Stable, Beta or Every change |
| `install.cmd` (Windows) | The same, except that the rebuild takes a few minutes. Or run `.\install.cmd -Update`. | Stable, Beta or Every change |
| AppImage | New versions download in the background and install when you quit. This is on by default. With Settings → About → **Update automatically** off, the update bar offers **Update now** instead. | Stable only |
| `.dmg` | Doesn't update. | – |

Choose the channel in **Settings → About → Channel**:

- **Stable**: tested releases.
- **Beta**: new things early, with some rough edges. Stable releases come too.
- **Every change**: each change as it's merged into `main`. For people working on Fenmyr.

## The beta

A beta is installed from the code. On Linux or a Mac:

```bash
git clone https://github.com/chiangs/fenmyr && cd fenmyr && ./install.sh --to v1.1.0-beta.6
```

On Windows, clone it as [above](#windows), then run `.\install.cmd -To v1.1.0-beta.6` in the `fenmyr` folder.

A beta follows the Beta channel until you choose another, so later betas arrive with **Update now**. To switch an install you already have, choose **Beta** in Settings → About → Channel, then **Update now**.

Work through the **Beta testing** board that a beta build makes for you, then export it as a zip and send it back. Found something that isn't on the board? [Report it](https://github.com/chiangs/fenmyr/issues/new/choose), and paste in what **Copy details** in Settings → About gives you.

## Uninstall

```bash
./uninstall.sh            # removes the app, then asks before touching your boards
./uninstall.sh --purge    # also deletes your boards and settings
./uninstall.sh --yes      # removes the app and keeps your boards and settings, no questions
```

It removes everything `install.sh` added, any `~/Applications/Fenmyr*.AppImage`, and `Fenmyr.app` from `/Applications` or `~/Applications` on a Mac. Electron from pacman stays, since other apps may use it. To remove it, run `sudo pacman -Rs` with the package it installed, such as `electron45`.

On Windows, in the `fenmyr` folder:

```powershell
.\uninstall.cmd           # removes the app, then asks before touching your boards
.\uninstall.cmd -Purge    # also deletes your boards and settings
.\uninstall.cmd -Yes      # removes the app and keeps your boards and settings, no questions
```

It removes the app, its Start Menu entry and its own copy of Node.js. Git and Claude Code stay. A folder with a git repository in it is never deleted.
