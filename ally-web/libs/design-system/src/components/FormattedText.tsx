import { useMemo } from "react";

import DOMPurify from "dompurify";

import { cx } from "../lib/cx";

const ALLOWED_TAGS = [
  "p",
  "strong",
  "em",
  "u",
  "s",
  "h1",
  "h2",
  "h3",
  "ul",
  "ol",
  "li",
  "blockquote",
  "hr",
  "br",
];

const PURIFY_CONFIG = {
  ALLOWED_TAGS,
  ALLOWED_ATTR: [] as string[],
  ALLOW_DATA_ATTR: false,
  KEEP_CONTENT: true,
};

// Opt-in image support (Track 2.0 articles). Everything else keeps the stricter default config.
const PURIFY_CONFIG_WITH_IMAGES = {
  ...PURIFY_CONFIG,
  ALLOWED_TAGS: [...ALLOWED_TAGS, "img"],
  ALLOWED_ATTR: ["src", "alt"],
};

const containsHtmlTags = (content: string): boolean => /<[a-z][\s\S]*>/i.test(content);

/** How the text is set: `body` is running text; `prompt` is a question or heading line; `article` is long-form reading. */
export type RichTextVariant = "body" | "prompt" | "article";
/** `inherit` takes the surrounding text colour; `immersive` is for the always-dark call surface. */
export type RichTextTone = "default" | "inherit" | "immersive";
/** `responsive` grows from small to base text at the `sm` breakpoint; `inherit` takes the surrounding size. */
export type RichTextSize = "sm" | "responsive" | "inherit";

export interface RichTextProps {
  content: string | undefined | null;
  /** Lets `img[src,alt]` through the sanitiser. Off by default. */
  allowImages?: boolean;
  variant?: RichTextVariant;
  tone?: RichTextTone;
  size?: RichTextSize;
}

const BASE =
  "rich-text-content max-w-none break-words leading-relaxed [&_h1]:my-2 [&_h1]:text-[1.25em] [&_h1]:font-bold [&_h2]:my-1.5 [&_h2]:text-[1.125em] [&_h2]:font-semibold [&_h3]:my-1 [&_h3]:text-[1em] [&_h3]:font-semibold [&_p]:my-1 [&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-0.5 [&_blockquote]:my-2 [&_blockquote]:border-l-4 [&_blockquote]:border-ds-line-strong [&_blockquote]:pl-4 [&_blockquote]:italic [&_hr]:my-3 [&_hr]:border-ds-line [&_img]:my-2 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-ds-sm";

const VARIANT: Record<RichTextVariant, string> = {
  body: "[&_blockquote]:text-ds-ink-2",
  prompt: "!text-lg !font-semibold [&_blockquote]:text-ds-ink-2",
  article:
    "ds-type-body [&_pre]:overflow-x-auto [&_h1]:mb-4 [&_h1]:mt-10 [&_h1]:text-3xl [&_h2]:mb-3 [&_h2]:mt-10 [&_h2]:text-2xl [&_h3]:mb-2 [&_h3]:mt-8 [&_h3]:text-xl [&_h1]:text-ds-ink [&_h2]:text-ds-ink [&_h3]:text-ds-ink [&_p]:my-4 [&_a]:underline [&_a]:underline-offset-2 [&_ul]:my-4 [&_ol]:my-4 [&_li]:my-1 [&_blockquote]:my-6 [&_blockquote]:border-l-2 [&_blockquote]:border-ds-accent [&_blockquote]:pl-5 [&_blockquote]:text-lg [&_blockquote]:text-ds-ink-2 [&_img]:rounded-ds-card",
};

const TONE: Record<RichTextTone, string> = {
  default: "text-ds-ink",
  inherit: "",
  immersive:
    "[&_*]:!text-ds-immersive-ink [&_blockquote]:!text-ds-immersive-muted [&_blockquote]:border-ds-immersive-line [&_hr]:border-ds-immersive-line",
};

const SIZE: Record<RichTextSize, string> = {
  sm: "text-sm",
  responsive: "text-sm sm:text-base",
  inherit: "",
};

/**
 * Formatted text from the server (a scenario description, a question, an article), cleaned with
 * DOMPurify before it is drawn. Plain text with no tags is wrapped in a paragraph. Draws nothing
 * when empty.
 */
export function RichText({
  content,
  allowImages = false,
  variant = "body",
  tone = "default",
  size,
}: RichTextProps) {
  const html = useMemo(() => {
    if (!content || content.trim().length === 0) return "";
    const normalised = containsHtmlTags(content) ? content : `<p>${content}</p>`;
    return DOMPurify.sanitize(
      normalised,
      allowImages ? PURIFY_CONFIG_WITH_IMAGES : PURIFY_CONFIG,
    ) as unknown as string;
  }, [content, allowImages]);

  if (!html) return null;

  return (
    <div
      className={cx(
        BASE,
        VARIANT[variant],
        TONE[tone],
        SIZE[size ?? (variant === "article" ? "inherit" : "sm")],
      )}
      dangerouslySetInnerHTML={{ __html: html }}
      data-testid="rich-text-renderer"
    />
  );
}
