# Design direction

The owner's feedback, distilled, to guide changes when a request leaves something open. Newest
lessons go at the end of their section. Update this file whenever new feedback adds or corrects one.

## Principles

- Clean, subtle, professional. Nothing is added that the writer has to learn or dismiss.
- Raw square design: no rounded corners, no soft blurred shadows. Hard 1px rules and hard offset
  shadows only. "Polish" means timing, easing and hover feedback, never rounding.
- One motion language everywhere (ui/motion.js): a surface arrives with one decelerating move from
  where it belongs and leaves the same way. Nothing overshoots, bounces or wobbles. A new menu or
  dropdown copies an existing one's motion exactly rather than inventing its own.
- Minimal complexity: prefer reusing an existing control, idiom or confirmation (ui/arm.js) over a
  new one.
- Readable colours. Highlights are pale pastels leaning to white, never grey, dark or washed out,
  each still clearly its colour. In the dark theme they are deep but clearly coloured, so light text
  stays readable. Small marks (timeline, squares) are a step fuller than highlights.
- No colour may look metallic: no olive, brass or mauve casts. Yellow is a clean warm yellow (honey in
  the dark), pink a warm rose rather than lavender.
- Highlights in each theme share one lightness and one colourfulness (they are chosen in OKLCH), so
  no colour looks heavier, greyer or more washed out than its neighbours. A selection over a
  highlight deepens that highlight's own colour; it never lays a grey or white wash over it (that
  wash is what made yellow look brass and pink mauve).
- A highlight is never tight on its letters: like a word processor's, it reaches a little above the
  capitals and below the descenders (HIGHLIGHT_REACH in core/model.js), the same on paper and in the PDF.
- Icons over words wherever the toolbar already has an icon: a menu offering the same action shows
  the toolbar's own icon (the right-click menu's style, alignment and highlight rows).
