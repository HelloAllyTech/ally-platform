import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STYLE_IDS, saturdayReadingSample, type StyleId } from "../../ally-web/libs/storypot-player/src";
import { runQueue } from "./queue";
import { renderStills, renderVideo } from "./render";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, "../out");

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** The sample in the asked-for style, or the given file redrawn in that style. */
async function storyboardFor(style: StyleId): Promise<unknown> {
  const file = flag("storyboard");
  if (!file) return saturdayReadingSample(style);
  const sb = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
  return { ...sb, style };
}

async function main(): Promise<void> {
  const command = process.argv[2];
  const chosen = flag("style");
  const styles = chosen === "both" || !chosen ? [...STYLE_IDS] : [chosen as StyleId];
  const outDir = flag("out") ?? OUT;
  const name = flag("name") ?? "storypot-sample";

  if (command === "sample" || command === "render") {
    for (const style of styles) {
      const file = path.join(outDir, `${name}-${style}.mp4`);
      let lastShown = -1;
      const result = await renderVideo(await storyboardFor(style), file, {
        onProgress: (done, total) => {
          const pct = Math.floor((done / total) * 10) * 10;
          if (pct !== lastShown) {
            lastShown = pct;
            process.stdout.write(`  ${style}: ${pct}%\n`);
          }
        },
      });
      console.log(
        `${result.file}\n  ${result.durationSec.toFixed(1)} s, ${result.frames} frames, made in ${result.tookSec.toFixed(0)} s` +
          (result.sampleVoice ? "\n  Sample mode: the voice track is silent. The music is made in code." : ""),
      );
      for (const p of result.problems) console.log(`  CHECK FAILED ${p.sceneId}: ${p.detail}`);
    }
    return;
  }
  if (command === "work") {
    const did = await runQueue(process.argv.includes("--once"));
    if (process.argv.includes("--once") && !did) console.log("Nothing was waiting.");
    return;
  }
  if (command === "stills") {
    const times = (flag("times") ?? "1,5,13,18").split(",").map(Number);
    for (const style of styles) {
      const files = await renderStills(await storyboardFor(style), times, outDir, `${name}-${style}`);
      files.forEach((f) => console.log(f));
    }
    return;
  }
  console.log("Usage: tsx src/cli.ts work [--once]  (takes videos from Ally's queue)\n       tsx src/cli.ts sample|render|stills [--style paper|blocks] [--storyboard file.json] [--out dir] [--name text] [--times 1,5,13]");
  process.exitCode = 1;
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
