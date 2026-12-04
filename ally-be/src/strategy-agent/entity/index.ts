import { StrategyAgentMemory } from './strategy-agent-memory.entity';
import { StrategyAgentSettings } from './strategy-agent-settings.entity';
import { StrategyAnswer } from './strategy-answer.entity';
import { StrategyDocumentVersion } from './strategy-document-version.entity';
import { StrategyEdit } from './strategy-edit.entity';
import { StrategyElement } from './strategy-element.entity';
import { StrategyEvidence } from './strategy-evidence.entity';
import { StrategyIssue } from './strategy-issue.entity';
import { StrategyQuestion } from './strategy-question.entity';
import { StrategyRoleplayTheme } from './strategy-roleplay-theme.entity';
import { StrategyRun } from './strategy-run.entity';
import { StrategyRunStep } from './strategy-run-step.entity';
import { StrategySection } from './strategy-section.entity';
import { StrategyTargetImport } from './strategy-target-import.entity';
import { StrategyTargetOrg } from './strategy-target-org.entity';

export {
  StrategyAgentMemory,
  StrategyAgentSettings,
  StrategyAnswer,
  StrategyDocumentVersion,
  StrategyEdit,
  StrategyElement,
  StrategyEvidence,
  StrategyIssue,
  StrategyQuestion,
  StrategyRoleplayTheme,
  StrategyRun,
  StrategyRunStep,
  StrategySection,
  StrategyTargetImport,
  StrategyTargetOrg,
};

export const STRATEGY_AGENT_ENTITIES = [
  StrategyAgentSettings,
  StrategySection,
  StrategyElement,
  StrategyDocumentVersion,
  StrategyEvidence,
  StrategyQuestion,
  StrategyAnswer,
  StrategyEdit,
  StrategyIssue,
  StrategyRun,
  StrategyRunStep,
  StrategyAgentMemory,
  StrategyRoleplayTheme,
  StrategyTargetImport,
  StrategyTargetOrg,
];
