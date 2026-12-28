import React, { useMemo } from "react";

import { useSearchParams } from "react-router-dom";

import { TabStrip } from "@ally-ui-mono/design-system";
import { en } from "@constants";

import { EvaluatorsTab } from "./EvaluatorsTab";
import { QuestionSetsTab } from "./QuestionSetsTab";
import { RunsTab } from "./RunsTab";
import { SkillsTab } from "./SkillsTab";
import { ValuesTab } from "./ValuesTab";
import { VariablesTab } from "./VariablesTab";

enum AILabTab {
  SKILLS = "skills",
  VARIABLES = "variables",
  VALUES = "values",
  RUNS = "runs",
  EVALUATORS = "evaluators",
  QUESTION_SETS = "question-sets",
}

const TAB_ITEMS = [
  { value: AILabTab.SKILLS, label: en.aiLab.tabs.skills },
  { value: AILabTab.VARIABLES, label: en.aiLab.tabs.variables },
  { value: AILabTab.VALUES, label: en.aiLab.tabs.values },
  { value: AILabTab.RUNS, label: en.aiLab.tabs.runs },
  { value: AILabTab.EVALUATORS, label: en.aiLab.tabs.evaluators },
  { value: AILabTab.QUESTION_SETS, label: en.aiLab.tabs.questionSets },
];

const VALID_TABS = new Set<string>(TAB_ITEMS.map(t => t.value));

export const AILab: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = useMemo(() => {
    const requested = searchParams.get("tab");
    return requested && VALID_TABS.has(requested) ? requested : AILabTab.SKILLS;
  }, [searchParams]);

  const renderTab = () => {
    switch (activeTab) {
      case AILabTab.VARIABLES:
        return <VariablesTab />;
      case AILabTab.VALUES:
        return <ValuesTab />;
      case AILabTab.RUNS:
        return <RunsTab />;
      case AILabTab.EVALUATORS:
        return <EvaluatorsTab />;
      case AILabTab.QUESTION_SETS:
        return <QuestionSetsTab />;
      case AILabTab.SKILLS:
      default:
        return <SkillsTab />;
    }
  };

  return (
    <div className="py-[2px] font-primary relative">
      <h1 className="text-2xl text-typography-900 pb-6 font-secondary">{en.aiLab.title}</h1>
      <div className="overflow-x-auto">
        <TabStrip
          items={TAB_ITEMS}
          value={activeTab}
          onValueChange={value => setSearchParams({ tab: value })}
          label={en.aiLab.title}
          idPrefix="ai-lab-tab"
        />
      </div>
      {renderTab()}
    </div>
  );
};
