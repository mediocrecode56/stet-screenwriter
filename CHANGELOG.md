# What's new

Every version of STET, newest first. The newest one is always on the [download page](https://github.com/mediocrecode56/stet-screenwriter/releases/latest).

## 0.60.22 · 30 Dec 2026

### BUGS, PERFORMANCE

- STET no longer jumps as it opens: with the window maximized, everything dropped a little at the last moment, and a blank page could flash first.
- Spanish spelling knows many more words: diminutives and their plurals (pastillas, colillas) were marked as wrong.
- "Alante", "palante", "patrás", "vámonos" and a few more everyday Spanish words are in the dictionary from the start.
- A missing accent is the first correction offered: "atras" gives "atrás". Before, it was not even on the list, and Auto wrote "taras".
- Words after ¡, ¿ and « are checked like any other.
- Text pasted from some PDFs and Macs, and Final Draft and Word files, keep their accents in one piece, so spelling, Find and word selection see whole words. Exported PDFs no longer print a "?" for such an accent.
- Switching quickly between two dictionaries always leaves the last one you chose.

## 0.60.21 · 28 Dec 2026

### FEATURES

- STET carries on where you left off: your last project opens again at the same line, with the window as it was. It is on by default; Preferences, Reopening turns it off, and STET then starts with a blank page.

### BUGS, PERFORMANCE

- Your last project opens again when STET was closed with the Scenes or Notes panel open. Before, STET could start with a blank page instead.
- Your place is kept when you close STET on the title page, on the way to a scene or just after zooming.
- One damaged setting no longer keeps STET from starting.
- A setting changed and quickly changed back is saved as you left it.
- Changing only STET's own preferences no longer marks your project as changed.

## 0.60.20 · 28 Dec 2026

This update is a full download, larger than usual, because it also replaces the STET program and its icon.

### BUGS, PERFORMANCE

- The STET icon is back to its full size: the same large dinosaur on the desktop, the taskbar, the Start menu and your files.
- When your Google Drive is full, STET says so instead of trying for ever.
- A recovery copy is no longer left behind when a save finishes at the same moment.
- Settings and statistics are no longer set aside as damaged when another program holds their file for a moment as STET starts.
- Renaming or moving a project whose file is gone says so.
- STET runs on a newer engine, with its latest fixes.

## 0.60.19 · 24 Dec 2026

### FEATURES

- Every menu works from the keyboard: the arrows move through it, along the menu bar and into its submenus, and Enter picks.
- Checkboxes, dropdowns and number fields have STET's own square look, and Preferences is easier to read.
- The match you are on in Find is a clear thin box, also over a highlight.

### BUGS, PERFORMANCE

- Typing with a menu open closes the menu and goes on in the script.
- The command palette lights one row at a time, the one Enter runs, and says so when nothing matches.
- The goal line no longer crosses a day's word count in Writing Goals & Statistics.
- Buttons, menu rows and scenes answer the moment you press them, and submenus fade away instead of vanishing.
- The arrows on dropdown buttons are easier to see.

## 0.60.18 · 24 Dec 2026

### BUGS, PERFORMANCE

- A save that goes wrong is always tried again and shown. In rare cases it could seem to go on for ever.
- Opening another document while the last one is still saving never mixes up the two.
- Writing in Japanese, Chinese or Korean: Enter and Escape finish the word in every field and no longer close the window or start a search.
- Mac: letting go of a right-click over a menu no longer picks a command.
- The find bar is never cut off when two side panels are open.
- An update that cannot be checked, downloaded or installed always says so.
- Printing: the line under text with emoji is as long as the text.
- Browser version: the page number at the bottom follows the cursor, what you type while a copy is being saved stays protected, and unsaved work you bring back never replaces a newer file without asking.

## 0.60.17 · 23 Dec 2026

### FEATURES

- A new document starts in the folder where you saved the last one, also when you import a file or save an untitled one for the first time. Choosing another default folder in Preferences starts from there again.
- Spelling works on prose too, not only on screenplays.

### BUGS, PERFORMANCE

- A document closed and opened again in the same session always saves what you type next. In rare cases, after changes to its notes, title page or settings, STET could say it was saved when it was not.
- Printing prose uses the page size you chose instead of always A4.
- Double-clicking a script while STET is still starting, or right after it recovers unsaved work, now opens it.
- STET no longer opens out of sight when the screen it was last on is disconnected.
- Renaming a project while it is being sent to Google Drive keeps it linked to the same file there.
- The command palette shows every command; the arrow keys no longer move past what you can see.
- Pressing Review twice starts one review, not two.
- Word files: an empty bullet no longer becomes a scene break.
- Go to Page puts the cursor on that page even when it starts in the middle of a paragraph.
- A project you locate again is listed once in Open Recent.
- Saving under a name that is taken keeps what you typed so you can change it.
- Checking the connection works when Revise runs through Codex.
- Notes and the timeline say chapter, not scene, while you write prose.

## 0.60.16 · 23 Dec 2026

### BUGS, PERFORMANCE

- A right-click on Accept, Discard, Ignore or a toolbar button no longer presses it.
- Enter on the find bar's arrows and close button does what the button says, and the toolbar's and the panels' buttons work from the keyboard.
- Turning a screenplay into prose keeps every parenthetical.
- Word files: bold, italic and highlights stay on their own words after an emoji or a German ß in capitals.
- Final Draft files: headings and character names keep the way they were typed underneath their capitals.
- Enter in the middle of a line leaves no stray spaces behind.
- Google Drive: a folder with hundreds of scripts is listed whole, and closing STET right after a save no longer loses track of what was sent.
- Exporting a PDF says when it is done.
- Closing Revise also closes a suggestion left open over the script.
- Dates read the same way everywhere, in English like the rest of STET.
- Preferences shows the folder new scripts are saved in, and the windows' labels, hints and titles line up.

## 0.60.15 · 22 Dec 2026

### BUGS, PERFORMANCE

- If the connection drops while a project is being sent to Google Drive, STET tries again by itself and never leaves a second copy there.
- After a dropped connection, STET no longer mistakes its own upload for a change made on another computer.

## 0.60.14 · 22 Dec 2026

### BUGS, PERFORMANCE

- Long notes and long title page fields print in full: they carry on over the next lines and pages instead of being cut off, in the PDF too.
- Pressing Enter at the start of a line keeps its notes, its timecode and its Revise findings with the text.
- Long scripts feel lighter: typing and moving around take a good deal less work, and the scene list opens faster.
- A project moved to another folder while you were offline is moved in Google Drive too, once you are back online.
- Renaming a project while Google Drive's list is still loading no longer shows its old name again.
- Leaving Focus Mode right after entering it brings the menus and the toolbar back every time.
- If the spelling check is interrupted, the words it was checking are checked again instead of passing as correct.
- Closing the print window no longer says that printing failed.

## 0.60.13 · 11 Dec 2026

### FEATURES

- Revise now works on prose too: it reads your manuscript as prose, Scope offers its own elements and lists chapters, and prose keeps guidelines of its own, apart from your screenplays'.
- The review buttons simply say Review and Strict Review. Strict Review is also in the Tools menu.
- The Project Manager lists projects like a file manager: Name, Type, Location, Created and Last Modified. Click a heading to sort by it, click again for the other way, and drag a heading's edge to make the column wider or narrower.
- Every project has a faint pin: click it to keep the project at the top, and the list glides into its new order.
- Light and dark now fade into each other: in a second when you switch, slowly over three when the schedule does it.

### BUGS, PERFORMANCE

- Preferences no longer shows screenplay-only settings while you write prose.
- Tidier code under the hood, for a steadier app.

## 0.60.12 · 7 Dec 2026

### FEATURES

- Sort your projects by Recent, A–Z or Custom, and reverse any of them with the button beside them. In Custom, drag projects into the order you want.
- Pin a project to the top of All Projects, or of any folder. Pinned projects stay first whatever the order; click the pin to unpin.
- Projects that are only in your Google Drive now have the same menu as the others: open, download, rename, move to a folder, duplicate, show in Google Drive, pin, take off the list, or move to Google Drive's bin.
- A tidier Project Manager: bigger names and folders, one height for the controls along the top, and a smaller Sync All. Rename, Move to and Duplicate are in the right-click menu (F2 still renames).
- The Synced and Not Synced filters are gone: the cloud beside each project already says it. So is Not in a Folder; drag a project onto All Projects to take it out of its folder.

### BUGS, PERFORMANCE

- Greyed-out menu items can no longer be clicked, such as moving the open project to the bin.
- A project taken off the list no longer comes back as a Google Drive project.
- Deleting or moving a folder also moves the projects that are only in Google Drive inside it.
- Pressing Enter on a project's button no longer opens the project as well.

## 0.60.11 · 7 Dec 2026

### FEATURES

- Right-click a project in the Project Manager and choose Move to: put it in one of your folders, make a new folder for it, or pick Location to move the file somewhere else on your computer. Its backups go with it.
- Tools > Reading Speed is simpler: one number, with − and + to change it.

### BUGS, PERFORMANCE

- Menus in the Project Manager now open in front of it, and work.
- Escape closes an open menu without closing the window behind it.
- Menus near the bottom of the window open upwards instead of running off the screen.
- Moving a project into a folder that already has backups of the same name no longer leaves its backups behind.
- Renaming a project in the Project Manager is no longer cut short by a click inside the name.
- Dragging a project onto Not in a Folder takes it out of its folder.
- In a narrow window the Project Manager hides the location column instead of cutting off each project's buttons.
- Press Delete on a project to move it to the bin (press it again to confirm).
- Open no longer opens a project that the folder or search is hiding.

## 0.60.10 · 7 Dec 2026

### FEATURES

- File > Project Manager (Ctrl+Alt+O): every project on this computer and in your Google Drive in one window, wherever it is, each showing whether it is synced.
- Open, rename, move, duplicate, show in Explorer or Finder, open the backups, take a project off the list or move it to the Bin, all from there. A missing project can be located again.
- A rename or move reaches everything: the file and its backups, Open Recent, the open window and Google Drive.
- SYNC ALL sends every project that isn't in Google Drive yet. The cloud beside each project turns syncing on or off for it.
- Folders to organise your projects: make them, nest them, rename them and drag projects onto them. Google Drive keeps the same folders. Deleting a folder keeps its projects.
- Prose shows reading time instead of timecodes: the whole book on a slimmer timeline, and each chapter in the Chapters panel.
- Reading speed is 238 words a minute (the average adult's) unless you change it: click the WPM in the Chapters panel, or use Tools > Reading Speed.

### BUGS, PERFORMANCE

- The timeline finds its place faster on long scripts.

## 0.60.9 · 7 Dec 2026

### FEATURES

- File > Import Word Document: bring in a .docx as prose in the preset you are using, or as a screenplay. STET finds the chapters (from "Chapter 1" lines, Word's headings, chapter numbers or the way headings are set), the title and author, scene breaks, dialogue, block quotes and epigraphs.
- Nothing you wrote is lost in the import: italics, bold, underlining and highlights stay, and Word's comments and footnotes become notes on the words they belong to. Only the formatting changes to suit the preset.
- You can also open a .docx with File > Open or drop it on the window.
- Updates are quieter: a new version is offered in one line above the status bar instead of a window. The same line shows the download and then offers to restart.

### BUGS, PERFORMANCE

- Turning a screenplay into prose (or back) keeps you where you were writing, instead of jumping elsewhere in the document.
- Nothing typed while STET keeps a copy during that change can be lost.
- Choosing a name that is already taken for a new document brings the New window back as you filled it in, instead of opening an untitled document.
- The update's progress bar moves smoothly, and the update button can't be pressed again while STET restarts.

## 0.60.8 · 6 Dec 2026

### FEATURES

- Prose: write novels and essays. Choose Script or Prose under File > New…, or click the SCRIPT / PROSE button at the left of the toolbar.
- Prose has its own elements: Chapter, Prose, Dialogue, Quote, Section, Epigraph and Scene Break. Chapters work everything scenes do: the panel, navigation, numbering.
- Classic presets for novels, manuscripts and essays, set in Times with book margins and spacing. Change the font, size, spacing, first-line indent and justification under Format, always within book standards.
- Book page sizes: the three common trims (5 × 8, 5.5 × 8.5, 6 × 9 inches), plus A4 and Letter.
- A4 Blank Page: a plain A4 sheet with standard margins and no formatting, for simply writing.
- Turning a screenplay into prose (or back) asks first when there is text, reformats it, and keeps a copy in the original form unless you untick it. A blank document switches at once.
- File > Export Book for Print: a print-ready PDF for paperback, hardcover or large print, with mirrored margins sized for the page count, chapters starting on right-hand pages, running heads, front matter and the spine width.
- The Format menu is now arranged in submenus: Text Style, Alignment, Highlight, Notes, and the prose settings.

### BUGS, PERFORMANCE

- The toolbar fits its buttons again after the window is resized narrower and back.

## 0.60.7 · 5 Dec 2026

### FEATURES

- Revise can review a range of pages instead of the whole screenplay: choose them under SCOPE. Only those pages are sent.

### BUGS, PERFORMANCE

- A screenplay file from someone else can no longer make STET save anything outside its own folders, or change how the window looks.
- Updates are only installed from STET's own releases, and only when they match the checksum GitHub publishes.
- Revise's fact checks only search the web; they never open a web address taken from your script.
- Disconnecting Google Drive ends the sign-in at Google more privately.
- Printing keeps its temporary copy of your screenplay in a private folder, removed as soon as it prints.

## 0.60.6 · 5 Dec 2026

### BUGS, PERFORMANCE

- Opening the Google Drive version of a screenplay can no longer be undone by an autosave a moment later. If this version can't be kept in Backups first, nothing is replaced.
- Recover Unsaved Work saves the screenplay you have open before bringing the recovered one back.
- Renaming a screenplay from its title never leaves a copy under the old name.
- You can rename a screenplay by changing only its capitals.
- Notes come with text you copy into another screenplay, and such a file opens without a warning.

## 0.60.5 · 3 Dec 2026

### FEATURES

- See each screenplay’s sync status in the Open Recent flyout as well as the full list.

### BUGS, PERFORMANCE

- The title stays centered beside its cloud, even when sync needs attention.
- Removing a recent screenplay keeps the other rows’ sync indicators intact.

## 0.60.4 · 3 Dec 2026

### FEATURES

- See which screenplays are synced beside their titles and in Open Recent. Click the title cloud to sign in.
- Scene starts stand out on the timeline and in the print page picker. Hover a marked page to see its scene headings.

### BUGS, PERFORMANCE

- Print preview stays centered as you zoom.
- Closing side panels no longer snap back into view at the end of their slide.
- Straight double quotes now lean with italic text.

## 0.60.3 · 27 Nov 2026

### FEATURES

- Google Drive sync. Connect Google Drive from the File menu and your screenplays are kept in a STET folder in your Drive as you open and save them, while still saving on your computer as before. A cloud marks synced screenplays in Open Recent and in the status bar.
- The File menu can open your Google Drive folder, open a screenplay from it, and turn syncing off or on for the screenplay you are working on.
- If a screenplay changed in Google Drive on another computer, STET asks which version to keep. It never overwrites one without asking.
- Print and export: a row of page numbers above the preview. Click a page to print only that one, drag across several, or press ALL.
- The print preview zooms with its − and + buttons or Ctrl and the mouse wheel.
- Revise has a new SCOPE window: choose which elements are reviewed, and leave out any scene of this screenplay.
- Rest the pointer on an underlined suggestion to see it right there, with its explanation and the buttons to accept or set it aside.
- Revise explanations are shorter, especially for grammar.

### BUGS, PERFORMANCE

- Mac: Control-click on selected text opens the menu again.
- Mac: Undo after accepting a suggestion takes back only that suggestion.
- Mac: no scrollbar flashes at the bottom when a side panel opens.
- Escape always closes a window, even after clicking a button that has just turned itself off.

## 0.60.2 · 26 Nov 2026

### FEATURES

- Revise checks facts as well as language. A date, place or other real-world detail found wrong or out of date becomes a Factual Error suggestion, with its source.
- Undo after accepting a suggestion brings the suggestion back. Redo accepts it again.
- The dinosaur grows more slowly: at most once every two days of your streak.

### BUGS, PERFORMANCE

- STET appears sooner when it starts.
- With animations turned off in Windows, going to a note or a timeline mark lands exactly in place.

## 0.60.1 · 13 Nov 2026

### BUGS, PERFORMANCE

- STET uses less memory, and no longer builds it up during a long session.
- No more stray temporary files in STET's settings folder.

## 0.60.0 · 13 Nov 2026

### FEATURES

- Strict Review: a review that leaves your guidelines out and shows everything Claude finds.
- A new Guidelines window, with one tab for every screenplay and one for this screenplay.
- A sentence at the top of the Guidelines window says where your guidelines are taking the review.
- What your guidelines hold back is listed under Held Back, and can be reopened.
- Spelling fixes several selected words at once.
- Without a spelling dictionary, STET offers to download one instead of doing it unasked.

### BUGS, PERFORMANCE

- Your guidelines can no longer hide a clear error.
- Today, the week and the streak follow your computer's clock exactly.
- Reviews use less of your Claude plan.
- Resetting ignored passages no longer clears the words ignored by Spelling.

## 0.59.0 · 9 Nov 2026

### BUGS, PERFORMANCE

- STET reopens your last screenplay at launch, even from a slow drive.
- Capitals come off when a line changes to an element that isn't written in capitals.

## 0.58.0 · 8 Nov 2026

### FEATURES

- When Claude has no usage left, OpenAI Codex can finish the review, if it is installed and signed in.

## 0.57.0 · 6 Nov 2026

### FEATURES

- Tools > Open STET in the Browser: an early version of STET for any web browser, phones and tablets included.
- The dinosaur moves more naturally from one thing to the next.
- The Performance Probe gives a clear score from 0 to 100.

### BUGS, PERFORMANCE

- The Performance Probe is faster, fairer and never freezes the window.
- Typing is lighter on long scripts with spelling on.
- In Focus Mode, the buttons Tab brings up work exactly like the toolbar's.

## 0.56.0 · 5 Nov 2026

### FEATURES

- The View menu says what each option will do: Show or Hide, Turn On or Turn Off.

### BUGS, PERFORMANCE

- A4 pages follow the screenplay standard: a full 1 inch right margin and the page number in its place.

## 0.55.1 · 5 Nov 2026

### BUGS, PERFORMANCE

- In Focus Mode, the element buttons appear only when you press Tab.

## 0.55.0 · 5 Nov 2026

### FEATURES

- The title page slides in and out like the side panels.
- Focus Mode and keyboard shortcuts in Preferences.
- The dinosaur can stay in Focus Mode (View menu).

### BUGS, PERFORMANCE

- Showing or hiding the title page keeps your place in the script.

## 0.54.1 · 3 Nov 2026

### BUGS, PERFORMANCE

- Highlights leave a little room around the words, on screen and on paper.
- Find no longer shifts as you type, and Enter glides to the match.

## 0.54.0 · 31 Oct 2026

### FEATURES

- Clearer highlight colours in both themes.
- Selected text over a highlight shows a deeper shade of its colour.

### BUGS, PERFORMANCE

- Toolbar and menu icons are evenly spaced and centred.

## 0.53.0 · 30 Oct 2026

### FEATURES

- The right-click menu shows the toolbar's icons.
- Words per minute counts only spoken dialogue.
- A cleaner list of Revise guidelines.
- The dinosaur never freezes, and small things drift by now and then.

### BUGS, PERFORMANCE

- Softer yellow and pink highlights.

## 0.52.0 · 30 Oct 2026

### FEATURES

- Five highlight colours, and a Highlight button in the right-click menu.
- Clear Formatting (Ctrl+Shift+Space).
- A toolbar button for the title page.
- Find is a compact box at the top right, marked on the timeline.
- Notes can be filtered by colour, and pinned notes reordered.
- The scene list shows the runtime and words per minute.
- Revise shows each suggestion's scene and page.

### BUGS, PERFORMANCE

- Deleting a note removes its colour too; one undo brings both back.
- Going to a note or timeline mark places the caret without selecting.
- Several editing fixes, and faster jumps in the script.

## 0.51.2 · 26 Oct 2026

### BUGS, PERFORMANCE

- Revise uses much less of your Claude usage.

## 0.51.1 · 25 Oct 2026

### BUGS, PERFORMANCE

- The scene list always shows the open screenplay's scenes.

## 0.51.0 · 25 Oct 2026

### FEATURES

- Double-click a scene in the scene list to rename it.

### BUGS, PERFORMANCE

- Smoother menus, quieter scrollbars.

## 0.50.0 · 25 Oct 2026

### FEATURES

- The right-click menu can change the element type.

## 0.49.0 · 25 Oct 2026

### FEATURES

- Right-click selected text for text style, alignment and a note.
- View > Hide Note Underlines.

## 0.48.0 · 25 Oct 2026

### BUGS, PERFORMANCE

- Going to a note, highlight or timecode lands just above the middle of the window.

## 0.47.0 · 25 Oct 2026

### BUGS, PERFORMANCE

- Highlight colours match on the timeline and in notes.
- Faster jumps in the script.

## 0.46.0 · 25 Oct 2026

### BUGS, PERFORMANCE

- Softer colours for highlights and marks.
- Restore Backup no longer asks twice.

## 0.45.0 · 25 Oct 2026

### FEATURES

- Restore Backup opens the backup as a new screenplay and leaves yours as it is.

### BUGS, PERFORMANCE

- The click that brings STET forward presses nothing.

## 0.44.0 · 25 Oct 2026

### FEATURES

- Notes and highlights share one colour.

### BUGS, PERFORMANCE

- Smoother timeline zoom.

## 0.43.0 · 25 Oct 2026

### FEATURES

- A screenplay opens where you left it.

## 0.42.0 · 24 Oct 2026

### FEATURES

- A note's colour highlights its passage.

### BUGS, PERFORMANCE

- A spelling fix no longer moves the page.

## 0.40.0 · 24 Oct 2026

### FEATURES

- Notes have a colour, a pin and a bin.

## 0.39.2 · 24 Oct 2026

### BUGS, PERFORMANCE

- Check for Updates always finds the newest version.

## 0.39.1 · 24 Oct 2026

### BUGS, PERFORMANCE

- Smoother notices and one hover style everywhere.

## 0.39.0 · 24 Oct 2026

### FEATURES

- A new Restore Backup window, with backups by day.

### BUGS, PERFORMANCE

- A new note no longer loses what you type.

## 0.38.1 · 24 Oct 2026

### BUGS, PERFORMANCE

- Timeline fixes on Windows.

## 0.38.0 · 24 Oct 2026

### FEATURES

- Revise works in any language.
- A redesigned Revise panel and notes panel.

## 0.37.0 · 24 Oct 2026

### FEATURES

- Focus Mode (F11).
- View > Hide Toolbar.
- Revise guidelines that learn from you.

## 0.36.0 · 24 Oct 2026

### FEATURES

- Spelling, with fixes on right-click.
- Side panels can be widened.

## 0.35.0 · 24 Oct 2026

### FEATURES

- A scene's timecode from the timeline.

## 0.34.3 · 24 Oct 2026

### BUGS, PERFORMANCE

- Smaller updates.

## 0.34.2 · 24 Oct 2026

### BUGS, PERFORMANCE

- Stepping with Ctrl moves only the script.

## 0.34.1 · 24 Oct 2026

### BUGS, PERFORMANCE

- No more toolbar flicker while stepping.

## 0.34.0 · 23 Oct 2026

### BUGS, PERFORMANCE

- Saving and renaming fixes.

## 0.33.0 · 23 Oct 2026

### FEATURES

- A scene can have its own timecode.
- The timeline is on by default.

## 0.32.0 · 23 Oct 2026

### FEATURES

- Timeline: hold Ctrl to step one second at a time.

## 0.31.0 · 23 Oct 2026

### FEATURES

- A timecode editor.

## 0.30.0 · 23 Oct 2026

### FEATURES

- Timeline: hold Ctrl and move to step through the script.

## 0.29.0 · 23 Oct 2026

### FEATURES

- Timeline: drag sideways to zoom.

## 0.28.0 · 23 Oct 2026

### FEATURES

- The timeline: the whole script as a strip.

## 0.27.0 · 23 Oct 2026

### FEATURES

- Revise lists suggestions in script order.

## 0.26.0 · 23 Oct 2026

### BUGS, PERFORMANCE

- Pages match Final Draft exactly.

## 0.25.0 · 22 Oct 2026

### FEATURES

- Pages print like Final Draft's.
- Choose which elements Tab steps through.

## 0.24.0 · 22 Oct 2026

### FEATURES

- Paragraph alignment.
- Every shortcut can be changed.

## 0.23.3 · 22 Oct 2026

### FEATURES

- Import Final Draft (.fdx) scripts.

## 0.23.2 · 22 Oct 2026

### BUGS, PERFORMANCE

- Double-clicking a screenplay opens it in STET.

## 0.23.1 · 22 Oct 2026

### BUGS, PERFORMANCE

- Open .stet Files with STET works.

## 0.23.0 · 22 Oct 2026

### FEATURES

- Character names complete as you type.

## 0.22.0 · 21 Oct 2026

### FEATURES

- STET for the Mac.

## 0.21.1 · 21 Oct 2026

### BUGS, PERFORMANCE

- Small fixes.

## 0.21.0 · 21 Oct 2026

### BUGS, PERFORMANCE

- Much smaller updates.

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

- Small fixes.

## 0.19.3 · 21 Oct 2026

### BUGS, PERFORMANCE

- Shorter messages.

## 0.19.2 · 21 Oct 2026

### BUGS, PERFORMANCE

- The speed test no longer counts toward your words.

## 0.19.1 · 21 Oct 2026

### BUGS, PERFORMANCE

- A shorter speed test.

## 0.19.0 · 21 Oct 2026

### BUGS, PERFORMANCE

- Standard page margins, and a clock in the status bar.

## 0.18.5 · 21 Oct 2026

### BUGS, PERFORMANCE

- Renaming finishes on a click elsewhere.

## 0.18.4 · 21 Oct 2026

### BUGS, PERFORMANCE

- Double-clicking the title renames it.

## 0.18.3 · 21 Oct 2026

### BUGS, PERFORMANCE

- No more autocomplete popup.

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

- Open Recent.

## 0.16.7 · 21 Oct 2026

### BUGS, PERFORMANCE

- Weekly view fixes.

## 0.16.1 · 21 Oct 2026

### BUGS, PERFORMANCE

- A day joins your streak when you reach your goal.

## 0.16.0 · 21 Oct 2026

### FEATURES

- Rest days left this week.

## 0.15.4 · 21 Oct 2026

### BUGS, PERFORMANCE

- Revise fixes.

## 0.15.0 · 20 Oct 2026

### FEATURES

- Choose how STET connects to Claude.

## 0.14.0 · 20 Oct 2026

### FEATURES

- Rest days, and grass that grows while you're away.

## 0.13.0 · 20 Oct 2026

### FEATURES

- The dinosaur can use the whole window.

## 0.12.0 · 20 Oct 2026

### FEATURES

- A new icon.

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

- More room for the dinosaur.

## 0.7.0 · 20 Oct 2026

### FEATURES

- Writing statistics and a weekly view (F9).

## 0.6.1 · 19 Oct 2026

### BUGS, PERFORMANCE

- Small fixes.

## 0.6.0 · 19 Oct 2026

### FEATURES

- The writing companion. Suggestions stay until you decide.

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

- Light and dark themes on a schedule.

## 0.2.1 · 19 Oct 2026

### FEATURES

- STET runs as a Windows program.

## 0.2.0 · 19 Oct 2026

### BUGS, PERFORMANCE

- Safer crash recovery.

## 0.1.0 · 19 Oct 2026

### FEATURES

- First version: screenplay formatting, autosave, backups, PDF export, notes and highlights.
