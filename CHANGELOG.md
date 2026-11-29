# Changelog

All notable changes to Open Source Canvas. Newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.3.0] - 2026-11-28

### Changed
- **A calmer board that follows the theme.** The canvas is a soft grey with light, widely spaced dots in Bright mode, and near-black with light-grey dots in Night mode, instead of bright white with dense dark dots. Card titles, outlines and controls switch ink with the theme. The top bar is a set of floating islands with an animated border beam, live status pulses, polished tooltips and a responsive icon-only mobile mode.
- **Consistent sizes across the chrome.** The top-bar islands, bottom toolbar and zoom control share one scale: 1px borders, the same corner radii, 36px controls, 13px labels and 16px icons.
- **Readable generation cards.** Text inside a card uses one font and one scale (13px title, 12px prompt, 11px settings), so the settings row is no longer monospace and the Generate button is easier to hit. `@` reference chips in a prompt show the whole name (Actor, Car, Scene) instead of being cut off.
- **Selecting a generation card** opens its prompt directly under the image, as one card with a single outline.
- **Drag-selection picks everything it touches.** A selection box no longer has to cover a whole card. The box drawn around a multi-selection hugs the cards and their labels, with more room at the sides, and fades in instead of popping.
- **Group frames fit their cards.** Creating a group, refitting it and every Layout option leave even padding around the cards including their labels, and even gaps between them; an open prompt panel or an old saved size no longer makes the frame too tall. A new group frame fades in.
- **Marketing Studio opens with its cards spaced apart.** Its portrait references no longer overlap.
- **Reference and media nodes.** Photos and videos keep their native aspect ratio, show their name above a square media card, and get a hover-only black outline. Clicking one highlights it, animates its wires, and no longer opens the inspector. Tags are available from the top-right; the connect plus only appears on hover or selection.
- **Media actions and selection.** One black banner above the primary selection offers Expand, Download, Group and generation settings. Expand opens the selected media in a centered grid; multi-select draws an automatic frame around the visible cards. Alignment guides snap nodes magnetically to nearby edges and centres.
- **Groups.** Groups are named `Collection 01`, `Collection 02`, etc., and can be renamed. A group tag applies to every member asset; the group banner contains Ungroup and Layout controls; layouts include Grid, Auto (which preserves an existing row or column), Arrange horizontally and Arrange vertically. The frame can be resized independently from its children, nodes dragged outside leave the group, and nodes dragged back inside rejoin it. Groups do not open the inspector.
- **Asset library.** Search, filter, grid/list views and multi-select work with a compact tag row that includes None. Multi-select hides the preview, entering it closes an open preview, and tag/rename/download actions write through to the underlying asset. Ungrouped assets are not indented under group sections.
- **Template and generation cleanup.** Model outputs and output nodes use the same clean media card. The Music Video template ends on the `LTX-2.5` card instead of a duplicate delivery node, and fresh unnamed generations receive sequence names such as `LTX_2.5_001`.
- **Sharper uploads.** Large images are normalized to 2560px WebP at higher quality, while small images keep their original bytes.
- **The theme follows your system by default.** The app starts in your system's light or dark setting and switches with it. The theme button cycles Auto, Bright and Night; choosing Bright or Night pins it. A choice saved by an earlier version is kept.
- **Credits are gone.** Nothing is metered when you run locally, so the credit counter, the cost on the Generate button and the "Needs N credits" block are removed. The Generate button and the Models page show a run-time estimate instead.
- **The Models page is simpler.** One title, grouped Local and API, the run-time estimate and a single action per model ("Use model", or "Install" when ComfyUI cannot find its files).

