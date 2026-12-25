# Live Workbench workflow

This is what the current Electron app does with a Helix Floor connected over USB. "Live" means the app reads the
unit's own edit buffer and writes edits back to it. The app starts its backend in live mode on every launch; when the
unit cannot be reached it shows the offline demo instead and says why.

Setup (HX Edit data, firmware, libusb/driver) is in [FLOOR-SETUP.md](FLOOR-SETUP.md). The user interface is covered in
the [English manual](guide/manual-en.html) and [French manual](guide/manual-fr.html).

## Starting and staying in sync

1. Close HX Edit completely — it owns the same USB interface.
2. Connect and power the Floor.
3. Start HX Edit Unbound.

The banner names the unit and the loaded preset. If it instead names the demo, the banner's reason is the place to
start: no unit found, HX Edit holding the interface, or a missing USB library.

A status check runs every five seconds. When the preset, edit buffer or modified flag differs from what the app
showed, the app adopts the unit's state and asks the page to load it. This covers a preset switch, a knob turned on
the Floor, or the unit's normalised reading after an app edit. Pressing **File → Reload From Helix Floor** discards
the app's unsaved changes and undo history and reads the edit buffer again.

## What the live session supports

| Action | Current behaviour |
|---|---|
| Select a block | Yes; parameter editing requires the block to be selected in the Workbench |
| Change parameters | Yes, clamped to the parameter's range in the edit buffer |
| Bypass a block | Yes (`@enabled`) |
| Mono / Stereo model version | Yes, where the model has both versions |
| Change a block's model | Yes for amp, preamp, delay and reverb model kinds; other kinds are refused |
| Add a block | Yes in an empty place, limited to the same amp/preamp/delay/reverb model kinds |
| Remove / move a block | Yes, within the two DSP paths |
| Tempo | Yes, 40–250 BPM, applied to the preset and its snapshots |
| Snapshots | Recall; edit existing per-snapshot parameter values and bypass states; rename snapshots |
| Routing | Input/output route words, lane B's own input/output, split type, split/mixer positions |
| Load a preset | Yes from the unit's setlist list, including previous/next |
| Undo / redo | Yes, by re-sending a previous edit-buffer blob; history is cleared by a preset load or reload |
| Save to the stored preset | Yes, after the page's confirmation; this is a flash write |
| Floor look choices | The scene/look shown in the current session can change; saving a look for the Floor is not available |

The "placeable" model kinds are the shapes the session knows how to write into the unit's edit-buffer grid. You can
still select, edit, bypass, remove or move other kinds of block already in the preset.

**Save** writes the edit buffer into the loaded preset's stored slot on the Floor. The confirmation says that undo
does not undo a save.

In this Electron build the **top-bar Save button is intercepted by the preload** and runs **Export Preset JSON**
(the same action as the File menu item). It does not send the flash-save command. In a live session that export
endpoint is not implemented, so the top-bar button reports that the preset could not be exported. The confirmed
flash save is reached from the **Save** control in the **Presets** view (and its **Save, then load** action), which
asks the page's confirmation question. The **File** menu binds Ctrl/⌘+S to **Export Preset JSON** as well. This is
current behaviour, not a substitute for a preset-save instruction.

## What the live session does not do

These are notices or disabled behaviour in the live session; they are not implemented over USB:

- reading, installing, clearing or auditioning NAM captures and IR slots;
- changing NAM capture assignments or dragging captures onto the chain;
- assigning controllers or footswitches;
- Levels scanning/applying, optimization/light versions, the TONE3000 browser, and the Floor art-pack sender;
- renaming a **preset** (snapshot names are supported);
- writing files to the PC (import/export dialog actions use the offline demo session).

The offline demo supports the local library, capture/IR and assignment edits in memory, plus NAM/Helix/preset-JSON
file imports and exports. Anything done there disappears when the session ends. The files and modules for the
unwired tools still exist in the backend for future work, but there is no live command path to them.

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

## Presets and snapshots

The Presets view shows the presets the unit reports for the loaded setlist. Loading a different preset reads its
edit buffer; it ends the previous preset's undo history. Arrows in the top bar move to the previous/next preset.
A preset name edited in the page is not something the current live session can write; only snapshot names are
renamed live.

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
