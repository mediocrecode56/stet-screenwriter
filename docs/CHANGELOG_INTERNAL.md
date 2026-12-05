# Internal changelog

The technical record of every version: what changed under the hood, why, and how it was checked. The
public CHANGELOG.md is the short version for writers (its section is a release's notes); anything about
code, tests, measurements or the build belongs here instead. Newest first.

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
