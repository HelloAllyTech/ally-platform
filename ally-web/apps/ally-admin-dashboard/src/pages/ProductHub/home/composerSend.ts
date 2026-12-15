import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubComposerContext,
  type HubComposerKind,
  type HubComposerResult,
  type HubComposerTurn,
  useGetHubComposerAgentQuery,
  useSendHubComposerMutation,
  useSendHubComposerTurnMutation,
} from "@api/productHubFrontDoor";
import type { HubCaptureResult, HubCaptureSource } from "@api/productHubIdeas";
import { useAnswerHubQuestionMutation } from "@api/productHubInterview";
import { collectBugReportContext } from "@pages/Roadmap/components/bugReportContext";

import { homeCopy, interviewCopy } from "../copy";

/** What one composer message did. */
type ComposerOutcome =
  | { kind: "answered" }
  /** `context`: where it was typed, sent along in case the Hub reads it as a bug (chunk 10l). */
  | { kind: "captured"; result: HubComposerResult; context: HubComposerContext }
  /** The composer agent read it (the Hub setting is on): what it did, and any ideas it started. */
  | { kind: "agent"; turn: HubComposerTurn; captures: HubCaptureResult[] }
  | { kind: "failed" };

interface ComposerMessage {
  /** The idea whose chat the composer sits under, if any. */
  ideaId?: string;
  /** The question waiting for a reply in that chat, if any. */
  questionId?: string;
  /** 12-15: the question chat it is asked in (no idea in view), to carry that chat on. */
  chatId?: string;
  text: string;
  source?: HubCaptureSource;
  /** 12-15: the kind picked on Home's capture control (sent to the front door only). */
  kind?: HubComposerKind;
}

/**
 * The one way a composer message is sent, on Home and on the idea page (chunk 10f).
 *
 * With the Hub setting "The Hub reads each message" on, a message in an idea's chat is one server
 * call: the composer agent reads it in its chat and decides (an answer, a new idea, a question back, a correction,
 * a pass, not sure, skip, the same as another idea), splitting mixed messages, and acts through the
 * Hub's services. With it off (the default) the simple rule runs here: a question waiting means the
 * message answers it; no question means it goes to the front door (an idea, a question or a
 * request, chunk 10c). The explicit overrides stay their own calls: "Start a new idea instead" (the
 * front door), and Pass to…, Not sure and Skip (the question's own mutations).
 *
 * A failure says so in a toast and returns `failed`, so the caller keeps the words in the box.
 */
export const useSendFromComposer = () => {
  const { data: agent } = useGetHubComposerAgentQuery();
  const agentOn = agent?.on === true;
  const [answer, answering] = useAnswerHubQuestionMutation();
  const [sendComposer, composing] = useSendHubComposerMutation();
  const [sendTurn, turning] = useSendHubComposerTurnMutation();

  const sendFromComposer = async ({
    ideaId,
    questionId,
    chatId,
    text,
    source = "typed",
    kind,
  }: ComposerMessage): Promise<ComposerOutcome> => {
    const words = text.trim();
    if (!words) return { kind: "failed" };
    // The agent reads messages in an idea's chat; with no idea in view the front door reads it.
    if (agentOn && ideaId) {
      try {
        const out = await sendTurn({ words, source, ideaId, questionId }).unwrap();
        return { kind: "agent", turn: out.turn, captures: out.captures };
      } catch (e) {
        toast.error(hubErrorMessage(e, homeCopy.sendFailed));
        return { kind: "failed" };
      }
    }
    if (ideaId && questionId) {
      try {
        await answer({ ideaId, questionId, answer: words }).unwrap();
        return { kind: "answered" };
      } catch (e) {
        toast.error(hubErrorMessage(e, interviewCopy.failed));
        return { kind: "failed" };
      }
    }
    try {
      // The screen, browser, OS and time, as the sidebar's "Report a bug" sends them: ally-be
      // files them with the report only when the message reads as something broken.
      // The browser's own address: this hook also runs where no router is mounted.
      const context = collectBugReportContext(window.location);
      const result = await sendComposer({
        words,
        source,
        context,
        ...(chatId ? { chatId } : {}),
        ...(kind ? { kind } : {}),
      }).unwrap();
      return { kind: "captured", result, context };
    } catch (e) {
      toast.error(hubErrorMessage(e, homeCopy.sendFailed));
      return { kind: "failed" };
    }
  };

  return {
    sendFromComposer,
    agentOn,
    sending: answering.isLoading || composing.isLoading || turning.isLoading,
  };
};
