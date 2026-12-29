# What's new in Fenmyr

Each update gets short lines here. Fenmyr shows the new ones in Settings when an update is ready.
Write them for people, not for code: one line each, saying what changed and why it helps.

## December 2026 · 1.1.0-beta.6

- Fenmyr runs on **Windows 11**, as an early version built on your own computer with `.\install.cmd`. Linked repos, prototypes and **Update now** work there as they do on Linux and the Mac.
- Fenmyr has a new look. Default, Midsummer and Polar Night draw their panels, buttons and wells softly raised, lit from the top left in the board's own colour, so a board colour of your own lights and shades them to match. Clear and Lantern stay as they were.
- Seven new themes make thirteen: **Fog** in light and dark, **Cranberry Cream** and **Cranberry Jam** for light, and **Cranberry Jam**, **Moss** and **Pool** for dark, each with a tinted board.
- The Grey card style is now **Splash**: a card's colour is a curved splash in its corner, clear of its words, in place of a dot. **Splash corner**, in Settings → Appearance → Cards and grid, puts it at the top or the bottom.
- Either side of a board folds into a rail of buttons, to leave more room for the board: **⌥L** for the left, **⌥R** for the right and **⌥B** for both (Alt on Linux and Windows), or the switches in Settings → Layout → Widgets. A widget opens from its button, and can be dragged onto a folded side.
- Settings can be searched: press **Ctrl+F** there and type a setting or a shortcut. Every tab is in one order, with how Fenmyr looks in Appearance and how the board behaves in Board. **Loose, tilted cards**, in Settings → Board → Working on the board, is now the one switch for tilt.
- A new install starts on a **demo project**: example boards that take one idea from a first note to three prototype briefs. Setup asks whether to start with it or clean, and Settings → About brings it back.
- Type `/learn` on a prototype board for short chapters on getting the best from a prototype: what to put on the board, how to ask, the preview, and for a process its views and Simulate. A process prototype has a tour of its own.
- Myra can answer with a chart. Ask for a flow, a tree or swim lanes and she lays the cards out evenly, wires them in the same reply and frames them with the chart's name. She can also tidy cards already on the board into one.
- **Swim lanes** joins the templates: an expense claim in three lanes, a section for each person, that teaches each move and builds as a process when you press **Prototype this**.
- A sketch can hold named parts. Draw a layout in a section with sections inside it, and Myra and a build see each part, where it sits in its parent, and one picture of the whole.
- A Doc takes tags, as a note does. Tag one `#ignore` to keep it out of a build and the guides.
- **Simulate** has a new engine, built the way queueing simulations are meant to be. Cases come in at random, as a Poisson process, during the working day, with busy periods a card can name. A step's time varies from visit to visit across a skewed range, and a role of several people is a first-come-first-served queue, held to the textbook Erlang C figures by its tests.
- People in a simulation work their own hours. A step says how much of its time is work and a role how many people it has, so work stops overnight, a case waits for someone's day to begin, and more work never makes a case faster. Cases already in progress start along the path, not all at the first step.
- Simulate leaves the first weeks out of its figures while the queues fill, says when a line keeps growing and the flow never settles, and counts the cases cut off for going round one step too often instead of dropping them.
- **Where the time goes** splits a case's time into work, the wait in line and the hours before someone's day begins. **How busy people are** has a row for each role, a role is named in the headline only for a wait that more people would shorten, and the board's cards show how long cases wait at each step.
- Simulate says what it guessed. Before a first run it reads each rule, each decision and who does each step back for a yes, and asks how much of each step is work. **What this assumes** lists every guess with a box to correct it, tries the biggest to show which ones move the result, and names what the model leaves out.
- A change you try counts as clearly faster only when it saves 5% of the typical time or cuts the slowest tenth of cases. The typical time is drawn as a strip of dots, one for each case in twenty, beside what people say a case really takes, and you can add cases of your own with the end you expect, which no build can change.
- A process prototype made with an older Fenmyr is offered the newer process kit, and updates when you say so. Its preview starts at the tablet size, and a page that scrolls stays sharp when the preview is shrunk to fit.
- The selection bar keeps its controls in one order for every kind of card, and grows a second or third row before anything tucks into **···**.
- **⌥⌘G** with nothing selected places a section. The Collection tool is now **Containers**, with a picker for a collection or a section, and **G** still places a collection at once. A section made inside another sits in front of it, so its name can be clicked.
- **+ add** on a Checklist card puts the new item straight into editing. Deleting a Canvas card no longer strands its board: the board's menu in the board list offers **Put its card back in the parent**.
- Tooltips appear at once, are never cut off by a panel's edge, and stay the same size on a zoomed board. A toolbar or rail button stays pressed while its menu is open.
- **New project → From GitHub** gets a repo and opens its project in one step, so a second computer no longer needs a blank project first. It lists your repos, and takes a repo's address too, which needs no `gh`. A repo that is already here offers to open its project instead.
- The git bar lights **Push** or **Pull** beside Commit when that comes next, and Myra's line after a commit names the same step. The bar and the project's mark notice a saved change within a few seconds, not only when you come back to the window.
- A vault folder you marked off-limits stays unread however its name is capitalised or accented, and a link from an allowed folder can't lead into it.
- When GitHub's `gh` is too old, Settings → Connections → Git and GitHub says which version it found, the one it needs and the command to update it.
- A Doc's icon shows whether it has content, Myra's bubble has a close button when it waits for a choice, and **Esc** in her chat gives the cursor back to where it was.
- A collection keeps its count of cards when the board is saved, a newer glide of the view ends an older one, and Myra no longer says cards weren't selected when nobody selected any.

