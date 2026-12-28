import { FC } from "react";

import { toast } from "sonner";

import { Button, Input } from "@ally-ui-mono/design-system";
import { en } from "@src/constants";

/** The talker-facing URL, with Copy and Open. The link only works while the helpline is enabled. */
export const PublicLinkRow: FC<{ url: string }> = ({ url }) => {
  const text = en.textHelpline;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(text.linkCopied);
    } catch {
      // No clipboard permission, or an insecure context where `navigator.clipboard` is undefined.
      toast.error(text.linkCopyFailed);
    }
  };

  return (
    <div className="flex flex-col gap-2" data-testid="text-helpline-public-link">
      <span className="text-sm text-typography-700 font-normal">{text.publicLinkLabel}</span>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[16rem] flex-1">
          <Input
            type="text"
            readOnly
            value={url}
            aria-label={text.publicLinkLabel}
            onFocus={event => event.currentTarget.select()}
          />
        </div>
        <Button variant="secondary" onClick={() => void handleCopy()}>
          {text.copyLink}
        </Button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="ds-type-label inline-flex h-ds-control items-center rounded-ds-control border border-ds-line-strong bg-ds-surface px-ds-4 text-ds-ink hover:bg-ds-sunken"
        >
          {text.openLink}
        </a>
      </div>
      <span className="text-xs text-typography-700">{text.publicLinkNote}</span>
    </div>
  );
};
