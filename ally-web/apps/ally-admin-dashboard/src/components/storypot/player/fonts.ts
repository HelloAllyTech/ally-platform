import { fontFaceCss } from "@ally-ui-mono/storypot-player";

// The player's own licensed font files, served by this app. Vite turns each into an address.
const files = import.meta.glob<string>(
  "../../../../../../libs/storypot-player/src/fonts/files/*.woff2",
  { eager: true, query: "?url", import: "default" },
);
const byName = new Map(
  Object.entries(files).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1), url]),
);

const STYLE_ID = "storypot-player-fonts";

/** Declares the player's fonts on this page, once. The player then waits for them itself. */
export function ensurePlayerFonts(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = fontFaceCss(file => byName.get(file) ?? "");
  document.head.appendChild(style);
}
