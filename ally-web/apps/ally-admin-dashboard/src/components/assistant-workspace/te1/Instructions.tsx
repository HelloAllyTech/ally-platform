import React, { useCallback, useId, useState } from "react";

import { useHref, useNavigate } from "react-router-dom";

import { Button, Link } from "@ally-ui-mono/design-system";
import {
  useCheckAssistantInstructionMutation,
  useGetAssistantPromptQuery,
  useGetUserListsQuery,
} from "@api";
import type { InstructionLint, PromptSection } from "@api";
// The routes alone: the `@constants` barrel does module-load-time work (ally-web CLAUDE.md).
import { ROUTES } from "@constants/common";

import { TE1_COPY } from "./copy";
import { fillIn, lockIcon } from "./rich";

import type { SaveOutcome } from "../RegistryField";

import "./te1.css";

const A = TE1_COPY.answers;

/** A library link that stays in the app on a plain click; a modified click opens a new tab. */
const InAppLink: React.FC<{ to: string; children: React.ReactNode }> = ({ to, children }) => {
  const navigate = useNavigate();
  const href = useHref(to);
  const onClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    navigate(to);
  };
  return (
    <Link href={href} onClick={onClick}>
      {children}
    </Link>
  );
};

/** GR1's reason as the texts want it inside "This can't be saved: {reason}." */
const reasonOf = (reason: string) => reason.trim().replace(/[.!]+$/, "");

/**
 * Runs the instruction check before a save (TEXTS-TE1 §4). A refusal blocks the save with its
 * reason; a rule the instruction disagrees with is a note, and the save goes ahead. While Ally's
 * switch is off the check route is 404 and the save goes ahead as today; so does a check that
 * can't be reached (the server checks again on save).
 */
export const checkedSave = async (
  text: string,
  check: (text: string) => Promise<{ refused: string | null; lints: InstructionLint[] }>,
  save: () => Promise<SaveOutcome>,
  onNotes: (notes: InstructionLint[]) => void,
): Promise<SaveOutcome> => {
  try {
    const result = await check(text);
    if (result.refused) {
      onNotes([]);
      return {
        status: "refused",
        message: fillIn(A.refused, { reason: reasonOf(result.refused) }),
      };
    }
    onNotes(result.lints.filter(l => l.level !== "refuse"));
  } catch {
    // 404 (the switch is off) or not reachable: save as today; the server's own check still runs.
    onNotes([]);
  }
  return save();
};

/** See the prompt: Ally's locked parts greyed with a lock and "Ally"; the owner's part "Yours". */
export const PromptView: React.FC<{ sections: PromptSection[]; id: string }> = ({
  sections,
  id,
}) => (
  <div className="ally-prompt" id={id} data-testid="prompt-view">
    <p className="ds-type-body-compact text-ds-muted">{A.promptHelp}</p>
    {sections.map(s => (
      <div
        key={s.part}
        className={`ally-prompt__part ${s.locked ? "ally-prompt__part--locked" : "ally-prompt__part--mine"}`}
        data-testid={`prompt-${s.part}`}
        data-locked={s.locked ? "true" : "false"}
      >
        <p className="ally-prompt__who">
          {s.locked && lockIcon}
          {s.locked ? A.promptAlly : A.promptYours}
          <span aria-hidden="true">·</span>
          <span>{s.label}</span>
        </p>
        <span className="ds-type-body-compact text-ds-muted">{s.text}</span>
      </div>
    ))}
  </div>
);

/**
 * The instruction check, for the form's instructions field: `guard` wraps the field's save, and
 * `notes` are the rules it disagrees with (shown by `InstructionsExtras`).
 */
export const useInstructionCheck = (chatbotId: string) => {
  const [check] = useCheckAssistantInstructionMutation();
  const [notes, setNotes] = useState<InstructionLint[]>([]);
  const guard = useCallback(
    (value: unknown, save: () => Promise<SaveOutcome>) =>
      checkedSave(
        typeof value === "string" ? value : "",
        text => check({ id: chatbotId, text }).unwrap(),
        save,
        setNotes,
      ),
    [chatbotId, check],
  );
  return { notes, guard };
};

/**
 * TE1 phase 1 (TEXTS-TE1 §4): under the bot's instructions in the workspace form, the line saying
 * what instructions can and can't do, the rules a saved instruction disagrees with, where a list's
 * own instructions are, and See the prompt. While Ally's switch is off the prompt route is 404, so
 * the link is hidden.
 */
export const InstructionsExtras: React.FC<{ chatbotId: string; notes: InstructionLint[] }> = ({
  chatbotId,
  notes,
}) => {
  const promptId = useId();
  const prompt = useGetAssistantPromptQuery(chatbotId);
  const { data: lists } = useGetUserListsQuery(chatbotId);
  const [open, setOpen] = useState(false);

  const shownLists = (lists ?? []).filter(l => !l.deleted_at);
  const promptOn = Boolean(prompt.data) && !prompt.isError;

  return (
    <div className="ally-instructions" data-testid="instructions-extras">
      <p className="ds-type-body-compact text-ds-muted ally-ws__hint">{A.help}</p>
      {notes.length > 0 && (
        <div className="ally-instructions__notes" role="status">
          {notes.map(n => (
            <p key={n.message} className="ds-type-body-compact text-ds-muted ally-rules__note">
              {n.message}
            </p>
          ))}
        </div>
      )}
      {shownLists.length > 0 && (
        <p className="ds-type-body-compact text-ds-muted" data-testid="instructions-elsewhere">
          {A.elsewhere}{" "}
          {shownLists.map((l, i) => (
            <React.Fragment key={l.key}>
              {i > 0 && ", "}
              <InAppLink
                to={`${ROUTES.CHATBOT_DETAIL.replace(":botId", chatbotId)}?section=knowledge&part=lists&tool=${encodeURIComponent(l.key)}`}
              >
                {l.name}
              </InAppLink>
            </React.Fragment>
          ))}
        </p>
      )}
      {promptOn && (
        <>
          <Button
            variant="ghost"
            aria-expanded={open}
            aria-controls={promptId}
            onClick={() => setOpen(o => !o)}
          >
            {open ? A.promptHide : A.promptShow}
          </Button>
          {open && prompt.data && <PromptView sections={prompt.data.sections} id={promptId} />}
        </>
      )}
    </div>
  );
};