### Fixed
- **Clicking below a generation card no longer opens its prompt.** A media card used to keep an invisible, clickable area below the image after being resized with its prompt open.
- **Selecting several cards draws one line per card.** The extra outline and the dotted inner rectangle are gone.
- **Asset library edits stick.** Changing a colour tag in the **…** menu updates the card mark and the active swatch immediately; renaming updates the shelf record, the canvas node title and label, and its `@` mention; downloading from the card menu or a multi-selection starts inside the click gesture so browsers keep the file.
- **The canvas top bar fits on narrow screens.** Controls collapse to icons and the overflow is clipped instead of letting the browser scroll the canvas sideways, so the asset dock stays at the left edge on phones.
- **A render no longer spins forever when ComfyUI closes.** If ComfyUI cannot be reached for 20 seconds during a render, or forgets the job (it restarted, or the job was removed elsewhere), the node fails with a message saying so instead of waiting for the timeout.
- **Long renders are not abandoned.** The render timeout is 90 minutes instead of 10, so big video models finish; a dead ComfyUI is caught by the check above.
- **Failed renders say what broke.** The node shows ComfyUI's own node error (for example `KSampler: CUDA out of memory`) instead of "check the ComfyUI console".
- **The app can connect to a stock ComfyUI again.** It sent a custom request header that ComfyUI's `--enable-cors-header` setup rejects, so the page showed "ComfyUI offline" even with ComfyUI running. The header is now only sent to our own gateway or a remote server.
- **Reactions** now go onto the selected node. Press Reactions and the reaction rides on your cursor: click the canvas or a node to place it (the palette changes which one), or pick an emoji with a node selected to put it on that node's border. Further reactions wrap around the node clockwise.
- **Reactions and comments can be dragged.** A reaction dropped on a node pins to it and follows it when the node moves; dropped on empty canvas it floats free.
- **Comments** open in a small card next to their pin (instead of the top-right panel), including right after you leave one. The pin and the new-comment box can be dragged. A comment left on a node, or dropped on one, pins to it and follows it when the node moves.
- The **Anchor preview** in the inspector shows the whole image or video instead of a cropped one.
- The side panel shows the whole output (image or video) of an output node and of a generation node, at its own shape, instead of a cropped strip.
- A **source clip** on a node (the Recreate template) plays while the pointer is over it, and shows a play icon at the bottom right otherwise. The Recreate prompt now uses `@Source`, `@Product` and `@Avatar` references like the other templates.
- The **output node** shows the whole result at its own shape instead of a cropped one, with its aspect ratio and size in pixels under it (for example `3:4 · 1152 × 1536`). Its bottom-left tag is an image or video icon, and a reference that has a picture no longer has a dashed outline or a Replace button on the node (use Replace reference in the side panel), and the side panel no longer has an "Anchor" heading.
- **Model pickers** only offer models of the node's type: image nodes list image models, video nodes list video models.
- **Resolution, aspect ratio and the number of generations now reach ComfyUI.** Resolution and aspect set the size of the render (image: 512, 768 or 1k as a pixel budget; video: 480p or 720p as the short side). Before, the resolution and the count were ignored. With "Number of generations" above 1, each one is its own render with its own seed, and all of them go to the node's History strip. A resolution the model does not offer falls back to its first one.
- **Edges stay put when you click a node.** The node grows to show its prompt, but its connection points keep their place, so the edges no longer slide down.
- **Panning over a node.** Scrolling or two-finger panning now moves the canvas when the pointer is over a node's prompt box or its controls. The prompt box still scrolls its own text when it has more than fits.
- **The side panel stays closed once you dismiss it.** Clicking or typing in a node no longer reopens it; the expand button at the bottom right of the node brings it back.

