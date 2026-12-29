import { FC } from "react";

import { Search } from "lucide-react";

import { Button } from "@ally-ui-mono/design-system";

interface SuggestionsContainerProps {
  suggestions: string[];
  onSelect: (suggestion: string) => void;
  isRow?: boolean;
  isCenter?: boolean;
  suggestionsTitle?: string;
}

/**
 * A list of suggestion chips for a quick search. Built from library buttons and tokens, so it
 * follows light and dark with the rest of the app.
 */
const SuggestionsContainer: FC<SuggestionsContainerProps> = ({
  suggestions,
  onSelect,
  isRow = true,
  isCenter = false,
  suggestionsTitle,
}) => (
  <div
    data-testid="suggestions-container"
    className={`flex ${isCenter ? "justify-center" : ""} w-full mt-[10%] sm:mt-[5%] px-4 md:px-0`}
  >
    <div className="min-w-[200px] text-left">
      <div className="ds-type-body-compact mb-4 text-ds-ink-2" data-testid="suggestions-header">
        {suggestionsTitle || "Try:"}
      </div>
      <div
        data-testid="suggestions-list"
        className={`flex w-full gap-4 justify-center ${
          isRow
            ? "flex-col items-start sm:flex-row sm:flex-wrap sm:items-center"
            : "flex-col items-start"
        }`}
      >
        {suggestions?.map(chip => (
          <Button
            key={chip}
            variant="secondary"
            size="sm"
            data-testid={`suggestion-chip-${chip.toLowerCase().replace(/\s+/g, "-")}`}
            icon={<Search aria-hidden data-testid="suggestion-chip-icon" />}
            onClick={() => onSelect(chip)}
          >
            {chip}
          </Button>
        ))}
      </div>
    </div>
  </div>
);

export default SuggestionsContainer;