## December 2026 · 1.1.0-beta.5

- A project linked to a git repo now keeps its boards and their pictures in the repo's folder, beside its prototypes, so git keeps their history and they go to GitHub when you push. Boards in the project's **Not synced** folder stay on this computer, and so do each board's view and chat.
- On another computer, make a project, right-click it, choose **Link a repo…**, then **Get it from GitHub…**, and the whole project comes over with its boards, folders and prototypes. **Use one already on GitHub…** links a repo you made on github.com, and the dialog suggests a folder for the repo in `~/fenmyr-projects`.
- Each time Fenmyr fetches, when you open the project, when you come back to the window and every hour, the other computer's changes are merged into your boards one field at a time, so both computers' changes are kept. Undo takes back only your own changes.
- When both computers changed the same thing, yours stays and a bar offers **Review**: see both, keep this computer's, take the other computer's, or **Keep both** for a card. A mark in the board list shows which boards wait, and **Push** waits until you've looked.
- Pictures and voice memos are kept once each as files of their own instead of inside the board, so a board full of pictures saves much faster and takes far less room. A picture over 25 MB stays on the computer it was added on, out of the repo, and the other computer's card says why it's missing.
- Deleting a linked project offers **Push first** when some of it isn't on GitHub yet, and moves only Fenmyr's own files to the trash, leaving the rest of the repo alone. **Unlink** moves the project's boards back to Fenmyr's folder. Deleting a prototype moves its code to the trash too, and a duplicated prototype gets code of its own.
- The git bar is on every board of a project with a repo, and on its Home, not only on prototypes, and its **More** menu stays open while the bar updates. A mark beside the project's name shows when something waits to be committed, pushed or pulled, and opens the bar when you click it. Ask Myra what's waiting and she can offer the next step.
- Cards work from the keyboard: **Tab** selects each card in turn, **Enter** opens it as a double-click does, **Shift+F10** opens its menu, and the arrow keys move what's selected a grid step, or ten with **Shift**. **Esc** after typing leaves the card selected. Tab no longer stops on things you can't see, and a screen reader hears a card's title with its colour.
- A prototype can be a process. Put the steps on notes joined by arrowed wires, with a section for each person, choose **A process** when you make the prototype, and Myra builds something you can **Walk through** case by case, check against its rules, try changes on, compare with an earlier version, and put on the board as a spec.
- A process has a **Time** tab that shows where a case's time goes and what would save the most, and Myra can write the questions to ask when people say it takes longer than the cards do. **Simulate**, an early version, runs many cases through a model of the process built from your cards, to show where the time goes and where cases pile up, and sets changes you try side by side to compare them.
- A wire can be **Angled**, with square corners for org charts and site maps, and its middle dot moves the turn. Its **Kind** says what it means: Flow goes next, Hierarchy is part of, and Plain relates to. Myra and builds read both, and the new **Org chart** and **Flow chart** templates teach each move on a board that already works.
- **Grid size**, in Settings → Appearance → Cards and grid, sets how far apart the grid sits, from Tight to Wide, and the grid's shapes are crisp on 1× screens. Cards already on a board stay where they are. **Name tag**, in Settings → Appearance → Your cursor, hides your name beside the cursor and keeps the rest.
- Ticking the last item of a Checklist card sends a small burst of confetti up from its corner. With motion off, it doesn't.
- Every button reads clearly and shows its hover in all six themes, the selection bar's chips included, and every control on the selection bar is the same height.
- Big boards stay quick: only the cards and Layers rows near the view are drawn, and typing in a note, a title, a list item or Myra's chat no longer slows down as a board grows. With a screen reader on, every card is still drawn.
- **Update now** on Linux reopens Fenmyr again. When Node.js or npm won't start, an update stops at once with nothing changed and says why. An installed Fenmyr runs on the Electron version it was built for, and the installer no longer removes npm packages kept in `~/.local`.
- With motion off, zooming, **Zoom to fit** and choosing a layer jump the view instead of gliding. **Esc** closes Settings from the name field, and skips setup from the birthday menus.
- A picture or vault note that finishes after you switch boards says on the status line which board's Unsorted it went to. A build no longer stays on "Starting…" when the model lists are slow, a finished timer's late glow no longer lands on the next timer, and Myra's **Show me** for unnamed sketches stays after you reopen the board.
- On Home, cards hold still when you point at them, a project with a repo shows its sign, and the board's widgets step aside so they can't cover a card.

