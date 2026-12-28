import { SearchVariant } from "../../types";

export const suggestionsStyles = {
  [SearchVariant.DARK]: {
    header: "text-[14px] text-[#faf9f5]",
    suggestionButton:
      "bg-[#1E2025] border-[#292C33] text-[#F8F8F8] text-[14px] hover:text-[#29261f]",
    searchIcon: "text-[#797C84]",
  },
  [SearchVariant.LIGHT]: {
    header: "text-ds-ink-2",
    suggestionButton:
      "bg-ds-surface border-ds-line-strong text-ds-ink text-[14px] hover:bg-ds-sunken",
    searchIcon: "text-ds-muted",
  },
};
