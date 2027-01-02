# Live Workbench workflow

This is what the current Electron app does with a Helix Floor connected over USB. "Live" means the app reads the
unit's own edit buffer and writes edits back to it. The app starts its TypeScript live session when the unit is on
USB; when the unit cannot be reached it shows the offline demo instead and says why. The table below describes the
live toolset, and the default TypeScript session implements all of it: the edit buffer,
save/snapshots/tempo/routing, undo/redo, setlists, preset JSON/`.hlx`, controller/footswitch assignments, TONE3000
selection, User IR slot install/preview/clear, the persistent NAM library view/metadata/import/export/pictures,
optimizer/version training with the training-tools download, Levels, A/B Hear and Floor look/Art packs. The only
Python processes are the slim NAM/audio sidecar and the pinned Floor tool; there is no Python session/HTTP backend.

Setup (HX Edit data, firmware, libusb/driver) is in [FLOOR-SETUP.md](FLOOR-SETUP.md). The user interface is covered in
the [manual](guide/manual-en.html).

## Starting and staying in sync

1. Close HX Edit completely — it owns the same USB interface.
2. Connect and power the Floor.
3. Start HX Edit Unbound.

The banner names the unit and the loaded preset. If it instead names the demo, the banner's reason is the place to
start: no unit found, HX Edit holding the interface, or a missing USB library.

Parameter and bypass edits are sent to the Floor as the gesture happens, one control at a time, rather than as a
whole-preset write when the mouse is released. The app reads the unit's notification stream continuously, so a knob
turned or a preset switched on the Floor is shown without waiting for a manual reload. The five-second status check
remains as a connection banner and as the fallback when notifications are unavailable; it no longer reads the whole
edit buffer on the normal path. Pressing **File → Reload From Helix Floor** discards the app's unsaved changes and
undo history and reads the edit buffer again.

If several changes to one control are still waiting for the worker, only its latest value is sent. Echoes from the
unit confirm the writes without adding undo steps or writing back, and a structural action cancels superseded queued
controls before it sends its full buffer. Returning to a hidden editor window refreshes the page from the unit
instead of replaying stale pending values.

Set `HX_UNBOUND_LIVE_TRACE=1` before launching to print timestamped input, write, notification, push and
renderer-applied stage lines to the log. It is off by default and changes no behaviour.

## What the live session supports

| Action                                | Current behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Select a block                        | Yes; parameter editing requires the block to be selected in the Workbench                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Change parameters                     | Yes, clamped to the parameter's range in the edit buffer                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Bypass a block                        | Yes (`@enabled`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Mono / Stereo model version           | Yes, where the model has both versions                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Change a block's model                | Yes for amp, preamp, delay and reverb model kinds; other kinds are refused                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Add a block                           | Yes in an empty place, limited to the same amp/preamp/delay/reverb model kinds                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Remove / move a block                 | Yes, within the two DSP paths                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Tempo                                 | Yes, 40–250 BPM, applied to the preset and its snapshots                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Snapshots                             | Recall; edit existing per-snapshot parameter values and bypass states; rename snapshots                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Routing                               | Input/output route words, lane B's own input/output, split type, split/mixer positions                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Load a preset                         | Yes from the unit's setlist list, including previous/next; another setlist's names can be looked at without loading                                                                                                                                                                                                                                                                                                                                                                                            |
| Undo / redo                           | Yes, by re-sending a previous edit-buffer blob; history is cleared by a preset load or reload                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Save to the stored preset             | Yes, after the page's confirmation; this is a flash write                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Preset name                           | Rename the stored preset after a Save; snapshot names can be renamed at any time in the edit buffer                                                                                                                                                                                                                                                                                                                                                                                                            |
| Preset JSON                           | Yes: the top-bar Save shortcut and File → Export Preset JSON read the live preset and include its edit-buffer blob; that JSON can be imported back. Demo-format JSON also imports live for the model kinds the session can place                                                                                                                                                                                                                                                                               |
| Helix `.hlx`                          | File → Export Helix File writes an HX Edit `L6Preset` document; Open Helix File (.hlx) clears the old chain and applies the file as model, typed-parameter and bypass edits, verifying the read-back and rolling back a refused step. Paired-cab settings and unnamed trailing values stay at the unit's defaults and are reported. Snapshot values, endpoints and assignments stay the live template's and can still affect the new blocks; review them before saving. Uses the built-in TypeScript converter |
| Floor look and Art packs              | Look choices persist in local settings. Art-pack downloads/cancel/dismiss, Check, Save for the Floor, Send and Apply use the pinned HX Unbound Floor tools (`lib/hx-unbound-floor`) under a hardware lease while the app stays open; the firmware developer file is still required for a transfer and the page says what is missing                                                                                                                                                                            |
| NAM / User IR slots                   | Read/list the 128 slots, verify their content id, upload and clear; put a capture/version on the selected NAM block; preview in slot 128 on IR firmware or a temporary store number on store-capable firmware; install the Pedal/Light versions; persistent NAM library                                                                                                                                                                                                                                        |
| Controller and footswitch assignments | Read the assignment tables; change a parameter's controller, travel and MIDI CC; put a block's bypass on a footswitch; set the footswitch's label, colour and momentary mode; MIDI bypass CC                                                                                                                                                                                                                                                                                                                   |
| Levels                                | Scan the loaded setlist's preset(s) and snapshots through the recorded guitar or NAM input; apply output-Level trims per snapshot; Undo. The measurement routes the inputs to USB 7/8 and the final output to USB 1/2 and puts the routing back afterwards                                                                                                                                                                                                                                                     |
| Optimization / versions               | Make a Pedal, Light 16 or Light 14 version (first use downloads the training tools); the selected NAM block's Version row switches to any version already on the Floor; Hear plays the loudness-matched original/version pair on the PC, original first, reusing a cached pair and refusing an identified Floor output                                                                                                                                                                                         |
| TONE3000                              | Open TONE3000's choose-tone page in the default browser, sign in there, select a tone; the first compatible A2 model is downloaded into the NAM library                                                                                                                                                                                                                                                                                                                                                        |

