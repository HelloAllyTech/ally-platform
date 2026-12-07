/**
 * The Cloud API message bodies, shared by every provider that speaks Meta's format.
 *
 * Moved out of `MetaWhatsAppProvider` for WA-G: Gupshup's v3 "passthrough" API takes exactly these
 * bodies, so both providers build them here and a send is the same JSON whichever way it goes.
 * Pure functions; the Meta provider's own specs check they produce what it always sent.
 */
import { isBusinessScopedId } from '../util/wa-address';
import {
  WhatsAppInteractive,
  WhatsAppMedia,
  WhatsAppTemplateSend,
} from '../type/whatsapp-provider.interface';

/**
 * The whole send body: the envelope Meta wants on every message plus its content. WA-A §4: a
 * person known only by their business-scoped user ID is addressed as `recipient`, never `to`.
 */
export function metaMessageBody(
  to: string,
  content: Record<string, unknown>,
): Record<string, unknown> {
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    ...(isBusinessScopedId(to) ? { recipient: to } : { to }),
    ...content,
  };
}

/**
 * Plain text. preview_url off: a link preview would fetch whatever URL a citation contains and
 * render it in the person's chat, which is neither wanted nor predictable.
 */
export function textContent(body: string): Record<string, unknown> {
  return { type: 'text', text: { body, preview_url: false } };
}

/** BT1: a list message or reply buttons. The caller checks `whatsappInteractiveFits` first. */
export function interactiveContent(
  message: WhatsAppInteractive,
): Record<string, unknown> {
  const interactive =
    message.type === 'list'
      ? {
          type: 'list',
          body: { text: message.body },
          action: { button: message.button, sections: message.sections },
        }
      : {
          type: 'button',
          body: { text: message.body },
          action: {
            buttons: message.buttons.map((b) => ({
              type: 'reply',
              reply: { id: b.id, title: b.title },
            })),
          },
        };
  return { type: 'interactive', interactive };
}

/**
 * WA-A §2: an image or document by link (MM1: also a video or a recording). The caller checks `whatsappMediaProblem` first. WA-G: a
 * file already uploaded to the provider goes by `mediaId` instead of its link.
 */
export function mediaContent(
  media: WhatsAppMedia,
  mediaId?: string,
): Record<string, unknown> {
  const body: Record<string, unknown> = mediaId
    ? { id: mediaId }
    : { link: media.link };
  // Audio has no caption on WhatsApp (MM1: its caption goes in the reply text instead).
  if (media.caption?.trim() && media.kind !== 'audio') {
    body.caption = media.caption.trim();
  }
  if (media.kind === 'document' && media.filename) {
    body.filename = media.filename;
  }
  return { type: media.kind, [media.kind]: body };
}

/** WA-B §1: an approved template, by name and language, with its filled components. */
export function templateContent(
  template: WhatsAppTemplateSend,
): Record<string, unknown> {
  return {
    type: 'template',
    template: {
      name: template.name,
      language: { code: template.language },
      ...(template.components.length
        ? { components: template.components }
        : {}),
    },
  };
}
