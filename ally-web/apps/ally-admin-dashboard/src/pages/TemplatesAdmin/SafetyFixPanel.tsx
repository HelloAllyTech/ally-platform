import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { useConfirm } from "@components/confirm-dialog";

import { TEMPLATES_ADMIN_COPY as C } from "./copy";
import { Hint } from "./fields";
import {
  useGetTemplateSafetyFixQuery,
  usePushTemplateSafetyFixMutation,
} from "./templatesAdminApi";

const F = C.safetyFix;

/**
 * Good Bots phase 4, upgrades by recipe: what the live version's safety fix would do to each good
 * bot already set up from the template, and the button that pushes it. Shown on a live template
 * with good bots set up from it. Held bots are listed with the reason; nothing is written to them.
 */
export const SafetyFixPanel: React.FC<{ templateKey: string }> = ({ templateKey }) => {
  const { data, isLoading, isError } = useGetTemplateSafetyFixQuery(templateKey);
  const [push, { isLoading: pushing }] = usePushTemplateSafetyFixMutation();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const { confirm, dialog } = useConfirm();

  if (isLoading) return null;
  if (isError || !data) {
    return (
      <p role="alert" className="text-sm text-red-700" data-testid="safety-fix">
        {F.loadFailed}
      </p>
    );
  }

  const send = async () => {
    // FX17 A: the shared dialog, with the preview's count; the server checks it again.
    const ok = await confirm({
      title: F.title,
      consequence: F.confirm(data.confirm.count),
      confirmLabel: F.push,
    });
    if (!ok) return;
    setMessage(null);
    try {
      const done = await push({ key: templateKey, plan: data.confirm }).unwrap();
      setMessage({ ok: true, text: F.pushed(done.counts.push, done.counts.held) });
    } catch {
      setMessage({ ok: false, text: F.failed });
    }
  };

  return (
    <section
      className="space-y-2 max-w-3xl rounded-md border border-border-light p-4"
      data-testid="safety-fix"
      aria-label={F.title}
    >
      {dialog}
      <div className="flex items-center gap-1">
        <h4 className="font-medium">{F.title}</h4>
        <Hint label={F.tip} />
      </div>
      {data.bots.length === 0 ? (
        <p className="text-sm text-typography-600">{F.none}</p>
      ) : (
        <>
          <p className="text-sm">
            {data.parts.join(", ")} · {F.summary(data.counts.push, data.counts.held)}
          </p>
          <ul className="space-y-1 text-sm" data-testid="safety-fix-bots">
            {data.bots.map(bot => (
              <li key={bot.chatbotId}>
                <span className="font-medium">{bot.name}</span>
                {" · "}
                {bot.outcome === "held" && bot.heldBecause
                  ? F.held[bot.heldBecause]
                  : F.gets(bot.changes.join(", "))}
              </li>
            ))}
          </ul>
          {data.counts.push > 0 && (
            <Button
              type="button"
              variant="primary"
              disabled={pushing}
              onClick={send}
              data-testid="safety-fix-push"
            >
              {F.push}
            </Button>
          )}
        </>
      )}
      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={message.ok ? "text-sm" : "text-sm text-red-700"}
        >
          {message.text}
        </p>
      )}
    </section>
  );
};