### Added
- **Asset library.** An **Assets** button in the canvas top bar opens a left dock with everything on the canvas (references and rendered results) or the whole shelf. Search it, filter by image/video, canvas group or colour tag, switch between grid and list view, collapse groups, and select several cards at once. Clicking a card pans and zooms the canvas to its node and opens a small floating image-only preview tooltip to the right of the dock without resizing it; a second click deselects it, and a double-click clears it without duplicating. Each card has a **…** menu with Duplicate, Reference and connect to… (Text, Image or Video), Add to chat, Focus on canvas, Rename, Download and Delete; hovering is a plain highlight, empty selection checks appear only in multi-select mode, a single selection is highlighted without a number, and switching that selection into multi-select numbers it 1 (numbers then count up for every card added). Turning multi-select off again clears the selection and returns the library to its starting state. The bulk selection bar offers **Reference and connect to…**, **Duplicate to canvas**, **Download**, **Delete** and **Cancel**; **Add to chat** and **Timeline** are marked as coming soon. Deleting a generated result clears its output but keeps the generation node; deleting a reference removes the node. Colour tags are stored by media URL so the canvas copy and library copy stay in sync, and asset tags persist with the workspace.
- **Prompt guide.** A **Prompt guide** button in the canvas top bar opens a drawer with quick prompting rules for each model: what it is good at, three or four rules, an example prompt you can copy, and common mistakes. It opens on the selected node's model, and sits on the left so the generation panel stays visible while you write. The tips live in `src/lib/promptGuide.ts`.
- **Adding a local model** is documented in [docs/ADDING_MODELS.md](docs/ADDING_MODELS.md).
- **Queue, progress and cancel.** A **Queue** button in the canvas top bar opens ComfyUI's queue: the running job with its phase, step (`Rendering · step 12 of 20`), progress bar, elapsed time and **Cancel**, the waiting jobs with **Remove**, and **Cancel all**. Jobs queued from the ComfyUI page are listed too. A rendering node shows the same progress and its place in line, with an **×** that cancels just that node; a cancelled node goes back to idle instead of showing an error. Step counts come live from ComfyUI's WebSocket. On a shared server that keeps its queue private, the panel says so and nodes still show their state and can be cancelled. See [docs/COMFYUI_RUNTIME.md](docs/COMFYUI_RUNTIME.md#queue-progress-and-cancel).
- **Reactions**: a palette of 16 (hearts in every colour, 🔥, 👍, 😂 and more). Click a placed reaction to change it; double-click it to remove it.
- **Rename a generation**: double-click its title at the top left of the node, type a name, press Enter. The tag at the bottom left of the preview is now just an image or video icon.
- **Local models**: Wan 2.2 TI2V 5B (text and image to video, up to 720p at 24 fps) and Pika H3 Flex. A local model whose files ComfyUI cannot see shows an INSTALL badge; picking it, or running a node that uses it, opens the files to download, the folder for each, and a Check again button. Pika H3 Flex is listed with the files from ComfyUI's guide (no custom node; ComfyUI 0.43.2 or newer for text to video) but runs from ComfyUI's own Pika H3 Flex template; this app has no workflow for it yet.

## [0.1.1] - 2026-10-30

### Added
- **Online demo on GitHub Pages**, with ComfyUI offline and a "demo only" notice. Canvases, nodes, prompts and `@` references work; Run draws placeholder artwork. Build it with `npm run build:pages`. ([#12](https://github.com/raph651/open-source-canvas/pull/12))
- The online demo lists every model, including the API ones (Seedance 2.5, Seedream 5.0 Pro, ...). ([#13](https://github.com/raph651/open-source-canvas/pull/13))

### Fixed
- The demo notice strip no longer covers the top of the page. ([#13](https://github.com/raph651/open-source-canvas/pull/13))

## [0.1.0] - 2026-10-29

### Added
- Music Video and Marketing Studio templates reference their images with `@` mentions. ([#10](https://github.com/raph651/open-source-canvas/pull/10), [#11](https://github.com/raph651/open-source-canvas/pull/11))
- Variation control, a visible seed and a clearer History strip. ([#7](https://github.com/raph651/open-source-canvas/pull/7))
- A random seed by default, and every render is kept in History. ([#6](https://github.com/raph651/open-source-canvas/pull/6))
- 1080p demo video and a day-theme board in the README. ([#8](https://github.com/raph651/open-source-canvas/pull/8), [#9](https://github.com/raph651/open-source-canvas/pull/9))

### Fixed
- Result polling and output viewing now work when the server needs an access key. ([#5](https://github.com/raph651/open-source-canvas/pull/5))

## Initial release

- Open Source Canvas: an open-source node canvas for image and video generation on ComfyUI.
