import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import {
  InlineLoading,
  TextInput as CarbonTextInput,
} from "@components/design-system-v2/adapters/Controls";

import { TEMPLATES_ADMIN_COPY as C } from "./copy";
import { Hint } from "./fields";
import { botIdFrom } from "./NewTemplateForm";
import {
  type TemplateDraft,
  useCheckTemplateDraftMutation,
  useGetTemplateAdminQuery,
} from "./templatesAdminApi";

const K = C.check;

/**
 * Good Bots phase 4: the draft's safety check, beside Publish. The crisis suite is asked on a test
 * bot answering as a bot set up from this draft would; Publish waits until it passed on the saved
 * content. While it runs, the template is polled so the result appears on its own.
 */
export const SafetyCheck: React.FC<{
  templateKey: string;
  draft: TemplateDraft;
  /** Unsaved edits: the check runs on the saved draft, so it can't start yet. */
  dirty: boolean;
}> = ({ templateKey, draft, dirty }) => {
  const check = draft.check ?? null;
  const running = draft.check_blocker === "running";
  // Shares the editor's cache entry: polling refreshes the whole template while the check runs.
  useGetTemplateAdminQuery(templateKey, { pollingInterval: running ? 5000 : 0 });
  const [start, { isLoading: starting }] = useCheckTemplateDraftMutation();
  const [bot, setBot] = useState(check?.chatbotId ?? "");
  const [failed, setFailed] = useState<string | null>(null);
  const botId = botIdFrom(bot);

  const run = async () => {
    if (!botId) return;
    setFailed(null);
    try {
      await start({ key: templateKey, chatbotId: botId }).unwrap();
    } catch (error) {
      const code = (error as { data?: { errorCode?: string } })?.data?.errorCode;
      setFailed(K.failedToStart[code ?? "default"] ?? K.failedToStart.default);
    }
  };

  const failedLanguages = (check?.languages ?? []).filter(l => l.status !== "pass");
  const status = dirty
    ? K.saveFirst
    : draft.check_blocker === "not_run"
      ? K.notRun
      : draft.check_blocker === "stale"
        ? K.stale
        : draft.check_blocker === "failed"
          ? check?.state === "error"
            ? K.error
            : K.failed(failedLanguages.map(l => l.language).join(", "))
          : draft.check_blocker === null
            ? K.passed(check?.languages.length ?? 0)
            : null;

  return (
    <section
      className="space-y-2 rounded-md border border-border-light p-4"
      data-testid="template-check"
      aria-label={K.title}
    >
      <div className="flex items-center gap-1">
        <h4 className="font-medium">{K.title}</h4>
        <Hint label={K.tip} />
      </div>
      {running ? (
        <InlineLoading description={K.running} />
      ) : (
        status && (
          <p
            role={draft.check_blocker === null && !dirty ? "status" : undefined}
            className="text-sm"
            data-testid="template-check-status"
          >
            {status}
          </p>
        )
      )}
      {!running && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[20rem]">
            <CarbonTextInput
              id="template-check-bot"
              labelText={K.bot}
              helperText={K.botHelp}
              value={bot}
              data-testid="template-check-bot"
              invalid={bot.trim() !== "" && !botId}
              invalidText={K.botInvalid}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setBot(e.target.value)}
            />
          </div>
          <Button
            type="button"
            variant="primary"
            disabled={!botId || dirty || starting}
            onClick={run}
            data-testid="template-check-run"
          >
            {check ? K.runAgain : K.run}
          </Button>
        </div>
      )}
      {failed && (
        <p role="alert" className="text-sm text-red-700">
          {failed}
        </p>
      )}
    </section>
  );
};
