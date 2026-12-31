import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Browser, Page } from "puppeteer-core";
import {
  VIDEO_FPS,
  validateStoryboard,
  type LayoutProblem,
  type Storyboard,
} from "../../ally-web/libs/storypot-player/src";
import { writeMusic } from "./audio";
import { buildPageHtml, launchBrowser, openStage } from "./page";
import type { StorypotPageApi } from "./page-entry";

declare global {
  interface Window {
    __storypot: StorypotPageApi;
  }
}

export interface RenderResult {
  file: string;
  durationSec: number;
  frames: number;
  problems: LayoutProblem[];
  tookSec: number;
  /** True when the voice is a silent stand-in because no voice was given. */
  sampleVoice: boolean;
}

export interface RenderOptions {
  /** A spoken track to lay over the music. Without one the voice is silent. */
  voiceFile?: string;
  /** The voice scene by scene: each clip and the moment in the video it starts. */
  voiceClips?: { file: string; startMs: number }[];
  /** False leaves the music out. */
  music?: boolean;
  /** Pictures for `ingredient:<id>` references, as data URLs keyed by the reference. */
  pictures?: Record<string, string>;
  onProgress?: (done: number, total: number) => void;
}

async function loadInto(page: Page, sb: Storyboard) {
  return page.evaluate((json) => window.__storypot.load(JSON.parse(json)), JSON.stringify(sb));
}

async function capture(page: Page, tSec: number): Promise<Uint8Array> {
  await page.evaluate((t) => window.__storypot.seek(t), tSec);
  return page.screenshot({ type: "png", optimizeForSpeed: true, captureBeyondViewport: false });
}

/** Still pictures at the given moments, for checking by eye. */
export async function renderStills(input: unknown, times: number[], outDir: string, prefix: string): Promise<string[]> {
  const checked = validateStoryboard(input);
  if (!checked.ok) throw new Error(`Not a storyboard:\n${checked.errors.join("\n")}`);
  await mkdir(outDir, { recursive: true });
  const browser = await launchBrowser();
  try {
    const page = await openStage(browser, await buildPageHtml());
    await loadInto(page, checked.storyboard);
    const files: string[] = [];
    for (const t of times) {
      const file = path.join(outDir, `${prefix}-${t.toFixed(2).padStart(5, "0")}.png`);
      await page.evaluate((s) => window.__storypot.seek(s), t);
      await page.screenshot({ type: "png", path: file as `${string}.png` });
      files.push(file);
    }
    return files;
  } finally {
    await browser.close();
  }
}

/**
 * Makes the MP4: 1080x1920, 30 frames a second, H.264 with AAC sound.
 * Refuses anything that is not a valid storyboard.
 */
