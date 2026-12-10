import React, { useCallback, useEffect, useRef, useState } from "react";

import { useNavigate } from "react-router-dom";

import { useCreateBlankBotDraftMutation, useSetBuildModeMutation } from "@api";
import { Button, Orb } from "@components/v2";
import { ROUTES } from "@constants";

import { BUILD_COPY } from "./create/copy";
import { codeOf, messageOf } from "./create/logic";
import { forgetStart } from "./flow/pendingStart";

import "./create/build.css";

/** The query parameter that carries the template to the Create and Build screen, once. */
export const TEMPLATE_PARAM = "template";

/**
 * A template picked on the Create tab (or on the landing page, before sign-in) with the saved
 * copilot on: the good bot is made at the click and the copilot-and-preview screen opens on it at
 * once, with the template's id on the address. That screen applies the template and the copilot
 * asks only what the template leaves open, so there is no second pick and no screen of questions
 * first. A blank is reused by the server (the newest untouched one, at most three), and this asks
 * once per mount, so a double load makes one.
 *
 * The build mode is stored here, with a path (a chosen path touches a blank, so the next
 * "Start from scratch" gets its own), so that a reload before the template lands, and every later
 * visit, still opens the Create and Build screen rather than the one-question-per-screen setup.
 */
export const TemplateLanding: React.FC<{ templateId: string }> = ({ templateId }) => {
  const navigate = useNavigate();
  const [create] = useCreateBlankBotDraftMutation();
  const [setBuildMode] = useSetBuildModeMutation();
  const asked = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);

  const go = useCallback(async () => {
    setProblem(null);
    try {
      const blank = await create().unwrap();
      await setBuildMode({ id: blank.id, mode: "copilot", path: "template" }).unwrap();
      forgetStart();
      navigate(`${ROUTES.CHATBOT_NEW_SESSION(blank.id)}?${TEMPLATE_PARAM}=${templateId}`, {
        replace: true,
      });
    } catch (error) {
      setProblem(
        codeOf(error) === "too_many_blanks"
          ? BUILD_COPY.tooManyBlanks
          : (messageOf(error) ?? BUILD_COPY.loadFailed),
      );
    }
  }, [create, setBuildMode, navigate, templateId]);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void go();
  }, [go]);

  return (
    <div className="ally-v2 ally-gb ally-build ally-build--loading" data-testid="template-landing">
      {problem ? (
        <div role="alert">
          <p className="ally-error">{problem}</p>
          <Button variant="secondary" onClick={() => void go()}>
            {BUILD_COPY.retry}
          </Button>
        </div>
      ) : (
        <>
          <Orb size={48} working />
          <p className="ally-small">{BUILD_COPY.loading}</p>
        </>
      )}
    </div>
  );
};
