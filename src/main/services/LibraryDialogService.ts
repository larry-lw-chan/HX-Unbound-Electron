// The Workbench's files inside the app: the library's NAM captures and pictures, the preset JSON, and Helix HLX/HLS/HLB
// containers. Electron's dialogs pick the files and this process talks to the backend: the page never reads a file
// itself. Free of Electron imports so node --test can drive it with fakes.

import fsp from "node:fs/promises";
import path from "node:path";

import type { DropRequest, LibraryChoice } from "../../shared/ipc/contracts";
import type { ServerMessage } from "../../shared/protocol/messages";
import {
  attachmentName,
  collectNamFiles,
  DROPPED_FILES,
  MAX_DROP_FILES,
  MAX_HELIX_BYTES,
  MAX_IMPORT_BYTES,
  MAX_NAM_FOLDER_FILES,
  messagesFrom,
  notice,
  PICTURE_SIZE,
} from "./libraryFiles";
import type {
  DialogAdapter,
  ILibraryDialogService,
  LibraryOptions,
  NativeImageAdapter,
  NativeImageLike,
  OpenDialogOptions,
  SaveDialogOptions,
} from "./LibraryDialogTypes";
import { chooseRoute } from "./LibraryChooseRouting";
import { chooseFavouritesFile } from "./LibraryFavouriteDialogs";
import { choosePresetFileDialog } from "./LibraryPresetFileChoices";
import { chooseBackupDialog } from "./LibraryBackupDialogs";
import { LibraryTransport } from "./LibraryDialogTransport";

export type {
  DialogAdapter,
  FileFilter,
  ILibraryDialogService,
  LibraryOptions,
  NativeImageAdapter,
  NativeImageLike,
  OpenDialogOptions,
  SaveDialogOptions,
} from "./LibraryDialogTypes";

export class LibraryDialogService implements ILibraryDialogService {
  private readonly dialog: DialogAdapter;
  private readonly nativeImage: NativeImageAdapter;
  private readonly window: unknown;
  private readonly transport: LibraryTransport;

  /** Initializes the LibraryDialogService instance and its dependencies. */
  constructor({
    dialog,
    nativeImage,
    baseUrl,
    window = null,
    fetchImpl = (...args) => fetch(...args),
  }: LibraryOptions) {
    this.dialog = dialog;
    this.nativeImage = nativeImage;
    this.window = window;
    this.transport = new LibraryTransport(fetchImpl, baseUrl);
  }

  /** Implements the `choose` operation. */
  async choose(choice: LibraryChoice): Promise<ServerMessage[]> {
    if (!choice || typeof choice !== "object") return notice("Invalid file request.");
    const route = chooseRoute(String(choice.kind ?? ""));
    if (route === "nam") return this.importNam();
    if (route === "namFolder") return this.importNamFolder();
    if (route === "picture") return this.importPicture(choice.id);
    if (route === "export") return this.exportCapture(String(choice.id ?? ""));
    if (route === "exportPreset") return this.exportPreset();
    if (route === "exportHls") return this.exportHls();
    if (route === "openNative") return this.openNative();
    if (route === "favourites") return chooseFavouritesFile(this.dialog, this.window, choice);
    if (route === "presetFiles") return choosePresetFileDialog(this.dialog, this.window, choice);
    if (route === "backup") return chooseBackupDialog(this.dialog, this.window, choice);
    if (route === "unavailable") return notice("That file dialog is not available yet.");
    return notice("File dialogs are not available in this view.");
  }

  /** Imports the dropped. */
  async importDropped(request: DropRequest): Promise<ServerMessage[]> {
    const drop = this.dropTarget(request);
    if (typeof drop === "string") return notice(drop);
    const files = Array.isArray(request?.paths) ? request.paths.filter((file) => typeof file === "string" && file) : [];
    const unresolved = Array.isArray(request?.unresolved)
      ? request.unresolved.filter((file) => typeof file === "string" && file)
      : [];
    if (!files.length && !unresolved.length) return notice("No files were dropped.");
    if (files.length + unresolved.length > MAX_DROP_FILES)
      return notice(`Too many files were dropped; add at most ${MAX_DROP_FILES} at a time.`);
    const messages = unresolved.flatMap((name) =>
      notice(`${name}: its desktop path could not be resolved, so it was not imported.`),
    );
    for (const file of files) messages.push(...(await this.importDroppedFile(file, drop)));
    return messages;
  }

