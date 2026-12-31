import * as path from 'node:path';

/**
 * Storypot's own few settings from the environment, read when asked (never at import time).
 * None is required: without them Storypot runs in sample mode and keeps files on local disk.
 * No key or secret is ever given a default here.
 */
export const storypotConfig = {
  /** Bucket for uploads and finished videos. Unset: files stay on this machine's disk. */
  bucket: (): string | undefined => process.env.STORYPOT_S3_BUCKET || undefined,
  /** Where files go when there is no bucket. `out/` in the worker folder is gitignored. */
  localDir: (): string =>
    process.env.STORYPOT_LOCAL_DIR ||
    path.resolve(process.cwd(), '..', 'ally-storypot-worker', 'out', 'files'),
  /**
   * `live`: scripts, storyboards and checks are written by Claude, through ally-ai. Anything
   * else, or unset: sample mode, where plain rules in code stand in and every screen says so.
   * A deliberate setting, never a fallback: a failed Claude call in live mode is an error.
   */
  aiMode: (): 'live' | 'sample' =>
    process.env.STORYPOT_AI_MODE === 'live' ? 'live' : 'sample',
  /**
   * `live`: the voice is spoken by Sarvam (needs SARVAM_API_KEY). Anything else, or unset:
   * sample mode, a silent voice track. Never a fallback: a failed voice in live mode is an error.
   */
  voiceMode: (): 'live' | 'sample' =>
    process.env.STORYPOT_VOICE_MODE === 'live' ? 'live' : 'sample',
  /**
   * The shared secret the Storypot worker shows on every request. Unset: the worker's routes
   * refuse everyone. Never given a default.
   */
  workerKey: (): string | undefined =>
    process.env.STORYPOT_WORKER_KEY || undefined,
  /**
   * The key social tokens are encrypted with: 32 bytes as 64 hex characters. Unset: no real
   * account can be connected (pretend accounts hold no tokens). Never given a default.
   */
  tokenKey: (): string | undefined =>
    /^[0-9a-fA-F]{64}$/.test(process.env.STORYPOT_TOKEN_KEY ?? '')
      ? process.env.STORYPOT_TOKEN_KEY
      : undefined,
  /** Ally's Instagram app (Instagram Login has its own app ID and secret). */
  instagramApp: (): { id: string; secret: string } | undefined =>
    process.env.STORYPOT_INSTAGRAM_APP_ID &&
    process.env.STORYPOT_INSTAGRAM_APP_SECRET
      ? {
          id: process.env.STORYPOT_INSTAGRAM_APP_ID,
          secret: process.env.STORYPOT_INSTAGRAM_APP_SECRET,
        }
      : undefined,
  /** Ally's Meta app, for Facebook Pages. Unset: Facebook offers pretend accounts only. */
  metaApp: (): { id: string; secret: string } | undefined =>
    process.env.STORYPOT_META_APP_ID && process.env.STORYPOT_META_APP_SECRET
      ? {
          id: process.env.STORYPOT_META_APP_ID,
          secret: process.env.STORYPOT_META_APP_SECRET,
        }
      : undefined,
  /** Ally's LinkedIn app. Unset: LinkedIn offers pretend accounts only. */
  linkedinApp: (): { id: string; secret: string } | undefined =>
    process.env.STORYPOT_LINKEDIN_CLIENT_ID &&
    process.env.STORYPOT_LINKEDIN_CLIENT_SECRET
      ? {
          id: process.env.STORYPOT_LINKEDIN_CLIENT_ID,
          secret: process.env.STORYPOT_LINKEDIN_CLIENT_SECRET,
        }
      : undefined,
  /** Where the Storypot pages are served, for the OAuth return address. */
  webUrl: (): string =>
    (process.env.STORYPOT_WEB_URL || 'http://localhost:8081').replace(
      /\/$/,
      '',
    ),
  /** Where this API is reachable from the internet, for platforms that fetch the video. */
  publicApiUrl: (): string | undefined =>
    process.env.STORYPOT_PUBLIC_API_URL?.replace(/\/$/, '') || undefined,
  /** How long a staff member may read an organisation's content after giving a reason. */
  staffAccessMinutes: (): number =>
    Number(process.env.STORYPOT_STAFF_ACCESS_MINUTES) || 30,
};
