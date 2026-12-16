# Changelog

User-facing changes, newest first. Sparkle release notes are generated from
this file (see Tools/updates/README.md), so write entries for users, not for
reviewers. Internal refactors and test-only changes do not belong here.

## 1.1.14 (19) — 2026-12-16

### Added
- Replies on comments. Open a comment to see its thread and write a reply
  (Return sends, ⌥Return adds a line). Coding agents reply too: through the
  new `reply_to_comment` MCP tool they answer your questions or report what
  they changed and what they did not, attributed to the agent (for example
  "Claude Code"). Built-in Fix leaves the same kind of note on each comment.
  Replies only add text, so agents need no extra permission. Delete any reply
  with the trash button that appears on hover (or right-click); Undo restores it.
- The Comments list shows how many replies a comment has and who wrote last.
  `list_comments` marks threads where you wrote last (`awaitingReply`) and the
  agent brief asks the agent to answer them.
- Hold the mouse wheel button to pan the canvas, like holding Space. It grabs
  anywhere on the canvas, over frames too, and also works in comment mode.

## 1.1.13 (18) — 2026-10-18

### Fixed
- Frames can be dragged again right after leaving comment mode. Placing a
  comment left every frame in comment mode, so after switching back to
  Select their headers and images would not grab until the next edit.
- Keep frame drags active when the pointer leaves the original view, use the
  final mouse-release position, and clear unfinished gestures when the window loses focus.
- Keep link previews and drop targets under the pointer with sidebars and zoom.
- Move the comment editor in the same direction as the pointer.

### Changed
- Show a grab cursor over draggable frame headers and images and a closed hand
  while moving frames or the comment editor.

## 1.1.12 (17) — 2026-10-15

### Changed
- Remember the resolved-comment filter across app restarts and restore the
  chosen visibility for both the Comments list and canvas markers on opening a board.

## 1.1.11 (16) — 2026-10-14

### Added
- Hide resolved comments with the filter button in the Comments header.
  The filter hides both list entries and their canvas pins and area outlines.

### Changed
- Resolved comments are muted when shown, including their list rows, pins
  and area outlines. Reopening a comment restores its normal appearance.

## 1.1.10 (15) — 2026-10-14

### Fixed
- Drag links between frames and resize frames using their handles again.
  Canvas selection no longer intercepts the floating frame controls.
  Dragging on empty canvas still selects frames normally.

## 1.1.9 (14) — 2026-10-14

### Added
- Import PDF pages as individual image frames through Add Frames → Image / PDF,
  or by dropping or pasting PDF files onto the canvas. Choose all pages or ranges
  such as 1–3, 7. Page titles keep the filename and page number. The imported
  images are saved with the board and work after the original PDF is moved or
  deleted. A batch imports together with one Undo; cancelling keeps the board
  unchanged. Supports rotated/cropped pages and visible PDF annotations.

## 1.1.8 (13) — 2026-10-13

### Added
- Save a named test state with each screen: account, test values, light/dark
  theme, launch arguments and preparation actions. Record preparation in the
  native preview, reuse values in actions, and check that the app is ready before
  opening the screen. The device theme is restored when capture ends; failed
  preparation keeps the previous screenshot.
- Start a live preview inside the selected image frame. One native runner streams
  the current iOS or Android screen without saving video or replacing the stored
  screenshot. Changing selection, entering comment mode or hiding/closing the
  window stops the preview. Other frames keep their last screenshots.
- Build and update-install the app before recording or refreshing screens. Choose
  an Xcode project/workspace and scheme, or a Gradle project, module and variant.
  Project builds require separate local permission and preserve installed app data.
- Record iOS and Android screen actions inside Web Frames. Click or swipe the
  device preview and enter text to create a reusable scenario without typing
  element selectors. Review and save the recording, or cancel to keep the old
  action list.
- Refresh selected screenshots or all saved screen recipes in batches of up to
  20, mixing iOS and Android. Review per-screen results and undo successful
  updates together. Cancel before apply keeps all original screenshots.
  Agents can request the same batch with `capture_simulator_frames`.
