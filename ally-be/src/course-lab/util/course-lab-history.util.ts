import {
  AgentContentBlock,
  AgentMessage,
} from 'src/llm-agent/type/agent-llm.type';

/**
 * What the Course Lab builder resends to its model on every pass.
 *
 * Each pass sends the whole conversation again, so a course file written,
 * read and checked ten times was paid for ten times over on every later pass
 * (a 33-pass build reached 370k input tokens). Only the newest copy of each
 * of these matters:
 *
 * - the course file: the newest `write_course_file` input or
 *   `read_course_file` result keeps it; older ones become a short note;
 * - the check reports: only the newest result of each of `run_checks`,
 *   `check_answer_keys` and `review_course` is kept.
 *
 * Results of other tools from an earlier turn (before the person's latest
 * message) are cut to their first lines: the ids they found are already in
 * the course file.
 *
 * A block is trimmed once, when a newer copy appears, and stays the same
 * afterwards, so the prompt's front stays stable for the provider's cache.
 * The last two messages (the pending tool call and its results) are never
 * touched. The stored history is not changed: the page and audit see all of it.
 */

export const TRIMMED_FILE =
  '(an earlier version of the course file, trimmed: read_course_file shows the saved one)';
export const TRIMMED_READ =
  '(an earlier copy of the course file, trimmed: the newest one is further down)';
export const TRIMMED_REPORT =
  '(an earlier check report, trimmed: the newest run_checks result is further down)';
/** An earlier turn's other tool results keep this many characters. */
export const OLD_RESULT_CHARS = 600;

const FILE_TOOLS = new Set(['write_course_file', 'read_course_file']);
/** Tools whose newest result replaces every earlier one. */
const REPORT_TOOLS = new Set([
  'run_checks',
  'check_answer_keys',
  'review_course',
]);

/** What an earlier report from `name` is replaced with. */
export function trimmedReport(name: string): string {
  return name === 'run_checks'
    ? TRIMMED_REPORT
    : `(an earlier ${name} result, trimmed: the newest one is further down)`;
}

type Block = AgentContentBlock;

export function trimHistory(messages: AgentMessage[]): AgentMessage[] {
  const names = new Map<string, string>();
  for (const m of messages) {
    if (!Array.isArray(m.content)) continue;
    for (const b of m.content) {
      if (b.type === 'tool_use') names.set(b.id, b.name);
    }
  }

  // The newest file carrier and check report, found from the end.
  let newestFile: Block | null = null;
  const newestReport = new Map<string, Block>();
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!Array.isArray(m.content)) continue;
    for (let j = m.content.length - 1; j >= 0; j--) {
      const b = m.content[j];
      const name =
        b.type === 'tool_use'
          ? b.name
          : b.type === 'tool_result'
            ? names.get(b.tool_use_id)
            : undefined;
      if (!newestFile) {
        if (
          (b.type === 'tool_use' && name === 'write_course_file') ||
          (b.type === 'tool_result' &&
            name === 'read_course_file' &&
            !b.is_error)
        ) {
          newestFile = b;
        }
      }
      if (
        b.type === 'tool_result' &&
        name &&
        REPORT_TOOLS.has(name) &&
        !b.is_error &&
        !newestReport.has(name)
      ) {
        newestReport.set(name, b);
      }
    }
  }

  // Where the person's latest message is: tool results before it are an earlier turn's.
  let latestPerson = -1;
  messages.forEach((m, i) => {
    if (m.role === 'user' && typeof m.content === 'string') latestPerson = i;
  });

  const keepFrom = Math.max(0, messages.length - 2);
  return messages.map((m, i) => {
    if (i >= keepFrom || !Array.isArray(m.content)) return m;
    let changed = false;
    const content = m.content.map((b): Block => {
      const out = trimBlock(
        b,
        names,
        newestFile,
        newestReport,
        i < latestPerson,
      );
      if (out !== b) changed = true;
      return out;
    });
    return changed ? ({ ...m, content } as AgentMessage) : m;
  });
}

function trimBlock(
  b: Block,
  names: Map<string, string>,
  newestFile: Block | null,
  newestReport: Map<string, Block>,
  earlierTurn: boolean,
): Block {
  if (b.type === 'tool_use') {
    if (b.name === 'write_course_file' && b !== newestFile) {
      return { ...b, input: { file: { trimmed: TRIMMED_FILE } } };
    }
    return b;
  }
  if (b.type !== 'tool_result' || b.is_error) return b;
  const name = names.get(b.tool_use_id);
  if (name === 'read_course_file') {
    return b === newestFile ? b : { ...b, content: TRIMMED_READ };
  }
  if (name && REPORT_TOOLS.has(name)) {
    return newestReport.get(name) === b
      ? b
      : { ...b, content: trimmedReport(name) };
  }
  if (
    earlierTurn &&
    name &&
    !FILE_TOOLS.has(name) &&
    b.content.length > OLD_RESULT_CHARS
  ) {
    return {
      ...b,
      content: `${b.content.slice(0, OLD_RESULT_CHARS)}\n(…trimmed: an earlier turn's result)`,
    };
  }
  return b;
}
