"use client";

import { FC, useMemo } from "react";

import { TabStrip } from "@ally-ui-mono/design-system";

import { Resource, SearchVariant } from "../../types";

/**
 * ResourceTabs component displays category tabs for filtering resources.
 * @component
 * @param {ResourceTabsProps} props - Props for ResourceTabs
 */
export interface ResourceTabsProps {
  resources: Resource[];
  categoryCountList?: { [key: string]: number };
  selectedCategory: string;
  setSelectedCategory: (category: string, isSearchTriggered?: boolean) => void;
  mode?: SearchVariant;
  allLabel?: string;
  translateCategory?: (category: string) => string;
}

const ResourceTabs: FC<ResourceTabsProps> = ({
  resources,
  selectedCategory,
  categoryCountList,
  setSelectedCategory,
  allLabel,
  translateCategory,
}) => {
  /**
   * Returns the count of resources in a category.
   * @param {string} category
   * @returns {number}
   */
  const getCategoryCount = (category: string) => {
    return resources?.filter(resource => resource.category === category).length;
  };

  /**
   * Returns the label for a category tab, including count.
   * @param {string} category
   * @returns {string}
   */
  const getCategoryLabel = (category: string) => {
    const label = allLabel || "All";
    const displayCategory = translateCategory ? translateCategory(category) : category;

    if (categoryCountList) {
      if (category === "All") {
        const totalCount = Object.values(categoryCountList).reduce((sum, count) => sum + count, 0);
        return `${label} (${totalCount})`;
      }
      return `${displayCategory} (${categoryCountList[category] || 0})`;
    }
    if (category === "All") {
      return `${label} (${resources?.length || 0})`;
    }
    return `${displayCategory} (${getCategoryCount(category) || 0})`;
  };

  const categoryList = useMemo(() => {
    if (categoryCountList) {
      return ["All", ...Object.keys(categoryCountList)];
    }
    return ["All"];
  }, [categoryCountList]);

  const items = categoryList.map(category => ({
    value: category,
    label: getCategoryLabel(category),
  }));
  const value = categoryList.includes(selectedCategory) ? selectedCategory : categoryList[0];

  return (
    <div className="relative w-full">
      <div className="overflow-x-auto">
        <div className="min-w-max capitalize">
          <TabStrip
            label="Resource categories"
            items={items}
            value={value}
            onValueChange={category => setSelectedCategory(category)}
          />
        </div>
      </div>
    </div>
  );
};

export default ResourceTabs;