  /** Reads one desktop file once, validates its suffix/size, and sends those exact bytes to the drawer's route. */
  private async importDroppedFile(
    file: string,
    drop: { route: string; extension: string; label: string },
  ): Promise<ServerMessage[]> {
    const name = path.basename(file);
    if (path.extname(name).toLowerCase() !== drop.extension)
      return notice(`${name}: only ${drop.label} can be imported here.`);
    try {
      const stat = await fsp.stat(file);
      if (!stat.isFile() || stat.size === 0) return notice(`${name}: the file is empty or unreadable.`);
      if (stat.size > MAX_IMPORT_BYTES) return notice(`${name}: the file is too large to import.`);
      return await this.transport.uploadBytes(name, drop.route, await fsp.readFile(file));
    } catch (error) {
      return notice(`${name}: ${(error as Error).message}`);
    }
  }

  /** Collects the NAM. */
  async collectNam(folder: string, found: string[] = [], limit: number = MAX_NAM_FOLDER_FILES): Promise<string[]> {
    return collectNamFiles(folder, found, limit);
  }

  /** Implements the `uploadNamFiles` helper in the library dialog service module. */
  async uploadNamFiles(filePaths: string[]): Promise<ServerMessage[]> {
    return this.transport.uploadFiles(filePaths, "/api/library/import", ".nam", ".nam captures");
  }

