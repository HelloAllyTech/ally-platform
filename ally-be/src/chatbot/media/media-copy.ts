import type { MediaRefusal } from './media-check';

/**
 * MM1 texts, word for word from `TEXTS-MM1.md` (approved 7 Dec 2026). COPY: needs approval for
 * any change.
 */

/** §2b: why an upload was refused: a heading and the line under it. `{braces}` are filled in. */
export const MEDIA_REFUSALS: Record<MediaRefusal, [string, string]> = {
  wrong_type: [
    "We can't send this kind of file.",
    'Choose a photo, video, recording or PDF.',
  ],
  disguised: [
    "This file isn't what its name says.",
    '"{name}" isn\'t a photo, video, recording or PDF, so we didn\'t keep it.',
  ],
  too_big: [
    'This file is too big.',
    '{kind} can be up to {limit}. This one is {size}.',
  ],
  too_long: [
    'This video is too long.',
    'Videos can be up to 3 minutes, so they fit on WhatsApp. This one is {length}.',
  ],
  over_cap: [
    "There's no room for this file.",
    'Your assistant has {left} left of its 200 MB. Remove a file you no longer need, then try again.',
  ],
  too_big_after: [
    'This file is too big to send.',
    "After preparing it for phones it's {size}, over WhatsApp's {limit}. Try a shorter or smaller file.",
  ],
  not_readable: [
    "We couldn't open this file.",
    'It may be damaged. Try saving it again, or choose another file.',
  ],
  empty: ['This file is empty.', 'Choose another file.'],
  duplicate: [
    "You've already added this file.",
    'It\'s in your list as "{title}".',
  ],
  not_pdf: ['Only PDFs can be sent.', 'Choose a PDF from your documents.'],
};

export const fillCopy = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);

/** §6c: what the model reads back from `send_media`. */
export const SEND_MEDIA_RESULTS = {
  ok: 'Attached "{title}". It is sent just after your reply.',
  no_such_item: 'There is no file {ref}. You can send: {list}.',
  already_attached:
    "You've already attached a file to this reply. Only one per reply.",
  already_sent:
    '"{title}" was already sent in this conversation. Don\'t send it again unless they ask for it again.',
  not_now:
    "Files can't be sent in this conversation right now. Answer in words only.",
} as const;

/** §5: the Inbox's reasons a file didn't go. */
export const MEDIA_NOT_SENT = {
  outside_window:
    "Not sent: it's been more than 24 hours since their last message.",
  withdrawn: 'Not sent: this file was removed or turned off.',
  refused: "Not sent: WhatsApp couldn't take this file.",
} as const;
