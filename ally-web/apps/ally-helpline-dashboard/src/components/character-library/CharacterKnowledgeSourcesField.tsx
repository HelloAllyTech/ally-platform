import React from "react";

import { Button, Input } from "@ally-ui-mono/design-system";
import { Delete } from "@assets";
import { characterLibraryStrings as strings } from "@constants";
import { TextArea } from "@src/design-system-v2/adapters/Controls";
import { CharacterKnowledgeSource } from "@types";

interface CharacterKnowledgeSourcesFieldProps {
  sources: CharacterKnowledgeSource[];
  onChange: (sources: CharacterKnowledgeSource[]) => void;
  maxCount?: number;
  /** Locks every source and drops the add/remove controls. */
  readOnly?: boolean;
}

/** Repeatable title+text list the interview agent / admin uses to ground the character. */
export const CharacterKnowledgeSourcesField: React.FC<CharacterKnowledgeSourcesFieldProps> = ({
  sources,
  onChange,
  maxCount = 50,
  readOnly = false,
}) => {
  const handleTitleChange = (id: string, title: string) => {
    onChange(sources.map(source => (source.id === id ? { ...source, title } : source)));
  };

  const handleTextChange = (id: string, text: string) => {
    onChange(sources.map(source => (source.id === id ? { ...source, text } : source)));
  };

  const handleRemove = (id: string) => {
    onChange(sources.filter(source => source.id !== id));
  };

  const handleAdd = () => {
    onChange([...sources, { id: crypto.randomUUID(), title: "", text: "" }]);
  };

  if (readOnly && sources.length === 0) {
    return <span className="text-typography-500 text-base">—</span>;
  }

  return (
    <div className="flex flex-col gap-4 w-full">
      {sources.map(source => (
        <div
          key={source.id}
          className="flex flex-col gap-2 border border-border-light rounded-md p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1">
              <Input
                type="text"
                value={source.title}
                onChange={e => handleTitleChange(source.id, e.target.value)}
                placeholder={strings.knowledgeSourceTitlePlaceholder}
                readOnly={readOnly}
              />
            </div>
            {!readOnly && (
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                onClick={() => handleRemove(source.id)}
                aria-label={`Remove ${source.title || "knowledge source"}`}
                icon={<Delete className="w-4 h-4" />}
              />
            )}
          </div>
          <TextArea
            id={`knowledge-source-text-${source.id}`}
            labelText={source.title || "Knowledge source"}
            hideLabel
            value={source.text || ""}
            onChange={e => handleTextChange(source.id, e.target.value)}
            placeholder={strings.knowledgeSourceTextPlaceholder}
            readOnly={readOnly}
            rows={3}
          />
        </div>
      ))}

      {/* See DialectSamplesField: a cap is a limit, not a failure. */}
      {!readOnly && (
        <>
          <div className="self-start">
            <Button
              variant="link"
              size="sm"
              onClick={handleAdd}
              disabled={sources.length >= maxCount}
            >
              + {strings.addKnowledgeSource}
            </Button>
          </div>
          {sources.length >= maxCount && (
            <span className="text-typography-600 text-xs">{strings.knowledgeSourceLimit}</span>
          )}
        </>
      )}
    </div>
  );
};
