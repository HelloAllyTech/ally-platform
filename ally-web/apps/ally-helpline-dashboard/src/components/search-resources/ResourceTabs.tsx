import { FC, useMemo } from "react";

import { TabStrip } from "@ally-ui-mono/design-system";
import { Resource } from "@ally-ui-mono/ui-shared/types";

export interface ResourceTabsProps {
  resources: Resource[];
  categoryCountList?: { [key: string]: number };
  selectedCategory: string;
  setSelectedCategory: (category: string) => void;
  allLabel?: string;
  translateCategory?: (category: string) => string;
}

/** Category tabs for the search results, each with its count. */
const ResourceTabs: FC<ResourceTabsProps> = ({
  resources,
  selectedCategory,
  categoryCountList,
  setSelectedCategory,
  allLabel,
  translateCategory,
}) => {
  const getCategoryCount = (category: string) =>
    resources?.filter(resource => resource.category === category).length;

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
