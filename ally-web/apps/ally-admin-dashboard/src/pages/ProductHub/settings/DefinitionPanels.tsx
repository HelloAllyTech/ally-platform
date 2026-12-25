import React, { useState } from "react";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import type { HubDefinitions, HubExample, HubWord } from "@api/productHubDecisionRules";

import { decisionRulesCopy } from "../copy";
import { Button } from "../HubButton";
import { Select, TextArea } from "../HubControls";
import { DEFINITION_LIMITS, pointsOf } from "./opportunity.rules";
import { SidePanel } from "./SidePanel";

const c = decisionRulesCopy.definitions;
const { done } = decisionRulesCopy.panel;

const Words: React.FC<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}> = ({ id, label, value, onChange }) => (
  <TextArea
    id={id}
    labelText={label}
    value={value}
    rows={5}
    maxLength={DEFINITION_LIMITS.text}
    onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
  />
);

/** What makes an opportunity good, and when one is too big or too small. */
export const GoodPanel: React.FC<{
  value: HubDefinitions;
  onClose: () => void;
  onDone: (value: Pick<HubDefinitions, "good" | "tooBig" | "tooSmall">) => void;
}> = ({ value, onClose, onDone }) => {
  const [good, setGood] = useState(value.good.join("\n"));
  const [tooBig, setTooBig] = useState(value.tooBig);
  const [tooSmall, setTooSmall] = useState(value.tooSmall);
  return (
    <SidePanel wide title={c.good} onClose={onClose}>
      <TextArea
        id="hub-good-points"
        labelText={c.points}
        helperText={c.pointsHelp}
        rows={12}
        value={good}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setGood(e.target.value)}
      />
      <Words id="hub-good-too-big" label={c.tooBig} value={tooBig} onChange={setTooBig} />
      <Words id="hub-good-too-small" label={c.tooSmall} value={tooSmall} onChange={setTooSmall} />
      <div>
        <Button
          kind="primary"
          size="md"
          disabled={!pointsOf(good.split("\n")).length || !tooBig.trim() || !tooSmall.trim()}
          onClick={() =>
            onDone({ good: good.split("\n"), tooBig: tooBig.trim(), tooSmall: tooSmall.trim() })
          }
        >
          {done}
        </Button>
      </div>
    </SidePanel>
  );
};

/** One of the five words: both halves are needed. */
export const WordPanel: React.FC<{
  word: HubWord;
  value: { is: string; isNot: string };
  onClose: () => void;
  onDone: (value: { is: string; isNot: string }) => void;
}> = ({ word, value, onClose, onDone }) => {
  const [is, setIs] = useState(value.is);
  const [isNot, setIsNot] = useState(value.isNot);
  return (
    <SidePanel title={c.words[word]} onClose={onClose}>
      <Words id="hub-word-is" label={c.is} value={is} onChange={setIs} />
      <Words id="hub-word-is-not" label={c.isNot} value={isNot} onChange={setIsNot} />
      <div>
        <Button
          kind="primary"
          size="md"
          disabled={!is.trim() || !isNot.trim()}
          onClick={() => onDone({ is: is.trim(), isNot: isNot.trim() })}
        >
          {done}
        </Button>
      </div>
    </SidePanel>
  );
};

/** One example, good or not, always with its reason. */
export const ExamplePanel: React.FC<{
  example?: HubExample;
  onClose: () => void;
  onDone: (example: HubExample) => void;
  onRemove: () => void;
}> = ({ example, onClose, onDone, onRemove }) => {
  const [text, setText] = useState(example?.text ?? "");
  const [good, setGood] = useState(example?.good ?? true);
  const [why, setWhy] = useState(example?.why ?? "");
  return (
    <SidePanel title={example ? c.editExample : c.addExample} onClose={onClose}>
      <Words id="hub-example-text" label={c.example} value={text} onChange={setText} />
      <Select
        id="hub-example-good"
        labelText={c.verdict}
        value={good ? "yes" : "no"}
        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setGood(e.target.value === "yes")}
      >
        <SelectItem value="yes" text={c.isGood} />
        <SelectItem value="no" text={c.isNotGood} />
      </Select>
      <Words id="hub-example-why" label={c.why} value={why} onChange={setWhy} />
      <div className="flex flex-wrap gap-2">
        <Button
          kind="primary"
          size="md"
          disabled={!text.trim() || !why.trim()}
          onClick={() => onDone({ text: text.trim(), good, why: why.trim() })}
        >
          {done}
        </Button>
        {example && (
          <Button kind="danger--tertiary" size="md" onClick={onRemove}>
            {c.removeExample}
          </Button>
        )}
      </div>
    </SidePanel>
  );
};
