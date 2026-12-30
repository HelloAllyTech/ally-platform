import React from "react";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { en } from "@constants";
import {
  AgentChatMessage,
  AgentQuestionEvent,
  CourseCopilotSuggestedAction,
  CourseReviewFinding,
} from "@types";

import { AgentAnswerPayload, QuestionCard } from "./QuestionCard";
import { citationMarkdownComponents, linkCitations } from "../context-citation";
import { sharedMarkdownComponents } from "../markdown/markdownComponents";
import { Button, Loading, Notice } from "../v2";

import "./agentChat.css";

export type AgentChatStrings = typeof en.agentChat.chat;

export interface ChatMessageProps {
  message: AgentChatMessage;
  onAnswerQuestion: (payload: AgentAnswerPayload) => void | Promise<boolean | void | "open">;
  /** A chip was clicked: send this text as the admin's next turn. */
  onSendSuggestion?: (text: string) => void;
  /** Re-send the last user turn (the error's Retry chip). */
  onRetry?: () => void;
  disabled?: boolean;
  /** The feature's own wording where it differs from the shared `en.agentChat.chat`. */
  strings?: Partial<AgentChatStrings>;
  /**
   * Turns a tool note into what the admin reads, for a feed that records raw tool names (Builder)
   * rather than the sentence to show.
   */
  formatToolNote?: (note: string) => string;
  /**
   * Draw Context Library codes in the reply (`[LD-0004]`, `[CC-0042]`) as chips that open the
   * entry, for an agent that cites them (Course Copilot).
   */
  citations?: boolean;
  /** Question cards with less to read (see QuestionCard's `compact`). */
  compactQuestions?: boolean;
  /** FX15 F8: the host's message box answers question cards (see QuestionCard's `answerOutside`). */
  answerOutside?: boolean;
  /** Good Bots phase 3: the question card's "Help me decide" (the host sends the message). */
  onHelpDecide?: (question: AgentQuestionEvent) => void;
  /** Good Bots phase 3: the question card's "Use your recommendation". */
  offerRecommendation?: boolean;
}

/**
 * One row of an agent chat feed — shared by Builder, Course Copilot and the character interview.
 *
 * Tool activity renders as small notes above the bubble rather than as transcript lines: what the
 * agent just did is worth seeing at a glance, but it is not what the admin is here to read, and
 * interleaving it with the prose buries the question.
 *
 * Everything the agent authored is normalised with `Array.isArray`/`typeof` before it is mapped —
 * a string where an array was expected once crashed Builder's PRD panel, and a chat row is not
 * worth taking the feed down for.
 */
