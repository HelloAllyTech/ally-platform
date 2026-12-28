import { SearchVariant } from "../../types";

export const resourceCardStyles = {
  [SearchVariant.DARK]: {
    card: "bg-[#1E2025]",
    title: "text-[#faf9f5]",
    description: "text-[#faf9f5]",
    showMoreLess: "text-[#faf9f5]",
  },
  [SearchVariant.LIGHT]: {
    card: "bg-ds-surface border border-ds-line",
    title: "text-ds-ink",
    description: "text-ds-ink-2",
    showMoreLess: "text-ds-ink-2 hover:text-ds-ink",
  },
};