- Capture Android Emulator screens using the same saved recipes and Refresh
  button as iOS. Supports Unicode text entry, resource ids and protected-screen
  detection. Uses Android SDK/JDK locally, without tapflow or another account.
- Capture iOS Simulator screens inside Web Frames without tapflow or an account.
  Add a screenshot from the Image tab, or bind an existing image to a simulator
  and installed app. Save button taps, waits, text entry, swipes and a deeplink;
  refresh the same frame with Undo, comments and links preserved.
- Agents can run your saved screen recipe with `capture_simulator_frame`.
  Its separate permission is off by default. Xcode and an iOS runtime are required.

## 1.1.7 (12) — 2026-10-13

### Fixed
- Frame drags, resize grips and connection handles keep the coordinates of each
  mouse event, so queued input cannot lose movement.
- Library previews load project styles consistently when started from another
  folder, and show clearer guidance for components that need server providers.
- Undo and Redo of an agent screenshot update are now saved correctly.
  Reopening the board keeps the image you chose, together with its comments,
  original comment screenshots and links.

### Added
- MCP setup walks you through client and board access, tests the connection,
  and preserves existing client settings with a backup. Large MCP lists and
  agent briefs now support bounded pages and continuation cursors. Reconnect
  existing MCP clients after updating: `list_projects` now returns a page object
  with `projects` and `pagination.nextCursor`, instead of a bare array.
- Collect variants in a section, choose a reference from its members, and save
  an agent task. References are marked on the canvas and in the sidebar; MCP
  shares the pool and reference with your coding agent. Supports Undo and Redo.
- Magnetic guides align dragged frames with nearby edges and centers. Hold Option
  to move freely. Screenshot batches form a spaced grid and undo in one step.
- Library previews render Next links and images without requiring the Next router.
- Image frames can store a screen flow (YAML or a file path) and an optional
  deeplink. Choose “Edit screen flow…” in the frame toolbar to save how to
  reach that screen; recipe edits support Undo and Redo.
- The comments MCP shares screen recipes with your coding agent and explains
  how to run the flow, capture a screenshot and update the existing frame.

## 1.1.6 (11) — 2026-10-05

### Added
- Sections, like in Figma: named areas of the canvas such as
  "Onboarding". Press ⇧S (or Arrange › Create Section, or the dashed-square
  button on the alignment bar) to wrap the selected frames in a section; with
  nothing selected, ⇧S lets you draw one by dragging (Escape cancels).
  Drag the section's edges or corners to resize it and drop frames in or
  out — a frame belongs to the section it sits in. Drag the name to move
  the section with its frames, double-click to rename, right-click to
  remove the section (its frames stay). Click a section's name or empty
  area to select it: it gets an accent outline and corner handles, and
  can then be dragged by its area too. Undoable.
- In the layers sidebar a section is a collapsible row with its frames
  listed under it; click the row to select the section's frames.
- Fix, copied comments and the comments MCP tell the agent which section a
  commented frame belongs to.

## 1.1.5 (10) — 2026-10-04

### Added
- Coding agents can replace an image frame with a fresh PNG or JPEG screenshot
  through MCP. Enable “Allow agents to update frame images” in Settings, then
  ask your agent to capture the emulator and update the existing frame.
- Updated screenshots keep the frame's position, size, comments and links.
  Undo restores the previous image; screenshots attached to earlier comments
  remain available for comparison.
- Agents can list frames and read their current images to check the result.

## 1.1.4 (9) — 2026-10-02

### Added
- Tidy Up (⌃⌥T, Arrange menu and the alignment bar), like in Figma: lays
  the selected frames out in an even grid with equal gaps, keeping their
  reading order and roughly their current shape. With fewer than two frames
  selected it tidies the whole board. Undoable.

### Fixed
- A frame's controls (toolbar, link handles, resize grips) are never hidden
  under another frame. They appear while the frame is hovered, selected or
  a link target, and stay above every frame; controls of a covered frame no
  longer show through or catch clicks meant for the frame on top.

## 1.1.3 (8) — 2026-10-02

### Fixed
- Connect Codex now finds the signed-in coding agent bundled with current
  ChatGPT desktop releases. It could incorrectly ask you to install Codex
  even when it was already installed and signed in.