export const ChatMessage: React.FC<ChatMessageProps> = ({
  message,
  onAnswerQuestion,
  onSendSuggestion,
  onRetry,
  disabled = false,
  strings: stringOverrides,
  formatToolNote,
  citations = false,
  compactQuestions = false,
  answerOutside = false,
  onHelpDecide,
  offerRecommendation = false,
}) => {
  const strings: AgentChatStrings = { ...en.agentChat.chat, ...stringOverrides };

  if (message.question) {
    return (
      <QuestionCard
        question={message.question}
        answeredWith={message.answeredWith}
        answeredAnswer={message.answeredAnswer}
        onAnswer={onAnswerQuestion}
        disabled={disabled}
        compact={compactQuestions}
        answerOutside={answerOutside}
        onHelpDecide={onHelpDecide}
        offerRecommendation={offerRecommendation}
      />
    );
  }

  const content = typeof message.content === "string" ? message.content : "";

  if (message.role === "user") {
    return (
      <div className="ally-chat__user-row">
        <div className="ally-chat__user">{content}</div>
      </div>
    );
  }

  const toolNotes = (Array.isArray(message.toolNotes) ? message.toolNotes : [])
    .filter((note): note is string => typeof note === "string" && note.trim().length > 0)
    .map(note => (formatToolNote ? formatToolNote(note) : note));
  const findings = (Array.isArray(message.reviewFindings) ? message.reviewFindings : []).filter(
    (finding): finding is CourseReviewFinding =>
      Boolean(finding) && typeof finding.note === "string" && finding.note.trim().length > 0,
  );
  const actions = (Array.isArray(message.suggestedActions) ? message.suggestedActions : []).filter(
    (action): action is CourseCopilotSuggestedAction =>
      Boolean(action) && typeof action.label === "string" && typeof action.message === "string",
  );

  const hasBody = content.trim().length > 0;
  const showBubble = hasBody || message.isStreaming || message.interrupted;
  const canRetry = Boolean(message.retryable && onRetry);

  // Nothing to draw: a turn whose only output was a question card (drawn as its own row) or an
  // internal tool the contract hides. Rendering an empty wrapper would leave a stray flex gap.
  if (!showBubble && !toolNotes.length && !findings.length && !actions.length && !message.error) {
    return null;
  }

  return (
    <div className="ally-chat__turn">
      {toolNotes.length > 0 && (
        <div className="ally-chat__notes">
          {toolNotes.map((note, noteIndex) => (
            // A span, not the legacy system's <Tag>: Tag renders a <button>, and a note that looks
            // clickable and does nothing is a worse affordance than plain text.
            <span key={`${note}-${noteIndex}`} className="ally-chat__note">
              {note}
            </span>
          ))}
        </div>
      )}

      {/* Nothing written yet: a small inline "Thinking…" rather than an empty box. */}
      {showBubble && !hasBody && message.isStreaming && !message.interrupted && (
        <div className="ally-chat__thinking" data-testid="agent-thinking">
          <Loading label={strings.thinking} />
        </div>
      )}

      {showBubble && (hasBody || message.interrupted) && (
        <div className="ally-chat__tile">
          {hasBody ? (
            <div className="ally-chat__prose">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={citations ? citationMarkdownComponents : sharedMarkdownComponents}
              >
                {citations ? linkCitations(content) : content}
              </ReactMarkdown>
            </div>
          ) : message.isStreaming ? (
            <Loading label={strings.thinking} />
          ) : null}
          {message.interrupted && <p className="ally-chat__interrupted">{strings.interrupted}</p>}
        </div>
      )}

      {findings.length > 0 && (
        <div className="ally-chat__tile">
          <p className="ally-chat__heading">{strings.reviewHeading}</p>
          <ul className="ally-chat__findings">
            {findings.map((finding, index) => (
              <li key={`${finding.itemId ?? "course"}-${index}`} className="ally-chat__finding">
                <div className="ally-chat__finding-main">
                  {/* Plain span for the severity, not a Tag (a <button>) — it is a label. */}
                  <span
                    className={
                      finding.severity === "fix"
                        ? "ally-chat__sev ally-chat__sev--fix"
                        : "ally-chat__sev"
                    }
                  >
                    {finding.severity === "fix" ? strings.findingFix : strings.findingConsider}
                  </span>
                  <p className="ally-chat__finding-note">{finding.note}</p>
                </div>
                {/* Only a finding the reviewer could express as a tool call gets an action: the
                    chip sends it as a chat turn, so the same edit path (and structural-lock
                    handling) runs as for any other request. */}
                {finding.suggestedAction && onSendSuggestion && (
                  <Button
                    variant="secondary"
                    className="ally-chat__btn"
                    disabled={disabled}
                    onClick={() =>
                      onSendSuggestion(strings.applyFindingMessage(finding.note, finding.itemId))
                    }
                  >
                    {strings.applyFinding}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {message.error && (
        <div className="ally-chat__error">
          <Notice kind="error" title={message.error} />
          {canRetry && (
            <Button
              variant="secondary"
              className="ally-chat__btn"
              disabled={disabled}
              onClick={onRetry}
            >
              {strings.retry}
            </Button>
          )}
        </div>
      )}

      {actions.length > 0 && onSendSuggestion && (
        <div role="group" className="ally-chat__actions" aria-label={strings.suggestedActionsLabel}>
          {actions.map((action, index) => (
            <Button
              key={`${action.label}-${index}`}
              variant="secondary"
              className="ally-chat__btn"
              disabled={disabled}
              onClick={() => onSendSuggestion(action.message)}
            >
              {action.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
};
