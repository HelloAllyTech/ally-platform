import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { type HubComposerResult, useSendHubComposerMutation } from "@api/productHubFrontDoor";
import type { HubCaptureSource } from "@api/productHubIdeas";
import { useAnswerHubQuestionMutation } from "@api/productHubInterview";

import { homeCopy, interviewCopy } from "../copy";

/** What one composer message did. */
export type ComposerOutcome =
  | { kind: "answered" }
  | { kind: "captured"; result: HubComposerResult }
  | { kind: "failed" };

export interface ComposerMessage {
  /** The idea whose chat the composer sits under, if any. */
  ideaId?: string;
  /** The question waiting for a reply in that chat, if any. */
  questionId?: string;
  text: string;
  source?: HubCaptureSource;
}

/**
 * The one way a composer message is sent, on Home and on the idea page (chunk 10f). Today's rule
 * is simple: a question waiting means the message answers it; no question means it goes to the
 * front door (an idea, a question or a request, chunk 10c).
 *
 * Chunk 10g replaces this body with one server call: an agent reads the message against the
 * waiting question and decides (an answer, a new idea, a question back, a correction, a pass, not
 * sure, skip, the same as another idea), splitting mixed messages. Callers don't change. The
 * explicit overrides stay their own calls: "Start a new idea instead" (the front door), and Pass
 * to…, Not sure and Skip (the question's own mutations).
 *
 * A failure says so in a toast and returns `failed`, so the caller keeps the words in the box.
 */
export const useSendFromComposer = () => {
  const [answer, answering] = useAnswerHubQuestionMutation();
  const [sendComposer, composing] = useSendHubComposerMutation();

  const sendFromComposer = async ({
    ideaId,
    questionId,
    text,
    source = "typed",
  }: ComposerMessage): Promise<ComposerOutcome> => {
    const words = text.trim();
    if (!words) return { kind: "failed" };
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
      const result = await sendComposer({ words, source }).unwrap();
      return { kind: "captured", result };
    } catch (e) {
      toast.error(hubErrorMessage(e, homeCopy.sendFailed));
      return { kind: "failed" };
    }
  };

  return { sendFromComposer, sending: answering.isLoading || composing.isLoading };
};
