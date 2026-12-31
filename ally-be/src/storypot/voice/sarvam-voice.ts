import { SarvamAI, SarvamAIClient } from 'sarvamai';
import {
  STORYPOT_VOICE_MODEL,
  STORYPOT_VOICES,
  StorypotSpeech,
  StorypotVoice,
  wavDurationMs,
} from './storypot-voice';

const LANGUAGE: Record<'en' | 'hi', string> = { en: 'en-IN', hi: 'hi-IN' };

/**
 * Sarvam text to speech. Storypot's own small class and not the platform's voice-preview
 * provider, because that one hands back MP3 and a scene's length has to follow the voice
 * exactly: here the WAV comes back as Sarvam made it and its length is read from its header.
 */
export class SarvamStorypotVoice implements StorypotVoice {
  private readonly client: SarvamAIClient;

  constructor(apiKey: string) {
    this.client = new SarvamAIClient({ apiSubscriptionKey: apiKey });
  }

  async speak(
    text: string,
    language: 'en' | 'hi',
    voice: string,
  ): Promise<StorypotSpeech> {
    const chosen = STORYPOT_VOICES[voice] ?? STORYPOT_VOICES.default;
    const response = await this.client.textToSpeech.convert({
      text,
      model: STORYPOT_VOICE_MODEL as SarvamAI.TextToSpeechModel,
      speaker: chosen.speaker as SarvamAI.TextToSpeechSpeaker,
      target_language_code: LANGUAGE[language] as SarvamAI.TextToSpeechLanguage,
    });
    const first = response.audios?.[0];
    if (!first) throw new Error('The voice service sent back no sound.');
    const wav = Buffer.from(first, 'base64');
    const durationMs = wavDurationMs(wav);
    if (!durationMs)
      throw new Error('The voice service sent back sound we cannot read.');
    return { wav, durationMs, provider: 'sarvam', model: STORYPOT_VOICE_MODEL };
  }
}
