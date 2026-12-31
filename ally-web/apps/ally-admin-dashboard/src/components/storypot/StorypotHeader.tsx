import React from "react";

import { ChevronDown } from "lucide-react";
import { useHref, useLocation, useNavigate } from "react-router-dom";

import { Button, Menu, TabNav, Tag } from "@ally-ui-mono/design-system";
import type { StorypotMe } from "@api";
import { ROUTES } from "@constants";

import { STORYPOT_COPY as COPY } from "./copy";
import { Wordmark } from "./Wordmark";

/**
 * Storypot's own slim header: its name, its few sections and the account menu. There is no link
 * to the rest of Ally admin here, for anyone.
 */
export const StorypotHeader: React.FC<{
  me?: StorypotMe;
  onSignOut: () => void;
}> = ({ me, onSignOut }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const base = useHref("/").replace(/\/$/, "");
  const sections = [
    { id: "home", label: COPY.nav.home, path: ROUTES.STORYPOT },
    { id: "ingredients", label: COPY.nav.ingredients, path: ROUTES.STORYPOT_INGREDIENTS },
    { id: "accounts", label: COPY.nav.accounts, path: ROUTES.STORYPOT_ACCOUNTS },
    { id: "team", label: COPY.nav.team, path: ROUTES.STORYPOT_TEAM },
    { id: "credits", label: COPY.nav.credits, path: ROUTES.STORYPOT_CREDITS },
  ];
  const active =
    [...sections].reverse().find(s => pathname === s.path || pathname.startsWith(`${s.path}/`)) ??
    sections[0];
  const who = me ? `${me.organisation.name}, ${me.user.name}` : COPY.account.menu;

  return (
    <header
      className="shrink-0 border-b border-ds-line bg-ds-surface px-ds-4"
      data-testid="storypot-header"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-ds-4 gap-y-ds-1 py-ds-2">
        <span className="ds-type-h4 text-ds-ink">
          <Wordmark />
        </span>
        {(me?.sample.files || me?.sample.ai || me?.sample.voice) && (
          <Tag tone="warning">{COPY.sampleMode}</Tag>
        )}
        <div className="ml-auto">
          <Menu
            trigger={
              <Button variant="ghost" size="sm" aria-label={`${COPY.account.menu}: ${who}`}>
                <span className="flex items-center gap-ds-1">
                  {who}
                  <ChevronDown size={16} aria-hidden />
                </span>
              </Button>
            }
            items={[{ id: "sign-out", label: COPY.account.signOut, onSelect: onSignOut }]}
          />
        </div>
      </div>
      {me && (
        <div className="mx-auto w-full max-w-6xl">
          <TabNav
            label={COPY.navLabel}
            activeId={active.id}
            items={sections.map(s => ({ id: s.id, label: s.label, href: `${base}${s.path}` }))}
            onNavigate={(item, event) => {
              event.preventDefault();
              const target = sections.find(s => s.id === item.id);
              if (target) navigate(target.path);
            }}
          />
        </div>
      )}
    </header>
  );
};