  /** Imports the NAM. */
  async importNam(): Promise<ServerMessage[]> {
    const files = await this.open({
      title: "Import NAM captures",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "NAM captures", extensions: ["nam"] }],
    });
    return files ? this.uploadNamFiles(files) : [];
  }

  /** Imports the NAM folder. */
  async importNamFolder(): Promise<ServerMessage[]> {
    const folders = await this.open({
      title: "Import every .nam file in this folder and its subfolders",
      properties: ["openDirectory"],
    });
    if (!folders) return [];
    const files = await this.collectNam(folders[0] as string);
    return files.length ? this.uploadNamFiles(files) : notice("That folder has no .nam files.");
  }

  /** Imports the picture. */
  async importPicture(id: string | undefined): Promise<ServerMessage[]> {
    const files = await this.open({
      title: "Choose a picture",
      properties: ["openFile"],
      filters: [{ name: "Pictures", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] }],
    });
    if (!files) return [];
    const image = this.nativeImage.createFromPath(files[0] as string);
    if (image.isEmpty()) return notice("That image could not be read.");
    const small = this.shrink(image);
    return this.transport.postJson("/api/library/picture", { id, data: small.toPNG().toString("base64") });
  }

  /** Exports the capture. */
  async exportCapture(id: string): Promise<ServerMessage[]> {
    if (!/^[0-9a-f]{64}$/.test(String(id || ""))) return notice("That capture cannot be exported.");
    const response = await this.transport.get(`/api/library/${id}.nam`);
    if (!response.ok) return notice("The capture could not be exported.");
    const data = Buffer.from(await response.arrayBuffer());
    const target = await this.save({
      title: "Export the capture",
      defaultPath: attachmentName(response.headers.get("content-disposition")) || "hx-demo-capture.nam",
      filters: [{ name: "NAM capture", extensions: ["nam"] }],
    });
    if (!target) return [];
    await fsp.writeFile(target, data);
    return notice("Capture exported.");
  }

  /** Opens the native. */
  async openNative(): Promise<ServerMessage[]> {
    const files = await this.open({
      title: "Open a Helix file",
      properties: ["openFile"],
      filters: [{ name: "Helix preset, setlist or bundle", extensions: ["hlx", "hls", "hlb"] }],
    });
    if (!files) return [];
    const data = await fsp.readFile(files[0] as string);
    if (!data.length || data.length > MAX_HELIX_BYTES) return notice("Invalid or oversized Helix container.");
    return this.transport.postBytes(
      `/api/native/import?name=${encodeURIComponent(path.basename(files[0] as string))}`,
      data,
    );
  }

  /** Imports the JSON. */
  async importJson(): Promise<ServerMessage[]> {
    const files = await this.open({
      title: "Import a preset JSON",
      properties: ["openFile"],
      filters: [{ name: "HX Edit Unbound preset JSON", extensions: ["json"] }],
    });
    if (!files) return [];
    let document: unknown;
    try {
      document = JSON.parse(await fsp.readFile(files[0] as string, "utf8"));
    } catch {
      return notice("Import refused: the JSON file is not valid.");
    }
    const messages = await this.transport.postJson("/api/preset", document);
    if (messages.some((message) => message && message.type === "notice")) return messages;
    return [...messages, ...notice("Preset JSON loaded into the current preset.")];
  }

  /** Exports the preset. */
  async exportPreset(): Promise<ServerMessage[]> {
    const response = await this.transport.get("/api/preset.json");
    if (!response.ok) return notice("The preset could not be exported.");
    const data = Buffer.from(await response.arrayBuffer());
    const target = await this.save({
      title: "Export the preset as JSON",
      defaultPath: attachmentName(response.headers.get("content-disposition")) || "hx-edit-unbound-demo.json",
      filters: [{ name: "HX Edit Unbound preset JSON", extensions: ["json"] }],
    });
    if (!target) return [];
    await fsp.writeFile(target, data);
    return notice("Preset JSON exported; nothing is sent to the Floor.");
  }

  /** Exports the hls. */
  async exportHls(): Promise<ServerMessage[]> {
    const response = await this.transport.get("/api/native/export.hls");
    if (!response.ok) return messagesFrom(await response.json().catch(() => null));
    const data = Buffer.from(await response.arrayBuffer());
    const suggested = attachmentName(response.headers.get("content-disposition")) || "hx-edit-unbound-demo.hlx";
    const target = await this.save(this.helixSaveOptions(suggested));
    if (!target) return [];
    await fsp.writeFile(target, data);
    return notice("Helix file exported.");
  }

  /** Implements the `dropTarget` helper in the library dialog service module. */
  private dropTarget(
    request: DropRequest | null | undefined,
  ): { route: string; extension: string; label: string } | string {
    if (!request || typeof request !== "object" || !(request.kind in DROPPED_FILES)) return "Invalid drop request.";
    return DROPPED_FILES[request.kind];
  }

  /** Implements the `open` operation. */
  private async open(options: OpenDialogOptions): Promise<string[] | null> {
    const picked = await this.dialog.showOpenDialog(this.window, options);
    return picked.canceled || !picked.filePaths.length ? null : picked.filePaths;
  }

  /** Implements the `save` operation. */
  private async save(options: SaveDialogOptions): Promise<string | null> {
    const picked = await this.dialog.showSaveDialog(this.window, options);
    return picked.canceled || !picked.filePath ? null : picked.filePath;
  }

  /** Implements the `shrink` helper in the library dialog service module. */
  private shrink(image: NativeImageLike): NativeImageLike {
    const { width, height } = image.getSize();
    const scale = Math.min(1, PICTURE_SIZE / Math.max(width, height));
    if (scale >= 1) return image;
    return image.resize({
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
      quality: "best",
    });
  }

  /** Returns the helix save options. */
  private helixSaveOptions(suggested: string): SaveDialogOptions {
    const extension = path.extname(suggested).toLowerCase();
    const kind = { ".hlx": "Helix preset", ".hls": "Helix setlist", ".hlb": "Helix bundle" }[extension];
    return {
      title: kind ? `Export ${kind} (${extension})` : "Export Helix file",
      defaultPath: suggested,
      filters: kind
        ? [{ name: kind, extensions: [extension.slice(1)] }]
        : [{ name: "Helix files", extensions: ["hlx", "hls", "hlb"] }],
    };
  }
}

/** Compatibility factory for tests and callers that build the service from one options object. */
export function createLibrary(options: LibraryOptions): LibraryDialogService {
  return new LibraryDialogService(options);
}
