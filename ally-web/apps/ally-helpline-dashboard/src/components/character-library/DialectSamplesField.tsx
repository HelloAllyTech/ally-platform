import React from "react";

import { Button, Input } from "@ally-ui-mono/design-system";
import { Delete } from "@assets";
import { characterLibraryStrings as strings } from "@constants";

interface DialectSamplesFieldProps {
  samples: string[];
  onChange: (samples: string[]) => void;
  maxCount?: number;
  /** Locks every sample and drops the add/remove controls. */
  readOnly?: boolean;
}

/** Repeatable list of sample lines in the character's dialect/voice. */
export const DialectSamplesField: React.FC<DialectSamplesFieldProps> = ({
  samples,
  onChange,
  maxCount = 20,
  readOnly = false,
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

  if (readOnly && samples.length === 0) {
    return <span className="text-typography-500 text-base">—</span>;
  }

  return (
    <div className="flex flex-col gap-2 w-full">
      {samples.map((sample, index) => (
        <div key={index} className="flex items-center gap-2">
          <div className="flex-1">
            <Input
              type="text"
              value={sample}
              onChange={e => handleSampleChange(index, e.target.value)}
              placeholder={strings.dialectSamplePlaceholder}
              readOnly={readOnly}
            />
          </div>
          {!readOnly && (
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              onClick={() => handleRemoveSample(index)}
              aria-label={`Remove dialect sample ${index + 1}`}
              icon={<Delete className="w-4 h-4" />}
            />
          )}
        </div>
      ))}

      {/* Hitting a cap isn't an error, and hiding the button on the way made
          it look like the control had broken. Keep it in place, disabled,
          with the cap stated plainly. */}
      {!readOnly && (
        <>
          <div className="self-start">
            <Button
              variant="link"
              size="sm"
              onClick={handleAddSample}
              disabled={samples.length >= maxCount}
            >
              + {strings.addDialectSample}
            </Button>
          </div>
          {samples.length >= maxCount && (
            <span className="text-typography-600 text-xs">{strings.dialectSampleLimit}</span>
          )}
        </>
      )}
    </div>
  );
};
