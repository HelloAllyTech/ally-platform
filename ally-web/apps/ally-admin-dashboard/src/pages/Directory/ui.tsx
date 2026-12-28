import React, { useEffect } from "react";

import { toast } from "sonner";

import { Tag } from "@ally-ui-mono/design-system";

/** The reason ally-be gave, or a fallback. */
export const errMsg = (error: unknown, fallback: string): string => {
  const message = (error as { data?: { message?: unknown } } | undefined)?.data?.message;
  if (typeof message === "string" && message) return message;
  if (Array.isArray(message) && typeof message[0] === "string") return message[0];
  return fallback;
};

/**
 * Run `fn`, then hand its result to `after` when there is one. `fn` always runs.
 *
 * Not `after?.(await fn())`: optional chaining skips the whole call, arguments included, when
 * `after` is undefined, so `fn` would never run. That is how "Use this domain" once did nothing.
 */
export const runThen = async <T,>(
  fn: () => Promise<T>,
  after?: (value: T) => void,
): Promise<void> => {
  const value = await fn();
  after?.(value);
};

export const copyText = async (value: string, ok: string) => {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(ok);
  } catch {
    toast.error(value);
  }
};

/** The URL of a collection's page on this app, as a visitor would type it. */
export const publicPageUrl = (slug: string): string => {
  const base = (import.meta.env.BASE_URL ?? "/").replace(/\/$/, "");
  return `${window.location.origin}${base}/d/${slug}`;
};

export const Badge: React.FC<{ tone?: "public" | "private" | "neutral"; children: string }> = ({
  tone = "neutral",
  children,
}) => {
  const tones = { public: "success", private: "accent", neutral: "neutral" } as const;
  return <Tag tone={tones[tone]}>{children}</Tag>;
};

/** A centred dialog. Escape and a click on the backdrop close it. */
export const Modal: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, onClose, children }) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92dvh] w-full overflow-y-auto bg-white p-5 shadow-xl sm:max-w-2xl"
      >
        <h2 className="mb-4 font-secondary text-2xl text-typography-900">{title}</h2>
        {children}
      </div>
    </div>
  );
};
