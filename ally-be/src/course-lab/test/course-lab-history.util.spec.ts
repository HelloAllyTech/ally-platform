import { AgentMessage } from 'src/llm-agent/type/agent-llm.type';
import {
  OLD_RESULT_CHARS,
  TRIMMED_FILE,
  TRIMMED_READ,
  TRIMMED_REPORT,
  trimHistory,
} from '../util/course-lab-history.util';

const file = (title: string) => ({ title, sections: [{ items: [] }] });

/** One model pass that calls a tool, and the tool's answer. */
function pass(
  id: string,
  name: string,
  input: Record<string, any>,
  result: string,
): AgentMessage[] {
  return [
    {
      role: 'assistant',
      content: [{ type: 'tool_use', id, name, input }],
    },
    {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: id, content: result }],
    },
  ];
}

const words = (text: string): AgentMessage => ({
  role: 'assistant',
  content: text,
});

function blocks(messages: AgentMessage[]) {
  return messages.flatMap((m) => (Array.isArray(m.content) ? m.content : []));
}

describe('trimHistory', () => {
  it('keeps only the newest course file and check report', () => {
    const messages: AgentMessage[] = [
      { role: 'user', content: 'The brief:\n\nA course on listening.' },
      ...pass('w1', 'write_course_file', { file: file('v1') }, 'Saved.'),
      ...pass('c1', 'run_checks', {}, 'REPORT ONE '.repeat(50)),
      ...pass('w2', 'write_course_file', { file: file('v2') }, 'Saved.'),
      ...pass('c2', 'run_checks', {}, 'REPORT TWO '.repeat(50)),
      words('Done: the course is ready.'),
      { role: 'user', content: 'Thanks' },
      words('Glad to help.'),
    ];
    const out = blocks(trimHistory(messages));
    const use = (id: string) =>
      out.find((b) => b.type === 'tool_use' && b.id === id) as any;
    const result = (id: string) =>
      out.find((b) => b.type === 'tool_result' && b.tool_use_id === id) as any;

    expect(use('w1').input).toEqual({ file: { trimmed: TRIMMED_FILE } });
    expect(use('w2').input).toEqual({ file: file('v2') });
    expect(result('c1').content).toBe(TRIMMED_REPORT);
    expect(result('c2').content).toContain('REPORT TWO');
  });

  it('a newer read of the file trims the write before it, and older reads', () => {
    const messages: AgentMessage[] = [
      { role: 'user', content: 'The brief:\n\nA course on listening.' },
      ...pass('w1', 'write_course_file', { file: file('v1') }, 'Saved.'),
      ...pass('r1', 'read_course_file', {}, JSON.stringify(file('v1'))),
      ...pass('r2', 'read_course_file', {}, JSON.stringify(file('v1'))),
      words('Read it.'),
      { role: 'user', content: 'Carry on' },
    ];
    const out = blocks(trimHistory(messages)) as any[];
    expect(out.find((b) => b.id === 'w1').input.file.trimmed).toBe(
      TRIMMED_FILE,
    );
    expect(out.find((b) => b.tool_use_id === 'r1').content).toBe(TRIMMED_READ);
    expect(out.find((b) => b.tool_use_id === 'r2').content).toContain('v1');
  });

  it("cuts an earlier turn's other results, but not this turn's", () => {
    const long = 'Farmer Facing Crop Losses (id 87). '.repeat(60);
    const messages: AgentMessage[] = [
      { role: 'user', content: 'The brief:\n\nA course on listening.' },
      ...pass('f1', 'find_roleplays', { words: 'farmer' }, long),
      words('Found one.'),
      { role: 'user', content: 'Add a quiz' },
      ...pass('f2', 'find_roleplays', { words: 'grief' }, long),
      words('Found another.'),
    ];
    const out = blocks(trimHistory(messages)) as any[];
    const first = out.find((b) => b.tool_use_id === 'f1').content;
    expect(first.length).toBeLessThan(OLD_RESULT_CHARS + 60);
    expect(first).toContain('trimmed');
    expect(out.find((b) => b.tool_use_id === 'f2').content).toBe(long);
  });

  it('never touches the last two messages, or a failed result', () => {
    const messages: AgentMessage[] = [
      { role: 'user', content: 'The brief:\n\nA course on listening.' },
      ...pass('c1', 'run_checks', {}, 'OLD REPORT'),
      {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 'c2', name: 'run_checks', input: {} },
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'c2',
            content: 'There is no course file to check yet.',
            is_error: true,
          },
        ],
      },
    ];
    const out = trimHistory(messages);
    // c1 is the newest good report: kept.
    expect(
      (blocks(out) as any[]).find((b) => b.tool_use_id === 'c1').content,
    ).toBe('OLD REPORT');
    expect(out[3]).toBe(messages[3]);
    expect(out[4]).toBe(messages[4]);
  });

  it('gives the same answer when run again, so the front of the prompt stays cacheable', () => {
    const messages: AgentMessage[] = [
      { role: 'user', content: 'The brief:\n\nA course.' },
      ...pass('w1', 'write_course_file', { file: file('v1') }, 'Saved.'),
      ...pass('w2', 'write_course_file', { file: file('v2') }, 'Saved.'),
      ...pass('c1', 'run_checks', {}, 'REPORT'),
    ];
    const once = trimHistory(messages);
    const longer = trimHistory([
      ...messages,
      ...pass('l1', 'load_draft', {}, 'Loaded as draft course 5.'),
    ]);
    // Everything before the newly added pass is sent exactly as before.
    expect(JSON.stringify(longer.slice(0, 5))).toBe(
      JSON.stringify(once.slice(0, 5)),
    );
  });

  it('leaves the stored messages unchanged', () => {
    const messages: AgentMessage[] = [
      { role: 'user', content: 'The brief:\n\nA course.' },
      ...pass('w1', 'write_course_file', { file: file('v1') }, 'Saved.'),
      ...pass('w2', 'write_course_file', { file: file('v2') }, 'Saved.'),
      words('Done.'),
    ];
    const before = JSON.stringify(messages);
    trimHistory(messages);
    expect(JSON.stringify(messages)).toBe(before);
  });
});