## December 2026 · 1.1.0-beta.4

- With **Default** chosen as Myra's model, Fenmyr now learns from each answer how much the model can read instead of guessing low, so a big board, or one full of pictures, reaches Myra whole instead of trimmed.
- The offer to name a sketch that appears when the Pen rests can be clicked with the Pen still out. **Name this sketch** puts the Pen away for you, and **×** leaves it out so you can keep drawing.
- Fenmyr does much less while its window is open but you're not touching it: the bars and the resize handle are placed again only when something changes, not on every frame, and a moving stamp's white edge is drawn once instead of on every frame.
- Dragging a card, typing in a note inside a collection and typing with the Layers panel closed all make the window redo its layout less, so they cost less power.
- With Motion off in Settings, Myra's button no longer wobbles and its glow holds still, as the stamps already do. Her glow still shows when she's busy.
- If something is recording when you open another board, close Fenmyr or press **Update now**, Fenmyr asks first: **Keep recording**, or stop and go on. The recording is saved to its own card, and the microphone no longer stays on.
- Your boards are safer. A board file Fenmyr can't read is set aside instead of being written over, and Fenmyr shows you where. A save that fails says **Couldn't save** and keeps trying until it works, and an edit made just before you close is saved.
- An edit made while another board opens is saved to the board you made it on. Link previews, pictures and vault notes that finish after you switch boards land on the board you started them on, and an undo pressed while a board opens no longer copies the last board's cards into it.
- A voice memo or video stops playing when you switch boards.
- For a bug report, **Copy diagnostics** in Settings → About copies the version and Fenmyr's recent log, which keeps out your boards. A check in Settings that fails, such as Git and GitHub, says so instead of staying on "Checking…".
- On a Mac, **Update now** reopens Fenmyr once the update is installed.
- Renaming a kanban column keeps every letter you type, not just the first.
- Renaming a board in the board list keeps every letter even when the list redraws, and the board's name at the top dims under a card as it should, even on a slow computer.
- A drag the system interrupts now ends, so a card from Unsorted no longer stays stuck to the pointer, and panning with the Pen out stops when you let go.

## December 2026 · 1.1.0-beta.3

- Fenmyr now saves battery when you're not using it. Ten seconds after you switch to another app, or three minutes after you last touched it, Myra and the moving stamps finish what they're doing and rest, and the window stops redrawing until you come back.
- While you work, Myra and her button's glow redraw far less, so Fenmyr uses less power then too.
- Type `/vibe` and what you want to make on a mood board. Myra says what mood she takes from its pictures, colours, fonts, songs and notes, and builds a prototype that carries it. **Keep the look** writes it onto the board as a design guide and tokens, so later builds keep it.
- A Spotify card now knows who made it, its album, year and length, and `/vibe` reads its cover's colours. Under a reading, Myra offers to look songs up for their genres, background and lyric themes. Nothing is looked up until you press **Look it up**, and lyrics are read once and never kept.
- Lock cards from their right-click menu or with ⇧⌘L (Ctrl+Shift+L on Linux). A locked card can still be selected, and shows a small lock, but it can't be moved, resized, erased or deleted until you unlock it.
- **Update now** shows the step the update is on, says on a Mac that it takes a few minutes, as the app is rebuilt there, and if an update stops partway says why instead of waiting.
- Beside the draw tool's size slider, a short stroke shows how the pen, marker, highlighter or eraser will draw at that size, not a dot.

