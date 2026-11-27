import React from "react";

import { useGetAssistantAnswersQuery } from "@api";
import type { AnswerBecame, AssistantAnswer } from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { ANSWERS_COPY as C } from "../copy/answers";
import { Group } from "../fields";

import type { PartId, SectionId } from "../sections";

import "./yourAnswers.css";

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

const LANGUAGE: Record<string, string> = { en: "English", hi: "Hindi", "hi-Latn": "Hinglish" };

/** What an answer became, in words. */
export const becameLine = (b: AnswerBecame): string => {
  switch (b.kind) {
    case "entries":
      return b.n === 1
        ? fill(C.became.entriesOne, { list: b.listName })
        : fill(C.became.entries, { n: b.n, list: b.listName });
    case "not_turned":
      return fill(C.became.not_turned, { list: b.listName });
    case "options":
      return fill(C.became.options, { n: b.n, list: b.listName });
    case "field":
      return fill(C.became.field, { list: b.listName });
    case "languages":
      return fill(C.became.languages, {
        languages: b.languages.map(l => LANGUAGE[l] ?? l).join(", "),
      });
    case "list":
      return fill(C.became.list, { list: b.listName });
    default:
      return C.became[b.kind];
  }
};

const answerText = (a: AssistantAnswer["answer"]): string | null =>
  a === null ? null : a === true ? C.yes : a === false ? C.no : Array.isArray(a) ? a.join(", ") : a;

/** Where an answer lives now, so "Change it" opens it. */
const placeOf = (a: AssistantAnswer): { section: SectionId; part?: PartId } =>
  a.became.some(b => "list" in b)
    ? { section: "knowledge", part: "lists" }
    : a.became.some(b => b.kind === "helpline" || b.kind === "pack")
      ? { section: "settings" }
      : { section: "knowledge", part: "knows" };

/**
 * UX2 (§3, P5): "Nothing she said is lost." Every answer from setup, as written, with what it
 * became ("→ 3 entries in Volunteer shifts", "→ added to What it knows"), or, when no row could be
 * made from it, "Not turned into … yet. Add them now". Changing one opens where it lives now.
 */
export const YourAnswers: React.FC<{
  botId: string;
  canEdit: boolean;
  go: (section: SectionId, part?: PartId) => void;
}> = ({ botId, canEdit, go }) => {
  const { data } = useGetAssistantAnswersQuery(botId);
  if (!data?.template || !data.answers.length) return null;
  return (
    <Group title={C.title} hint={fill(C.hint, { template: data.template })} testId="your-answers">
      <ul className="ally-answers">
        {data.answers.map(a => {
          const text = answerText(a.answer);
          const place = placeOf(a);
          const notTurned = a.became.find(b => b.kind === "not_turned");
          return (
            <li key={a.key} className="ally-answers__item" data-testid="your-answer">
              <p className="ally-answers__ask">{a.ask}</p>
              {text ? (
                <q className="ally-answers__text">{text}</q>
              ) : (
                <p className="ally-small">{C.skipped}</p>
              )}
              {a.became
                .filter(b => b.kind !== "not_turned")
                .map(b => (
                  <p key={b.kind + ("list" in b ? b.list : "")} className="ally-answers__became">
                    {becameLine(b)}
                  </p>
                ))}
              {notTurned && (
                <p className="ally-answers__became ally-answers__became--warn">
                  {becameLine(notTurned)}{" "}
                  {canEdit && (
                    <Button
                      variant={ButtonVariant.TEXT}
                      size="sm"
                      type="button"
                      className="ally-answers__link"
                      onClick={() => go("knowledge", "lists")}
                    >
                      {C.became.addNow}
                    </Button>
                  )}
                </p>
              )}
              {canEdit && !notTurned && (
                <Button
                  variant={ButtonVariant.TEXT}
                  size="sm"
                  type="button"
                  className="ally-answers__link"
                  onClick={() => go(place.section, place.part)}
                >
                  {text ? C.change : C.answerNow}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Group>
  );
};
