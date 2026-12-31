import { writeFile } from "node:fs/promises";
import type { StyleId } from "../../ally-web/libs/storypot-player/src";

/**
 * Music made here, in code, from sine waves and a little noise. Nobody else
 * wrote it and nothing is sampled, so Storypot holds every right to it.
 * One tune per style: soft and slow for paper, bouncy for blocks.
 */
const RATE = 44100;
const TAU = Math.PI * 2;
const midi = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

interface Mix {
  left: Float32Array;
  right: Float32Array;
}

/** Adds one note. `voice` gives the sound at `s` seconds into the note. */
function addNote(
  mix: Mix,
  at: number,
  length: number,
  gain: number,
  pan: number,
  voice: (s: number) => number,
): void {
  const start = Math.floor(at * RATE);
  const count = Math.floor(length * RATE);
  const l = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const r = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < count; i++) {
    const k = start + i;
    if (k < 0 || k >= mix.left.length) continue;
    const v = voice(i / RATE);
    mix.left[k] += v * l;
    mix.right[k] += v * r;
  }
}

const pluck = (freq: number, decay: number) => (s: number) =>
  Math.min(1, s / 0.004) *
  Math.exp(-s / decay) *
  (Math.sin(TAU * freq * s) + 0.32 * Math.sin(TAU * freq * 2 * s) + 0.08 * Math.sin(TAU * freq * 5.4 * s) * Math.exp(-s / 0.05));

const pad = (freq: number, length: number) => (s: number) =>
  Math.min(1, s / 0.9) * Math.min(1, (length - s) / 0.9) * (Math.sin(TAU * freq * s) + 0.25 * Math.sin(TAU * freq * 2.003 * s));

const blip = (freq: number, decay: number) => (s: number) =>
  Math.min(1, s / 0.003) *
  Math.exp(-s / decay) *
  (Math.sin(TAU * freq * s) + 0.3 * Math.sin(TAU * freq * 3 * s) + 0.12 * Math.sin(TAU * freq * 5 * s));

const kick = (s: number) => Math.exp(-s / 0.11) * Math.sin(TAU * (48 * s + (95 / 28) * (1 - Math.exp(-28 * s))));

function noiseTick(seed: number) {
  let x = seed | 0;
  let prev = 0;
  return (s: number) => {
    x = (Math.imul(x, 1664525) + 1013904223) | 0;
    const white = (x >>> 0) / 2147483648 - 1;
    const high = white - prev;
    prev = white;
    return high * Math.exp(-s / 0.035) * 0.5;
  };
}

function paperTune(mix: Mix, seconds: number): void {
  const beatLen = 60 / 76;
  // C add9, A minor 7, F major 7, G 6
  const chords = [
    [48, 60, 64, 67, 74],
    [45, 60, 64, 67, 72],
    [41, 60, 64, 65, 72],
    [43, 59, 62, 64, 71],
  ];
  const pattern = [1, 3, 2, 4, 3, 2, 4, 3];
  for (let bar = 0; bar * 4 * beatLen < seconds; bar++) {
    const chord = chords[bar % chords.length];
    const at = bar * 4 * beatLen;
    addNote(mix, at, 2.6, 0.2, 0, pluck(midi(chord[0]), 1.3));
    for (const note of chord.slice(1, 4)) addNote(mix, at, 4 * beatLen + 0.5, 0.035, 0, pad(midi(note - 12), 4 * beatLen + 0.5));
    pattern.forEach((idx, step) => {
      if (bar === 0 && step < 2) return;
      const lift = bar % 2 === 1 && step >= 6 ? 12 : 0;
      addNote(mix, at + step * (beatLen / 2), 1.6, step % 2 ? 0.1 : 0.14, step % 2 ? 0.35 : -0.35, pluck(midi(chord[idx] + 12 + lift), 0.42));
    });
  }
}

function blocksTune(mix: Mix, seconds: number): void {
  const beatLen = 60 / 112;
  const chords = [
    [36, 60, 64, 67],
    [41, 60, 65, 69],
    [45, 60, 64, 69],
    [43, 59, 62, 67],
  ];
  const tune = [0, -1, 2, 3, -1, 2, 1, -1, 3, 2, -1, 1, 2, 3, 2, -1];
  for (let bar = 0; bar * 4 * beatLen < seconds; bar++) {
    const chord = chords[bar % chords.length];
    const at = bar * 4 * beatLen;
    for (const b of [0, 1.5, 2, 3]) addNote(mix, at + b * beatLen, 0.5, 0.26, 0, blip(midi(chord[0] + (b === 1.5 ? 7 : 0)), 0.2));
    for (let b = 0; b < 4; b++) {
      if (bar > 0 && b % 2 === 0) addNote(mix, at + b * beatLen, 0.4, 0.34, 0, kick);
      if (bar > 0 && b % 2 === 1) addNote(mix, at + b * beatLen, 0.15, 0.2, 0.1, noiseTick(bar * 8 + b));
      for (const note of chord.slice(1)) addNote(mix, at + (b + 0.5) * beatLen, 0.3, 0.055, -0.3, blip(midi(note), 0.09));
    }
    if (bar >= 1) {
      tune.forEach((idx, step) => {
        if (idx < 0) return;
        const note = chord[1 + (idx % 3)] + 12 + (idx === 3 ? 12 : 0);
        addNote(mix, at + step * (beatLen / 4) * (16 / tune.length) , 0.5, 0.085, 0.3, pluck(midi(note), 0.16));
      });
    }
  }
}

/** A stereo music bed of the given length, as 16-bit WAV bytes. */
export function makeMusic(style: StyleId, seconds: number): Buffer {
  const count = Math.ceil(seconds * RATE);
  const mix: Mix = { left: new Float32Array(count), right: new Float32Array(count) };
  if (style === "paper") paperTune(mix, seconds);
  else blocksTune(mix, seconds);

  let peak = 0;
  for (let i = 0; i < count; i++) peak = Math.max(peak, Math.abs(mix.left[i]), Math.abs(mix.right[i]));
  const scale = peak > 0 ? 0.6 / peak : 1;
  const fadeOut = 1.6 * RATE;
  const header = 44;
  const out = Buffer.alloc(header + count * 4);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + count * 4, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(2, 22);
  out.writeUInt32LE(RATE, 24);
  out.writeUInt32LE(RATE * 4, 28);
  out.writeUInt16LE(4, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(count * 4, 40);
  for (let i = 0; i < count; i++) {
    const env = Math.min(1, i / (0.05 * RATE)) * Math.min(1, (count - i) / fadeOut);
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix.left[i] * scale * env)) * 32767), header + i * 4);
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix.right[i] * scale * env)) * 32767), header + i * 4 + 2);
  }
  return out;
}

export async function writeMusic(style: StyleId, seconds: number, file: string): Promise<void> {
  await writeFile(file, makeMusic(style, seconds));
}