## December 2026 · 1.1.0-beta.2

- The Vault note tool is always in the tool panel. Until this board can read a vault it is dimmed, and its tooltip says why.
- On a smaller screen, a toolbar order saved by an earlier version no longer splits the tool panel's groups across rows.
- Settings → Layout → Toolbar shows the tool panel's groups, so you can see where a tool will land as you drag it.
- The version in Settings → About links to its release notes.
- Settings' main buttons now change under the pointer in every theme.

## December 2026 · 1.1.0-beta.1

- A prototype is a new board. Myra builds a working app from its cards through Claude Code, in React and Tailwind or in plain HTML, and every build can be undone.
- A prototype board shows the board, a live preview at phone, tablet or desktop width, the code and Myra's chat side by side.
- Point at anything in the preview to open the line of code that draws it, and the code links back to the cards it came from.
- Controls above the preview change a prototype's values as you watch, and the camera puts a picture of the preview on the board, tied to the commit it shows.
- Opening a capture shows the controls with the values it was taken with, read only.
- Each prototype board has its own rules and design cards, which every build reads. On an older prototype board, Myra offers to add them.
- A new prototype board starts with a note from Myra on what she sees of it, and what she doesn't.
- Each build shows what it read, what was left out to fit, which files it changed, and whether the preview runs without errors.
- The git bar commits, pushes and pulls a prototype, and Myra explains each step in plain words and asks first.
- Link a project to a GitHub repo or put it on a new one, and set up git and the GitHub sign-in in Settings → Connections.
- Start a prototype from a Screen, from Templates, or by asking Myra.
- Before a prototype is made, Fenmyr checks that Myra's thinking is on and that Claude Code is found, and says what's missing instead of making a board that can't build.
- A prototype board offers its own short tour the first time you open one.
- Myra sees shows what goes with your next message, and + Add hands her pictures, text files or vault notes.
- Myra sees the Image cards and Screens you select as pictures, and a chip in Myra sees leaves them out of one message.
- The Board chip shows how much room your board takes in Myra's next message, and a reply says when the board had to be trimmed to fit.
- After a reply, see what Myra changed, show it on the board, and undo the whole reply at once. The notes and pages she read are links.
- Before she changes more than ten cards, or removes any, Myra draws her plan on the board in dashed lines and waits for your yes. Skip plans turns that off until Fenmyr closes.
- While Myra works, the send button turns into Stop, and Ctrl+. stops her too, along with a prototype's builds.
- Choose Myra's model and effort from the pill under her input. Default keeps your own Claude Code settings.
- Expand Myra's input, keep a draft on each board, and paste long text as a chip she reads as a file.
- Ctrl+C copies the words you select, such as part of Myra's reply or a preview's error, instead of the selected cards.
- Myra's chat opens with ideas drawn from your board. She makes boards, folders and projects from plain words, or with /project, /folder, /board and /template, and /tour starts the tour.
- Writing meant to be kept, such as a plan or a summary, goes on the board as a doc.
- In a doc, Page colour sets the paper: Match the theme takes your theme's card colour, Light paper is the white page it prints on, and Dark is always dark.
- Myra has a look for each kind of work, with a prop that stays while she works, and reacts to what just happened.
- The tools sit in a panel at the top right, zoom is a widget you can move to either side, and Myra is centred in the bottom bar.
- The selection bar floats over what you select, and F10 reaches it from the keyboard.
- Press W and pick a device for a Screen, and the Pieces picker opens beside a selected Screen. The Wireframe panel is gone.
- A wire can point one way, both ways or neither, picked with Arrowheads in the selection bar, and Myra and builds know which way each one points.
- Double-click a wire to give it a Label, typed where it is drawn. Find matches it, and Myra and builds read it.
- A dashed wire means an optional or maybe path, and Myra and builds read it that way.
- Pen strokes drawn close together make a sketch. Name it from the selection bar, or from the chip Fenmyr offers once after you draw, so Myra knows what it is.
- Myra and builds see each sketch as one picture, and Myra asks once for the names of sketches that have none.
- A highlighter blends with what is under it in light mode, like ink on paper.
- New keys: Alt+T for Templates, Alt+C for Canvas, O for Colour and Alt+I for Icon. Settings → Layout shows each tool's key.
- Switches take your theme's colours, grow while you press them and spring across with a check on the handle. Turning off Moving stamps and wiggles stops the spring.
- The selection bar tells Fill, Colour and Stroke apart, and adds No stroke and Default.
- Find matches every word a card or a wire shows, Labels and formatted notes included.
- Dragging, zooming and editing are about a third faster on big boards, and a big board no longer fails to reach Myra.
- Four new themes: Midsummer and Clear for light, and Polar Night and Lantern for dark. Choose one for each mode in Settings → Appearance.
- Clear and Lantern hold AAA contrast, outline the cards, sit them straight, print each note's colour name and thicken the focus ring. Settings → Appearance → Accessibility switches each of the last three.
- Follow Caelestia also takes the text, accent, focus and card colours from your desktop.
- Settings has seven tabs: General, Appearance, Layout, Board, Myra, Connections and About. Helpers and Vaults are now under Connections, and Grid shape is one setting, with None.
- Every tooltip has the same look.
- Export a board, a folder or a whole project as a zip, and open it on another computer.
- + Project asks how its first board starts: blank, the example board or a template.
- Setup is five short steps that offer the same choices as Settings, and it works from the keyboard. Esc skips it and keeps your name.
- The tour is six steps for today's layout, with Back and the arrow keys, and it skips a step for anything you've hidden. /tour starts it again.
- An overdue note gets its own icon and the word Overdue, and a collection's header can show how many cards it holds.
- Cards are named by their colour for screen readers.
- A card made by a newer Fenmyr is kept as it is when this one saves the board, so a board from a newer version stays whole.
- Only Fenmyr's own window can use the microphone, clipboard and notifications, and a prototype's preview runs on its own locked-down page.
- Each request to Claude Code is offered only the tools it needs, and a build gets file tools only, with none of your MCP servers.
- An install from the code chooses Stable, Beta or Every change in Settings → About, which also shows the commit Fenmyr was built from.
- A beta build makes a Beta testing board for you: try each area, write what worked, what confused you, what broke and what you wish it did, then export it as a zip and send it back.
- On a Mac, shortcuts read as ⌘, and installing from the code builds Fenmyr on your Mac.
- Panels, bars, Myra's chat and the area around a doc's paper are frosted glass, so the board shows through. Clear and Lantern keep them solid, and Settings → Appearance → Accessibility → Solid panels changes that.
- Every slider looks and works the same and follows your theme, in prototypes too.
- Choices among a few options, such as the Settings tabs, slide a pill to the one you pick and work with the arrow keys, in prototypes too.
- Settings → Connections → whisper.cpp shows whether the program that writes out recordings is installed, says how to get it, and has Check again while it isn't found.
- Voice memos and videos aren't written out until you ask: after a recording Myra offers to, and the card keeps Write it out.

