// Small application flags resolved from the injected options, kept separate so the Application
// class stays inside the code-line budget.

import type { ApplicationOptions } from "./ApplicationOptions";

/** Whether the dev tools are enabled: an unpackaged build, --devtools, or the env switch. */
export function resolveDevTools(options: ApplicationOptions): boolean {
  return !options.app.isPackaged || options.argv.includes("--devtools") || options.env.HX_EDIT_UNBOUND_DEVTOOLS === "1";
}
