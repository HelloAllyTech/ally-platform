import { initials } from "../theme";

import type { BotPageBranding } from "../types";

/**
 * CP1: the assistant's picture beside its replies, or its initials. Decorative: the reply's own
 * hidden "{name}:" prefix says who is speaking. Never on a crisis reply.
 */
export function AssistantAvatar({
  branding,
  size = 28,
}: {
  branding: BotPageBranding;
  size?: number;
}) {
  const avatar = branding.look?.avatar;
  return (
    <span className="bp-avatar" aria-hidden="true" style={{ width: size, height: size }}>
      {avatar ? (
        <img src={avatar.src} srcSet={avatar.srcset || undefined} sizes={`${size}px`} alt="" />
      ) : (
        initials(branding.assistantName || branding.title)
      )}
    </span>
  );
}