## October 2026 · 1.0.0

- Meet Myra, a small cloudberry who helps on your boards.
- Press W or the Wireframe button for a screen. Select it and choose Pieces to add parts. The Wireframe panel's tools now sit in the bar.
- Type **/** in Myra's chat to see what she can do without thinking, such as `/find`, `/tag`, `/tidy` and `/fit`.
- **Ctrl+F** finds things on the board, with a bar to change the words and step through matches.
- Paste a picture into a note, and it lands on the board as its own connected card.
- Cards that go to Unsorted together come back together, with their connectors.
- Set a timer with `/timer 25 write the intro` or plain words. Myra warns you at two minutes and celebrates when it ends.
- Ask Myra to move with `/animate` or plain words. She also perches by the chat box while you talk.
- Tell Myra your birthday, and she celebrates on the day.
- Nordic card colours, warm amber shadows, squircle corners and crisp card edges.
- New fonts: Figtree, with Shantell Sans for handwritten touches.
- Your cursor and its name tag wear Myra's colour.
- Fenmyr follows your Caelestia colours and light or dark mode, and updates itself when you quit.
- New icons everywhere, with a plain or Duotone bottom bar (Settings → General → Icon style).
- Myra can search the web and read public pages once you switch it on (Settings → Helpers).
- Two new starter boards, OKRs and opportunities, and Product kickoff.
- A new first board shows ideas ripening into a plan. You can skip it at setup or add it later from Settings.
- Connect an Obsidian vault read-only, choose what each project or board may read, and add notes as cards with Alt+N. Off-limits folders and #private notes are never read.
- Ask Myra about your notes once you switch on "read with AI" for a vault. She tells you which notes she read.
- Tags on notes: type #word or use the bar. Tags stay apart from your words, and Myra uses them.
- Saved chats: New chat keeps the conversation, and History brings back any of the last 10.
- Connectors take a colour and a weight, and the next one you draw starts the same way.
- Kanban: columns you can name, with counts and limits, from the template picker.
- Save a selection or board as your own template, and choose whether it adds to a board or opens a new one.
- Set a default font for board text and docs (Settings → Board → Default font).
- Ctrl+, opens Settings. Window buttons stay off unless you want them.
- A bigger wireframe panel with groups that fold, a search box and many new elements.
- Myra has a dry wit. How much shows depends on Settings → Myra → How chatty she is.
- With emojis off, Myra never uses them.
- Give a note a due date in the bar or by asking Myra. A chip shows on the note, and Myra reminds you, even for notes on other boards.
- `/due` shows what is overdue and coming up, and Myra mentions what's due when you first open Fenmyr each day.
- Drag a board between two rows to order it. The order is kept for each folder.
- Pickers from the toolbar close when you click elsewhere, and Esc closes toolbar menus.
- Search and text fields have an × to clear them, and the Wireframe panel's search stays in view while you scroll.
- While a note is selected, each tag has an × to remove it and + tag adds one. Undo brings a removed tag back.
- Ask Myra for your unfinished tasks from a connected Obsidian vault (“take my open tasks about Christmas and put them on a kanban”): she now collects the `- [ ]` and `- [/]` tasks from the folders you allowed, keeps their sub-tasks as a checklist, reads `📅 2026-12-20` and `due::` dates into the card's due date, and tells you how many she used. Checklists can have due dates too.
- A new starter board, Workshop planning: Define, Design, Prepare, Run and Follow up laid out side by side, with checklists, the backward timeline, the run of show, the risks and an action log as kanbans, optional modules and a version log. Set due dates on milestones and I’ll remind you.
- Settings → Vaults now explains the three steps (connect, give access, allow AI reading), shows what reads each vault, and has a Give access… button that lists your projects and boards, so you no longer need the right-click menu to find it.
- Deleting a project, folder or board now asks in a wider box with the name on a red Delete button, and says on its own line that it can’t be undone.
- Deleting the board you are on now works every time, even right after an edit: the next board in the list opens (or the one above it, if it was the last), and the deleted board stays gone. If it was your last board, a fresh one takes its place.
- Notes keep their formatting. Format words with Ctrl+B, Ctrl+I, Ctrl+U or Ctrl+Shift+X, or type `**word**`, and start a list by typing - or 1. and a space (Tab nests it, three levels deep). Notes can hold links too: press Ctrl+K while you type, and click a link to open it in your browser. Lists and emphasis pasted from web pages, Obsidian, Markdown files and PDFs stay too, through undo, copies and reopening. Notes you wrote before look as they always did.
- Formatted notes work with the keyboard and screen readers. While you type in a note, F10 moves to the bar's formatting buttons and Esc goes back. Each button says its name and whether it is on, and Enter opens a link in a note. Links in notes are easier to read on every note colour.
- In quick capture (Ctrl+K), Shift+Enter puts your idea on the board so you can write it out first. When you finish, it goes to Unsorted, with a button to keep it on the board instead.
- Write longer messages to Myra: Enter starts a new line and Ctrl+Enter sends. Her box grows to six lines, then scrolls and shows how many lines there are. Type / for her commands in groups: Enter runs the highlighted one, or fills it in when it needs more words from you. Tab fills it in, and Esc closes just the list.
- Right-click a picture to download it, copy it into another app, or replace it with a file or a copied picture. It keeps its place on the board.
