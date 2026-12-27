import React from "react";

import { useHref, useNavigate } from "react-router-dom";

import { Link } from "@ally-ui-mono/design-system";
import { en, ROUTES } from "@constants";

/**
 * Where the Context Library, Product Manual, Roleplay Lab and Blog each used to make their own
 * Claude Code key: one line pointing at the one key, on Connect Claude Code in the profile menu.
 * A plain click stays in the app; a modified click opens a new tab, as any link does.
 */
export const ConnectClaudeCodeMoved: React.FC<{ className?: string }> = ({ className }) => {
  const navigate = useNavigate();
  const href = useHref(ROUTES.CONNECT_CLAUDE_CODE);
  const copy = en.allyMcp.moved;
  const onClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    navigate(ROUTES.CONNECT_CLAUDE_CODE);
  };
  return (
    <p
      className={`m-0 text-sm text-typography-700 ${className ?? ""}`.trim()}
      data-testid="connect-claude-code-moved"
    >
      <Link href={href} onClick={onClick}>
        {copy.link}
      </Link>{" "}
      {copy.rest}
    </p>
  );
};
