<p align="center">
  <img src="assets/icon.png" width="128" alt="Fenmyr's icon">
</p>

<h1 align="center">Fenmyr</h1>

<p align="center"><b>Where ideas thrive.</b><br>
A canvas for growing ideas, from the first note to a working prototype, with Myra the cloudberry to help.</p>

<p align="center">
  <a href="https://github.com/chiangs/fenmyr/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/chiangs/fenmyr?include_prereleases&label=release"></a>
  <a href="https://github.com/chiangs/fenmyr/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/chiangs/fenmyr/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="EUPL-1.2 licence" src="https://img.shields.io/badge/licence-EUPL--1.2-blue"></a>
  <img alt="Linux, macOS and Windows" src="https://img.shields.io/badge/platform-Linux%20%C2%B7%20macOS%20%C2%B7%20Windows-lightgrey">
  <a href="https://github.com/sponsors/chiangs"><img alt="Sponsor Fenmyr" src="https://img.shields.io/badge/sponsor-%E2%99%A5-ea4aaa?logo=githubsponsors&logoColor=white"></a>
</p>

<p align="center"><b><a href="https://www.fenmyr.com">fenmyr.com</a></b> · <a href="https://github.com/chiangs/fenmyr/releases">Download</a> · <a href="docs/install.md">Install</a> · <a href="docs/shortcuts.md">Shortcuts</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/board-dark.png">
  <img src="assets/readme/board-light.png" alt="A Fenmyr board: Myra's how-to note, Raw ideas and Ripe collections, a This week kanban, Unsorted ideas on the right, the tools at the top right and the boards on the left">
</picture>

<img src="assets/readme/myra-hello.png" align="right" width="102" alt="Myra, a pixel cloudberry, hops and beams">

Fenmyr is a free, open-source canvas for Linux and the Mac, with an early version for Windows. Spread notes, images, links, checklists, docs and wireframes across an endless board, then ask Myra, a pixel cloudberry who thinks with Claude Code on your computer, to sort, plan and build. When an idea is ready, a prototype board turns its cards into a working app, kept in your own git repo.

Your boards are plain files on your computer. Fenmyr needs no account, and its AI is optional: it runs only when you ask.

