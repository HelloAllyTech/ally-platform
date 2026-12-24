import React from "react";

import { Button as DsButton, Input } from "@ally-ui-mono/design-system";
import { TrashRed } from "@assets";
import { TextArea } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { CharacterKnowledgeSource } from "@types";

interface CharacterKnowledgeSourcesFieldProps {
  sources: CharacterKnowledgeSource[];
  onChange: (sources: CharacterKnowledgeSource[]) => void;
  maxCount?: number;
}

export const CharacterKnowledgeSourcesField: React.FC<CharacterKnowledgeSourcesFieldProps> = ({
  sources,
  onChange,
  maxCount = 50,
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

  return (
    <div className="flex flex-col gap-4 w-full">
      {sources.map(source => (
        <div
          key={source.id}
          className="flex flex-col gap-2 border border-border-light rounded-md p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <Input
                type="text"
                aria-label={en.simulation.knowledgeSourceTitlePlaceholder}
                value={source.title}
                onChange={e => handleTitleChange(source.id, e.target.value)}
                placeholder={en.simulation.knowledgeSourceTitlePlaceholder}
              />
            </div>
            <DsButton
              variant="ghost"
              size="sm"
              iconOnly
              onClick={() => handleRemove(source.id)}
              aria-label={`Remove ${source.title || "knowledge source"}`}
              icon={<TrashRed className="w-4 h-4 text-destructive-500" />}
            />
          </div>
          <TextArea
            id={`knowledge-source-text-${source.id}`}
            labelText={source.title || "Knowledge source"}
            hideLabel
            value={source.text || ""}
            onChange={e => handleTextChange(source.id, e.target.value)}
            placeholder={en.simulation.knowledgeSourceTextPlaceholder}
            rows={3}
          />
        </div>
      ))}

      {sources.length < maxCount ? (
        <div>
          <DsButton variant="link" size="sm" onClick={handleAdd}>
            + {en.simulation.addKnowledgeSource}
          </DsButton>
        </div>
      ) : (
        <span className="text-destructive-500 text-xs">* {en.simulation.knowledgeSourceLimit}</span>
      )}
    </div>
  );
};
