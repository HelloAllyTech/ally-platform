import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import {
  FONT_FILES,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  fontFaceCss,
} from "../../ally-web/libs/storypot-player/src";

const here = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = path.resolve(here, "../../ally-web/libs/storypot-player/src/fonts/files");

/** Where Chrome lives. Set STORYPOT_CHROME_PATH to choose one. */
export function chromePath(): string {
  const candidates = [
    process.env.STORYPOT_CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ].filter((p): p is string => Boolean(p));
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error("Chrome was not found. Set STORYPOT_CHROME_PATH to its location.");
  return found;
}

/** One HTML page holding the player and its fonts. Nothing is fetched from the network. */
export async function buildPageHtml(): Promise<string> {
  const bundle = await build({
    entryPoints: [path.join(here, "page-entry.ts")],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "chrome120",
    write: false,
    logLevel: "silent",
  });
  const script = bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
  const fonts = new Map<string, string>();
  for (const f of FONT_FILES) {
    const bytes = await readFile(path.join(FONT_DIR, f.file));
    fonts.set(f.file, `data:font/woff2;base64,${bytes.toString("base64")}`);
  }
  const css = fontFaceCss((file) => fonts.get(file) ?? "");
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#000;overflow:hidden}#stage{width:${VIDEO_WIDTH}px;height:${VIDEO_HEIGHT}px}</style><style>${css}</style></head><body><div id="stage"></div><script>${script}</script></body></html>`;
}

let browserOutlivesStopSignals = false;

/**
 * For the queue: when the worker is told to stop it finishes the video in hand first, so
 * Chrome must stay open until then. Left alone, puppeteer closes Chrome the moment a stop
 * signal arrives, and the drawing hangs.
 */
export function keepBrowserThroughStopSignals(): void {
  browserOutlivesStopSignals = true;
}

export async function launchBrowser(): Promise<Browser> {
  return puppeteer.launch({
    executablePath: chromePath(),
    headless: true,
    handleSIGINT: !browserOutlivesStopSignals,
    handleSIGTERM: !browserOutlivesStopSignals,
    handleSIGHUP: !browserOutlivesStopSignals,
    args: [
      "--hide-scrollbars",
      "--force-color-profile=srgb",
      "--font-render-hinting=none",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      // Only where the container is the boundary (the worker's Docker image sets this).
      ...(process.env.STORYPOT_CHROME_NO_SANDBOX === "1" ? ["--no-sandbox"] : []),
    ],
  });
}

export async function openStage(browser: Browser, html: string): Promise<Page> {
  const page = await browser.newPage();
  await page.setViewport({ width: VIDEO_WIDTH, height: VIDEO_HEIGHT, deviceScaleFactor: 1 });
  // The page talks to nothing: any request other than its own data is refused.
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const url = req.url();
    if (url.startsWith("data:") || url === "about:blank") void req.continue();
    else void req.abort();
  });
  await page.setContent(html, { waitUntil: "load" });
  return page;
}
