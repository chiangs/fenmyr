# Troubleshooting

## The window

- **Blank or flickering window on NVIDIA.** Put extra Electron flags in `~/.config/fenmyr-flags.conf`, one per line, such as `--disable-gpu-compositing` or `--ozone-platform=x11`.
- **Force Wayland or X11.** The launcher passes `--ozone-platform-hint=auto`, which picks Wayland when it's there. Add `--ozone-platform=wayland` or `--ozone-platform=x11` to the flags file to choose.
- **The monitor switches to HDR in fullscreen on Hyprland.** Hyprland offers HDR to a fullscreen window, and older versions of Fenmyr took it. Update Fenmyr, or add `hl.window_rule({ name = "fenmyr-no-hdr", match = { class = "^(fenmyr)$" }, no_auto_hdr = true })` to your Hyprland config and run `hyprctl reload`. If you want HDR in fullscreen, add `--enable-features=WaylandWpColorManagerV1` to the flags file.
- **No close, minimise or maximise buttons.** The board fills the window with no title bar, and your compositor moves and sizes it. On Windows the buttons are on from the start. To get buttons, switch on Settings → Appearance → Window buttons. Three dots appear at the top left, with a bar beside them to drag the window by. On Windows, the empty space along the whole top of the window drags it.

## Myra

- **Myra says she needs Claude Code, but it's installed.** Run `which claude` in a terminal and make sure that folder is one Fenmyr looks in. On Windows, see the next entry. The folders are `~/.local/bin`, `~/.claude/local`, `/usr/bin`, `/usr/local/bin`, or the npm, nvm, volta and bun folders. Fenmyr also asks your login shell (bash, zsh or fish). If it still isn't found, symlink `claude` into `~/.local/bin`. Settings → Connections shows **ready** as soon as Fenmyr finds it.
- **The same on Windows.** Fenmyr needs `claude.exe`, which Claude Code's own installer puts in `.local\bin` in your home folder: run `irm https://claude.ai/install.ps1 | iex` in PowerShell. A copy installed with npm is a `claude.cmd`, which Fenmyr can't start. It also looks in every folder on your `PATH`, so if you have just changed that, close Fenmyr and open it again.
- **A new prototype stops at a dialog about Claude Code or Myra's thinking.** Every way into a prototype checks both first, and makes nothing until they're right. If her thinking is off, choose **Turn on my thinking**. If Claude Code isn't found, choose **Show me how to connect**, follow the steps, then choose **Check again**. If it's installed and still not found, see the entry above.

## Camera, microphone and whisper.cpp

- **Camera or microphone not found.** Fenmyr uses the same camera and microphone as your browser, through PipeWire on Linux. On Windows, look at **Camera** and **Microphone** under **Windows Settings → Privacy & security**, which each have a switch for desktop apps. On Linux, check `pavucontrol` or your sound settings, and that nothing else holds the camera.
- **whisper.cpp not found.** Settings → Connections → whisper.cpp says **Not found** and gives the command to install it, where there is one. Run it, then choose **Check again**. Fenmyr looks for a program named `whisper-cli`, `whisper-cpp`, `whisper.cpp` or `whisper-main` on your `PATH` and in `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`. On Windows, [Scoop](https://scoop.sh) has it: run `scoop install whisper-cpp` in PowerShell. Or download it from the project's releases and put its folder on your `PATH`. If yours is somewhere else, set `FENMYR_WHISPER_BIN` to its full path before you start Fenmyr.

## Theme

- **Follow Caelestia doesn't change anything.** See [Follow your Caelestia theme](caelestia.md#if-nothing-changes).

## Updates

- **Update now says your Fenmyr folder wasn't updated.** Fenmyr never touches work of your own in the folder you installed from. Stable and Beta move the clone to a release, so they stop when it has changes or commits of its own, or sits on a branch other than `main`; Every change only pulls, so it stops when the clone has diverged from GitHub. Run `./install.sh --update` (`.\install.cmd -Update` on Windows) in that folder to see what's in the way.
- **The update log.** An update from a clone writes what it did to `~/.local/share/fenmyr/update.log`, or `%LOCALAPPDATA%\Fenmyr\update.log` on Windows. There, the build's own output is in `build\install-windows.log` in your Fenmyr folder.
- **Windows doesn't let the installer or Fenmyr run.** See [If Windows stops it](install.md#if-windows-stops-it).

## Developer tools

Press F12 or Ctrl+Shift+I.

Still stuck? [Report a bug](https://github.com/chiangs/fenmyr/issues/new/choose), with what you did, what you expected and the details from Settings → About → **Copy details**.
