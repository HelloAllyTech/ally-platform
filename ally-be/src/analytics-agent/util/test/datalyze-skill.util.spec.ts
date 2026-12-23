import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FakeListChatModel } from '@langchain/core/utils/testing';
import {
  AIMessage,
  BaseMessage,
  createAgent,
  HumanMessage,
  tool,
  ToolMessage,
} from 'langchain';
import z from 'zod';
import {
  createDatalyzeSkillMiddleware,
  DATALYZE_SKILL_NAME,
} from '../datalyze-skill.util';

const SKILLS_ROOT = join(process.cwd(), 'src/analytics-agent/skills');
const SKILL_DIR = join(SKILLS_ROOT, DATALYZE_SKILL_NAME);

type Call = { name: string; args: Record<string, unknown> };

/** Plays back one scripted turn per model call, and records what the model was sent. */
class ScriptedModel extends FakeListChatModel {
  seen: BaseMessage[][] = [];
  toolNames: string[] = [];

  constructor(private readonly turns: Call[][]) {
    super({ responses: ['done'] });
  }

  bindTools(tools: unknown[]) {
    this.toolNames = tools.map((t) => (t as { name: string }).name);
    return this as never;
  }

  async _generate(messages: BaseMessage[]) {
    const calls = this.turns[this.seen.length] ?? [];
    this.seen.push(messages);
    const message = new AIMessage({
      content: calls.length ? '' : 'done',
      tool_calls: calls.map((call, i) => ({
        ...call,
        id: `call-${this.seen.length}-${i}`,
        type: 'tool_call' as const,
      })),
    });
    return { generations: [{ text: '', message }] };
  }
}

const BIG = 'x'.repeat(200_000);
const bigResult = tool(async () => BIG, {
  name: 'bigQuery_execute_sql_readonly',
  description: 'Runs a query',
  schema: z.object({}),
});

async function run(turns: Call[][], recursionLimit = 150) {
  const model = new ScriptedModel(turns);
  const agent = createAgent({
    model,
    systemPrompt: 'You are an analyst.',
    tools: [bigResult],
    middleware: [...createDatalyzeSkillMiddleware()],
  });
  const result = await agent.invoke(
    {
      messages: [new HumanMessage('Why did retention drop?')],
      pinnedSkills: [DATALYZE_SKILL_NAME],
    },
    { recursionLimit },
  );
  const toolTexts = result.messages
    .filter((m) => m.type === 'tool')
    .map((m) => (m as ToolMessage).text);
  return { model, toolTexts };
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf-8' })
    .filter((f) => f.endsWith('.md'))
    .sort();
}

describe('Datalyze skill', () => {
  describe('files', () => {
    const files = filesUnder(SKILL_DIR);

    it('has no reference to a file that is not there', () => {
      const missing = files.flatMap((file) =>
        [
          ...readFileSync(join(SKILL_DIR, file), 'utf-8').matchAll(
            /\b(?:workflows|modules|suspects|playbook)\/[a-z0-9-]+\.md/g,
          ),
        ]
          .map(([path]) => path)
          .filter((path) => !existsSync(join(SKILL_DIR, path)))
          .map((path) => `${file} -> ${path}`),
      );
      expect(missing).toEqual([]);
    });

    it('lists every workflow, suspects note and chapter in SKILL.md', () => {
      const skill = readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf-8');
      const listed = files.filter((f) =>
        /^(workflows|suspects|playbook)\//.test(f),
      );
      expect(listed.length).toBeGreaterThan(0);
      expect(listed.filter((f) => !skill.includes(`\`${f}\``))).toEqual([]);
    });

    it('does not tell the agent to call a tool of the old MCP server', () => {
      const stale =
        /next_step|start_task|start_any_|search_knowledge|get_chapter|switch_to|user_answer|task token/;
      expect(
        files.filter((f) =>
          stale.test(readFileSync(join(SKILL_DIR, f), 'utf-8')),
        ),
      ).toEqual([]);
    });
  });

  describe('in an agent', () => {
    it('puts SKILL.md in front of the first model call', async () => {
      const { model } = await run([[]]);
      const first = model.seen[0].map((m) => m.text).join('\n');
      expect(first).toContain(`<skill name="${DATALYZE_SKILL_NAME}"`);
      expect(first).toContain('# Datalyze analytics method');
      expect(first).toContain('Why did retention drop?');
    });

    it('offers only read_file and grep on top of the agent’s own tools', async () => {
      const { model } = await run([[]]);
      expect([...model.toolNames].sort()).toEqual([
        'bigQuery_execute_sql_readonly',
        'grep',
        'read_file',
      ]);
    });

    it('reads a whole workflow and searches the playbook', async () => {
      const path = `/${DATALYZE_SKILL_NAME}/workflows/audit.md`;
      const { toolTexts } = await run([
        [
          { name: 'read_file', args: { file_path: path } },
          {
            name: 'grep',
            args: {
              pattern: 'counterfactual',
              path: `/${DATALYZE_SKILL_NAME}/playbook`,
            },
          },
        ],
      ]);
      const lastLine = readFileSync(join(SKILLS_ROOT, path), 'utf-8')
        .trim()
        .split('\n')
        .pop() as string;
      expect(toolTexts[0]).toContain(lastLine);
      expect(toolTexts[1]).toContain('rate-and-mix-analysis.md');
    });

    it.each([
      '/../constants/analytics-agent.constants.ts',
      '../../../package.json',
      join(process.cwd(), 'package.json'),
      '/etc/hosts',
    ])('cannot read outside the skills folder: %s', async (file_path) => {
      const { toolTexts } = await run([
        [{ name: 'read_file', args: { file_path } }],
      ]);
      expect(toolTexts[0]).toMatch(/error/i);
      expect(toolTexts[0]).not.toMatch(/AGENT_SYSTEM_PROMPT|"name"|localhost/);
    });

    it('passes a large query result through whole and writes nothing to disk', async () => {
      const before = readdirSync(SKILLS_ROOT, { recursive: true });
      const { toolTexts } = await run([
        [{ name: 'bigQuery_execute_sql_readonly', args: {} }],
      ]);
      expect(toolTexts[0]).toBe(BIG);
      expect(readdirSync(SKILLS_ROOT, { recursive: true })).toEqual(before);
    });

    it('fits 48 tool rounds in the agent’s recursion limit of 150', async () => {
      const round: Call[] = [
        {
          name: 'read_file',
          args: { file_path: `/${DATALYZE_SKILL_NAME}/suspects/retention.md` },
        },
      ];
      const { model } = await run(Array(48).fill(round));
      expect(model.seen).toHaveLength(49);
    });
  });
});