## 1.1.2 (7) — 2026-09-30

### Added
- Area comments, like in Figma: in comment mode, drag across a frame to
  select a region instead of clicking a point. The region is outlined on
  the frame and moves with the page; Fix, copied comments and the comments
  MCP tell the agent the region and the elements inside it.
- Window › Projects (⇧⌘P) shows the project list while projects are open,
  so another project opens in its own window.

### Changed
- In comment mode the hover outline stays inside the frame and follows its
  shape: all four sides are visible for elements larger than the frame, and
  its corners match the frame's rounded bottom.
- The Comments sidebar is a standard list: a circle in the comment's color
  resolves it (as in Reminders), rows show the number, frame and text,
  Copy / Resolve / Delete are in the right-click menu, Reset Comment
  Numbers is under the ⋯ menu, and Fix keeps its accent color with a menu
  button beside it for Copy All, Download Markdown and the agent choice.
- Each additional project window opens slightly offset instead of exactly
  covering the previous one.
- The dock, frame toolbars and comment cards use real Liquid Glass on
  macOS 26 and later.
- The comment card is built from standard controls: a resolve button in
  its title bar (as in Figma), a system menu for Copy and Delete, a plain
  text field with a hint, and a standard Save button (⌘Return).

### Fixed
- Dock buttons (Select, Hand and the rest) respond to every click. The
  canvas could not tell that a click was on the dock, so in Hand mode the
  click started a pan instead of switching tools.
- Clicking a dock button no longer leaves a blue focus ring on it.

## 1.1.1 (6) — 2026-09-29

### Added
- Layer order like Figma: Bring Forward ⌘], Send Backward ⌘[, Bring to
  Front ⌥⌘], Send to Back ⌥⌘[ (Arrange menu).
- File › Reduce Image Sizes… shrinks the screenshots already in a project
  (undoable). A board of 63 iPhone screenshots went from 95 MB to 12 MB.

### Changed
- New screenshots are stored at the size that is actually used: at most
  2048 px on the long side (page captures: 1440 px wide), which is still
  more than coding agents read. Picture frames may be stored as
  high-quality JPEG; comment screenshots stay PNG. Frames keep their size
  on the canvas.
- Panning, zooming and dragging frames are much smoother on busy boards:
  cards move without re-laying out their contents, the dot grid is drawn
  once and slid, dragging updates only the frames and links being moved,
  and links keep their route while zooming until you pause.

### Fixed
- A frame's top corners no longer show gaps under its title bar when the
  dock or a panel overlaps the frame.
- Clicking overlapping frames in comment mode places the pin on the frame
  that is on top.
- Shift- or ⌘-dragging a frame in a selection moves the whole selection;
  Shift/⌘-clicking without dragging still removes it from the selection.

## 1.1.0 (5) — 2026-09-27

### Added
- **Help › Open Sample Project** builds the Northstar sample with a
  reference, so Compare is two clicks away without any setup.
- View menu with every canvas shortcut: Zoom In/Out (⌘= / ⌘-), Zoom to Fit
  (⌘0), Zoom to Selection (P), Select (V), Hand (H), Comment Mode (C),
  Add Frame (F), Show/Hide Sidebar (⌃⌘S), Show/Hide Comments (⌃⌘I),
  Flow / Library (⌘1 / ⌘2).
- Help menu: Getting Started, Keyboard Shortcuts, Open Sample Project,
  Release Notes.
- File › Open… and Open Recent.
- One explicit approval per project folder before Web Frames runs its dev
  server, builds Library previews or sends its source to Codex. Settings
  lists approved folders with Revoke and Revoke All.

- Choose the coding agent in Settings: Codex or Claude Code, each with an
  optional model. Compare and Fix comments work the same way with either,
  through its own saved sign-in and the same read-only guard rails; buttons
  and messages use the chosen name ("Fix with Claude").

- Align & Distribute is a row of icon buttons above the selection instead of
  a menu, with Figma's shortcuts: ⌥A ⌥H ⌥D (left, horizontal centers,
  right), ⌥W ⌥V ⌥S (top, vertical centers, bottom), ⌃⌥H ⌃⌥V (distribute).
  The same commands are in the new Arrange menu.

