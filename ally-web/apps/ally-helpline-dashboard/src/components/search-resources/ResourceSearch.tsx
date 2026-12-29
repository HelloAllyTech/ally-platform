import { FC, useRef, useCallback, useEffect, useState } from "react";

import { ExpandableCard, InfiniteScroll, SearchField, Spinner } from "@ally-ui-mono/design-system";
import { SuggestionsContainer } from "@ally-ui-mono/ui-shared";
import { Resource } from "@ally-ui-mono/ui-shared/types";

import { sampleSuggestions } from "./constants";
import ResourceTabs from "./ResourceTabs";
import ResultsSkeleton from "./ResultsSkeleton";
import SearchPageHeader from "./SearchPageHeader";

export interface ResourceSearchProps {
  selectedCategory?: string;
  onCategoryChange?: (category: string) => void;
  onInfiniteScroll?: () => void;
  onSearch?: (searchTerm: string) => void;
  resources?: Resource[];
  isLoading?: boolean;
  searchQuery?: string;
  showHeader?: boolean;
  fullWidth?: boolean;
  showHeaderDescriptionInMobile?: boolean;
  isSuggestionsCenter?: boolean;
  isSuggestionsRow?: boolean;
  categoryCountList?: { [key: string]: number };
  allLabel?: string;
  noResultsLabel?: string;
  suggestionsTitle?: string;
  searchPlaceholder?: string;
  headerDescription?: string;
  logoAlt?: string;
  translateCategory?: (category: string) => string;
  viewMoreLabel?: string;
  viewLessLabel?: string;
  loadingLabel?: string;
}

/**
 * The search page body: a header, a search box with suggestions, category tabs and the result
 * cards with infinite scroll. Built from design-system parts.
 */
const ResourceSearch: FC<ResourceSearchProps> = ({
  selectedCategory,
  onCategoryChange = () => {},
  onInfiniteScroll = () => {},
  onSearch,
  resources = [],
  isLoading = false,
  searchQuery,
  showHeader = true,
  showHeaderDescriptionInMobile = true,
  isSuggestionsCenter = false,
  isSuggestionsRow = false,
  categoryCountList,
  allLabel,
  noResultsLabel,
  suggestionsTitle,
  searchPlaceholder,
  headerDescription,
  logoAlt,
  translateCategory,
  viewMoreLabel,
  viewLessLabel,
  loadingLabel = "Loading resources...",
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [expandedCard, setExpandedCard] = useState<string | null>(null);

  const scrollToTop = useCallback(() => {
    if (scrollContainerRef.current) {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      // Small delay to ensure content has rendered
      timeoutRef.current = setTimeout(() => {
        scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
        timeoutRef.current = null;
      }, 50);
    }
  }, []);

  useEffect(() => {
    if (searchQuery) scrollToTop();
  }, [searchQuery, scrollToTop]);

  useEffect(() => {
    if (selectedCategory) scrollToTop();
  }, [selectedCategory, scrollToTop]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const handleSearch = (searchTerm: string) => {
    if (onSearch && searchTerm) onSearch(searchTerm);
  };

  const renderNoResults = () => (
    <div className="w-full text-left px-4 pt-[10px]">
      <span className="text-ds-muted">
        {noResultsLabel
          ? noResultsLabel.replace("{{query}}", searchQuery ?? "")
          : `No results found for "${searchQuery ?? ""}"`}
      </span>
      <SuggestionsContainer
        suggestions={sampleSuggestions}
        isRow={false}
        isCenter={isSuggestionsCenter}
        onSelect={handleSearch}
        suggestionsTitle={suggestionsTitle}
      />
    </div>
  );

  const renderResultsBody = (): React.ReactNode | null => {
    if (!searchQuery) {
      return (
        <SuggestionsContainer
          isRow={isSuggestionsRow}
          isCenter={isSuggestionsCenter}
          suggestions={sampleSuggestions}
          onSelect={handleSearch}
          suggestionsTitle={suggestionsTitle}
        />
      );
    }
    if (isLoading && (!resources || resources.length === 0)) {
      return <ResultsSkeleton label={loadingLabel} />;
    } else if (resources && resources.length > 0) {
      return (
        <>
          <div className="w-full px-4 md:px-2 lg:px-0 md:w-[calc(100%-16px)] lg:w-full md:ml-2 lg:ml-0 md:mr-2 lg:mr-0">
            {categoryCountList && (
              <ResourceTabs
                resources={resources}
                selectedCategory={selectedCategory ?? "All"}
                categoryCountList={categoryCountList}
                setSelectedCategory={onCategoryChange}
                allLabel={allLabel}
                translateCategory={translateCategory}
              />
            )}
          </div>
          <div
            ref={scrollContainerRef}
            style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
            className="w-full pt-[14px] h-[90vh] overflow-y-auto flex flex-col gap-2 md:gap-4 items-center px-4 md:px-4 lg:px-0 pb-[300px]"
          >
            <InfiniteScroll onInfiniteScroll={onInfiniteScroll} isLoading={isLoading}>
              {resources.map(resource => (
                <ExpandableCard
                  key={resource.id}
                  title={resource.heading}
                  description={resource.content}
                  category={resource.category}
                  tags={resource.tags}
                  expanded={expandedCard === resource.id}
                  onExpandedChange={expanded => setExpandedCard(expanded ? resource.id : null)}
                  moreLabel={viewMoreLabel}
                  lessLabel={viewLessLabel}
                />
              ))}
            </InfiniteScroll>
            {isLoading && <Spinner size="sm" label="Loading" />}
          </div>
        </>
      );
    } else {
      return renderNoResults();
    }
  };

  return (
    <div
      className={`w-full h-full flex flex-col items-center ${
        !searchQuery && "justify-center"
      } overflow-y-hidden`}
    >
      <div className="w-full min-w-0 md:min-w-0 lg:min-w-[300px] flex flex-col items-center mb-32">
        <div className="w-full flex flex-col gap-2 items-center justify-center px-4 mb-2 md:px-4 lg:px-0">
          {showHeader && (
            <SearchPageHeader
              showDescriptionInMobile={showHeaderDescriptionInMobile}
              description={headerDescription}
              logoAlt={logoAlt}
            />
          )}
          <SearchField
            onSearch={handleSearch}
            suggestions={sampleSuggestions}
            initialValue={searchQuery ?? ""}
            placeholder={searchPlaceholder || "Need guidance? Search here.."}
          />
        </div>
        {renderResultsBody()}
      </div>
    </div>
  );
};

export default ResourceSearch;
