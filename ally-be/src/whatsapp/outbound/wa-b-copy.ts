import { ReplyLanguage } from 'src/chatbot/engine/reply-language';

/**
 * WA-B: every new fixed text the outbound work adds on the server, in one place, for approval with
 * `docs/agents-v2/TEXTS-WA-B.md`. The dashboard's labels are in the admin app's
 * `pages/AssistantHome/copy/waB.ts`.
 *
 * COPY: needs approval (TEXTS-WA-B.md). Hindi and Hinglish are drafts for the internal launch,
 * for a native speaker to check.
 */

/**
 * More ways to say STOP and START (§2), beside the English words the inbound handler already
 * knows (stop, unsubscribe, cancel, quit / start, subscribe, resume). Matched as the whole message
 * after normalising (lower case, punctuation removed), so an ordinary sentence never triggers one.
 */
export const OPT_OUT_PHRASES: Record<Exclude<ReplyLanguage, 'en'>, string[]> & {
  en: string[];
} = {
  en: [
    'stop messages',
    'stop sending',
    'stop all',
    'unsubscribe me',
    'opt out',
  ],
  hi: [
    'रोकें',
    'रोको',
    'बंद करो',
    'बंद करें',
    'मैसेज बंद करो',
    'मैसेज बंद करें',
    'संदेश बंद करें',
    'मत भेजो',
    'मैसेज मत भेजो',
    'संदेश मत भेजो',
  ],
  'hi-latn': [
    'band karo',
    'band karein',
    'band kro',
    'message band karo',
    'messages band karo',
    'msg band karo',
    'mat bhejo',
    'message mat bhejo',
    'msg mat bhejo',
    'rok do',
  ],
};

export const OPT_IN_PHRASES: Record<ReplyLanguage, string[]> = {
  en: ['opt in'],
  hi: ['शुरू करें', 'शुरू करो', 'फिर से शुरू करें', 'मैसेज शुरू करो'],
  'hi-latn': [
    'start karo',
    'shuru karo',
    'shuru karein',
    'phir se shuru karo',
    'message shuru karo',
  ],
};