export async function renderVideo(input: unknown, outFile: string, opts: RenderOptions = {}): Promise<RenderResult> {
  const began = Date.now();
  const checked = validateStoryboard(input);
  if (!checked.ok) throw new Error(`Not a storyboard:\n${checked.errors.join("\n")}`);
  // The storyboard is checked as it was saved. Only then are its picture references swapped
  // for the pictures themselves, which never leave this machine's memory.
  const pictures = opts.pictures ?? {};
  const sb: Storyboard = {
    ...checked.storyboard,
    scenes: checked.storyboard.scenes.map((scene) =>
      scene.type === "image" && pictures[scene.src] ? { ...scene, src: pictures[scene.src] } : scene,
    ),
  };
  const missing = sb.scenes.find((scene) => scene.type === "image" && scene.src.startsWith("ingredient:"));
  if (missing) throw new Error(`The picture for scene ${missing.id} was not given.`);
  await mkdir(path.dirname(outFile), { recursive: true });
  const musicFile = path.join(os.tmpdir(), `storypot-music-${process.pid}-${Date.now()}.wav`);

  let browser: Browser | undefined;
  try {
    browser = await launchBrowser();
    const html = await buildPageHtml();
    const lanes = Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2)));
    const pages = await Promise.all(Array.from({ length: lanes }, () => openStage(browser as Browser, html)));
    const loaded = await Promise.all(pages.map((p) => loadInto(p, sb)));
    const { durationSec, problems } = loaded[0];
    const frames = Math.round(durationSec * VIDEO_FPS);
    const wantMusic = opts.music !== false;
    const clips = opts.voiceClips ?? [];
    const args = ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(VIDEO_FPS), "-c:v", "png", "-i", "pipe:0"];
    if (wantMusic) {
      await writeMusic(sb.style, durationSec, musicFile);
      args.push("-i", musicFile);
    } else {
      args.push("-f", "lavfi", "-t", durationSec.toFixed(3), "-i", "anullsrc=r=44100:cl=stereo");
    }
    if (clips.length) {
      // Each scene's voice starts at its own moment; the music sits quietly underneath.
      for (const clip of clips) args.push("-i", clip.file);
      const parts = [`[1:a]volume=${wantMusic ? 0.22 : 1}[m]`];
      clips.forEach((clip, i) => {
        parts.push(`[${i + 2}:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${Math.max(0, Math.round(clip.startMs))}:all=1[v${i}]`);
      });
      parts.push(`[m]${clips.map((_, i) => `[v${i}]`).join("")}amix=inputs=${clips.length + 1}:duration=first:normalize=0,alimiter=limit=0.95[a]`);
      args.push("-filter_complex", parts.join(";"), "-map", "0:v", "-map", "[a]");
    } else if (opts.voiceFile) {
      args.push(
        "-i", opts.voiceFile,
        "-filter_complex", "[1:a]volume=0.3[m];[2:a]apad[v];[m][v]amix=inputs=2:duration=first:normalize=0[a]",
        "-map", "0:v", "-map", "[a]",
      );
    } else {
      args.push("-map", "0:v", "-map", "1:a");
    }
    args.push(
      "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-profile:v", "high",
      "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
      "-r", String(VIDEO_FPS), "-c:a", "aac", "-b:a", "160k", "-ar", "44100",
      "-t", durationSec.toFixed(3), "-movflags", "+faststart", outFile,
    );
    const ffmpeg = spawn(process.env.STORYPOT_FFMPEG_PATH ?? "ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
    let ffmpegErr = "";
    ffmpeg.stderr.on("data", (d: Buffer) => (ffmpegErr += d.toString()));
    const finished = new Promise<void>((resolve, reject) => {
      ffmpeg.on("error", (e) => reject(new Error(`ffmpeg could not start: ${e.message}`)));
      ffmpeg.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed (${code}): ${ffmpegErr.slice(-800)}`))));
    });
    ffmpeg.stdin.on("error", () => undefined);
    // If ffmpeg dies while frames are still being drawn, stop drawing and report it. Without
    // this the failure would surface as an unhandled error and take the whole worker down.
    let ffmpegFailed: Error | undefined;
    finished.catch((e: Error) => {
      ffmpegFailed = e;
    });

    // Several pages draw at once; frames are still written strictly in order.
    const ready = new Map<number, Uint8Array>();
    let next = 0;
    let written = 0;
    let waiters: Array<() => void> = [];
    const flush = async () => {
      while (ready.has(written)) {
        const buf = ready.get(written) as Uint8Array;
        ready.delete(written);
        if (ffmpegFailed) break;
        if (!ffmpeg.stdin.write(buf)) {
          await new Promise<void>((r) => {
            ffmpeg.stdin.once("drain", () => r());
            ffmpeg.once("close", () => r());
          });
        }
        written++;
        opts.onProgress?.(written, frames);
      }
      const w = waiters;
      waiters = [];
      w.forEach((fn) => fn());
    };
    let flushing: Promise<void> = Promise.resolve();
    await Promise.all(
      pages.map(async (page) => {
        for (;;) {
          const i = next++;
          if (i >= frames || ffmpegFailed) return;
          while (i - written > lanes * 6 && !ffmpegFailed) await new Promise<void>((r) => waiters.push(r));
          ready.set(i, await capture(page, i / VIDEO_FPS));
          flushing = flushing.then(flush);
          await flushing;
        }
      }),
    );
    await flushing;
    if (ffmpegFailed) throw ffmpegFailed;
    ffmpeg.stdin.end();
    await finished;
    return { file: outFile, durationSec, frames, problems, tookSec: (Date.now() - began) / 1000, sampleVoice: !opts.voiceFile && !clips.length };
  } finally {
    await browser?.close().catch(() => undefined);
    await rm(musicFile, { force: true });
  }
}
