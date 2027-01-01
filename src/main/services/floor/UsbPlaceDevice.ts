// USB implementation of the stored-place device port. It uses the editor's librarian channel for stored
// preset bytes and the existing editor rename on the same connection; the worker host owns the session.

import type { LiveEditor } from "../../../domain/backend/live";
import {
  CMD_LIB_READ_PRESET,
  CMD_LIB_WRITE_PRESET,
  K_ENTRY_7B,
  K_ENTRY_7C,
  K_ENTRY_7D,
  K_NAME,
  K_PBLOB,
  K_PRESET,
  K_SETLIST,
} from "../../../domain/backend/usb/constants";
import { asciiField } from "../../../domain/backend/usb/names";
import { usbMap } from "../../../domain/backend/usb/types";
import type { PlaceDevicePort } from "./FloorPlaceProtocol";

/** Builds the stored-place device port over a connected editor's librarian channel. */
export function usbPlaceDevice(editor: LiveEditor): PlaceDevicePort {
  return {
    presetNames: (setlist) => editor.presetNames(setlist),
    readPreset: (place) => {
      const answer = editor.librarian?.request(
        CMD_LIB_READ_PRESET,
        usbMap([
          [K_SETLIST, place.setlist],
          [K_PRESET, place.number],
        ]),
      );
      return answer instanceof Uint8Array ? answer : null;
    },
    writePreset: (place, name, blob) => {
      editor.librarian?.request(
        CMD_LIB_WRITE_PRESET,
        usbMap([
          [K_SETLIST, place.setlist],
          [K_PRESET, place.number],
          [K_NAME, asciiField(name)],
          [K_ENTRY_7B, false],
          [K_ENTRY_7C, false],
          [K_ENTRY_7D, 0],
          [K_PBLOB, blob],
        ]),
      );
    },
    renamePreset: (place, name) => editor.renamePreset(place.setlist, place.number, name),
  };
}