- Link bends can be moved: drag a middle segment of a connector along its
  axis; the route keeps your bends when frames move. Double-click the link
  to go back to automatic routing. Undoable.
- Fix's menu chooses the agent to send comments to (Codex or Claude Code);
  the button follows the choice.

### Changed
- Image frames no longer show the desktop/mobile presets, which only apply
  to live pages.
- Distribute buttons appear from three selected frames instead of sitting
  greyed out.
- The comments panel button uses a conversation icon; comment mode uses a
  single "add comment" bubble.
- Compare's settings popover lists coding agent, source folder, sample
  project and run evidence as labeled rows with plain buttons.
- Projects are saved as packages: a `.webframes` item that holds
  `document.json` and an `images/` folder. Screenshots are stored once as
  image files instead of base64 text, so projects are smaller and saving
  does not rewrite unchanged images. Projects from 1.0.1 open as before and
  are converted on the next save; 1.0.1 cannot open converted projects.
- Settings no longer shows OpenAI, Anthropic and Gemini key cards: no
  feature uses those keys yet. Saved keys stay in Keychain.
- New Frame moved from ⌘T (the system Fonts shortcut) to ⇧⌘N.
- Pan and zoom stay smooth on boards with many comments and links:
  trackpad updates are applied once per display frame, and link routes are
  reused while panning instead of being searched again.
- The Start window opens instantly even with large projects.
- Only the newest sample project folder is kept on disk.

- A project saved by a newer Web Frames is refused with an explanation
  instead of being opened and re-saved in an older format.

### Removed
- The hidden local-folder frame source (`wf-local://`). It had no UI, and
  its file handler was reachable from every web frame. Old frames that used
  it show "Unsupported source".

### Security
- Fix with Codex asks a second time before changing `package.json`, build
  configs, PostCSS or tsconfig files, never reads credential-like files, and
  lists every file it sent in the review. Frame URLs sent to Codex lose
  passwords and token parameters.
- Frames load only http(s), GitHub and image sources; a shared project can
  no longer show local files. Only the page itself (not embedded iframes)
  can talk to Web Frames, with size limits.

- Run evidence (screenshots, page structure, source before/after) moved
  to one owner-only folder, keeps the 20 most recent runs for at most 30
  days, and can be cleared in Settings. The Codex connector deletes each
  job's source snapshot as soon as the job ends.

### Fixed
- Projects saved in the new format open from the Start window even when an
  older Web Frames is still installed; open errors now say why.
- The toolbar's comments-panel and Settings buttons work again; clicks in
  the toolbar no longer start a selection on the canvas underneath.
- Image frames move when dragged by the picture, not only the header; this
  no longer pulls out a copy of the image that lands as a duplicate frame.
  The cursor over the header stays steady.
- Dropped images land where you release them, pasted images in the middle
  of the visible canvas, and both are selected.
- Compare and Fix explain that a coding agent must be connected and offer
  to open Settings, instead of opening Settings unasked.
- Typing a space in the GitHub tab's owner or repository field no longer
  crashes Web Frames.
- The Library preview server starts even when its usual port is taken.
- Comment pins land where you click on narrow (mobile) frames and at any
  zoom level; they were offset vertically.
- A project or source folder that was moved or renamed is found again and
  remembered under its new path instead of being lost after relaunch.
- New Frame from the menu did nothing.
- Closing a project now releases its web views, and the dev server and
  Library helper stop even if Web Frames quits unexpectedly.
- Project map routes and component pages were wrong when the project folder
  was reached through a symbolic link.

## 1.0.1 (4) — 2026-09-23

- More resilient Library: component errors stay in their own previews,
  missing sample data is explained, previews can be retried, and Refresh
  restarts the built-in preview server.
- Arrange frames together: select with Shift/⌘-click, a selection rectangle
  or ⌘A; move, align, distribute and delete a group with Undo.
- Optional comment resolution through MCP: enable “Allow agents to resolve
  comments” in Settings › Claude · MCP to let local agents resolve or reopen
  comments in an open project. Off by default; changes record their author
  and time and support Undo.