**[Why Fenmyr](#why-fenmyr)** · **[Features](#features)** · **[Install](#install)** · **[Updates and the beta](#updates-and-the-beta)** · **[Connections](#connections)** · **[Settings](#settings)** · **[Your data](#your-data)** · **[Docs](#documentation)** · **[Contributing](#contributing)** · **[Support](#support-fenmyr)**

## Why Fenmyr

### <img src="assets/readme/prototype.svg" width="22" height="22" alt=""> From idea to prototype

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/proto-built-dark.png">
  <img src="assets/readme/proto-built-light.png" alt="A prototype board: the board's cards, the preview at phone width, the code pane, and Myra's chat with a finished build, its files and Undo this build">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/point-dark.png">
  <img src="assets/readme/point-light.png" alt="Point at work: Point is on and the Pay now button in the preview is lit, the code pane has opened Form.tsx with the line that draws the button marked, and Myra's box holds the line it came from">
</picture>

Start a prototype from **Templates → Prototype**, from **Prototype this** on selected screens, from **+ Board** in a Prototypes folder, or with `/template prototype`. Each prototype is a new board in its project's Prototypes folder, and Myra builds a working app from its cards through Claude Code, in React and Tailwind or in plain HTML. A prototype board keeps its own rules and design cards, and every build reads them. The first one you open offers a half-minute tour.

- **See it run.** The preview sits beside the board at any device width. Controls above it change the prototype's values live.
- **Read the code.** The code pane lists every file and marks what the last build changed. **Point** at anything in the preview to open the line that draws it, and code links back to the cards it came from.
- **Keep what works.** Every build can be undone. A capture puts a picture of the preview on the board, tied to the commit it shows.
- **A process, not only an app.** Draw the steps as notes joined by wires, and build the board as a process. You can walk a case through it, see where its time goes and what would save the most, and have Myra write the questions to ask when people say it takes longer than the board does. Say how many come in a week and what each person can take on, and Simulate, an early version, runs many cases through a model built from your cards to show where they pile up, and sets changes you try side by side to compare them.
- **Git, explained.** The code lives in your project's own repo, under `prototypes/`, and its boards under `fenmyr/`, so another computer can get the whole project. The git bar in Myra's chat commits, pushes and pulls from any board in the project and lights Push or Pull when that comes next, a mark beside the project's name shows when something is waiting and opens the bar when you click it, and a project can make a GitHub repo or use one already there. Ask Myra what's waiting in any project and she can offer the next step. She explains each git step in plain words, and waits for your yes before she installs a package, commits, pushes or pulls.

### <img src="assets/readme/myra.svg" width="22" height="22" alt=""> Myra shows her work

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/myra-plan-dark.png">
  <img src="assets/readme/myra-plan-light.png" alt="Myra's plan: under the board's notes, eleven new cards drawn dashed in a kanban marked Preview, not on the board yet, and in her chat a plan for the change with Do it, Change the plan and Cancel">
</picture>

Myra reads your board and answers in the chat beside it.

- **Myra sees** shows what she will read, and **+ Add** hands her pictures, text files or vault notes.
- Before she changes more than ten cards, or removes any, she draws her plan on the board in dashed lines and waits.
- After a reply she lists what changed, with **Show on board** and one **Undo** for the whole reply. The notes and pages she read come back as links.
- While she works, the send button turns into **Stop**, and **Ctrl+.** does the same. On a prototype board it also ends the build that's running and any waiting their turn. Until she has answered, **Edit and resend** under your last message lets you change its words. She carries on until you send it again, with everything that went with it.
- Type **/** for commands that need no AI at all: `/find`, `/tag`, `/tidy`, `/due`, `/timer`, `/template`, `/board` and more.

### <img src="assets/readme/local.svg" width="22" height="22" alt=""> Yours, on your computer

- Each board is one JSON file, under `~/.local/share/fenmyr` or, in a project linked to a git repo, in that repo's folder. There's no account and no Fenmyr cloud.
- Switch Myra's thinking off, and the canvas works with no AI and no internet.
- Connect an Obsidian vault read-only, and choose which projects and boards may read it. Folders you put off-limits and `#private` notes are never read.
- Export a board, a folder or a whole project as a zip, and open it on another computer.
- Or keep a project on two computers through GitHub. Link it to a repo and push, then on the other computer choose **New project** and **From GitHub**. Each fetch merges the other computer's changes into your boards field by field, and where both changed the same thing, yours stays until you **Review** it. Boards in the project's **Not synced** folder stay on the computer they're on.
- Myra looks a song up on MusicBrainz, Wikipedia and LRCLIB only when you press **Look it up**. Only its Spotify link and its title, artist, album and length go out, and its lyrics are read once and never kept.
- When Myra builds, Claude Code works in the prototype's folder with file tools only: no shell and no web. Besides that folder, it reads only what the build hands it, such as pictures of the cards.

### <img src="assets/readme/linux.svg" width="22" height="22" alt=""> Made for the Linux desktop

Fenmyr is built for Arch and CachyOS on Wayland, and runs on Hyprland, KDE Plasma, GNOME, Sway and niri. The board fills a window with no title bar, so your compositor's tiling works as it does for any other window. On the [Caelestia](docs/caelestia.md) shell it takes on your desktop's colours and changes with them. It runs on the Mac too, and an early version runs on [Windows](docs/install.md#windows). When nobody is looking at it, the window stops drawing, so Fenmyr left open costs almost no battery.

### <img src="assets/readme/access.svg" width="22" height="22" alt=""> Accessible by design

<img src="assets/readme/themes.png" alt="The same small board of four notes in Fenmyr's fourteen themes, the light ones first: Default, Fog, Midsummer, Cranberry Cream, Cranberry Jam, Pool and Clear for light, then Default, Fog, Polar Night, Cranberry Jam, Moss, Pool and Lantern for dark">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/access-dark.png">
  <img src="assets/readme/access-light.png" alt="A close-up of Clear in light, and of Lantern in dark, with their accessibility options on: outlined cards that print their colour's name, cards sat straight, a thick focus ring on the Colour button of the bar over the selected note, and solid panels">
</picture>

- Fourteen themes: Default, Fog, Midsummer, Cranberry Cream, Cranberry Jam, Pool and Clear for light, and Default, Fog, Polar Night, Cranberry Jam, Moss, Pool and Lantern for dark. All but Clear and Lantern raise their panels out of the board, lit from the top left, or show them as frosted glass with **Panels** set to Glass. Raised panels have a fine matte grain, which **Matte finish** (Alt+F) turns off.
- Clear and Lantern hold AAA contrast and outline every card. They also print each note's colour name, sit cards straight, thicken the focus ring and keep the panels solid and flat. The colour names and the focus ring have switches under Settings → Appearance → Accessibility, the panels under Settings → Appearance → Look → Panels, and cards tilt in them when you turn on Settings → Board → Working on the board → Loose, tilted cards.
- Every card can be reached from the keyboard: **Tab** selects each in turn, **Enter** opens it, **Shift+F10** opens its menu and the arrow keys move it. Screen readers hear a card's colour and title, and F10 takes the keyboard to the bar over the selection. Every shortcut is listed in [Keyboard shortcuts](docs/shortcuts.md).

### <img src="assets/readme/built.svg" width="22" height="22" alt=""> Built to last

Each of Fenmyr's rules comes with the check that enforces it.

- **Strict TypeScript.** No `any`. Data from disk, the network and other processes is checked where it enters.
- **One bridge.** The canvas and the host meet only through a typed contract, and a check fails if either imports the other.
- **A budget that only goes down.** Casts, long files, raw colours and fixed sleeps in tests are counted, and CI fails if a count rises.
- **Tests that wait on the page.** Headless Electron tests run on every pull request, and a nightly run delays every animation to catch a test that guesses at timing.
- **Proof, not promises.** Every pull request compares the app's screens pixel by pixel with the base branch. A benchmark times opening, dragging, zooming and editing a 1000-card board, and measures memory, against `main`.

[![Fenmyr's code map: every source file as a circle, larger when more files connect to it](https://code-map.fenmyr.com/preview.svg)](https://code-map.fenmyr.com/)

The [code map](https://code-map.fenmyr.com/) shows every source file and every import, with a line on what each file is for. It's rebuilt on every merge.

## Features

**On the board**

- Notes with formatting, links, tags and when they're due; big titles, checklists, docs, collections, kanbans, sections, and canvases (a board inside a board). The **Containers** tool places a collection or a section, and a doc takes tags as a note does: one tagged `#ignore` stays out of a build.
- Links with previews, Spotify songs, albums, playlists and podcasts that play on the board, images with crop, voice memos written out on your computer when you ask, videos, colours, shapes, stamps, drawing and the Pen.
- Three card styles, in Settings → Appearance → Cards and grid → Card style: **Flat**, **Raised**, and **Splash**, which shows a card's colour as a splash in its top or bottom right corner.
- Lock a card from its right-click menu, the layers widget or **Ctrl+Shift+L**. It can still be selected, but not moved, resized or deleted.
- Wires, curved, straight or angled: drag from the dot on a card's edge to another card. Angled wires have square corners, for org charts and site maps. A wire can point one way or both ways, dashed means an optional path, and its kind says whether it goes next (Flow), is part of (Hierarchy) or relates to (Plain). Double-click a wire to type a label on it.
- Wireframes: press **W** and pick a device for a screen, then add parts from the **Pieces** picker beside it.
- **Ctrl+K** drops an idea into Unsorted without losing your place, **Ctrl+F** finds anything a card shows, and **F** focuses on what you're working on.
- Templates (**Alt+T**), including Kanban, OKRs and opportunities, Product kickoff, Workshop planning, Org chart, Flow chart and Swim lanes, and your own.
- Projects, folders and boards, with a home page for each. **+ Project** asks whether its first board starts blank, as the example board or from a template, or gets the whole project **From GitHub**.
- Export any card or board as an image or PDF, and docs as PDF or Word.

**The layout**

- The tools sit in a panel at the top right, and the bottom bar holds Ask Myra.
- A bar floats over whatever you select, with what you can do to it.
- Widgets for layers, board colours, Unsorted and zoom, placed on either side. Settings → Layout → Widgets turns each on or off.
- Fold either side into a rail of buttons with **Alt+L**, **Alt+R** or **Alt+B** for both, to give the board more room.

**Myra**

- She adds, edits, sorts and connects cards, and makes collections, boards, folders and projects from plain words.
- Ask for a flow, a tree or swim lanes and she lays the chart out, wires it and frames it with its name.
- Type `/learn` on a prototype board for short chapters on getting the best from a prototype.
- Type `/vibe` and what to make on a mood board: she says what mood she takes from its pictures, colours, fonts, songs and notes, and builds a prototype that carries it. **Keep the look** writes it onto the board as a design guide and tokens.
- She explores fonts with type specimens from your computer or Google Fonts, sketches a flow you describe as wireframe screens, and builds a landing page in your colours and fonts.
- She rewrites the words you select in a doc, sets timers, and reminds you of what is due, even for notes on other boards.
- You choose her model and effort, how chatty she is, and how much she moves.
- Optional helpers through your Claude account: web search, **Mobbin** for real app screens, and **Higgsfield** for generated pictures. Higgsfield costs credits, so Myra always shows the price and your balance and waits for your yes, and that check can't be turned off.

## Install

You need **Node.js 22.18 or newer** to install from the code (the installer offers to install it), and **[Claude Code](#connections)** for Myra and prototyping. A prototype also needs git, because its project keeps the code in a git repo on your computer, and so does linking any project to a repo. GitHub is optional, for a copy online or a second computer.

**From the code** (recommended on Arch and CachyOS, on a Mac, and for [the beta](#try-the-beta)):

```bash
git clone https://github.com/chiangs/fenmyr.git
cd fenmyr
./install.sh
```

On Linux this puts Fenmyr in `~/.local/lib/fenmyr` with an entry in your app launcher. On a Mac it builds `Fenmyr.app` and puts it in Applications, so macOS opens it with no warning.

**On Windows 11** (an early version, see [what doesn't work yet](docs/install.md#what-doesnt-work-on-windows-yet)), in PowerShell:

```powershell
winget install --id Git.Git -e --scope user    # once, if you don't have git; then open a new PowerShell
cd ~
git clone https://github.com/chiangs/fenmyr.git
cd fenmyr
.\install.cmd
```

This builds Fenmyr on your computer and adds it to the Start Menu. It needs no administrator account. Fenmyr isn't signed, so Windows may stop it on some computers: [Installing Fenmyr](docs/install.md#if-windows-stops-it) says what to do.

The first time, Myra walks you through setup in five steps, then a six-step tour, on every system. To take the tour again, type `/tour` in her chat or choose Settings → About → **Take the tour ✦**.

**AppImage** (any x86-64 Linux, needs FUSE 2). The AppImage comes with the first stable release, on the [releases page](https://github.com/chiangs/fenmyr/releases). To run it:

```bash
chmod +x Fenmyr-x86_64.AppImage
./Fenmyr-x86_64.AppImage
```

[Installing Fenmyr](docs/install.md) has the installer's options, a downloaded `.dmg`, Windows, and uninstalling.

## Updates and the beta

Fenmyr checks for new versions on its own. When one is ready, a bar at the top of the board says so, with **What's new** and **Update now**. Update now rebuilds and reopens without touching your boards. A dot also shows on the ⚙, and Settings → About lists what's new.

An install from the code chooses its channel in **Settings → About → Channel**:

| Channel | What you get |
|---|---|
| **Stable** | Tested releases |
| **Beta** | New things early, with some rough edges. Stable releases come too |
| **Every change** | Each change as it's merged into `main`. For people working on Fenmyr |

An AppImage follows Stable only. A copy from a `.dmg` doesn't update.

### Try the beta

To install the beta on Linux or a Mac, run:

```bash
git clone https://github.com/chiangs/fenmyr && cd fenmyr && ./install.sh --to v1.1.0-beta.6
```

On Windows, clone it as [above](#install), then run `.\install.cmd -To v1.1.0-beta.6`.

A beta follows the Beta channel until you choose another, so later betas arrive with **Update now**. To switch an install you already have:

1. [Install from the code](#install).
2. Choose **Beta** in Settings → About → Channel, then **Update now**.

Work through the **Beta testing** board that a beta build makes for you, then export it as a zip and send it back. Found something that isn't on the board? [Report it](https://github.com/chiangs/fenmyr/issues/new/choose), and paste in what **Copy details** in Settings → About gives you. If something crashed or stopped working, paste **Copy diagnostics** too: it adds Fenmyr's recent log, which keeps out your boards.

Going back to Stable keeps the beta you have until a newer stable release arrives. A card that an older Fenmyr can't read is kept as it is when you save.

## Connections

Everything Fenmyr connects to is in **Settings → Connections**.

**Claude Code.** Myra thinks with [Claude Code](https://docs.claude.com/en/docs/claude-code) on your computer. Without it, the canvas still works, but Myra can't do the AI parts. The one AI part she can do without it is rewriting words in a doc, with [a model on your own computer](docs/local-models.md).

1. Install it: `curl -fsSL https://claude.ai/install.sh | bash`, or `irm https://claude.ai/install.ps1 | iex` in PowerShell on Windows, or see the [setup guide](https://docs.claude.com/en/docs/claude-code/setup).
2. Run `claude` once in a terminal and sign in with your Claude account.
3. Open Settings → Connections. Under Myra's helpers, Claude Code shows **ready** as soon as Fenmyr finds it.

**Claude usage** counts Myra's share of your Claude use, today, over the last 7 days and since you started, with a link to your plan's limits. Myra's requests run with your Claude Code hooks off, so hooks meant for your own sessions don't fire while she thinks. Skills, plugins, connectors and your sign-in work as usual.

**Myra's helpers** are Claude Code, Mobbin and Higgsfield. Claude Code is listed first, marked **ready** once Fenmyr finds it. Mobbin and Higgsfield each have a switch, with **ready** or a **Connect** button just left of it. A third switch, for the web, is in Settings → Myra:

- **Let Myra search the web** is off until you turn it on. She can then look things up and read public pages, including public GitHub repositories, and her searches can include words from your board.
- **Let Myra use Mobbin** finds real app screens for inspiration, and **Let Myra use Higgsfield** generates pictures. Both are on, but work only once you add them as connectors in your Claude account at [claude.ai/settings/connectors](https://claude.ai/settings/connectors). Higgsfield costs credits, so Myra always asks first, and that check can't be turned off.

**whisper.cpp** writes out voice memos and videos on your computer, when you ask. After a recording Myra offers to, and the card has **Write it out**; nothing is written out until you press one. Without it, they still record and play. Install [whisper.cpp](https://github.com/ggml-org/whisper.cpp) with `sudo pacman -S whisper-cpp` on Arch or `brew install whisper.cpp` on a Mac, or follow the project's instructions on another system. Settings → Connections → whisper.cpp shows whether Fenmyr found it. While it isn't found, there is **Check again** beside that, the command with **Copy** where there is one, and a GitHub icon that opens the project's instructions. The first time you ask, it downloads a speech model of about 140 MB. Set `FENMYR_WHISPER_SIZE=tiny|base|small|medium` for another size, `FENMYR_WHISPER_MODEL` to a model you have, or `FENMYR_WHISPER_BIN` to the path of a whisper.cpp program, and Fenmyr uses that one only.

**Git and GitHub** are for prototyping and for keeping a project in a repo, and are set up once for your computer. Each step checks itself and offers the one thing to do. Fenmyr uses `git` and the `gh` command, so it never holds a GitHub token itself.

**Obsidian vaults** connect read-only, in three steps:

1. **Connect a vault.**
2. **Give access.** Each project or board chooses which folders it may read, with **Give access…** on the vault, or by right-clicking a project or board and choosing **Vault access**.
3. **Allow AI reading**, if you want it, in the same dialog. Then add the vault under **Myra sees** in her chat for the messages where she should look.

Folders you mark off-limits, and any note tagged `#private`, are never read.

## Settings

Open Settings with **Ctrl+,** or the ⚙ in the Boards panel. **Ctrl+F** there searches every setting and keyboard shortcut, and takes you to the one you choose.

| Tab | What's there |
|---|---|
| **General** | Your name and birthday, where your boards are saved, and your camera and microphone |
| **Appearance** | Light or dark and a theme for each, Follow Caelestia, panels raised or glass, your own colours, icon style, window buttons and the matte finish; the default font, card style and grid; your cursor; and the Accessibility switches, with a theme that offers them |
| **Layout** | The widgets, the shortcut hints, and the tools panel (icon size, which tools show, their order) |
| **Board** | Snapping to the grid, the new note colour, double-click for a new note, tilted cards, moving stamps and wiggles, and every keyboard shortcut |
| **Myra** | Her thinking on or off, plans and web search; how chatty she is, emojis and whether she says hi when you open the app; how chats are kept; and her name, colour, character and how lively she is |
| **Connections** | Claude usage, Myra's helpers, Git and GitHub, Obsidian vaults, and whisper.cpp |
| **About** | The version and **Copy details**, updates and the channel, the tour and the demo project, feedback and **Copy diagnostics**, and licences |

## Your data

- Boards are JSON files in `~/.local/share/fenmyr/boards`, or `%LOCALAPPDATA%\Fenmyr\boards` on Windows, except those of a project linked to a repo (below), with folders in `folders.json`, pictures, voice memos and videos in `media/`, each kept once, and your templates in `templates/`. Back them up or copy them like any other files. `vaults.json` holds the vaults connected on this computer and the folders put off-limits in each. App settings live in `~/.config/Fenmyr`, in `~/Library/Application Support/Fenmyr` on a Mac, or in `%APPDATA%\Fenmyr` on Windows.
- A project linked to a git repo keeps its prototypes' code there, under `prototypes/`, and its boards under `fenmyr/`, except the boards in its Not synced folder, which stay in Fenmyr's folder. Each board's view and chat stay in Fenmyr's folder too, so they never go in the repo. A picture over 25 MB stays on the computer it was added on. Nothing reaches GitHub until you push.
- Myra thinks only when you ask her something or start a build. Then Claude Code on your computer sends the board and your words to Claude, Anthropic's cloud service, the same as when you ask Claude yourself. A vault's notes go along only when AI reading is allowed and you've added the vault under **Myra sees**, and only the notes that board may read.
- Chats are kept the way you choose in Settings → Myra: on each board, until you quit, or not at all. Prototype boards always keep theirs.
- Linux and Windows don't ask you before Fenmyr uses the camera or microphone. A voice memo or video card turns them on when you add or use it, and only Fenmyr's own window can use the microphone, clipboard and notifications.
- Chromium's spell check fetches its dictionary from Google once, then works offline.

<details>
<summary><b>Keep a history of your boards with git</b></summary>

The Fenmyr folder can be a git repository of its own, on your computer only. Run this once (on Linux or a Mac; on Windows, in Git Bash, the folder is `"$LOCALAPPDATA/Fenmyr"`):

```bash
cd ~/.local/share/fenmyr
printf 'whisper/\npending-update/\nlogs/\nwindow.json\nvaults.json\nusage.json\nupdate.log\n*.tmp\n' > .gitignore
git init && git add -A && git commit -m "My boards"
```

Then commit now and then. For a backup off your computer, add a private remote, since boards can hold your notes and images. Pictures, voice memos and videos are files in `media/`, so you may want to ignore it if they're large. A project linked to a repo keeps its boards in that repo instead, with their own history. To keep boards in step between computers, put them in a project linked to a repo.

</details>

## Documentation

| | |
|---|---|
| [Keyboard shortcuts](docs/shortcuts.md) | Every key, written from the app's own tables |
| [Installing Fenmyr](docs/install.md) | Every way in, the installer's options, updates and uninstalling |
| [Models on your own computer](docs/local-models.md) | Which local models do well enough for Myra, and how they were tried |
| [Follow your Caelestia theme](docs/caelestia.md) | What Fenmyr takes from Caelestia, and what it follows |
| [Troubleshooting](docs/troubleshooting.md) | NVIDIA, Wayland and X11, Claude Code or whisper.cpp not found, updates |
| [What's new](WHATSNEW.md) | Each version's changes |
| [Contributing](CONTRIBUTING.md) | How the code is laid out and how to change it |
| [Design](DESIGN.md) | The visual and copy rules |

## Contributing

Fenmyr is TypeScript on Electron: `src/web/` draws the canvas and `src/host/` owns files, programs and the network. To run it from a checkout:

```bash
npm ci && node node_modules/electron/install.js && npm start
```

Run `npm run check:fast` before each commit, and sign each commit off with `git commit -s`: contributions are accepted under the EUPL-1.2 and the [Developer Certificate of Origin](https://developercertificate.org). [CONTRIBUTING.md](CONTRIBUTING.md) explains the rest. Bugs and ideas are welcome through the [issue forms](https://github.com/chiangs/fenmyr/issues/new/choose).

## Support Fenmyr

<img src="assets/readme/myra-love.png" align="right" width="102" alt="Myra with heart eyes, hearts floating up">

Fenmyr is free and made in spare hours. If it helps you think, you can help it grow:

- **[Sponsor on GitHub](https://github.com/sponsors/chiangs)**
- Star the repository, so others find it.
- Try the beta and report what breaks.


## Credits

Fenmyr began as a fork of [Mochiboard](https://github.com/jessawolfe-ux/mochiboard) 1.7.3 by [Jessa Wolfe](https://jessa.art), an open-source planning canvas for the Mac (MIT), in October 2026. Thank you, Jessa. Mochiboard's name, its character Mochi, its stamps, art and music are hers, and Fenmyr doesn't use them.

Icons are [Phosphor Icons](https://phosphoricons.com) (MIT), plus Fenmyr's own cloudberry icons. Fonts are Figtree and Shantell Sans (OFL). Voice memos are written out by [whisper.cpp](https://github.com/ggml-org/whisper.cpp).

## Licence

The code is open source under the [European Union Public Licence v. 1.2](LICENSE) (EUPL-1.2), and [NOTICE](NOTICE) keeps the notices that go with it. The EUPL is a copyleft licence: if you share the code, changed or not, or make a changed version available to others online, you must do it under the EUPL-1.2 or a later version of the EUPL and give them the source, so a derivative stays open. Its compatibility clause lets you use a licence it lists, such as the GPL v3, when you combine the code with code under that licence.

Code published here before the change to the EUPL-1.2 was released under the MIT License. The repository as it stood at the last commit before the change, tagged `mit-final`, stays available under the MIT License. Fenmyr from the change on is under the EUPL-1.2, and NOTICE keeps the MIT text as a record.

The names **Fenmyr** and **Myra**, Myra the cloudberry, her art, their own icons, the stamps, the logo and the app icon are not part of the code licence. They are all rights reserved by Stephen Chiang; see [TRADEMARKS.md](TRADEMARKS.md). Fenmyr also includes software made by others, including Mochiboard, Electron, Phosphor Icons, Figtree, Shantell Sans and the libraries inside the docs editor. Each is listed with its licence in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), and in the app under **Settings → About → View licences**.

---

<p align="center"><img src="assets/readme/mark.svg" width="28" height="28" alt=""><br>Made with care by Stephen Chiang. Where ideas thrive.<br><a href="https://www.fenmyr.com">fenmyr.com</a></p>