The "placeable" model kinds are the shapes the session knows how to write into the unit's edit-buffer grid. You can
still select, edit, bypass, remove or move other kinds of block already in the preset.

**Save** writes the edit buffer into the loaded preset's stored slot on the Floor. The confirmation says that undo
does not undo a save.

In this Electron build the **top-bar Save button is intercepted by the preload** and runs **Export Preset JSON**
(the same action as the File menu item). It does not send the flash-save command; in a live session it now reads the
live preset and writes the Workbench preset-JSON file. The confirmed
flash save is reached from the **Save** control in the **Presets** view (and its **Save, then load** action), which
asks the page's confirmation question. The **File** menu binds Ctrl/⌘+S to **Export Preset JSON** as well. This is
current behaviour, not a substitute for a preset-save instruction.

## What the live session still does not do

These are notices or disabled behaviour in the live session; they are not implemented over USB:

- the built-in TONE3000 catalogue/preview (selection uses TONE3000's own page in the browser);

File import/export for `.hlx`/`.hls`/`.hlb` works live as described in the table; a file whose converter
content cannot be placed is refused with notes rather than partly written.

The live session's JSON export and stored-preset rename are current behaviour. Floor Art packs use the pinned
`hx-unbound-floor` submodule; Send/Apply still need the firmware builder's `.live.json` developer file. Without it the
page reports the missing prerequisite, while Check the Floor works from the firmware's identify query. The tool's
sent/look/status contract runs in the developer contract test against the Floor project's stand-in; the read-only
status was also checked on a physical Floor. A real eMMC send is not covered by the offline tests. Save for the Floor,
Send, Apply and Check do not close the app, open a separate send window or relaunch it.

The offline demo keeps its in-memory sample preset and library, capture/IR and assignment edits, and
NAM/Helix/preset-JSON file imports and exports. Anything done there disappears when the session ends. It does not
run the live IR-slot scanner, Levels, the optimizer/training jobs or A/B Hear; a TONE3000 selection is mirrored into
the demo library.

## NAM library and the 128 User IR slots

Open **Library** to read the unit's slots and the library on this PC. The slot list, each slot's name and content id,
and which capture owns it are read directly over USB. The library is persistent:
`%LOCALAPPDATA%\HX Edit NAM\NAM Library` on Windows and
`~/Library/Application Support/HX Edit NAM/NAM Library` on macOS, with the captures and a `catalog.json`.

- **Import** adds `.nam` files to the library. Conversion to the A2 Lite payload is cached on this PC; a capture
  that the bundled converter cannot handle stays in the library and says why.
- **Put on Floor** uses the current firmware's capability decision: a supported capture goes to the capture store (a
  shared store number for compatible Lite versions, or its own number for Full), while no-store or Full-only Lite
  firmware keeps the User IR slot path. A version (Pedal, Light 16, Light 14) goes to its own block model. The preset
  is an edit buffer until you save it. A destination is shown only after the fresh Floor read confirms it.
