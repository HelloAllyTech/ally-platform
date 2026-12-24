import React from "react";

import { Button as DsButton, Input } from "@ally-ui-mono/design-system";
import { TrashRed } from "@assets";
import { en } from "@constants";

interface DialectSamplesFieldProps {
  samples: string[];
  onChange: (samples: string[]) => void;
  maxCount?: number;
}

export const DialectSamplesField: React.FC<DialectSamplesFieldProps> = ({
  samples,
  onChange,
  maxCount = 20,
}) => {
  const handleSampleChange = (index: number, value: string) => {
    onChange(samples.map((sample, i) => (i === index ? value : sample)));
  };

  const handleRemoveSample = (index: number) => {
    onChange(samples.filter((_, i) => i !== index));
  };

  const handleAddSample = () => {
    onChange([...samples, ""]);
  };

  return (
    <div className="flex flex-col gap-2 w-full">
      {samples.map((sample, index) => (
        <div key={index} className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <Input
              type="text"
              aria-label={`Dialect sample ${index + 1}`}
              value={sample}
              onChange={e => handleSampleChange(index, e.target.value)}
              placeholder={en.simulation.dialectSamplePlaceholder}
            />
          </div>
          <DsButton
            variant="ghost"
            size="sm"
            iconOnly
            onClick={() => handleRemoveSample(index)}
            aria-label={`Remove dialect sample ${index + 1}`}
            icon={<TrashRed className="w-4 h-4 text-destructive-500" />}
          />
        </div>
      ))}

      {samples.length < maxCount ? (
        <div>
          <DsButton variant="link" size="sm" onClick={handleAddSample}>
            + {en.simulation.addDialectSample}
          </DsButton>
        </div>
      ) : (
        <span className="text-destructive-500 text-xs">* {en.simulation.dialectSampleLimit}</span>
      )}
    </div>
  );
};
