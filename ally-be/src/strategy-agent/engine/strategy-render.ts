import { StrategyElementStatus } from '../enum/strategy-agent.enum';
import type { StrategyModelSnapshot } from '../type/strategy-agent.type';

const STATUS_NOTE: Record<StrategyElementStatus, string> = {
  [StrategyElementStatus.DECIDED]: '',
  [StrategyElementStatus.HYPOTHESIS]: ' _(hypothesis)_',
  [StrategyElementStatus.UNKNOWN]: ' _(open question)_',
};

/**
 * Render the document from the model (spec §3): one heading per active section, one bullet per
 * element, the agent's inferences labelled as hypotheses. Deterministic, so the same model always
 * gives the same document and a version's Markdown can be rebuilt from its snapshot.
 */
export function renderStrategyMarkdown(
  model: StrategyModelSnapshot,
  options: { title?: string } = {},
): string {
  const lines: string[] = [`# ${options.title ?? 'Ally product strategy'}`, ''];
  for (const section of [...model.sections].sort(
    (a, b) => a.position - b.position,
  )) {
    lines.push(`## ${section.title}`, '');
    if (section.purpose) lines.push(`> ${section.purpose}`, '');
    const elements = [...section.elements].filter((e) => e.statement.trim());
    if (!elements.length) {
      lines.push('_Not settled yet._', '');
      continue;
    }
    for (const element of elements) {
      lines.push(
        `- ${element.statement.trim()}${STATUS_NOTE[element.status] ?? ''}`,
      );
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd() + '\n';
}

/** A compact rendering for prompts: ids, status and confidence beside each statement. */
export function renderModelForPrompt(model: StrategyModelSnapshot): string {
  const out: string[] = [];
  for (const section of [...model.sections].sort(
    (a, b) => a.position - b.position,
  )) {
    out.push(`## [${section.key}] ${section.title} — ${section.purpose}`);
    if (!section.elements.length) out.push('  (empty)');
    for (const e of section.elements) {
      out.push(
        `  - (${e.id}) [${e.status}, ${Math.round(e.confidence * 100)}%] ${e.statement}` +
          (e.sources.answerIds.length
            ? ` {answers: ${e.sources.answerIds.join(',')}}`
            : '') +
          (e.sources.evidenceIds.length
            ? ` {evidence: ${e.sources.evidenceIds.slice(0, 6).join(',')}}`
            : ''),
      );
    }
  }
  return out.join('\n');
}

/**
 * The summary other agents read in place of the old Vision & strategy page (spec §13): decided
 * and hypothesis statements of every section, labelled, no ids.
 */
export function renderStrategySummary(model: StrategyModelSnapshot): string {
  const out: string[] = [];
  for (const section of [...model.sections].sort(
    (a, b) => a.position - b.position,
  )) {
    const statements = section.elements
      .filter(
        (e) => e.status !== StrategyElementStatus.UNKNOWN && e.statement.trim(),
      )
      .map(
        (e) =>
          `- ${e.statement.trim()}${e.status === StrategyElementStatus.HYPOTHESIS ? ' (unconfirmed)' : ''}`,
      );
    if (!statements.length) continue;
    out.push(`## ${section.title}`, ...statements, '');
  }
  return out.join('\n').trim();
}
