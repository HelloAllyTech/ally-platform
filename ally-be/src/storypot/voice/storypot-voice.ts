/**
 * The one interface Storypot's voice sits behind. Today: Sarvam for real speech and a silent
 * track for sample mode. Another provider is another class with this shape; nothing else in
 * Storypot knows which one is speaking.
 *
 * Voices are stock voices from the provider's own catalogue. Storypot has no way to copy a
 * real person's voice and must never gain one (rule 15).
 */
export interface StorypotSpeech {
  /** 16-bit PCM WAV. */
  wav: Buffer;
  durationMs: number;
  provider: string;
  model: string;
}

export interface StorypotVoice {
  speak(
    text: string,
    language: 'en' | 'hi',
    voice: string,
  ): Promise<StorypotSpeech>;
}

/** The voices an organisation can pick in its theme. Stock catalogue voices only. */
export const STORYPOT_VOICES: Record<
  string,
  { name: string; speaker: string }
> = {
  default: { name: 'Warm and clear', speaker: 'priya' },
};
export const STORYPOT_VOICE_MODEL = 'bulbul:v3';

/** Placeholder price, like every price in Storypot: US cents per 1,000 spoken characters. */
export const STORYPOT_VOICE_CENTS_PER_1000_CHARS = 0.4;

/** How long a 16-bit PCM WAV lasts, read from its own header. Null when it is not one. */
export function wavDurationMs(wav: Buffer): number | null {
  if (
    wav.length < 44 ||
    wav.toString('latin1', 0, 4) !== 'RIFF' ||
    wav.toString('latin1', 8, 12) !== 'WAVE'
  ) {
    return null;
  }
  let at = 12;
  let byteRate = 0;
  while (at + 8 <= wav.length) {
    const id = wav.toString('latin1', at, at + 4);
    const size = wav.readUInt32LE(at + 4);
    if (id === 'fmt ') {
      if (wav.readUInt16LE(at + 8) !== 1) return null; // PCM only
      byteRate = wav.readUInt32LE(at + 16);
    } else if (id === 'data') {
      if (!byteRate) return null;
      const bytes = Math.min(size, wav.length - at - 8);
      return Math.round((bytes / byteRate) * 1000);
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

/** A silent mono WAV of the given length. */
export function silentWav(durationMs: number): Buffer {
  const rate = 16000;
  const samples = Math.round((durationMs / 1000) * rate);
  const out = Buffer.alloc(44 + samples * 2);
  out.write('RIFF', 0, 'latin1');
  out.writeUInt32LE(36 + samples * 2, 4);
  out.write('WAVEfmt ', 8, 'latin1');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'latin1');
  out.writeUInt32LE(samples * 2, 40);
  return out;
}
