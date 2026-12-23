import React from "react";

import { HUB_WORDS, type HubDefinitions, type HubWord } from "@api/productHubDecisionRules";

import { decisionRulesCopy } from "../copy";
import { Button } from "../HubButton";
import { TextArea } from "../HubControls";
import { DEFINITION_LIMITS } from "./decisionRules.rules";

const c = decisionRulesCopy.definitions;

const cell =
  "px-3 py-2.5 align-top max-md:flex max-md:flex-col max-md:gap-1 max-md:p-0 max-md:before:text-xs max-md:before:text-typography-700 max-md:before:content-[attr(data-label)]";

/**
 * Definitions (12-23): what the Hub's five words mean and what makes an opportunity good. Every
 * Hub agent is given this text, so it is said once, here. The five words are fixed; what they mean
 * is the product owner's.
 */
export const Definitions: React.FC<{
  value: HubDefinitions;
  readOnly: boolean;
  onChange: (next: HubDefinitions) => void;
  onWord: (word: HubWord) => void;
  /** Null: a new one. */
  onExample: (at: number | null) => void;
}> = ({ value, readOnly, onChange, onWord, onExample }) => (
  <section
    aria-label={c.title}
    data-testid="hub-decision-definitions"
    className="flex flex-col border border-solid border-border-medium bg-white"
  >
    <div className="flex flex-col gap-1 px-4 pb-4 pt-5">
      <h3 className="m-0 text-lg font-semibold">{c.title}</h3>
      <p className="m-0 max-w-[720px] text-sm text-typography-700">{c.about}</p>
    </div>
    <table className="w-full table-fixed border-collapse text-sm max-md:block">
      <thead className="max-md:hidden">
        <tr className="bg-gray-200 text-left">
          <th className="w-[18%] px-4 py-2.5 font-semibold">{c.word}</th>
          <th className="w-[41%] px-3 py-2.5 font-semibold">{c.is}</th>
          <th className="w-[41%] px-3 py-2.5 font-semibold">{c.isNot}</th>
        </tr>
      </thead>
      <tbody className="max-md:block">
        {HUB_WORDS.map(w => (
          <tr
            key={w}
            className="border-0 border-b border-solid border-border-light max-md:flex max-md:flex-col max-md:gap-2 max-md:p-4"
          >
            <th
              scope="row"
              className="py-1.5 pr-3 text-left align-top font-normal max-md:-ml-4 max-md:p-0"
            >
              <Button kind="ghost" size="sm" title={c.edit(c.words[w])} onClick={() => onWord(w)}>
                {c.words[w]}
              </Button>
            </th>
            <td data-label={c.is} className={cell}>
              {value.words[w].is}
            </td>
            <td data-label={c.isNot} className={cell}>
              {value.words[w].isNot}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
    <div className="flex flex-col gap-5 px-4 py-5">
      <TextArea
        id="hub-decision-good"
        labelText={c.good}
        helperText={c.goodHelp}
        rows={10}
        disabled={readOnly}
        value={value.good.join("\n")}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
          onChange({ ...value, good: e.target.value.split("\n") })
        }
      />
      <div className="grid gap-5 md:grid-cols-2">
        {(["tooBig", "tooSmall"] as const).map(k => (
          <TextArea
            key={k}
            id={`hub-decision-${k}`}
            labelText={c[k]}
            rows={3}
            maxLength={DEFINITION_LIMITS.text}
            disabled={readOnly}
            value={value[k]}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              onChange({ ...value, [k]: e.target.value })
            }
          />
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <h4 className="m-0 text-base font-semibold">{c.examples}</h4>
        {value.examples.length === 0 && (
          <p className="m-0 text-sm text-typography-700">{c.noExamples}</p>
        )}
        {value.examples.length > 0 && (
          <ul className="m-0 flex list-none flex-col p-0">
            {value.examples.map((x, i) => (
              <li
                key={`${i}-${x.text}`}
                className="flex items-start justify-between gap-3 border-0 border-b border-solid border-border-light py-3 text-sm"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span
                    className={`font-semibold ${x.good ? "text-success-600" : "text-warning-600"}`}
                  >
                    {x.good ? c.isGood : c.isNotGood}
                  </span>
                  <span>{x.text}</span>
                  <span className="text-typography-700">{x.why}</span>
                </div>
                {!readOnly && (
                  <Button
                    kind="ghost"
                    size="sm"
                    aria-label={`${c.editExample}: ${x.text}`}
                    onClick={() => onExample(i)}
                  >
                    {c.editExample}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!readOnly && value.examples.length < DEFINITION_LIMITS.examples && (
          <div>
            <Button kind="tertiary" size="sm" onClick={() => onExample(null)}>
              {c.addExample}
            </Button>
          </div>
        )}
      </div>
    </div>
    <p className="m-0 bg-primary-50 px-4 py-3.5 text-sm">
      <strong className="font-semibold">{c.whenNot}</strong> {c.whenNotText}
    </p>
  </section>
);
