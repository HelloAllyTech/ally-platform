import { useCallback, useState } from "react";

import { useDispatch } from "react-redux";
import { toast } from "sonner";

import { baseAPI, useAnswerStrategyQuestionMutation } from "@api";
import { TAG_TYPES } from "@constants";
import type { StrategyAnswerBody } from "@types";
import { getErrorMessage } from "@utils";

import { copy } from "../../../ProductStrategy/copy";

const without = <T>(record: Record<string, T>, key: string): Record<string, T> => {
  const next = { ...record };
  delete next[key];
  return next;
};

const statusOf = (error: unknown): unknown =>
  error && typeof error === "object" && "status" in error
    ? (error as { status?: unknown }).status
    : undefined;

/**
 * Sends an answer and says what happened. The card stays on screen, marked as saving, until the
 * server's refreshed feed (its slot already refilled) replaces it, so nothing typed is lost if the
 * answer is refused:
 *  - 409: the card was already answered or replaced. Refetch the state and say so briefly.
 *  - 400: the choice doesn't fit the card. The server's message is written for the owner.
 *  - 403: the shared error handler has already said so.
 */
export const useAnswerQuestion = () => {
  const dispatch = useDispatch();
  const [send] = useAnswerStrategyQuestionMutation();
  const [sending, setSending] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const answer = useCallback(
    async (id: string, body: StrategyAnswerBody): Promise<boolean> => {
      setSending(s => ({ ...s, [id]: true }));
      setErrors(e => without(e, id));
      try {
        await send({ id, ...body }).unwrap();
        return true;
      } catch (error) {
        const status = statusOf(error);
        if (status === 409) {
          toast(copy.questions.conflict);
          dispatch(baseAPI.util.invalidateTags([TAG_TYPES.STRATEGY_AGENT_STATE]));
        } else if (status === 400) {
          setErrors(e => ({ ...e, [id]: getErrorMessage(error, copy.questions.invalid) }));
        } else if (status !== 403) {
          setErrors(e => ({ ...e, [id]: copy.questions.failed }));
          toast.error(copy.questions.failed);
        }
        return false;
      } finally {
        setSending(s => without(s, id));
      }
    },
    [dispatch, send],
  );

  return { answer, sending, errors };
};
