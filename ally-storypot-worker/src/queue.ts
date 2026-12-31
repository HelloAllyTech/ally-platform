import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Storyboard } from "../../ally-web/libs/storypot-player/src";
import { keepBrowserThroughStopSignals } from "./page";
import { renderVideo } from "./render";

/**
 * Takes final videos from Ally's queue and makes them. The worker holds no database or
 * storage credentials: it asks ally-be for a job, fetches only the files that job names,
 * says it is alive every few seconds, and hands the finished MP4 back.
 *
 * Needs STORYPOT_WORKER_KEY (the same value ally-be has). It is sent as a header and never
 * printed. STORYPOT_API_URL defaults to a local ally-be.
 */
interface Job {
  id: string;
  attempt: number;
  storyboard: Storyboard;
  pictures: string[];
  voice: { sceneId: string; clipId: string; startMs: number }[];
  music: boolean;
  sampleVoice: boolean;
}

const API = (process.env.STORYPOT_API_URL ?? "http://localhost:8001/api").replace(/\/$/, "");
const WORKER_ID = `${os.hostname().replace(/[^\w.-]/g, "-").slice(0, 40)}:${process.pid}`;
const HEARTBEAT_MS = 10_000;
const IDLE_MS = 3_000;
const PICTURE_TYPES = ["image/png", "image/jpeg", "image/webp"];

function headers(): Record<string, string> {
  const key = process.env.STORYPOT_WORKER_KEY;
  if (!key) throw new Error("Set STORYPOT_WORKER_KEY to the same value ally-be has.");
  return { "x-storypot-worker-key": key, "x-storypot-worker-id": WORKER_ID };
}

async function call<T>(method: string, route: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}/v1/storypot-worker/${route}`, {
    method,
    headers: { ...headers(), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${route} answered ${res.status}`);
  return (await res.json()) as T;
}

async function fetchFile(jobId: string, kind: "picture" | "voice", id: string): Promise<{ body: Buffer; mime: string }> {
  const res = await fetch(`${API}/v1/storypot-worker/jobs/${jobId}/files/${kind}/${id}`, { headers: headers() });
  if (!res.ok) throw new Error(`The ${kind} for this video could not be fetched (${res.status}).`);
  return { body: Buffer.from(await res.arrayBuffer()), mime: (res.headers.get("content-type") ?? "").split(";")[0] };
}

async function work(job: Job): Promise<void> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "storypot-job-"));
  let progress = 0;
  let lost = false;
  const beat = setInterval(() => {
    call<{ stop: boolean }>("POST", `jobs/${job.id}/heartbeat`, { progress }).catch(() => {
      lost = true; // someone else has the job now, or Ally cannot be reached
    });
  }, HEARTBEAT_MS);
  try {
    const pictures: Record<string, string> = {};
    for (const id of job.pictures) {
      const file = await fetchFile(job.id, "picture", id);
      if (!PICTURE_TYPES.includes(file.mime)) throw new Error("A picture in this video is not a PNG, JPEG or WebP.");
      pictures[`ingredient:${id}`] = `data:${file.mime};base64,${file.body.toString("base64")}`;
    }
    const voiceClips: { file: string; startMs: number }[] = [];
    if (!job.sampleVoice) {
      for (const [i, clip] of job.voice.entries()) {
        const file = path.join(dir, `voice-${i}.wav`);
        await writeFile(file, (await fetchFile(job.id, "voice", clip.clipId)).body);
        voiceClips.push({ file, startMs: clip.startMs });
      }
    }
    const out = path.join(dir, "video.mp4");
    const result = await renderVideo(job.storyboard, out, {
      pictures,
      voiceClips,
      music: job.music,
      onProgress: (done, total) => {
        progress = Math.floor((done / total) * 100);
      },
    });
    if (result.problems.length) {
      throw new Error(`Layout check failed: ${result.problems.map((p) => `${p.sceneId} ${p.problem}`).join(", ")}`);
    }
    if (lost) throw new Error("The job was taken away while it was being made.");
    const form = new FormData();
    form.append("durationMs", String(Math.round(result.durationSec * 1000)));
    form.append("file", new Blob([await readFile(out)], { type: "video/mp4" }), "video.mp4");
    const res = await fetch(`${API}/v1/storypot-worker/jobs/${job.id}/done`, { method: "POST", headers: headers(), body: form });
    if (!res.ok) throw new Error(`Handing the video back answered ${res.status}`);
    console.log(`  made ${job.id} (${result.durationSec.toFixed(1)} s) in ${result.tookSec.toFixed(0)} s`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.log(`  failed ${job.id}: ${reason.split("\n")[0]}`);
    await call("POST", `jobs/${job.id}/failed`, { reason }).catch(() => undefined);
  } finally {
    clearInterval(beat);
    await rm(dir, { recursive: true, force: true });
  }
}

/** Runs until stopped. With `once`, makes at most one video and returns whether it did. */
export async function runQueue(once = false): Promise<boolean> {
  headers(); // fail now, not later, when the key is missing
  console.log(`Storypot worker ${WORKER_ID} asking ${API} for videos to make.`);
  let stopping = false;
  // Told to stop: finish the video in hand, take no more, then leave.
  keepBrowserThroughStopSignals();
  const stop = (): void => {
    if (!stopping) console.log("  asked to stop; finishing the video in hand first");
    stopping = true;
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  while (!stopping) {
    let job: Job | null = null;
    try {
      job = (await call<{ job: Job | null }>("POST", "claim")).job;
    } catch (error) {
      console.log(`  could not ask for work: ${error instanceof Error ? error.message : error}`);
    }
    if (job) {
      console.log(`  making ${job.id} (attempt ${job.attempt})`);
      await work(job);
      if (once) return true;
    } else {
      if (once) return false;
      await new Promise((r) => setTimeout(r, IDLE_MS));
    }
  }
  return false;
}
