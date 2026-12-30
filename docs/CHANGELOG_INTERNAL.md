# Internal changelog

The technical record of every version: what changed under the hood, why, and how it was checked. The
public CHANGELOG.md is the short version for writers (its section is a release's notes); anything about
code, tests, measurements or the build belongs here instead. Newest first.

## 0.60.22 · 30 Dec 2026

The jump at the start and the Spanish dictionary (owner: "alante" and "atrás" missing), and a sweep.
- `core/spell.js`: an affix rule's continuation flags (`SFX I a illa/S a`) were cut off and dropped, so no word with two suffixes was known: "pasta" gave "pastilla" but never "pastillas". `parseAff` keeps them (`then`), `suffixed` takes a second suffix off where the first allows it (`byInner`, `followed`). A word marked FORBIDDENWORD is refused before any rule can give it.
- "atrás" was in the dictionary all along. "atras" was flagged and its six fixes (taras, otras, adras…) left "atrás" out, and Auto wrote "taras": `ranked` puts a missing or wrong accent first (rank -1). An accent the writer did type is not taken off as surely.
- "alante" is in no published Spanish dictionary. `core/extrawords.js` (new) holds the words STET adds by language, for the worker (by the dictionary's file name) and a Mac's own checker.
- Accents kept apart from their letters (NFD): `WORD`, `WORD_CHAR`, whole-word search and the first-appearance capitals take `\p{M}`; the checker and the word lists compare in NFC; pasted text is put in NFC.
- `startsSentence` knows ¡ ¿ « » ‹ › ‘ „: a word after one was taken for a name, and then skipped in the whole script.
- `main/spell-worker.js` answers one message at a time and `SpellService.load` keeps what was asked for last (`wanted`): of two dictionaries chosen one after the other, the slower to read stayed loaded.
- The jump at the start: a maximized window was maximized as it was shown. Windows plays its opening animation of a maximized window without a title bar of its own (`titleBarStyle: 'hidden'`) with the picture stretched, and on its last frame everything drops into place: a line drawn at 100 px stood at 87 until then (measured on the screen with a bare Electron window; none with a native title bar, or not maximized). The page never moves in it, so no test of the page could see it. Now `createWindow` maximizes it at once while transparent (`setOpacity(0)`, clicks going through), so the animation is over before anything shows and the page is laid out at its real size from the start; `appear` fades it in over 120 ms. Tried and no better: `--wm-window-animations-disabled`, the work area as bounds first.
- Also at the start: the first frame to reach the screen could be an older one, the blank page at the size of a window not maximized (seen in one of two films of 0.60.21). The contents are hidden from the beginning (`.starting body > *`), nothing glides while `.opening`, and the fade waits for the window's size (`sized`: a Mac). Starting that stops halfway still shows them (6 s).
- Final Draft and Word files come in with their accents on their letters, and a PDF prints one kept apart (it was a "?").
- Checked against Hunspell itself (hunspell-asm, run apart from the project) on the published Spanish, British and American dictionaries, about 150,000 words made with their own rules: none it accepts is refused (263 of the 60,000 Spanish ones were before).
- Tests: `test/app/startup.app.js` and `test/unit/accents.test.js` (new), six in `spell.test.js`. The app tests give every window one size, so a maximized start was never tested: `App.launch({ real, watch })`.

## 0.60.21 · 28 Dec 2026

Reopening where the writer left off (owner: it did not; a setting for it, on by default), and a sweep.
- `renderer/app.js`, starting: `session.newUntitled()` runs before the saved panels and timeline open. With `panels.scenes` or `panels.notes` saved as open, `Timeline.anchors` read `session.doc.timecodes` of no document and threw: the rest of the start (`reopenLast`, `started`) never ran, and main.js showed the window by its own timer.
- `settings.resume` (default true; Preferences, Reopening): off, no `reopenLast` at launch and `places` is ignored when a project opens, except the same document read again (Google Drive).
- `placeNow`: a glide under way is saved as its goal; with the title page at the top `dy` counts rows from the very top (it was saved as 0); nothing is saved during the performance probe. `prepareQuit` saves the zoom at once (`keepZoom`; its timer was lost on quitting). A Drive reload keeps the place first.
- Preferences: `session.touch()` only when the document's own settings changed, else `session.changed()`, so autosave turned on saves what was waiting.
- `main/store.js`: `written` is set as a write starts, not once it ends (a value changed and changed back meanwhile was skipped, and the file kept the first change). `sound()`: a value of another kind than its default is left at the default (a null `panels` or a text `zoom` stopped the start).
- Checked with every menu command but the ones that open system windows, export or use Google Drive, on script, prose and blank documents, saved and not, with a caret and a selection (570 runs each), and 22 kinds of saved settings at the start.
- Tests: `smoke-reopen.app.js` (new), one in `files.app.js`, `memory.test.js`, `recent.test.js`.

## 0.60.20 · 28 Dec 2026

The icon (owner: it had become small; the large one, everywhere), and a fifth pass over the code.
- `scripts/make-icon.js` replaces `icon.svg.js` and `make-icon.cjs`: plain Node, one design. The old one drew a second, slimmer dinosaur at some sizes and a different margin at each, so the icon Windows picked could hold a tiny one. Now the dinosaur is `FILL` of the tile at all 16 sizes of icon.ico (every size from 100% to 400% scaling, so Windows scales none), in icon.icns and icon.png. The 11 px mark in the top bar (mark.svg) looks as before. `test/unit/make-icon.test.js` holds every size to it, and the files to the script. The loose icon-*.png and icon.svg are gone.
- Electron 44.5.1 to 44.13.3. A patch never touches STET.exe, so its icon stayed the one of the version first installed; a new Electron makes every copy take the full download, which replaces the program and its icon.
- `main/drive.js`: `storageQuotaExceeded` matched the "slow down" refusals and was tried again for ever as offline. It is an error now; the next save tries again.
- `main/files.js`: `Recovery` writes and removals run in turn, and `Session.writeRecovery` owns its copy from the start: a save that ended before the copy did left it behind, to be offered at the next start. `readNow` tries a locked file again; settings.json, projects.json, drive.json and stats.json were set aside as damaged on any read error.
- `main/projects.js`: `backupDirIn`; `rename` and `move` rejected when the file was gone, so the window got no answer.
- Unused parameters and assignments removed (ESLint's checks, run apart from the project).
- `scripts/wintest.js` copies `build/` too.
- `release.yml`: publishing is tried three times (GitHub cut off this version's first upload).
- Checked with random edits on the editor core (about 4 million: undo, redo, word counts, layout, saving and loading) and damaged .stet, .fdx, .docx and statistics input (330,000): no fault found.

## 0.60.19 · 24 Dec 2026

A look at every window, menu and panel in both themes (owner: polish the interface, no extra testing).
- `ui/menukeys.js` (new): the arrows, Home, End and Enter in every menu; `ui/commands.js` adds the flyouts (Right, Left) and the menu bar, `ui/selmenu.js` and `spelling.js` use it too. Keys typed with a menu open used to go into the script behind it with the menu still up.
- `ui/commands.js`: the palette lit the pointer's row and the chosen one alike; the pointer now chooses by moving (`movementX/Y`: Chromium sends moves of no distance after a layout). The arrows move a class instead of building the list again. A flyout the pointer leaves fades.
- `style.css`: checkboxes, selects and number fields drawn by STET, `color-scheme` per theme, `.dn` a clipped 7 by 4 box, `.wk-goal` under the columns, `.findr.cur` a box with a light wash, the Revise passage under the pointer deepens a highlight with `--sel-filter`. The menu and list rows and the filled buttons answer a press.
- `ui/dialogs.js`: "1 script page", window titles as their commands, a narrower Theme Schedule.

## 0.60.18 · 24 Dec 2026

A fourth pass over the code (src, web, scripts, workflows), on what happens when things overlap or fail.
- `renderer/session.js`: every call goes through `ask`, which answers a rejected IPC call like any refusal (`saving` stayed set and the state stayed at 'saving' before). `writeFile` checks `held` and `saving` again after each wait, so several waiting saves run one at a time. `writeFile`, `saveTo`, `writeRecovery` and `maybeBackup` note the document they began with and leave the state alone if another was opened meanwhile.
- Input methods: every field that acts on Enter, Escape or the arrows ignores keys while `isComposing` (ui/dialog.js, editname.js, find.js, commands.js, projects.js, guidelines.js, timeline.js).
- `ui/commands.js`: `chooses`, only the left button's release picks a row (on a Mac the menu opens on the press of the right button).
- `ui/dialog.js`: with reduced motion `leave` ends before it returns; its cancel function was kept as if the dialog were still leaving.
- `ui/find.js`: the bar is never wider than the script; under 660 px (`ONE_LINE`) the two fields take a line of their own.
- `ui/update.js`: rejected check, download and install calls are shown as errors.
- `core/pdf.js`: underline and strikethrough count characters as they are drawn.
- Browser: `Saver.savedAs` saves again when writing went on meanwhile, and the draft is dropped only when nothing is unsaved; a save that ends after the place changed leaves the new one's state alone; a draft keeps its file's last-read time, so `changedElsewhere` works after it is brought back; the status bar called a method the View does not have (always PAGE 1); the scene list is built again only when a heading changed; the save status uses the interface font.
- Checked with TypeScript's checker in plain JavaScript mode, as in 0.60.16: it found the PAGE 1 fault.
- Tests: test/unit/session.test.js, three in web/test/saving.test.js, two in test/app/look.app.js. Flakes that came with a busy guest, on 0.60.17 as well (4 of 5 full runs): the timecode test measured the bar while it was still slid from stepping; the Open Recent test measured the window while it grew in; the print test and the pointer lock wait longer.

## 0.60.17 · 23 Dec 2026

Last folder for new documents (owner), the test and release pipeline, and a third pass over the code.
- `settings.lastNewDir`, `path:new-dir`, `path:target` (docs/ARCHITECTURE.md, "Where new documents go"). `saveUntitled` reuses `chooseTarget`. A typed folder that is not a whole path was resolved against the folder STET ran from; so was a custom backup folder.
- Data loss: `SaveQueue` (main/files.js) skipped a save whose revision was not above the last one written to that path, for as long as the app ran, and `Session.load` started the revisions of notes, title page and settings again at 0. A file reopened after such changes could have its next saves skipped and reported as done. `known()` now resets the revision, a file missing from the disk is always written, and `metaRev` never goes back.
- `main/drive.js`: `upload` is queued and holds `{ file }`, which `renamed` updates (`going`); an upload under way used to link the old path again when it ended.
- `main/main.js`: `openInWindow` keeps a file until the window asks (`app:pending-open`), which it now always does; `inReach` (main/bounds.js) checks the saved window place against the connected screens; `print:html` takes the sheet's size (`printerPage`).
- `core/spell.js`: `SPELLED` listed only screenplay elements, so prose was never checked.
- `core/docx.js`: empty list items are left out (a lone bullet read as a scene break). `Projects.moved`: one entry in Open Recent. Revision `start` is guarded while its questions are up. `testKey` asks Codex when Codex is the connection.
- Browser: a dropped file keeps its handle when STET asks about unsaved changes first; a reconnection that fails says so.
- Pipeline: the Mac job of 0.60.14, 0.60.15 and 0.60.16 was dropped by GitHub after 15 minutes without a Mac, up to seven times, and waited for someone to rerun it. `mac-retry.yml` and `scripts/mac-retry.js` (`decide`, unit-tested) do it. The DMG upload is tried three times. Electron's cache is keyed by its version, not by the lock file, which every release changes. Actions updated from their Node 20 versions. File links runs its Mac half only by hand (every release's Mac job links files for real). `npm run quick` and `e2e` include the browser tests.
- `npm test` stays in one process: a file per process takes 9 s instead of 22, but brings back the runner children that never exit on Windows.
- Tests: new ones for each fault above that can be reached without a real printer, second screen or account.

## 0.60.16 · 23 Dec 2026

A second line-by-line pass over the app, the browser version and the scripts, then a tour of every screen in the Sandbox (dark and light, script and prose, down to 720 x 480).
- Buttons: `pressed()` (ui/dialog.js) is the one way a button beside the script is pressed: left button on mousedown, or a click with no mouse behind it. The toolbar, the menu bar, the notes filter and the element buttons use it; the Revise panel and the notes list check the same two things. Before, a right-click ran them (ACCEPT included) and a key did nothing.
- Find bar: Enter on one of its own buttons presses that button.
- Import: `core/docx.js` counts marks in UTF-16 units, not characters (an emoji, "ß" in capitals), reads `w:strike` switched off by the run itself, and skips a comment mark without its comment. `core/fdx.js` and `core/convert.js` share `inCapitals` (core/model.js), which keeps the text as typed (`cased`). Screenplay to prose keeps every parenthetical, one with no dialogue after it as a paragraph.
- Editor: Enter mid-line goes through `_splitAt`; the mark commands share `_parts` and `_remark`, and leave no undo step when nothing changed.
- `core/timeline.js`: a last timecode at 0:00 leaves the pace at a minute a page (it was 0 seconds a page).
- `main/drive.js`: `list()` follows `nextPageToken`; `close(ms)` writes drive.json before the app goes. `main/update.js`: an older version downloaded doesn't hide a newer patch already unpacked.
- `core/when.js`: `dateText` and `timeText` replace seven `toLocaleDateString` calls that wrote months in the computer's language ("23 dic") in an English window. The time of day still follows the computer.
- Shared instead of repeated: `core/filename.js`, `send`, `homeDir`, `standIn`, `pick` (main.js), `apply` (main/projects.js), `labelOf` (ui/commands.js), `foldAway` (ui/motion.js), `saveSettings` (app.js), `pageShell` (printprose.js, book.js).
- Interface: `.field` rows with a hint keep the label beside the field, the API key field has the same box as the others, dialog titles never touch their subtitles, and the empty Revise and Restore Backup texts fit and say things once.
- Checked with TypeScript's checker in plain JavaScript mode (undefined names, missing imports, unused variables), which nothing in the tests does: worth repeating after a refactor.
- Tests: new ones for each fault above.

## 0.60.15 · 22 Dec 2026

Drive sync when Google's answer is cut off midway (found while looking into a red Mac job of 0.60.14).
- `main/drive.js`: `read` turns an answer that breaks off into a retryable DriveError; it was a plain TypeError, so the state went to 'error', nothing was tried again and the file in Drive stayed unlinked (the next save made a second one). `tokenRequest` treats a cut token answer the same way.
- `sending` in drive.json (`sent`, `note`): the Drive id and the md5 of each version sent without an answer yet. `create` asks for an id first (`files.generateIds`) for new files and Project Manager folders; a second try gets 409 and takes the one that arrived. If Google refuses the id, Drive picks one as before. `settle` recognises an upload that arrived unanswered, so it isn't offered as a change from elsewhere. A rename carries the note along.
- Tests: the stand-in for Google can cut an answer (`cut`), hands out ids and refuses a used one. New: a first upload, a later version, a restart with a rename, a file binned meanwhile, a folder, and no ids from Google. The Drive tests now assert the sign-in with Google's reason (`connect`).
- smoke.app's Ctrl-stepping test: the jump Windows adds after a pointer lock can come one move late, which cost it a second (81 for 82) and failed the two timeline tests after it; it now moves on the spot twice first. The old flake, the same in 0.60.14's code; the app itself was right.
- Not checked against the real Google (it needs the owner's sign-in).

## 0.60.14 · 22 Dec 2026

A line-by-line review of the whole app: faults fixed, dead code removed, repeated code shared.
- Editor: Enter at the start of a line's text leaves the original block (and its id) with its text, so a note, a pinned timecode or a Revise finding stays with the words it was on.
- Printing and PDF: the notes pages carry on over as many pages as they need, and long title-page fields wrap (`wrapText`, core/text.js); both were cut off.
- Clipboard: `core/clipfragment.js` (`cleanFragment`) checks copied elements and fits them to the open form.
- `main/drive.js`: a move that fails offline is tried again after `wait` (`moves`), and the state goes back to synced. `post`, `patch`, `moveTo`, `stopTimers` replace the repeated requests.
- `main/projects.js` `list()` asks Drive first and reads this computer after, so a rename made meanwhile isn't shown undone. When Drive doesn't answer, the projects only there stay listed.
- `main/spell.js`: stopping the worker rejects what was waiting on it, and a late exit of an old worker leaves the new one alone. `renderer/spelling.js`: a failed check is no longer remembered as "spelled right".
- `renderer/writing.js`: two flushes at once no longer drop the batch waiting behind the one they both sent.
- Focus mode left while the bars are still sliding away brings them back (their `fill: 'forwards'` animations were left holding them out). The Project Manager waits for a name being edited before it repaints.
- `main/version.js`: one version comparison for updates and patches. `ui/editname.js`: one name-in-place field for the title, a scene, a project and a folder. app.js: `toolButton`, `chooseTarget`, `openNew`, `readImport`. view.js: `marksHTML` and `styledLine` for both forms.
- Per key: the title is written and fitted (a layout read) only when it changed, the scene list refreshes once instead of twice and moves its mark without redrawing its rows, and spelling keeps each paragraph's words with a fix. The scene list lays out only the rows in sight (`content-visibility`). Measured in WinTest on a 456-page script with the scene list open and spelling on (medians of interleaved runs): a key 2.45 → 1.35 ms (p95 2.8 → 1.75), a caret move 2.2 → 1.4 ms, opening the scene list 11.5 → 3.1 ms. The performance probe's own figures are unchanged.
- Removed: handlers `doc:known` and `e2e:close-window`, `REVIEWABLE`, `TITLE_FIELDS` (view.js), timeline `lineFrom`/`lineTo`, container's own CRC-32 fallback, `signOut` (web/src/google.js), `--warn`; 33 exports used only in their own file are private.
- Browser: a prose file opens as prose (its page, type and elements); a save asked for during a save is no longer lost.
- `scripts/wintest.js` copies `bench/` into the guest, so `bench/toolbar-latency.js` runs there.
- Tests: clipfragment, printnotes and writing (new), and additions to editor, spell, drive, update, package-tools, prose, web saving, look.app (focus mode left halfway, the scene list of a long script) and files.app (restoring a backup of a screenplay never saved). look.app's Find test now waits for the last theme fade: its colour transition failed it about two runs in three, before this review too.

## 0.60.13 · 11 Dec 2026

Revise for prose, the Project Manager as a file manager, a theme fade, a cleanup pass.
- `core/revision.js`: forms ('script' | 'prose') with their own element order (`elementOrder`), defaults (`reviewableOf`: prose + speech; chapter/section titles, quotes, epigraphs context unless chosen; no scene break), labels (CHAPTER, PROSE, QUOTE…), words (`wordsOf`) and setting keys (`settingKey`: guidelines / guidelineDirection / reviewTypes, `…Prose` for prose). `systemPrompt(mode)` (`SYSTEM_PROMPT` = script's): a prose intro, narration instead of action lines, dialogue in quotation marks, titles and quoted words only for typos. `buildChunks({ mode })`, chunks carry `mode`, `chunkPrompt` says Manuscript/Screenplay. `FACT_SYSTEM` worded for any writing. Stored findings keep any element type. `ELEMENT_ORDER` removed.
- `core/guidelines.js` `directionRequest(flags, mode)`. `main/claude.js` `start({ mode })` builds the system prompt per form. `renderer/revision.js`: `mode`, `words`, `setting()`; scope, consent, cards, stages and tooltips follow the form; buttons REVIEW / STRICT REVIEW (no REVIEW SCRIPT / REVIEW AGAIN). `ui/guidelines.js` tabs per form. Tools: Review with Claude…, Strict Review with Claude….
- `core/projects.js`: `COLUMNS` (name, kind, where, created, modified) replace RECENT/A–Z/CUSTOM; `sort: { by: column, reverse }` (names from A, dates newest first; old 'recent' → modified, 'custom' → modified), `cols` widths (`setWidth`, `widthsOf`, 48–800 px), `kindOf`/`whereOf`. Custom order (`order`, `arrange`) removed. `main/projects.js`: `created` from the file's `meta.created`, else birthtime; Drive `createdTime`; `driveRow()`; IPC `projects:width` replaces `projects:arrange` (preload too).
- `ui/projects.js`: a heading row sharing one grid with the rows (`.pm-grid`, `--c-*` widths), sort buttons with an arrow and `aria-sort`, `.pm-grip` resizing (pointer capture; double-click resets), the list scrolling sideways with the headings following. A faint `.pm-pin` on every row; `glide()` FLIP-animates rows on pin and sort. Narrow windows drop Created, then Location, then Type. Window 1180 px.
- Theme: `core/schedule.js` `THEME_FADE` { manual 1000, auto 3000 }; `app.js` `fadeTheme` sets `data-theme` at once and puts `.theme-fading` on the root for the fade (colour transitions only, `!important`); a view transition was tried first but swallowed clicks for its length and applied the theme a frame late. Poll, focus, wake and system changes fade slowly; clicks fast; first paint never.
- Cleanup: `escapeHtml` (core/text.js) replaces three copies; `exists` exported once from main/files.js; `faceOf` shared from core/sheet.js; `notStarted` (main/cli.js) for Claude Code and Codex; `newTarget()` in app.js for the five "file exists" checks; one ⋯ button per row. Preferences hides screenplay-only fields for prose.
- Tests: revise-scope (prose), projects (columns, widths, old sorts), schedule (fade times), projects.app (headings, pin, resize), look.app (fade lengths), review/dino adjusted. WinTest: 462 unit + 20 smoke + 116 app + 1 window; web 35.

## 0.60.12 · 7 Dec 2026

Project Manager: sort, pins, Drive-only projects worked on in Drive, proportions; context menus honour `disabled`.
- `core/projects.js`: state gains `pins: { view: [key] }` (view 'all' or a folder id; each view its own), `order: [key]` (Custom, ≤ 5000) and `sort: { by: 'recent' | 'name' | 'custom', reverse }`, all validated in `cleanState`. `pin`, `pinsOf`, `setSort`, `arrange(seq)` (the keys of one view take the slots they hold in the whole order, so projects other views show keep theirs; unordered keys join at the end). `viewOf(s, projects, { folder, query, sort })`: pinned first, then the sort, `reverse` flips either part. `hide` drops pins and order, `retarget` carries them, `removeFolder` drops the folder's pins. Removed: the `show` filter and the `none` view; `counts` has no `none`.
- `main/drive.js`: `list()` reads `parents` and maps them back to folder ids (`dirs`) as `dir`. `renameRemote`, `trashRemote` (Drive's bin, `trashed: true`), `moveRemote(id, chain)`, `copyRemote` (files.copy beside it), all through `remote(fn)` on the upload chain, resolving `{ ok, error }`.
- `main/projects.js`: `remote` Map (Drive id → name, folder, modified) kept between lists, cleared when signed out; a `list({ remote: false })` replays it. Drive files whose linked local path is hidden are skipped. `inDrive(action, id, arg)`: rename / trash / place / copy / forget / show (the folder URL, opened by main.js only under the Drive folder prefix). `download(id)` (now behind `drive:download` too) remembers the file and carries `drive:<id>`'s pins, order and folder to its path. `pin`, `sort`, `arrange` (keys must be listed). `moveFolder` / `removeFolder` move the Drive folder (`dirId`) and Drive-only projects inside it. IPC: `projects:pin`, `projects:sort`, `projects:arrange`, `projects:drive`.
- `ui/projects.js`: RECENT / A–Z / CUSTOM + a reverse button (`.pm-flip`), the choice kept in `projects.json`; Custom rows drag above / below (`.drop-above` / `.drop-below`, within the pinned group or the rest), optimistic, then `projects:arrange`. Pin to Top / Unpin per view, `.pm-pin` marker unpins, `.last-pin` rule. Drive-only rows: full menu, F2 rename in place, Delete arms Drive's bin, drag to a folder, Open = download then open. Row buttons cut to Show in Folder + ⋯ (owner: rename, move, duplicate in the menu only); acts column 140 → 70 px. Move to: "Out of Its Folder" replaces "Not in a Folder". Enter on the list opens only when the list itself has focus. All Projects has its own icon.
- `ui/commands.js` `showMenu`: an item's `disabled: true` was ignored (only `enabled()` was read), so "Already Open", the bin for the open project, Sync while signed out and "Move to the Top" could be clicked; now greyed, and mouseup does nothing. Items' `title` shown.
- CSS: bar controls 26 px (search 260 px / 12 px, segments 10 px), Sync All 9 px; sidebar 220 px, 12 px rows; project rows 12 px, 6 px padding; detail strip 34 px; window 1080 × 680.
- Tests: projects.test.js (sort and reverse, pins per view, arrange keeps other views' places, retarget / hide / removeFolder with pins, cleanState; Drive-only rename, place, copy, pin, download keeping folder and pin, trash, a deleted folder's Drive-only project moved up), projects.app.js (no Not in a Folder, menu without it, disabled items, the Drive-only menu, pin on top under A–Z reversed, unpin, Custom drag kept, F2 rename in Drive), smoke renames with F2. Fake Drive: `trashed` PATCH, files.copy. WinTest: e2e 460 unit + 20 smoke + 116 app + 1 window; web 35.

## 0.60.11 · 7 Dec 2026

Project Manager menus fixed, Move to, a simpler reading speed, a UI sweep.
- Layering: `.menu` z-index 50 → 80 (and `.tc-pop`), above `#overlay` (60) and focus mode's bars (70–72). Every menu opened from a window (Project Manager row and folder menus) was drawn under the overlay, so a click on it hit the overlay and closed the window.
- `ui/commands.js`: Escape with a menu open is taken by the menu (`stopPropagation` in the window capture listener), so a window under it stays. `showMenu` opens above its button when there is no room below; `menuAt` passes `top`. Flyouts take `'-'` separators; a disabled flyout item ignores mouseup.
- `ui/projects.js`: `rowItems(p)` serves both the right-click (`menuAt`) and the ⋯ button (`popup`, class `mbtn`, so a second press closes it). "File in Folder" + "Move on This Computer…" became one Move to flyout: Not in a Folder, the folders (indented with em spaces: NBSPs before), New Folder… (made at the top with the project in it), Location… (`projects:move`). `markChosen()` marks the chosen row without repainting the list: a click inside a name being renamed no longer ends the edit, and opening a menu keeps the row. Search Enter opens the chosen project only if shown, else the first shown. Not in a Folder is a drop target for projects (not folders); `dragleave` ignores moves into the row's children. A move says where the project is now, or the backups left behind. `.pm-list` no horizontal scroll; `.pm-bar` wraps.
- `main/projects.js` `carryBackups(from, to)`: the whole folder when `to` doesn't exist, otherwise each backup moved in (one already there by name is kept, never overwritten) and the old folder removed when empty; `move` returns `warning` with how many were left. Custom backup folders stay where they are, as before. `main/drive.js` `renamed()` also moves `current.file`.
- Reading Speed (`app.js readingSpeedDialog`): − [field] + "words a minute" in one row (`.wpm-dlg`, buttons step 10 rounded to tens, the field clamped to 80–1000), no hint, no presets row (the field grid overflowed its 440 px body and scrolled sideways). Presets stay in the Chapters panel's WPM menu.
- Polish pass: `.pm-listwrap` is a size container; under 640 px the row drops `.pm-where`, under 500 px `.pm-kind` too (the ⋯ was clipped off by `overflow-x: hidden`). `.pm-sidewrap` `min-width: 0` (a long folder name widened it). `render()` clears `chosen` when the folder or search hides it, so Open and the detail line never act on an unseen project. Delete on the list arms the bin on the row (`binKey`), a second Delete moves it. "no backups yet" is plain text, not a link to a folder that isn't there. Menu label "Already Open".
- `STET_TEST_PICK_DIR` (e2e only) stands in for the folder picker of `projects:move`.
- Tests: `projects.test.js` (backups merged into an existing folder, nothing overwritten; `carryBackups`), projects.app.js (⋯ toggles; the menu in front of the window, checked with `elementFromPoint` and real clicks; Escape keeps the window; Move to a folder; Location… moves the open project and its backups, Open Recent and the folder follow, typing saves at the new place), a narrow window keeps the ⋯ inside the list, Delete arms the bin, a hidden project is not chosen; prose.app.js (Reading Speed has no sideways scroll or legend, + steps). WinTest: e2e 459 unit + 20 smoke + 114 app + 1 window.

## 0.60.10 · 7 Dec 2026

Project Manager with folders, prose reading time, a measured performance pass.
- `core/projects.js` (pure): folder state `{ folders: {id: {name, parent}}, place, known, hidden }`, `addFolder` / `renameFolder` / `moveFolder` (no cycles, depth ≤ 6, names ≤ 60, unique per parent as "name 2") / `removeFolder` (contents up a level), `placeProject`, `retarget`, `folderList`, `viewOf` (folder, synced filter, query, recent / A–Z), `counts`.
- `main/projects.js` `Projects`: `scan()` from Recent, known projects, Drive links, the screenplays folder (depth 3, ≤ 2000 files, backups and dot folders skipped) and known projects' folders; `info` cached by mtime (mode, title, left out, damaged); `list({ remote })` adds Drive-only files (`drive:<id>`). Every IPC call guarded by `listed()`. `rename` (moved from `doc:rename`, case-only renames and backups included), `move` (EXDEV copy-verify-delete fallback, default-location backups follow), `duplicate` (new `meta.id`), `locate`, `forget`, `toBin`, `setSync` (the `drive` flag written into the file), `syncAll`; `moved()` updates the save queue, Drive links, Recent, `lastEdited` and the folder state. Store `projects.json`, flushed at quit.
- `main/drive.js`: `dirOf` option, `dirId(chain)` (creates / renames / reparents Drive folders, ids in store `dirs`), `place(file)` (PATCH `addParents`/`removeParents`), `renameDir`, `syncOf`; new uploads go into their folder; `list()` covers STET and every mirrored folder. Fake Drive: parents, OR queries, metadata PATCH.
- Renderer `ui/projects.js`: bar (search, ALL / SYNCED / NOT SYNCED, RECENT / A–Z, SYNC ALL or CONNECT), folder sidebar (counts, drag and drop, F2 / double-click rename, context menu, armed delete), rows (cloud toggle, OPEN tag, kind, place, date, actions), status line instead of modals, detail strip. app.js `withOpen()` holds writes while the open project is renamed or moved and updates `session.path` and the title. File menu: Project Manager after the imports.
- Prose timing: `readingTimes(blocks, pages, wpm)` (a point at each page end and chapter start; x rises, t never falls, so a chapter dropped down a fresh page starts where the page before ends), `readingLabel`, `cleanWpm`, `READING_WPM` 238 (Brysbaert 2019), `READING_SPEEDS`. Timeline: `scaleNow` caches the reading scale per rev / pages / wpm, `anchors()` empty, pin / menu / timecode editing off, host class `prose` (36 px). ScenePanel: chapter reading times, "N WPM" opens the speeds (`stopPropagation`, else the window's outside-mousedown closed the menu); Tools > Reading Speed… (prose only); `settings.readingWpm`. view.js draws no chapter timecodes in prose.
- `timeScale` finds its segment by binary search. `npm run perf` in the guest before / after, same run: typing 1.6 / 1.1 ms p50 (120 / 400 pages) unchanged, full pagination p95 at 400 pages 11.2 → 7.3 ms, heap growth 9.7 → 7.2 MB (docs/PERFORMANCE.md).
- Tests: `test/unit/projects.test.js`, `test/unit/reading.test.js`, `test/app/projects.app.js` (listing, folder and drag, renaming the open project, Sync All into the Drive folder, take off the list), prose.app.js reading time, smoke step (rename the open project from the Project Manager, typing saves to the new file). WinTest: e2e 458 unit + 20 smoke + 113 app + 1 window; web 35.

## 0.60.9 · 7 Dec 2026

Word import, a quieter update flow, and format-switch fixes.
- `core/docx.js` `parseDocx({ document, styles, numbering, footnotes, endnotes, comments })`: reads WordprocessingML with fdx.js's `parseXml`. Paragraph and character styles resolved through `basedOn` (heading N → outline level), direct run properties (b, i, u, strike/dstrike, caps, highlight → the five STET colours, size), tracked `w:del`/`w:moveFrom` skipped and `w:ins` kept, `mc:AlternateContent` read once (text boxes were duplicated by Choice/Fallback), text boxes after their paragraph, tables cell by cell, fields' results kept and `instrText` dropped, `w:sym` PUA mapped, list labels from numbering.xml (decimal, roman, letter, ordinal, cardinal/ordinal text, bullet; levels reset), page/column breaks split paragraphs, a blank line made of `w:br` splits a paragraph (Shift+Enter writers). Comments (ranges over several paragraphs, or a reference alone) and footnotes/endnotes become STET notes on their words; orphaned ones go on the last paragraph. TOC-styled paragraphs dropped (warned).
- Structure: chapters by keyword lines (≥2, several languages) + specials (Prologue, Part …) + same heading level; else heading styles (top level used; a lone first top heading is the title, the next level the chapters; deeper → Section); else bare numbers set apart; else recurring short lines of one heading look (centre/bold/caps/+2pt) with text between. A bare chapter label's following title line → centred Section. Title page: Title style or large/centred first line set apart, "by" line → author. Breaks: symbol lines (a star-like mark or three marks; a lone dash is not) and unusual runs of empty paragraphs (by the document's usual gap; table rows excluded); breaks never next to headings. Dialogue: opening quote marks; dash or ‘ dialogue when ≥3 paragraphs use it. Quote: Quote styles or ≥0.25in indented both sides beyond the body. Epigraph: italic/right/indented lines opening a chapter ending in a "— source" line, or Epigraph style. Heading bold/italic and epigraph italics dropped (the preset's). Spacing tidied (tabs, runs of spaces). 100k words ≈ 135 ms.
- main.js `doc:import-docx` (dialog or given path, ≤128 MB, `zipEntries` → the six parts as text), preload allowlist, Open dialog filter, argv/drop accept .docx. app.js `importDocx`: setupDialog with kind (prose default, preset of the open prose) and `keepName`; Script converts with `convertDocument`; summary toast, or IMPORTED with the warnings.
- Updates (`ui/update.js`): found on start → one `.offer.upd-offer` line (UPDATE / WHAT'S NEW / LATER; DOWNLOAD PAGE for manual installs), changed in place through downloading (share + hairline `.upd-line`, fixed-width readout), ready (RESTART NOW / LATER) and error (TRY AGAIN); stacked above other offers. A download started from a window ends in that window's restart prompt; one started from the line never opens a window. Help > Check shows "Checking…" only after 250 ms. Status button disabled with RESTARTING… during installing; bar widths transition 200 ms; patch stage "Checking and unpacking…".
- Format switch: the "keep a copy" save holds typing (`input.hold`) and the conversion uses the blocks after it (before, words typed during the copy's write were dropped); the caret's block id is carried over and `onDocLoaded(s, { at })` keeps the scroll and reveals it instead of restoring the saved place by index (which pointed elsewhere once speeches merged). Aborts if another document opened meanwhile.
- New…: a taken name loops back to the New window with the choices kept (`setupDialog keepName`), instead of loading an untitled document.
- Tests: `test/unit/docx.test.js` (16), files.app.js (Word: prose, script, refused), update.app.js (the line path; the window via WHAT'S NEW), patch.app.js (the line path), new `test/app/flicker.app.js` (every painted frame sampled with a ResizeObserver during Script/Prose, preset, trim, size, New and Open: no blank page, no missing toolbar, no jump to the top; the caret and scroll kept).
- Checked on .docx files written by python-docx (heading styles with a comment; centred capitals after page breaks with # breaks and dash dialogue; bold numbers with an italic title and an epigraph) and two real documents (a heading-styled report with tables; one paragraph of Shift+Enter lines). WinTest: e2e 443 unit + 19 smoke + 108 app (look.app.js focus-mode drag flaked once in the full run, 16/16 alone) + 1 window; web 35.

## 0.60.8 · 6 Dec 2026

Prose mode (novels, manuscripts, essays) and book export.
- `core/sheet.js`: the sheet abstraction (`current`, `useSheet`, `withSheet`, `sheetOf`). SCRIPT is the screenplay path, untouched; prose sheets measure in points with Times metrics (`core/metrics.js`, generated by `scripts/make-metrics.js`). PRESETS novel / manuscript / essay / plain (A4 Blank Page), TRIMS a4, letter, 5×8, 5.5×8.5, 6×9; `proseSettings` clamps font, size, spacing, indent and justification to book ranges; `switchPreset`. Justified line breaking with word spacing (`lineSet`, `xIn`, `offsetIn`), flush first paragraph after a chapter or break, widow/orphan and keep rules, page marks (running heads, MLA surname-page, manuscript slug).
- Prose types `scene` (shown as Chapter), `prose`, `speech`, `quote`, `section`, `epigraph`, `break`. Chapters are the scene type, so the scene panel, navigation and numbering carry over. Element commands are slots (`type-<scripttype>`, Ctrl+1..7) applying `typesOf()[i]`; separate Tab cycles `tabTypes` / `proseTabTypes`. Smart quotes in prose; Dialogue opens with “.
- `core/convert.js`: `convertDocument` both ways (character + dialogue ↔ Dialogue as “…,” Name said. with parentheticals in the attribution, transitions ↔ scene breaks, nameCase keeps Mc, O’ and hyphens), `isBlank` (blocks only, not the title page). Switching converts in place (`Object.assign(session.doc, next)`, rev kept monotonic), after a confirm with "Keep a copy" (written via `doc:save` as "<name> (Screenplay|Prose)[ n].stet", new uuid, sync off).
- View: `measure()` prose branch (px per pt = 4/3·zoom, fractional `topRows`, type band for selection and caret), `proseHTML`, prose title page layout. Single SCRIPT/PROSE toolbar toggle (`#btn-mode`, shortened at tight levels). `fitToolbar` now clears stale type-button widths before tightening (narrowing and widening left them stuck).
- Format menu in submenus (Text Style, Alignment, Highlight, Notes, Preset, Page Size, Font, Size, Spacing, Body, Indent, Chapters on New Page); `ui/commands.js` choice submenus with a current mark and shortcut column. New dialog: Write SCRIPT/PROSE and preset.
- `core/book.js` + `core/printprose.js`: Export Book for Print, profiles paperback / hardcover / large print; gutter = KDP minimum by page count + 0.25/0.375/0.25 in, iterated until the page count settles; front matter (half title, title, copyright), chapters on recto, running heads (author verso, title recto), folios, even page count, TrimBox, spine width by paper (white, cream). `core/pdf.js` embeds Times (`main/fonts.js` `serifFonts`) and sets Tw for justification. `printhtml.js` `ptPage`, @page from the first pt page.
- Tests: `test/unit/prose.test.js` (20), `test/app/prose.app.js` (6: New dialog, caret/mouse within 1.5 px of the drawn letters, typing, Format submenus and presets, conversion with a copy, preview, book PDF), smoke step (blank document switches at once), writing.app.js Format test follows the submenu. WinTest: e2e 427 unit + 14 app files + smoke + window pass; web 35 pass.

## 0.60.7 · 5 Dec 2026

Revise page range and a privacy/security sweep.
- Revise > SCOPE > PAGES: `core/revision.js` `pageRange(range, n)` (1-based inclusive, clamped, reversed put right, null when it covers every page) and `outsidePages(blocks, pages, range)` (a block is in when any of its page items is on a page of the range); `buildChunks(..., { outside })` ORs it into the skip mask, so blocks outside are neither reviewed nor sent as context. `doc.revision.pages` saved as `revision.pages: [from, to]` (validated integers, from ≤ to). Consent text names the pages.
- Path traversal: `meta.id` from a file named the recovery copy (`recovery/<id>.stet|json`) and its backups folder; a crafted id (`../..`) wrote outside userData. `deserialize` now replaces any id not matching `^[\w-]{1,64}$`; `Recovery.write/backupDir` throw and `clear/list` skip an unsafe id (`files.js` `safeId`).
- Markup injection: `reviewFromJSON` dropped no finding for its `id`, which `view.js` put unescaped into `data-f="…"`; ids now must match the same pattern (review id too) and the attribute is escaped. (CSP `script-src 'self'` already kept scripts out; inline styles were possible.)
- main.js: every `ipcMain.handle` (and `pointer:lock`) refuses a sender other than the main window's `stet://app/` frame; `doc:save` writes only `.stet`; `export:pdf` takes a window-named target only if `.pdf`; `print:html` writes into an `mkdtemp` folder (removed whole) and its hidden window denies navigation and pop-ups.
- update.js `trustedAsset`: from the GitHub source, an asset must be `https://github.com/mediocrecode56/stet-screenwriter/releases/download/…` and carry GitHub's `sha256:` digest, else not downloaded (all four v0.60.6 assets checked to have both). Test sources unchanged.
- claude-code.js: the fact check runs with `--tools WebSearch` only (was `WebSearch,WebFetch`: a prompt-injected claim could fetch an address of its choosing). The API path already used `web_search` alone.
- drive.js `signOut`: the revoke token goes in a form body, not the query string; fake-drive refuses it in the address.
- Reviewed and left as they were: sandbox/contextIsolation/no nodeIntegration, CSP, will-navigate and window-open denied, `stet://` path check, zip-slip check, safeStorage for both secrets (no plaintext fallback), CLI runs with `--no-session-persistence` and no tools, update size + SHA-256 check.
- Tests: `test/unit/privacy.test.js` (4), `revise-scope.test.js` (+2), drive.test.js (revoke reaches Google), review.app.js (SCOPE > PAGES). WinTest: e2e 407 unit + 18 smoke + 98 app + 1 window, web 35. (The shared Sandbox's copy agent held a file open, winapp exit 70; a `start -Fresh` cleared it.)

## 0.60.6 · 5 Dec 2026

Bug sweep. `Session.holdWrites(work)` (renderer/session.js): clears the autosave timer, waits for a save under way, and makes `writeFile` wait until `work` ends; edits made meanwhile are saved afterwards to the path as it is then. Used by the title rename (a save mid-rename recreated the old file) and by `DriveUI.pull` (an autosave after `drive:pull` wrote the local version back over the pulled one, and `known()` had already refreshed the mtime so no conflict was raised); pull now stops if `backup:create` fails. `checkRecovery` calls `releaseCurrent()` before loading (File > Recover Unsaved Work dropped pending edits). `doc:rename` skips the "already exists" check when only the case changes (win32, darwin). New `core/clipnotes.js`: copy puts `application/x-stet-notes` (the notes anchored in the fragment) on the clipboard and in `lastCopy`; paste adopts notes the document lacks, never replacing one. `toPayload` iterates the referenced ids and writes an empty body for an anchor with none (output unchanged otherwise). Tests: `test/unit/sweep-0605.test.js` (8); files.app.js: case-only rename, and the Open Recent dismiss check now waits with `app.until` (it raced the two IPC calls since 0.60.5). Full e2e in WinTest: 517 passed.

## 0.60.5 · 3 Dec 2026

Share the cloud glyph, warning and state labels across the title, flyout and Recent dialog. Use the open session’s dirty state for its row and reload status after list changes.

## 0.60.4 · 3 Dec 2026

Drive indicators use per-file sync state, ignore stale open responses for another path, and stay visible while disconnected. Preview centers wrapped rows and restores both scroll axes; the page picker maps headings to paginated blocks. Panels clip painting and hold the final margin until hidden. Corrected the straight quote outline in the regular-weight italic face and its generator.

## 0.60.3 · 27 Nov 2026

### Google Drive sync (docs/DRIVE.md)
- New `src/main/drive.js` (`Drive`): OAuth for installed apps (system browser, loopback on 127.0.0.1, PKCE S256), scope `drive.file`; refresh token encrypted with `safeStorage` in `drive-token.bin`; links (local path key → Drive id, md5, path) in `drive.json`. Multipart create/update into a `STET` folder found or made once. Uploads debounced per file (`TIMING.quiet` 4 s, `maxWait` 30 s), serialised on one chain; conflict check before each update (remote md5 ≠ last synced and ≠ local → `drive:remote`, never overwritten); exponential back-off 5 s → 5 min on 429 / rate-limit 403 / 5xx / network; `invalid_grant` disconnects (`drive:account` with `lost`). Poll of the open file every 60 s and on window focus (15 s gap). `pull` (verify container, atomic write, `queue.known`), `keepLocal` (forced upload), `list`, `download`, `renamed`, `flushAll` on quit (4 s cap).
- `src/main/drive-config.js` is the Desktop OAuth client of Google Cloud project `stet-516011`, empty in git and filled at build time from the repository secrets `STET_DRIVE_CLIENT` / `STET_DRIVE_SECRET` (`writeDriveConfig`, scripts/package-tools.js; release.yml passes them to both builds; a CI build without them fails) (consent screen External, in production, `drive.file` only; `STET_DRIVE_CLIENT` / `STET_DRIVE_SECRET` override it for development). Checked live against Google before release (sign-in, upload, save, remote change + pull, list, download, revoke). `web/privacy.html` (built into the Pages site) is the consent screen's privacy policy. `STET_DRIVE_URL` points tests at `test/helpers/fake-drive.js` (tests and unpackaged runs only), with shorter timings.
- main.js: `drive:*` IPC; `doc:save` carries `sync` (the doc's `drive !== false`) and queues an upload; `doc:rename` moves the link; `recent:list` adds `drive`; the probe's scratch folder never syncs.
- `src/renderer/drive.js` (`DriveUI`): File menu section (hidden when not configured), status-bar cloud (`#st-drive`, states waiting/syncing/synced/offline/conflict/error), the one-line offer, Open from Google Drive (download into the default folder). `doc.drive === false` saved as `"drive": false`.
- Tests: `test/unit/drive.test.js` (8: sign-in, folder once, debounce, left out, conflict/pull/keep, back-off, list/download/rename, sign-out/revoked); `test/app/drive.app.js` (3).

### Revise
- `core/revision.js`: `reviewTypes()` (settings.reviewTypes, default action/dialogue/paren), `skippedBlocks()`; `buildChunks(blocks, { types, skip })` leaves skipped scenes out entirely (not even context). System prompt: capitals elements flag words only; explanations at most 12 words (facts 15).
- `doc.revision.skip` (scene-heading block ids) saved as `revision.skip` element indices.
- Revise > SCOPE window (`scopeDialog`). Hover card on underlines (`openCard`): `.revr` carries `data-f`; hit-tested by rect, 380 ms dwell, 280 ms grace, lights the panel card.
- Tests: `test/unit/revise-scope.test.js`; review.app.js: card + undo once, SCOPE.

### Print preview
- `previewDialog` rewritten: page-cell row (click / drag / Shift+click / ALL, synced with the Pages field via `pagesOf` / `rangeOf` in printmodel.js), zoom steps 25–150 % (buttons, Ctrl/⌘+wheel via `WheelZoom`), sheets for every chosen page filled lazily by an IntersectionObserver (was: first 40 only). Zoom remembered with the print options.
- dialog.js: focus kept in the window on `focusout` to the body (clicking a button that disables itself dropped Escape).
- Tests: `test/unit/print-range.test.js`, `test/app/print.app.js`.

### macOS
- input.js: Control-click (button 0 + ctrlKey) treated as the right-click it is (it collapsed the selection before `contextmenu`). `#input` takes no pointer events unless composing.
- Undo: `Input.history()` runs undo/redo once per press; a menu or native (`beforeinput` historyUndo) undo within 400 ms of one is dropped. The Mac Edit menu's Undo/Redo/Select All now send `menu:edit` to the window (field → `execCommand`, else the script) instead of the built-in roles; Cmd/Ctrl+Z with focus outside fields is the script's. Redo shows ⇧⌘Z on a Mac.
- view.js: `#content` width `max(100%, page)` in CSS, so it narrows with the scroller in the same frame (the horizontal scrollbar flashed while a panel slid in).
- Finder / Trash names on a Mac; Cmd in the Accept All text. smoke.app.js: Control-click step (Mac only).

### Docs
- CHANGELOG.md rewritten short for writers; this file keeps the detail. DRIVE.md new; FILE_FORMAT, ARCHITECTURE, DESIGN_DIRECTION, BIBLE updated.

## 0.60.2 · 26 Nov 2026

### FEATURES

- Revise now checks facts as well as language. When the script states something about the real world (a date, a place, a piece of history, science or law), each claim is checked separately by a smaller Claude model that searches the web. A claim found wrong or out of date becomes a Factual Error suggestion with the correction and its source. Claims that check out add nothing, and the review says how many facts it checked.
- Ctrl+Z after accepting a suggestion now puts your text back and brings the suggestion back too, open again where it was. Ctrl+Y accepts it again. If accepting it counted against one of your guidelines, undoing it takes that back as well.
- The dinosaur grows more slowly: never more than once every two days of your streak (at 2, 4, 6, 8, 16 and 32 days, instead of 1, 2, 4, 8, 16 and 32).

### BUGS, PERFORMANCE

- STET appears sooner when it starts: the window is on screen about a quarter of a second earlier, with the same calm fade-in as before. Reading the Windows clock no longer holds the window back.
- With animations turned off in Windows, going to a note or a timeline mark now lands exactly in place, no longer a few pixels off.
- Switching windows with Alt+Tab: checked with real key presses in five situations (reading further up, writing at the end, the notes panel open, Focus Mode, a minimised window), and the script stays exactly where it was in all of them. If it still jumps for you, tell us what you were doing and it will be followed up.
- The AUTO theme button no longer rewrites its tooltip every 15 seconds when nothing has changed.

## 0.60.1 · 13 Nov 2026

### BUGS, PERFORMANCE

- STET uses less memory: about 130 MB instead of 148 MB with a feature-length script open and spelling on. The spelling dictionary takes a third of the room it did, and STET runs one process fewer.
- A long writing session no longer slowly builds up memory: spelling stopped keeping notes on every earlier version of a paragraph that Undo remembers.
- A finished review lets go of its copy of the script straight away, unless a section failed and can be tried again.
- Quitting no longer leaves a stray temporary file in STET's settings folder each time, and the ones already there are cleared up a minute after starting.
- Updates and dictionaries you download are no longer also kept in a hidden download cache.

## 0.60.0 · 13 Nov 2026

### FEATURES

- Revise has a new Strict Review button beside the usual one. It reviews the script without your guidelines, so you see everything Claude finds.
- The Guidelines window is new: bigger, with one tab for every screenplay and one for this screenplay, a count of each kind of guideline you can press to see only those, and a field to find a passage. Each guideline says how often you set it aside and when.
- At the top of the Guidelines window, one sentence now tells you where your guidelines are taking the review. Claude writes it again each time you add or remove a guideline.
- What your guidelines hold back is no longer hidden. It sits in the Revise panel under Held Back, and Reopen brings a suggestion back.
- Spelling works on several words at once: select some text, right-click one of the underlined words in it, and correct, add or ignore all of them together.
- With no spelling dictionary on your computer, STET now offers to download one instead of doing it unasked. You can say not now, or never again. Until there is one, the Spelling button shows a small exclamation mark that tells you what is missing.

### BUGS, PERFORMANCE

- Your guidelines can no longer make a review go quiet. A clear error is always shown unless you set aside that very passage several times, a character's way of speaking alone never hides a suggestion, and fixing one missing word no longer teaches Revise to skip all the others.
- Scrolling the Guidelines window no longer slides the list over its first row.
- The day for Today, the week and the streak now follows the Windows clock exactly, and changes at midnight on the dot.
- Reviews use less of your Claude plan for the same findings.
- Resetting the passages ignored in a screenplay no longer clears the words you told Spelling to ignore.

## 0.59.0 · 9 Nov 2026

### BUGS, PERFORMANCE

- STET opens your last screenplay again at launch, even from a slow drive. Before, a drive that took a few seconds to wake up could leave you on a blank page, and typing there cancelled the reopening. Now typing waits until the screenplay is in, with an "Opening…" notice if it takes a while. A file another program is holding for a moment (a backup or sync tool) is tried again instead of skipped.
- Capitals come off again when a line goes back to an element that isn't in capitals, however the text got there. Before, text pasted into a scene heading, character, transition or shot, lines joined into one, and words replaced in one stayed in capitals for good.

## 0.58.0 · 8 Nov 2026

### FEATURES

- Revise keeps going when Claude has no usage left: if OpenAI Codex is installed and signed in on your computer, it takes over the rest of the review. If no Claude is set up at all, Revise uses Codex on its own. Tools → Claude Connection… says when Codex is there as the backup.

## 0.57.0 · 6 Nov 2026

### FEATURES

- Tools has a new Open STET in the Browser: an early version of STET that runs in any web browser, for writing away from your own computer. It opens and saves .stet files, and works on phones and tablets too. Nothing changes in the app if you don't use it.
- The dinosaur moves more naturally from one thing to the next: it catches its breath, stretches when it gets up, turns round before it settles, licks its lips after eating and sniffs before it digs.
- The Performance Probe now tells you plainly whether your computer runs STET smoothly, with a score from 0 to 100 and how reliable that result is. It shows its progress and can be cancelled.

### BUGS, PERFORMANCE

- The Performance Probe no longer freezes the window or gets stuck, and takes seconds instead of nearly a minute.
- The probe's score is now fair: fast computers no longer show as slow.
- Typing is lighter on long scripts with spelling turned on.
- In Focus Mode, the buttons that appear when you press Tab now work exactly like the toolbar's, also when the toolbar is hidden.
- Undo still works after running the Performance Probe.

## 0.56.0 · 5 Nov 2026

### FEATURES

- The View menu now says what each option will do: Show or Hide, Enter or Leave, Turn On or Turn Off. That includes the Writing Companion in Focus Mode, the Scene Navigator, the Notes Panel and the Timeline.

### BUGS, PERFORMANCE

- Pages keep the screenplay standard on A4: a full 1 inch margin on the right, so action no longer runs too far across.
- The page number sits exactly where it should, 1.25 inches from the right edge.
- Transitions and the title page follow the same margins.

## 0.55.1 · 5 Nov 2026

### BUGS, PERFORMANCE

- In Focus Mode, the SCENE, ACTION and other element buttons now appear on their own only when you press Tab, and stay for a few seconds so you can click them.
- Moving the pointer to the top of the screen in Focus Mode always shows the full toolbar.

## 0.55.0 · 5 Nov 2026

### FEATURES

- The title page slides in and out smoothly when you show or hide it, like the side panels.
- Focus Mode can be turned on and off in Preferences.
- Preferences has a Keyboard Shortcuts button that opens the shortcuts list.
- In Focus Mode, the SCENE, ACTION and other element buttons appear at the top left when you change the element or move the pointer there.
- View has a new option to keep the dinosaur in Focus Mode. It is off by default.

### BUGS, PERFORMANCE

- Showing or hiding the title page further down the script no longer moves your place.

## 0.54.1 · 3 Nov 2026

### BUGS, PERFORMANCE

- Highlights leave a little room above and below the words, like in a word processor, instead of sitting tight on the letters. The same in print and PDF.
- Find no longer shifts as you type: the match count keeps one width.
- Pressing Enter in Find glides to the match and places it near the middle of the window, the same way a click on the timeline does.

## 0.54.0 · 31 Oct 2026

### FEATURES

- Highlights have clearer, more natural colours: fuller pastels in light mode, deep rich tones in dark mode, with yellow a warm honey.
- Selected text over a highlight now shows a deeper shade of that colour, instead of turning it grey or metallic.
- The timeline marks and note colours match the new highlight colours.

### BUGS, PERFORMANCE

- The toolbar's colour swatches, B I U S and small icons are evenly spaced and centred.
- The right-click menu's buttons are the same width, with their icons lined up.
- SPELLING on the toolbar no longer shows a gap in the middle of the word.
- The panel lock icon has square corners, like the rest of STET.
- Behind the scenes: colours and icons are each defined in one place, so future changes are simpler and more consistent.

## 0.53.0 · 30 Oct 2026

### FEATURES

- The right-click menu shows the toolbar's icons for text style, alignment and highlight, instead of words.
- The words-per-minute count sits at the top right of the scene list.
- Words per minute counts only spoken dialogue. Notes like (beat) inside a line no longer count.
- Revise guidelines: a cleaner, easier-to-read list, with each detail on its own line and a small × to remove an entry.
- The dinosaur never freezes. While it rests it glances around, blinks or taps its tail every few seconds.
- The dinosaur gets a short break after a reaction, so several things no longer happen at once.
- Small things drift by now and then: a falling leaf, dandelion fluff, a butterfly, a feather, a firefly at night, a breeze. The dinosaur looks their way.
- New dinosaur habits: humming a tune, watching the clouds on its back, and dribbling a pebble.
- Preferences: the explanation under the automatic theme is gone, and each section has a clear heading.

### BUGS, PERFORMANCE

- The yellow and pink highlights look softer and more natural, in both themes and in print.
- The Clear Formatting button lines up with the other style buttons and has the same look.
- Revise guidelines: notes no longer sit under the label, and empty details no longer leave a stray dot.

## 0.52.0 · 30 Oct 2026

### FEATURES

- Highlights come in five colours: blue, yellow, pink, red and green. All are pale and easy to read.
- The right-click menu on selected text has a Highlight button.
- Its dropdowns open on a click only, and open like every other menu.
- A Clear Formatting button removes bold, italic, underline and strikethrough (Ctrl+Shift+Space).
- A small title page button on the toolbar shows or hides the title page.
- The first page of the script has a page number.
- Find is a compact box at the top right. Enter goes to the next match.
- While you use Find, the timeline marks where the match is.
- Timecode editor: scroll the mouse wheel over the hours, minutes or seconds to change them.
- Timecode editor: a click outside keeps what you typed.
- A timecode can be set at 00:00:00, at the very start or on the first scene.
- Timeline: click near a timecode's label to edit it. Higher up, a click goes to that line.
- Timeline: zoomed in, the left end has a fade and a whole-script button, like the right end.
- Notes panel: a colour filter shows only the notes of one colour, in the panel, the script and the timeline.
- Notes panel: CLEAR ALL deletes the notes listed, after a second press.
- Each note shows the scene it is in.
- The note you pinned last goes to the top. Drag pinned notes to reorder them.
- Scene list: the runtime and the dialogue's words per minute, at the bottom.
- A scene's timecode editor shows its dialogue's words per minute.
- Revise: each suggestion shows its scene and page.
- Revise guidelines: the ignored passages and the guidelines are now two sections. Each folds and has its own reset.
- STET opens with a soft fade.
- The first start of each version shows a short beta notice.

### BUGS, PERFORMANCE

- Deleting a note also removes its colour from the script. One undo brings both back.
- Going to a note or a timeline mark puts the caret at its start, without selecting the text.
- Deleting an empty line no longer changes the element of the line below.
- Changing the element of a line with only spaces stays on that line.
- Jumps in the script are 3% faster.
- Buttons inside notes, scenes and Revise cards show the hand pointer, like the cards.
- Text in fields can always be selected.
- Menus at the right edge stay inside the window.

## 0.51.2 · 26 Oct 2026

### BUGS, PERFORMANCE

- Revise uses much less of your Claude usage. It runs on Claude Sonnet 5.5 at medium effort.

## 0.51.1 · 25 Oct 2026

### BUGS, PERFORMANCE

- The scene list shows the open screenplay's scenes at once, never the previous one's.

## 0.51.0 · 25 Oct 2026

### FEATURES

- Double-click a scene in the scene list to rename it.
- The dinosaur sets out a little table for its coffee.

### BUGS, PERFORMANCE

- The right-click menu's dropdowns open more smoothly.
- A smaller, plainer rock for the dinosaur.
- Quieter scrollbars.
- The window appears only once STET is fully ready.

## 0.50.0 · 25 Oct 2026

### FEATURES

- The right-click menu on selected text has an element type button.
- New icons: a bold B for text style, a square for notes.

### BUGS, PERFORMANCE

- Timeline: the glass box moves to a jump in one smooth move.
- The right-click menu animates its buttons and dropdowns.

## 0.49.0 · 25 Oct 2026

### FEATURES

- Right-click selected text for a small menu: text style, alignment and a note.
- View > Hide Note Underlines.

### BUGS, PERFORMANCE

- Timeline: the glass box lands where the chosen line is in the window.
- The line under a note is easier to see.

## 0.48.0 · 25 Oct 2026

### BUGS, PERFORMANCE

- A note, highlight or timecode you go to always lands a little above the middle of the window.

## 0.47.0 · 25 Oct 2026

### BUGS, PERFORMANCE

- Highlights in the script match their colours on the timeline and in notes.
- Timeline: a chosen line never lands right against the toolbar.
- Timeline: holding Ctrl keeps the pointer in place, even when Windows is slow to lock it.
- Jumps in the script are 10% faster.

## 0.46.0 · 25 Oct 2026

### BUGS, PERFORMANCE

- Softer, more pastel colours for highlights and marks.
- The Tab cycle outline sits exactly on its buttons.
- Restore Backup no longer asks twice.
- Timeline: zooming stops at two minutes across the bar.

## 0.45.0 · 25 Oct 2026

### FEATURES

- Restore Backup makes a new screenplay and leaves yours as it is.

### BUGS, PERFORMANCE

- Confirm buttons wait for the second press as long as you like.
- The click that brings STET forward presses nothing.
- Timeline: a finer playhead, and every mark sits on a whole second.
- The line under a note is a light dotted line.
- A warmer, softer yellow.

## 0.44.0 · 25 Oct 2026

### FEATURES

- Notes and highlights share one colour.

### BUGS, PERFORMANCE

- Timeline: zooming is perfectly steady.
- Timeline: the glass box follows the script smoothly, and its edges are a lens.
- Tab around the elements no longer leaves text in capitals.
- The dinosaur never walks on the spot.

## 0.43.0 · 25 Oct 2026

### FEATURES

- A screenplay opens where you left it.
- Five new neighbours and three new habits for the dinosaur.

### BUGS, PERFORMANCE

- Timeline: clicks and the glass box line up exactly with the script.
- Clearer pointers on the timeline, scene rows and Revise cards.

## 0.42.0 · 24 Oct 2026

### FEATURES

- A note's colour highlights its passage.
- Timeline: the part on screen is a pane of glass.
- The dinosaur blinks, casts a shadow and lands with a little dust.

### BUGS, PERFORMANCE

- A spelling fix no longer jumps the page.
- Zoom sizes the side panels too, and stops at 200%.
- Deleting a note shows an X instead of a countdown.

## 0.40.0 · 24 Oct 2026

### FEATURES

- Notes have a colour, a pin and a bin.

### BUGS, PERFORMANCE

- Timeline: the fade at the right end shows only near the end.

## 0.39.2 · 24 Oct 2026

### BUGS, PERFORMANCE

- Check for Updates always finds the newest version.
- Timeline: the faded end takes no clicks.

## 0.39.1 · 24 Oct 2026

### BUGS, PERFORMANCE

- A subtler fade on the timeline.
- Notices rise and sink smoothly.
- One hover style everywhere.

## 0.39.0 · 24 Oct 2026

### FEATURES

- A new Restore Backup window: backups by day, with their words and size.

### BUGS, PERFORMANCE

- A new note no longer loses what you type.
- Faster releases.

## 0.38.1 · 24 Oct 2026

### BUGS, PERFORMANCE

- Timeline: no jump on the first Ctrl step on Windows.
- Switching windows mid-drag ends the drag.

## 0.38.0 · 24 Oct 2026

### FEATURES

- Revise works in any language.
- A redesigned Revise panel and notes panel.
- Revise guidelines learn patterns and voices. RESET forgets them.
- +NOTE again on the same text goes back to its note.

### BUGS, PERFORMANCE

- Timeline: the readout stays right while it scrolls or zooms.

## 0.37.0 · 24 Oct 2026

### FEATURES

- Focus Mode (F11): only the page and your text.
- View > Hide Toolbar.
- Revise has its own guidelines, which learn from you.
- Spelling has its own dictionary window, and downloads a dictionary by itself.

### BUGS, PERFORMANCE

- Timeline: zooming is one smooth motion.
- Every corner is square again.

## 0.36.0 · 24 Oct 2026

### FEATURES

- Spelling: a SPELLING menu, quiet underlines, fixes on right-click, and Auto.
- Scene list: each scene shows its time. Right-click for its timecode.
- Drag a side panel's edge to widen it. The lock keeps the sizes.
- New dinosaur routines, and small animals in the grass.

### BUGS, PERFORMANCE

- STET rests more while in the background.
- A right-click on the page keeps the keyboard in the script.

## 0.35.0 · 24 Oct 2026

### FEATURES

- Timeline: right-click a scene for its timecode, with keep and remove buttons.
- Four new finds for the dinosaur.

### BUGS, PERFORMANCE

- Timeline marks sit on whole seconds.
- The dinosaur lies on its back less often.

## 0.34.3 · 24 Oct 2026

### BUGS, PERFORMANCE

- Timeline: gentler motion, and the pointer stays where you stepped to.
- Smaller updates.

## 0.34.2 · 24 Oct 2026

### BUGS, PERFORMANCE

- Stepping with Ctrl moves only the script, never the caret.

## 0.34.1 · 24 Oct 2026

### BUGS, PERFORMANCE

- Stepping with Ctrl no longer flickers the toolbar.

## 0.34.0 · 23 Oct 2026

### FEATURES

- Four new dinosaur habits.

### BUGS, PERFORMANCE

- Timeline: Ctrl holds the pointer still while you step.
- Several saving and renaming fixes.
- Much faster tests.

## 0.33.0 · 23 Oct 2026

### FEATURES

- A scene can have its own timecode, shown beside its heading.
- The timeline is on by default.

### BUGS, PERFORMANCE

- STET opens the screenplay you last edited.
- Holding Ctrl over the timeline touches nothing else.

## 0.32.0 · 23 Oct 2026

### FEATURES

- Timeline: hold Ctrl to step a second at a time.

### BUGS, PERFORMANCE

- Close timecodes no longer pile up.

## 0.31.0 · 23 Oct 2026

### FEATURES

- A timecode editor: exact time, tag and colour.
- Ctrl + right-click pins a timecode at once.

## 0.30.0 · 23 Oct 2026

### FEATURES

- Timeline: hold Ctrl and move to step through the script.

## 0.29.0 · 23 Oct 2026

### FEATURES

- Timeline: drag sideways to zoom, down to single seconds.

## 0.28.0 · 23 Oct 2026

### FEATURES

- The timeline: the whole script as a strip, with its scenes, notes, highlights and timecodes.

## 0.27.0 · 23 Oct 2026

### FEATURES

- Revise lists its suggestions in script order. Accept All can take one kind.

### BUGS, PERFORMANCE

- Revise sticks to grammar and wording.

## 0.26.0 · 23 Oct 2026

### BUGS, PERFORMANCE

- No automatic bold or extra blank lines.
- Letters and pages match Final Draft exactly.

## 0.25.0 · 22 Oct 2026

### FEATURES

- Pages print like Final Draft's, on A4, in its Courier.
- Choose which elements Tab steps through.

### BUGS, PERFORMANCE

- Element and alignment changes touch only the selection or what you write next.

## 0.24.0 · 22 Oct 2026

### FEATURES

- Paragraph alignment.
- Every shortcut can be changed.

### BUGS, PERFORMANCE

- Tab no longer changes text already written.

## 0.23.3 · 22 Oct 2026

### FEATURES

- Import Final Draft (.fdx) scripts.

### BUGS, PERFORMANCE

- Safer file names, pastes and PDF export.

## 0.23.2 · 22 Oct 2026

### BUGS, PERFORMANCE

- Double-clicking a screenplay really opens it in STET, on Windows and Mac.

## 0.23.1 · 22 Oct 2026

### BUGS, PERFORMANCE

- Open .stet Files with STET works.

## 0.23.0 · 22 Oct 2026

### FEATURES

- Character names complete as you type.

### BUGS, PERFORMANCE

- Zoom in 5% steps. Faster start, smaller downloads.

## 0.22.0 · 21 Oct 2026

### FEATURES

- STET for the Mac.

## 0.21.1 · 21 Oct 2026

### BUGS, PERFORMANCE

- More grass, sooner.

## 0.21.0 · 21 Oct 2026

### BUGS, PERFORMANCE

- Updates are about a megabyte, with no installer.

## 0.20.2 · 21 Oct 2026

### FEATURES

- The dinosaur doodles in the sand.

## 0.20.1 · 21 Oct 2026

### BUGS, PERFORMANCE

- No stray blank line after deleting a name.

## 0.20.0 · 21 Oct 2026

### FEATURES

- STET updates itself.

## 0.19.4 · 21 Oct 2026

### BUGS, PERFORMANCE

- Short notes in windows are back.

## 0.19.3 · 21 Oct 2026

### BUGS, PERFORMANCE

- Fewer notes in windows.

## 0.19.2 · 21 Oct 2026

### BUGS, PERFORMANCE

- Words typed by the speed test no longer count as yours.

## 0.19.1 · 21 Oct 2026

### BUGS, PERFORMANCE

- A shorter speed test with a score.

## 0.19.0 · 21 Oct 2026

### BUGS, PERFORMANCE

- Standard page margins, and a clock in the status bar.

## 0.18.5 · 21 Oct 2026

### BUGS, PERFORMANCE

- Renaming finishes on a click elsewhere.

## 0.18.4 · 21 Oct 2026

### BUGS, PERFORMANCE

- Double-clicking the title renames, not maximises.

## 0.18.3 · 21 Oct 2026

### BUGS, PERFORMANCE

- The autocomplete popup is gone.

## 0.18.2 · 21 Oct 2026

### BUGS, PERFORMANCE

- One hover style everywhere.

## 0.18.1 · 21 Oct 2026

### BUGS, PERFORMANCE

- Square corners again.

## 0.18.0 · 21 Oct 2026

### FEATURES

- Double-click the title to rename. STET reopens your last screenplay.

## 0.17.0 · 21 Oct 2026

### FEATURES

- Open Recent lists your last ten screenplays.

## 0.16.7 · 21 Oct 2026

### BUGS, PERFORMANCE

- Weekly view fixes (0.16.2 to 0.16.7).

## 0.16.1 · 21 Oct 2026

### BUGS, PERFORMANCE

- A day joins your streak when you reach your goal.

## 0.16.0 · 21 Oct 2026

### FEATURES

- Rest days left this week, shown as a shield.

## 0.15.4 · 21 Oct 2026

### BUGS, PERFORMANCE

- Revise suggestion fixes (0.15.1 to 0.15.4).

## 0.15.0 · 20 Oct 2026

### FEATURES

- Choose how STET connects to Claude.

### BUGS, PERFORMANCE

- Almost no power used while the dinosaur sleeps.

## 0.14.0 · 20 Oct 2026

### FEATURES

- Two rest days a week, and grass that grows while you're away.

## 0.13.0 · 20 Oct 2026

### FEATURES

- The dinosaur can use the whole window.

## 0.12.0 · 20 Oct 2026

### FEATURES

- The dinosaur is STET's icon.

## 0.11.0 · 20 Oct 2026

### FEATURES

- Sunsets and new visitors for the dinosaur.

## 0.10.0 · 20 Oct 2026

### FEATURES

- Bold, italic, underline and strikethrough.

## 0.9.0 · 20 Oct 2026

### FEATURES

- A writing streak, and a dinosaur that grows with it.

## 0.8.0 · 20 Oct 2026

### BUGS, PERFORMANCE

- More room for the dinosaur. Panels slide the same way.

## 0.7.0 · 20 Oct 2026

### FEATURES

- Writing statistics and a weekly view (F9).

## 0.6.1 · 19 Oct 2026

### BUGS, PERFORMANCE

- A toolbar line fixed.

## 0.6.0 · 19 Oct 2026

### FEATURES

- A pixel dinosaur. Suggestions stay until you decide.

## 0.5.0 · 19 Oct 2026

### FEATURES

- Revise works with your Claude account.

## 0.4.0 · 19 Oct 2026

### FEATURES

- Claude can review your English.

## 0.3.1 · 19 Oct 2026

### BUGS, PERFORMANCE

- The cursor no longer drifts.

## 0.3.0 · 19 Oct 2026

### FEATURES

- Light and dark on a schedule. An icon.

## 0.2.1 · 19 Oct 2026

### FEATURES

- STET runs as a Windows program.

## 0.2.0 · 19 Oct 2026

### BUGS, PERFORMANCE

- Safer crash recovery.

## 0.1.0 · 19 Oct 2026

### FEATURES

- First version: screenplay formatting, autosave, backups, PDF, notes and highlights.