- A button in a group is set exactly like its neighbours (same type, size, width); no stray dividers.
- Icon buttons are cells of one width with the icon exactly in the middle (the toolbar's --cell, the
  selection menu's icon slot), so swatches, B I U S and the small icons keep one rhythm.
- Nothing the system draws shows its own style: checkboxes, dropdowns and number fields are square and
  hairline like the rest, and a small mark (a dropdown's arrow) is drawn, never a glyph too small to read.
- Capitals name things (a field, a button, a section); what a choice says is in plain letters beside it.
- A line or a wash never crosses a number or a word: the goal line passes behind the week's figures, and
  the Find match you are on is a hairline box, not a heavier grey over a highlight.
- A window is titled with the name of the command that opens it (KEYBOARD SHORTCUTS, OPEN RECENT).

## Interaction

- One row is lit at a time, and it is the one Enter runs: in a menu or the palette, whichever of the
  keys and the pointer moved last chooses it; a pointer merely resting there chooses nothing.
- Every menu takes the arrows, Home, End and Enter (ui/menukeys.js). Typing closes it and goes on in the script.

- Menus: hover only lights the icon/label; a dropdown opens on a click (like the top menu bar).
- Anything clickable inside a card or row shows the same hand pointer as the card. The pointer must
  never change to an arrow over something that still takes a click.
- Going somewhere (a scene, a note, a timeline mark, a Revise card) places the caret at the start of
  the passage, never selecting it. A note also opens the notes panel.
- Confirmation for destructive actions is a second press on the same button (CONFIRM / an X), never a
  modal, never a timeout.
- A field edit counts when the writer clicks away after changing something; with nothing changed a
  click away changes nothing.
- Fields always allow normal text selection; a time field selects the part clicked and the wheel steps it.
- Overlays (Find) sit over the script at the top right rather than pushing it down, so nothing jumps.
- Nothing in a bar shifts as you type: a readout that changes (Find's count) keeps one width.
- Going to a place in the script (a Find match, a timeline mark) glides it to the same spot, 10% of
  the window above the middle, never a bare scroll that leaves it at an edge.
- Every end of a symmetric control behaves the same (the timeline's left and right ends).
- Lists in windows (Revise guidelines) are plain rows: a small tag column, the main text, one quiet
  line of detail under it, a small × to remove. No tables of oversized buttons; no explanatory
  paragraphs where a short lead line will do. Settings need no legends explaining how they work.
- A window with a long list (Revise guidelines) is big enough to read, and only the list scrolls,
  in a box of its own under what stays fixed (a summary line, tabs, filters). Nothing sticky: a
  row must never slide over or under a header. Tabs carry their counts.
- Something the writer may want and has not asked for (a dictionary to download) is offered in one
  line above the status bar with its answers beside it, never in a window, and one of the answers
  ends the offers for good. What is still missing afterwards is a small "!" on the button it
  belongs to, with a tooltip that says what is missing and how to get it.
- Two ways to do the same job (Review, Strict Review) sit side by side, set alike; the usual one
  is the filled one. They say just REVIEW and STRICT REVIEW, never "Review Script" or "Review Again"
  (owner, 11 Dec 2026).
- Show context in plain words (a scene's name, "page 3"), never cryptic codes like "P.3".
- A View menu item that turns something on or off says what it will do now (Show ... / Hide ...,
  Enter / Leave, Turn On / Turn Off), never a tick beside a fixed name.
- Showing or hiding the title page moves like a side panel: it slides in from above the script and
  the script glides with it. A writer further down the script stays exactly where they are.
- Focus mode hides everything, but never what the writer is changing: Tab alone brings the toolbar's
  element buttons to the top left corner, for a few seconds so they can be clicked. The pointer never
  brings them on their own: anywhere along the top it brings the whole toolbar.
  In that corner they have one plain outline: no shadow, no box inside a box. They are the toolbar's
  own buttons and work exactly as they do there (click, Ctrl+click, the Tab cycle's ends, its outline
  when some elements are left out), with the toolbar shown or hidden.
- The dinosaur stays out of focus mode unless the writer asks for it (View menu). Then it is the only
  thing at the bottom, standing on the window's edge: no status bar, not even kept out of sight.

- A suggestion is where its underline is: resting the pointer on one shows the same card as the
  panel, in the spelling menu's look (its kind and one-line explanation, the change, DISCARD, IGNORE,
  +GUIDELINE), under the passage (owner, 0.60.3).
- What a review covers is the writer's choice, in one plain window (Revise > SCOPE): the element types
  for every screenplay, the scenes for this one. A scene left out is not sent at all (owner, 0.60.3).
  A small PAGES row there reviews a range of pages instead of the whole screenplay ("Pages [ ] to [ ]
  of N", ALL for every page); kept with the screenplay, and the other pages are not sent, not even as
  context (owner, 0.60.7).
- Choosing pages to print is visual: a row of page cells over the preview (a click picks one, a drag a
  run, ALL every page), always saying the same as the Pages field; the preview zooms like the script,
  − and + or Ctrl+wheel (owner, 0.60.3).
- A window keeps the keyboard whatever is clicked in it, so Escape always closes it.
- Updating is as quiet as the dictionary offer: a new version found on its own is one line above the
  status bar (UPDATE, WHAT'S NEW, LATER), and that same line, changed in place, follows the download
  and then offers the restart. Nothing opens over the script unasked. Asked for (Help > Check for
  Updates), it is a window, which carries on from stage to stage in place (owner, 0.60.9).
- Changing the form, the preset or the page never blanks the page, hides the toolbar or sends the
  window to the top: the caret and the window stay where the writer was (test/app/flicker.app.js).

- One cloud beside the project title, also shown in Open Recent: filled only when synced. Balance the title between equal status slots. Both the Recent flyout and window align clouds in a fixed column before the names. The title cloud offers sign-in when disconnected.
- Print zoom keeps the preview centered; the page strip signals scene starts without hiding the selection. Side panels clip their contents throughout motion.

## Page format

The owner's reference is Final Draft's page. These numbers are checked by test/unit/finaldraft.test.js
and live in core/format.js; change them only on the owner's word.

- A4 is the default page. The standard below is written for Letter, so on A4 every right edge is kept
  as a distance from the paper's right edge, never as the Letter figure (which is how action came to
  run too far right). Left indents are measured from the left edge and never change.
- Courier 12pt, 6 lines an inch, characters 7pt apart.
- Page: 1.5in left, 1in right, 1in top, 54 lines of body (9in, a page stays about a minute).
- Page number: 0.5in from the top, ending 1.25in from the right edge, with a full stop after it.
- Scene heading, action, shot: from 1.5in to the right margin (57 characters on A4, 60 on Letter).
- Character: from 3.5in, to 1.25in from the right edge.
- Parenthetical: 3.0in to 5.5in (25 characters). Dialogue: 2.5in to 6.0in (35 characters).
- Transition: 16 characters wide, ending 1.4in from the right edge.
- One blank line before scene headings, action, character, transitions and shots; none before
  parentheticals and dialogue. Two before a scene heading is the writer's choice in Preferences.

## Prose (owner, 6 Dec 2026)

- STET writes prose as well as screenplays: File > New… asks Script or Prose (and for prose, a preset).
- One Script / Prose toggle on the toolbar, left of the elements, styled like the format buttons: it names
  the document's form and a click turns it into the other. Not two buttons.
- A blank document switches at once. One with text asks first, converts it, and keeps a copy in the old
  form unless the writer unticks it.
- Prose elements: Chapter, Prose, Dialogue, Quote, Section, Epigraph, Scene Break. Chapters are scenes
  renamed: everything a scene does, a chapter does.
- Presets follow publishing standards (a trade paperback's interior, standard manuscript format, MLA, a
  plain A4 page with nothing else). Format offers only changes that stay within the preset's standard.
- The Format menu groups its commands in submenus (Text Style, Alignment, Highlight, Notes, and the prose
  settings) rather than listing everything at once.
- Book export is its own command, File > Export Book for Print…, with editions a printer takes.
- File > Import Word Document… sits under Import Final Draft. A .docx comes in as prose in the preset
  open now (or as a screenplay, if the writer chooses), its structure read the way a reader would
  (chapters, title, scene breaks, dialogue, quotes, epigraphs), and nothing written is lost: Word's
  comments and footnotes become notes. Only formatting gives way to the preset (owner, 0.60.9).

- Prose has no timecodes or key points. Its timeline is slimmer (36 px against the screenplay's 48) and
  counts reading time: every word at the reader's speed, 238 words a minute by default (the average
  adult's, Brysbaert 2019). Each chapter shows its reading time in the Chapters panel; the panel's
  "N WPM" opens the speeds, and Tools > Reading Speed… takes any speed from 80 to 1000 (owner, 7 Dec 2026).
- Revise works on prose as it does on screenplays, fitted to it: its own elements in SCOPE (Prose and
  Dialogue by default; chapter and section titles, quotes and epigraphs on request), CHAPTERS instead of
  scenes, Claude told it is reading prose (narration, not action lines), and guidelines of its own:
  what was set aside in screenplays never holds back prose, nor the other way (owner, 11 Dec 2026).
- Tools > Reading Speed… is one row, − [speed] + words a minute: the buttons step by ten, the field takes
  any speed. No legend, nothing to scroll sideways (owner, 7 Dec 2026).

## Project Manager (owner, 7 Dec 2026)

- File > Project Manager… (Ctrl+Alt+O): one centred window with every project on this computer and in
  the writer's Google Drive, wherever it sits, each saying whether it is synced. SYNC ALL sends every one
  not in Drive yet.
- Each project can be opened, renamed in place, moved to another folder on disk, duplicated, shown in
  Explorer / Finder, its backups opened, taken off the list (the file stays) or moved to the Bin. A
  missing one offers Locate and Take Off the List. A change made there reaches everything else: the file
  and its backups, Open Recent, the window when it is the open one, and Google Drive.
- Folders are STET's own, for organising: a sidebar with All Projects and the writer's folders (nested,
  counted); no "Not in a Folder" (owner, 7 Dec 2026: unnecessary). A project leaves its folder by Move
  to > Out of Its Folder, or dragged onto All Projects. New Folder names it in place; double-click or F2 renames; drag a project or
  a folder onto one to file it; deleting a folder keeps its projects one level up. Google Drive gets the
  same folders inside STET.
- Raw and square as everywhere else; destructive actions take a second press (no confirmation dialogs),
  errors are a line in the window, never a modal.
- A project's right-click menu (and its ⋯ button, the same menu) has Move to: the writer's folders,
  New Folder… (made with the project in it) and Location… (the file moved on the disk; its backups go
  with it when they are in the default place beside it, and everything that names it follows)
  (owner, 7 Dec 2026).
- Project Manager in a narrow window: the location column goes first, then the kind; the row's buttons
  never leave reach. Delete arms the bin on the chosen row, as everywhere a second press (7 Dec 2026).
- A menu opened from a window is always in front of it, and Escape closes the menu only, never the
  window under it (owner, 7 Dec 2026).
- No Synced / Not Synced filters: the cloud on each row says it. The list is a file manager's: a heading
  over each column (NAME, TYPE, LOCATION, CREATED, LAST MODIFIED) sorts by it on a press, the other way
  on a second press (a small arrow says which); each column is dragged wider or narrower at its edge
  (double-click: its own width again). Sort and widths are kept. No RECENT / A–Z / CUSTOM buttons and no
  custom order (owner, 11 Dec 2026).
- Every row has a faint pin before its cloud; a press pins it to the top (it stays full), another unpins
  it, and the rows glide to their new places rather than jump (owner, 11 Dec 2026).
- Pin to Top, in All Projects and in each folder separately (each view its own pins): pinned projects stay
  first whatever the order, marked with a pin that unpins on a click (owner, 7 Dec 2026).
- A project only in Google Drive has the same menu as the others, done in Drive: Open (downloaded, then
  opened), Download, Rename, Move to a folder, Duplicate, Show in Google Drive, Pin, Take Off the List, and
  Move to Google Drive's Bin (a second press). Downloaded, it keeps its folder and its pins (owner, 7 Dec 2026).
- A row's own buttons are only Show in Folder (Download, for one only in Drive) and ⋯: Rename, Move to and
  Duplicate live in the right-click menu, F2 still renames (owner, 7 Dec 2026: no icons for them on hover).
- Proportions: every control in the bar 26 px high, Sync All a step smaller at its end; projects and
  folders in 12 px rows, so the list reads before the chrome does (owner, 7 Dec 2026).

## The dinosaur

- It should feel alive and continuous: never frozen for long while awake, never several things at
  once. Small stirs fill held poses; a breather follows each reaction; small things drift by between
  the bigger events. Keep its character: unhurried, a little silly, never nagging.
- One thing grows out of the last: between two activities it does something small that belongs to
  both (a bridge, dino-acts.js), and after a reaction it finds its place again. New routines keep to
  this: never a cut from one thing to another, and a bridge never changes what it chooses to do.
- It grows slowly: never more than once every two days of a streak (owner, 0.60.2: it got too big too
  quickly), and never sooner than before.

## Words

- Public changelog: short, simple phrases anyone understands. Each version has exactly two
  sections, FEATURES and BUGS, PERFORMANCE. No internals.
- The public changelog reads as written for writers, professional and light: one short line per
  change, what it does for them, never how it was built or checked, never a note to the owner (the
  0.60.2 Alt+Tab paragraph is the example not to follow). Technical detail goes in
  docs/CHANGELOG_INTERNAL.md (owner, 0.60.3).
- Revise explanations are one short sentence; for grammar, the rule in a few words (owner, 0.60.3).
- In-app text says what a thing does, in one short sentence at most.

## Code

- A colour is named once: :root holds its values, one line in style.css's colours section maps it
  to --hl / --mark / --paper, and every rule reads those. HIGHLIGHT_PAPER (core/model.js) is the
  same paper colours for print. Icons live in ui/icons.js; a new toolbar or menu icon goes there.

- The app icon is the large standing dinosaur in a black tile with a thin light frame, the same at every
  size and everywhere, never a small one (owner, 28 Dec 2026). `node scripts/make-icon.js` draws them all.

## Process

- Light and dark fade into each other, never cut: one second when the writer switches, a slow three
  seconds when the schedule turns it by itself (owner, 11 Dec 2026).
- Startup must feel calm: the window shows once ready and its contents fade up, with no jump. Keep
  that animation exactly when making STET start faster (owner, 0.60.2): the window comes up in the bar
  colour as soon as everything is in place, and the same 280 ms fade plays once the first frame is
  drawn. With motion reduced, it still waits for a painted frame (no fade to cover it). The fade starts
  only once the page has the window's final size: nothing moves or resizes once it can be seen (owner,
  30 Dec 2026). A maximized window on Windows is maximized unseen and then fades in, because Windows' own
  opening animation of it ends in a jump.
- Reopening carries on where the writer left off: the last project edited, at the same line, with the
  window as it was. It is on by default, and one checkbox in Preferences turns it off (owner, 28 Dec 2026).
- Undo is the writer's: Ctrl+Z on a step that accepted Revise suggestions puts the text back and the
  suggestions with it, open again; Ctrl+Y accepts them again (owner, 0.60.2).
- Revise checks facts as well as language: a factual claim found wrong or out of date by a small
  checker searching the web is a suggestion like any other (FACTUAL ERROR, a double underline), with
  its source. One that checks out, or can't be settled, adds nothing.
- A new document starts in the folder the last new one was saved in (owner, 0.60.17). Documents/STET
  stays the first default, and choosing another default in Preferences starts from there again.
- All testing runs in WinTest's hidden Sandbox, never on the owner's desktop (owner, 0.60.2).
- Before every release: unit tests, the full app suite (timed, see stet test timings), the Mac traps.
- Privacy: nothing personal in the repository (handle only, no real name, no local paths); the
  script leaves the computer only through Revise, which the writer runs. The one addition, asked
  for by the owner: the guidelines (passages the writer set aside, their notes) go to Claude or
  Codex when one is added or removed, for the one sentence of direction.
- Safety (owner, 0.60.7): a screenplay file, however it was made, can never make STET write outside
  its own folders or put markup in the window; only STET's own window may ask the app for anything;
  updates come only from STET's GitHub releases with GitHub's checksum; Revise's fact checks search the
  web but never open an address the script could have chosen; sign-in tokens never travel in a URL.
- The review must never go quiet because of the guidelines: what they hold back stays in sight
  (HELD BACK), a clear error is always shown, and a strict review ignores them all.
- Google Drive sync, asked for by the owner (0.60.3), is the other way a screenplay leaves the
  computer, and only once the writer connects it: local saving stays as it was, each screenplay can be
  left out, and a version changed elsewhere is never overwritten unasked. Requests stay few (one upload
  per burst of saves, one check a minute) so Google never has to slow STET down (docs/DRIVE.md).
- On a Mac, everything works the Mac way: Control-click is a right-click, Cmd+Z is one step through
  the menu or the keyboard, the Finder and the Trash are called by their names.
- A day is the computer's own day: counted from the operating system's clock, never from a time
  zone worked out some other way.