- **Preview** uploads a capture to slot 128 and puts it on the selected NAM block. Ending it restores the block's
  previous slot and clears slot 128. If slot 128 holds a capture that is not ours, the app asks before replacing it.
- **Slots** lists all used slots, lets you clear one (except a slot the loaded preset still uses), and frees unused
  versions. **Use on block** does not need a new upload if the capture already has a verified slot.
- **Multi-selection** follows the platform's gestures: Ctrl/Cmd-click adds or removes one capture, Shift-click
  selects the visible range, and **Select all shown** targets the current filtered list. Bulk deletion asks first and
  reports each capture separately; bulk User IR placement puts selected captures in free slots only and reports every
  success or failure. **Select all shown** in Floor slots selects the entries currently visible under the slot filter
  and search, and still protects the loaded preset's slots from clearing.
- A slot is matched to a capture by its content id, not by its name. A plain IR in a slot that is not in the NAM
  library appears as an IR, not as a capture.
- **Desktop drops** show one row per offered file. Files with a valid suffix and readable bytes go through the same
  placement path; wrong suffix, malformed content, unreadable paths and a second batch while one is pending are
  visible refusals. A refused NAM capture may remain in the local library as local-only, never as an installed Floor
  capture.

The supported USB operations are list, descriptor, sample read, upload and clear. They implement the Line 6 editor
protocol directly; the project's test suite uses a fake unit and not a physical Floor for these new commands.

## Controller and footswitch assignments

Select a chain block and open **Bypass and controllers**. The page reads the assignment table from the unit's
preset document. You can choose a parameter's controller (expression pedal, Variax, footswitch, MIDI CC, Snapshots),
change its travel, choose its MIDI CC, put the block's bypass on a footswitch, and set that footswitch's label,
colour and latching/momentary mode. The bypass's MIDI In CC is edited separately. These are edits to the preset's
edit buffer; the assignments are not a saved change until the preset is saved.

## Levels

