# Connecting a Helix Floor

HX Edit Unbound is a **standalone** desktop app. It is not a launcher for HX Edit and does not inject into it. The
only thing it takes from Line 6 HX Edit is its installed data:

- the model catalog (`HelixModelDefs.bin`, `HX_ModelCatalog.bin`, `HelixControls.json`, `Helix.sym`);
- on macOS, HX Edit's `libusb-1.0.0.dylib`, used for the USB link;
- on Windows, the Line 6 USB driver installed with HX Edit.

You do not need to start HX Edit at any point. In fact you must not have it open while HX Edit Unbound uses the USB
interface.

For the exact files still read from HX Edit and what has moved to the app's own model art, see
[HX Edit dependencies](DEPENDENCY.MD).

## 1. What you need

| Component | What is required |
|---|---|
| Desktop app | HX Edit Unbound for macOS or Windows, from the project's Releases page |
| HX Edit | Official Line 6 HX Edit **3.82** installed. HX Edit itself stays closed. |
| Helix | A Helix Floor connected by USB |
| Firmware | [HX Unbound Floor](https://github.com/Suddl3/hx-unbound-floor) for NAM blocks and their declared DSP costs |
| Optional | A TONE3000 Publishable Key, if you want to store one from the Workbench menu |

The code also recognises a Helix LT USB product ID. This build has been tested against a Helix Floor; other units
and other firmware builds have not been validated. Do not flash another unit's firmware.

## 2. Install the pieces

1. Install **HX Edit 3.82** in its usual folder:
   - macOS: `/Applications/Line6/HX Edit.app`
   - Windows: `C:\Program Files (x86)\Line6\HX Edit`
2. Install **HX Edit Unbound** (`.dmg` on macOS, NSIS `.exe` on Windows).
3. Start HX Edit Unbound once and let it find (or ask you to select) HX Edit's `res` folder. This is remembered in
   the app's `desktop.json`.
4. On macOS, confirm that `HX Edit.app/Contents/MacOS/libusb-1.0.0.dylib` exists; it comes with HX Edit 3.82. On
   Windows, confirm the Line 6 USB driver is installed.

## 3. Firmware

Firmware is **not** included with HX Edit Unbound. HX Unbound Floor is a separate community project. Follow its
installation and recovery instructions, and use the firmware build that matches your unit. Flashing modified
firmware is at your own risk.

The app asks the unit which NAM blocks it provides (the HX Unbound identify command `0x4f`). A firmware that answers
that query lets the app offer the NAM block identifiers and costs the firmware declares. The current app also knows
the four HX Unbound Floor NAM block IDs. Without compatible firmware the Workbench can still edit ordinary Helix
models, but NAM editing is not available.

The catalog read from HX Edit 3.82 still supplies the stock model definitions; HX Unbound Floor supplies the NAM
blocks. This is why both are needed for the intended setup.

## 4. Start a live session

1. Quit **HX Edit** completely. It holds the Helix USB interface while it runs.
2. Connect the Floor by USB and switch it on.
3. Start **HX Edit Unbound**.

The app always starts its backend in live mode. With the unit reachable it opens the preset that is on the Floor and
the banner at the top of the Workbench shows something like:

```
LIVE · Helix Floor · setlist 1 · preset 1 · US Double Nrm
```

If no unit answers, or HX Edit has the interface, the app keeps the in-memory demo preset and the banner states the
reason. Close HX Edit and restart HX Edit Unbound to try again.

While the Workbench is live, a five-second status check reads the unit's current preset and edit buffer. A preset
switch, a knob move or another edit made on the Floor is then adopted by the page. Edits made in the app go to the
edit buffer; the stored preset changes only when you use the **Presets** view's **Save** and confirm the flash write.
The top-bar Save button in this Electron build runs preset-JSON export instead.

## 5. Good to know

- **Save is a flash write.** The app asks before saving to the preset's stored slot. Undo in the Workbench does not
  undo a saved preset.
- **The live session now manages the NAM/IR slots.** Library reads/verifies the 128 User IR slots and installs,
  previews or clears captures; Bypass and controllers edits assignments; Levels and the version optimizer are wired.
  The Pedal/Light blocks need firmware that declares them. A TONE3000 selection opens the site in your browser.
- **The offline demo is still an in-memory sample.** Its preset, seeded capture library and edits are not the live
  unit's data, and it does not run the live IR scan, Levels or the training jobs.
- **Close HX Edit before the app, not after.** Both programs use the same USB interface on interface 0.
- **Logs and the remembered catalog folder** are under `~/Library/Application Support/HX Edit Unbound/` on macOS and
  `%APPDATA%\HX Edit Unbound\` on Windows.
- **Developer builds** can override the catalog folder with `HX_EDIT_UNBOUND_RESOURCES` and the Python interpreter
  with `HX_EDIT_UNBOUND_PYTHON`. The normal packaged app bundles its own Python.

## 6. If the live session does not open

| Message / symptom | What to check |
|---|---|
| The banner says HX Edit is holding the interface | Quit HX Edit (including its tray/agent process) and restart HX Edit Unbound |
| No unit found | Check USB, the Line 6 driver on Windows, and the cable/port |
| macOS reports a missing libusb | Reinstall HX Edit 3.82; the app looks beside the selected `res` folder for `Contents/MacOS/libusb-1.0.0.dylib` |
| Windows mentions `pyusb` or `libusb` | Use the bundled build, which includes `libusb-package`; for a checkout run `npm install` again |
| The catalog is reported missing | Point the app at the folder containing the three catalog files, or set `HX_EDIT_UNBOUND_RESOURCES` |
| The app exits at startup | Read the last lines of `logs/desktop.log` in the app's data folder |

More detail on which live actions are implemented is in [FLOOR-WORKFLOW.md](FLOOR-WORKFLOW.md). Installation and the
full UI are covered in the [English manual](guide/manual-en.html) and [French manual](guide/manual-fr.html).
