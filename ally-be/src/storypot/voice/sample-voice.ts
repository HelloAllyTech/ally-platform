import { speakingMs } from '../storyboard/script';
import { silentWav, StorypotSpeech, StorypotVoice } from './storypot-voice';

/**
 * Sample mode's voice: silence, as long as the words would take to say. No service is
 * called and nothing is charged. Every screen that uses it says "Sample mode".
 */
export class SampleStorypotVoice implements StorypotVoice {
  speak(text: string, language: 'en' | 'hi'): Promise<StorypotSpeech> {
    // speakingMs adds a short pause after the words; the clip is just the words.
    const durationMs = Math.max(800, speakingMs(text, language) - 500);
    return Promise.resolve({
      wav: silentWav(durationMs),
      durationMs,
      provider: 'sample',
      model: 'silence',
    });
  }
}