Open **Levels**, record a guitar take (or use NAM's input file), choose the preset range and snapshots, and scan.
The Floor's real inputs are temporarily routed to USB 7/8 and its final output A to USB 1/2; the app restores the
original routing and snapshot after the scan. Nothing is saved by a scan. **Apply** writes the requested trims to
the final output block's Level per snapshot; changing one preset stays in the edit buffer, while a multi-preset
Apply saves the changed presets (the page confirms that). **Undo** puts the previous values back and saves again if
Apply saved. A preset whose lane B has its own output is refused because it cannot be measured through output A.

Levels needs a live unit and its USB audio. It is not available in the in-memory demo. Loudness measurement and audio
I/O stay in the slim NAM/audio sidecar (`numpy`, `sounddevice` and `soundfile`, bundled in the desktop build); session
state, routing, undo records and saved guitar persistence are in the TypeScript session.

## Versions, optimization and A/B

The library's version panel can make a **Pedal** fit (captures whose gear is a pedal), **Light 16**, or **Light 14**
from the original `.nam`. The first such job offers the one-time training-tools download (training Python, PyTorch,
Neural Amp Modeler and helix-lt-nam helpers; about 1.4 GB installed). Jobs run in the background and report progress;
Cancel stops the child process. A generated version stays beside its original and is never substituted silently.

**Hear** renders an original/version pair on this PC at matched loudness and plays both in turn. It uses the last
guitar recorded in Levels, or NAM's input file. It plays the original first and then the version on PC output and
refuses to play when the chosen output is identified as the Floor, asking for PC speakers or headphones instead. A
compatible pair is reused and regenerated when its source, capture, version or relevant setting changes. Stop cancels
rendering and playback; closing the session stops playback and removes partial files. The version panel labels whether
the result is the same, may differ, or was not compared; a fit error is shown as a percentage, not a guarantee of
sound. A/B Hear is live-only; the offline demo withholds it with an explanation.

**TONE3000** opens TONE3000's choose-tone page in the default browser. After you sign in and pick a tone, the first
compatible A2 model is downloaded into the NAM library and can be previewed on the selected NAM block; store-capable
firmware uses a temporary store number. **Save on Floor** sends the frozen audition through the same permanent
placement path and then cleans only the temporary preview. **Replace** lists occupied compatible destinations and
requires the named occupant; it changes only that version. Changing the target block or preset invalidates a pending
commit. The app does not embed the TONE3000 catalogue or the site's audio.

## Floor look and Art packs

The **Floor look** view writes its scene and background choices to `settings.json` and keeps them across launches and
unit disconnects. The **Art packs** tab reads the same state; its download, Send to Floor, Apply now, Check the Floor
now and gear-choice actions are wired to the pinned HX Unbound Floor tool. **Check the Floor now**, **Save for the
Floor**, **Send to Floor** and **Apply now** stay in the running app: the live session releases its USB link under a
hardware lease, runs the tool, and recreates the editor session. The Electron window, its undo history and the rest of
the app stay open; there is no separate send window and no quit/relaunch handover.

Readiness names every missing prerequisite: the pinned `lib/hx-unbound-floor` checkout/tool version, the firmware
builder's `.live.json` developer file, HX Edit's catalog, the app's Python runtime and the USB packages. The path uses
the submodule's `helix-floor/floor/auto/floor_look.py` (set `HX_UNBOUND_FLOOR` to use another checkout). Art-pack
downloads, cancel and dismiss report real progress and outcomes; an incomplete or cancelled pack is never shown as
ready. The repository tests cover the store, readiness, state, pack rows and the Floor tool's stand-in contract with a
fake or stand-in tool; they do not send to a physical Floor.

## Editing workflow

1. Pick a block in the signal chain. Its parameters and options appear below the chain.
2. Open the block's **Model** control to replace it, or click an empty place's **+** to add a block. The picker checks
   the DSP room available on that path. In a live session the add/replace choice is limited as listed above.
3. Use the parameter controls, bypass button and stereo choice. Changes go directly to the unit's edit buffer.
4. Use **Undo** / **Redo** for the edits in this session. Loading another preset or reloading from the Floor clears
   that history.
5. Use the snapshot buttons (and their rename control) to recall and adjust snapshots. Values and bypass states are
   per snapshot where the unit has a snapshot record.
6. When the sound is right, open the **Presets** view and use its **Save** control, then confirm the flash write. The
   app never sends the save command without that confirmation. (The top-bar Save button exports JSON, as described
   above.)

In Classic+, the **Editor** button in the Tools box returns from the open tool to the chain without reloading the
preset, so the selected block, unsaved edits and history remain in place.

## Presets and snapshots

The Presets view shows the presets the unit reports for the loaded setlist. Its setlist tabs read the unit's setlist
names and can show another setlist's preset names without loading; choosing a preset there loads it and makes that
setlist the loaded one. Loading a different preset reads its
edit buffer; it ends the previous preset's undo history. Arrows in the top bar move to the previous/next preset.
A preset name typed in the page is pending until the preset is saved. After the confirmed Save the app sends the
stored-preset rename (HX Edit's own rename operation) and reads the setlist's names back; the Floor's stored name and
this page then show the new name. A stored rename is not an Undo step. Snapshot names are edited in the edit buffer
and remain separate from the preset name.

Snapshots can be recalled and edited in place. A change for a snapshot that is not the current one is made by
briefly recalling it, editing the record and returning, as the page has always described. Renaming a snapshot is an
undoable edit.

## Routing

The chain can have two paths, each with lane B separated by a split and joined by a mixer. The Workbench can change:

- each path's input and output;
- whether lane B has its own input or its own output;
- the split type (A/B, crossover, dynamic, Y);
- where the split and mixer sit along the places.

These writes use the unit's own routing words and grid positions. Invalid positions (for example a split after its
mixer, or a split/mixer inside lane B's blocks) are refused with a notice.

## Reading the result

The DSP figures shown in the chain and the top bar are the app's local estimate: the session sums the load figures
from HX Edit's catalog (and the app's fixed default costs for the NAM engines). This Electron build does not read the
Floor's own live DSP meter, and it does not replace those defaults with the costs the firmware declares in its
identify reply. The figures are a guide for room, not a guarantee that an arbitrary combination will fit. The picker
disables a model it judges not to fit, but loading a capture onto a NAM block can change the engine cost on firmware
that exposes several NAM engines.

## Limits and evidence

The offline test suite covers the live session's message handling with a fake editor: parameters, bypass, models,
add/remove/move, tempo, snapshots, routing, undo/redo, save confirmation, status polling and HX Edit fallback. Tests
do not replace listening tests on a real unit. The target pairing is a Helix Floor with HX Unbound Floor and HX Edit
3.82's catalog; stock firmware, a Helix LT and other firmware builds are not validated by this repository's tests.
