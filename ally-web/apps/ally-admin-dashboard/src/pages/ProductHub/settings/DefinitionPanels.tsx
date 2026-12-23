import React, { useState } from "react";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import type { HubExample, HubWord } from "@api/productHubDecisionRules";

import { decisionRulesCopy } from "../copy";
import { Button } from "../HubButton";
import { Select, TextArea } from "../HubControls";
import { DEFINITION_LIMITS } from "./decisionRules.rules";
import { SidePanel } from "./SidePanel";

const c = decisionRulesCopy.definitions;
const { done } = decisionRulesCopy.panel;

const Words: React.FC<{
  id: string;
  label: string;
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
}> = ({ id, label, value, readOnly, onChange }) => (
  <TextArea
    id={id}
    labelText={label}
    value={value}
    rows={5}
    maxLength={DEFINITION_LIMITS.text}
    disabled={readOnly}
    onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
  />
);

/** One of the five words: both halves are needed. */
export const WordPanel: React.FC<{
  word: HubWord;
  value: { is: string; isNot: string };
  readOnly: boolean;
  onClose: () => void;
  onDone: (value: { is: string; isNot: string }) => void;
}> = ({ word, value, readOnly, onClose, onDone }) => {
  const [is, setIs] = useState(value.is);
  const [isNot, setIsNot] = useState(value.isNot);
  return (
    <SidePanel title={c.words[word]} onClose={onClose}>
      <Words id="hub-word-is" label={c.is} value={is} readOnly={readOnly} onChange={setIs} />
      <Words
        id="hub-word-is-not"
        label={c.isNot}
        value={isNot}
        readOnly={readOnly}
        onChange={setIsNot}
      />
      {!readOnly && (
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
      )}
    </SidePanel>
  );
};

/** One example, good or not, always with its reason. */
export const ExamplePanel: React.FC<{
  example?: HubExample;
  readOnly: boolean;
  onClose: () => void;
  onDone: (example: HubExample) => void;
  onRemove: () => void;
}> = ({ example, readOnly, onClose, onDone, onRemove }) => {
  const [text, setText] = useState(example?.text ?? "");
  const [good, setGood] = useState(example?.good ?? true);
  const [why, setWhy] = useState(example?.why ?? "");
  return (
    <SidePanel title={example ? c.editExample : c.addExample} onClose={onClose}>
      <Words
        id="hub-example-text"
        label={c.example}
        value={text}
        readOnly={readOnly}
        onChange={setText}
      />
      <Select
        id="hub-example-good"
        labelText={c.verdict}
        disabled={readOnly}
        value={good ? "yes" : "no"}
        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setGood(e.target.value === "yes")}
      >
        <SelectItem value="yes" text={c.isGood} />
        <SelectItem value="no" text={c.isNotGood} />
      </Select>
      <Words id="hub-example-why" label={c.why} value={why} readOnly={readOnly} onChange={setWhy} />
      {!readOnly && (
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
      )}
    </SidePanel>
  );
};
