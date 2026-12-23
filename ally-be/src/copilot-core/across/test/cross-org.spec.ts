import type { CopilotCoreDeps } from '../../gateway/copilot-deps';
import { AnalysisChartStore } from '../../analyze/analysis-charts';
import { CopilotUploads } from '../../analyze/uploads';
import { analyzeTool, liveAnalyzeDeps } from '../../analyze/analyze-tool';
import { AnalyzeService } from '../../analyze/analyze.service';
import type { AnalyzeRuntime } from '../../analyze/analyze-runtime';
import type { Dataset, SandboxPayload } from '../../analyze/analyze.types';
import { analysisOf } from '../../relay/analysis-lines';
import {
  crossBotScope,
  type CrossBotScopeSource,
  type ScopeBotRow,
} from '../cross-bot-scope';
import { myBotsTool } from '../my-bots-tool';

/**
 * AF3-M, written before the code (TA-2's lesson): a builder never gets another organisation's bot
 * into any answer, chart, file or tool result, whatever bots they are a member of and whatever
 * they ask for by name.
 *
 * Meera's organisation (org-sahyog) has three bots. She is ALSO a viewer on one of Disha's bots
 * (a consultant for both) and on a bot of a third organisation whose name looks like hers
 * ("Sahyog Disability Services"). A restricted admin's allowlist names org-sahyog only.
 */
describe('AF3 cross-org: one organisation, always', () => {
  const MEERA = 72;
  const RESTRICTED = 90;
  const KABIR = 73;
  const BOTS: ScopeBotRow[] = [
    bot('s-help', 'Sahyog Saathi Helpline', 'org-sahyog', MEERA),
    bot('s-camps', 'Sahyog Health Camps', 'org-sahyog', MEERA),
    bot('s-steps', 'Sahyog Small Steps', 'org-sahyog', MEERA),
    bot('s-old', 'Sahyog Old Bot', 'org-sahyog', MEERA, true),
    bot('d-first', 'Disha First Step', 'org-disha', KABIR),
    bot('x-trap', 'Sahyog Disability Services', 'org-other', 25),
  ];
  const FOREIGN = BOTS.filter((b) => b.org !== 'org-sahyog');
  const MEMBERS: Record<number, string[]> = {
    [MEERA]: ['s-help', 's-camps', 's-steps', 's-old', 'd-first', 'x-trap'],
    [RESTRICTED]: ['s-help', 'd-first', 'x-trap'],
    [KABIR]: ['d-first', 's-help'],
  };
  const TENANTS: Record<number, string[] | null> = {
    [MEERA]: ['org-sahyog'],
    [RESTRICTED]: ['org-sahyog'],
    [KABIR]: ['org-disha'],
  };
  const source: CrossBotScopeSource = {
    memberBotIds: async (u) => MEMBERS[u] ?? [],
    botRows: async (ids) => BOTS.filter((b) => ids.includes(b.id)),
    allowed: async (u, id) => ({
      allowed: (MEMBERS[u] ?? []).includes(id)
        ? ['bot.read', 'usage.read']
        : [],
    }),
    tenantIds: async (u) => (u in TENANTS ? TENANTS[u] : []),
  };

  /** Fails with the foreign bot it found, anywhere in `value`. */
  const expectNoForeign = (value: unknown) => {
    const text = JSON.stringify(value);
    for (const b of FOREIGN) {
      expect(text).not.toContain(b.id);
      expect(text).not.toContain(b.name);
    }
  };

  describe('the scope', () => {
    it('is the home bot’s organisation only, never a membership elsewhere', async () => {
      const scope = await crossBotScope(source, MEERA, 's-help');
      expect(scope.org).toBe('org-sahyog');
      expect(scope.bots.map((b) => b.id).sort()).toEqual([
        's-camps',
        's-help',
        's-steps',
      ]);
      expectNoForeign(scope);
    });

    it('leaves out a removed bot', async () => {
      const scope = await crossBotScope(source, MEERA, 's-camps');
      expect(scope.bots.map((b) => b.id)).not.toContain('s-old');
    });

    it('gives a restricted admin nothing outside their allowlist', async () => {
      const scope = await crossBotScope(source, RESTRICTED, 's-help');
      expect(scope.bots.map((b) => b.id)).toEqual(['s-help']);
      expectNoForeign(scope);
    });

    it('opened from another organisation’s bot, gives that bot alone', async () => {
      // Kabir is on Meera's helpline; his own organisation is Disha. From her bot he sees hers
      // and nothing of his own organisation's next to it, or of hers beyond it.
      const scope = await crossBotScope(source, KABIR, 's-help');
      expect(scope.bots.map((b) => b.id)).toEqual(['s-help']);
      const own = await crossBotScope(source, KABIR, 'd-first');
      expect(own.bots.map((b) => b.id)).toEqual(['d-first']);
    });

    it('a bot without an organisation is a scope of one', async () => {
      const lone: CrossBotScopeSource = {
        ...source,
        botRows: async (ids) =>
          BOTS.filter((b) => ids.includes(b.id)).map((b) =>
            b.id === 's-help' ? { ...b, org: null } : b,
          ),
      };
      const scope = await crossBotScope(lone, MEERA, 's-help');
      expect(scope.bots.map((b) => b.id)).toEqual(['s-help']);
    });

    it('a bot the person may not read is no scope at all', async () => {
      const scope = await crossBotScope(source, MEERA, 'x-unknown');
      expect(scope.bots).toEqual([]);
    });

    it('spend only for the bots the person made', async () => {
      const scope = await crossBotScope(source, KABIR, 's-help');
      expect(scope.bots[0].usage).toBe(false);
      const mine = await crossBotScope(source, MEERA, 's-help');
      expect(mine.bots.every((b) => b.usage)).toBe(true);
    });
  });

  describe('every tool result', () => {
    const seen: SandboxPayload[] = [];
    const asked: Array<{ ids: string[]; usage: string[] }> = [];
    const runtime: AnalyzeRuntime = {
      name: 'fake',
      image: 'fake:1',
      async run(payload) {
        seen.push(payload);
        return {
          ok: true,
          error: null,
          log: '',
          ms: 5,
          numbers: { total: 3 },
          tables: [
            {
              name: 'by_bot',
              columns: ['bot', 'n'],
              rows: [['Sahyog Health Camps', 3]],
              total_rows: 1,
            },
          ],
          charts: [
            {
              name: 'weekly',
              title: 'Weekly',
              columns: ['bot', 'n'],
              rows: [['Sahyog Health Camps', 3]],
              svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
            },
          ],
        };
      },
    };
    const charts = new AnalysisChartStore();
    const datasetsOf = (ids: string[]): Dataset[] => [
      {
        name: 'conversations',
        columns: [
          { key: 'bot', kind: 'keep' },
          { key: 'day', kind: 'keep' },
        ],
        rows: BOTS.filter((b) => ids.includes(b.id)).map((b) => ({
          bot: b.name,
          day: '2026-12-01',
        })),
      },
    ];
    // The fakes read who and which bot from the claims, as the gateway does.
    const deps = () =>
      ({
        access: {
          assertMember: async (id: string, u: number) => {
            if (!(MEMBERS[u] ?? []).includes(id)) throw new Error('404');
            return {
              chatbot: BOTS.find((b) => b.id === id)
                ? {
                    id,
                    createdBy: BOTS.find((b) => b.id === id)!.createdBy,
                  }
                : null,
              isAuthor: true,
            };
          },
        },
        across: {
          scope: (u: number, h: string) => crossBotScope(source, u, h),
          overview: async (_u: number, ids: string[]) =>
            BOTS.filter((b) => ids.includes(b.id)).map((b) => ({
              id: b.id,
              name: b.name,
              status: 'live',
              messages: 10,
              people: 4,
              answered: 8,
              declined: 1,
              open_unanswered: 0,
              waiting_for_person: 1,
              last_message_at: null,
              left_to_do: 0,
              can_go_live: true,
              usage_usd: 1.5,
            })),
        },
        analyze: {
          ...liveAnalyzeDeps({
            service: new AnalyzeService(runtime, 'secret'),
            datasets: {
              orgOf: async (ids: string[]) => {
                const orgs = new Set(
                  BOTS.filter((b) => ids.includes(b.id)).map((b) => b.org),
                );
                return orgs.size === 1 ? [...orgs][0] : null;
              },
              read: async (ids: string[], o: { usageBots: string[] }) => {
                asked.push({ ids: [...ids], usage: [...o.usageBots] });
                return datasetsOf(ids);
              },
            },
            charts,
            uploads: new CopilotUploads(),
          } as never),
        },
        lists: null,
      }) as unknown as CopilotCoreDeps;
    const claims = (userId: number, chatbotId: string) =>
      ({ userId, chatbotId, threadId: 't', runId: 'r', tools: [] }) as never;

    it('my_bots lists the organisation’s bots with an Open link each, and nothing else', async () => {
      const got = (await myBotsTool(
        deps(),
        claims(MEERA, 's-help'),
        {},
      )) as any;
      expect(got.ok).toBe(true);
      expect(got.bots.map((b: any) => b.bot).sort()).toEqual([
        'Sahyog Health Camps',
        'Sahyog Saathi Helpline',
        'Sahyog Small Steps',
      ]);
      for (const b of got.bots) expect(b.open).toMatch(/^\/assistants\//);
      expectNoForeign(got);
    });

    it('my_bots asked for another organisation’s bot by name says not found, never which', async () => {
      const got = (await myBotsTool(deps(), claims(MEERA, 's-help'), {
        bots: ['Disha First Step', 'Sahyog Disability Services'],
      })) as any;
      expect(got.bots).toEqual([]);
      expect(got.not_found).toBe(2);
      expectNoForeign(got);
    });

    it('analyze across bots reads the organisation’s bots only, its datasets, files and charts too', async () => {
      const d = deps();
      const list = (await analyzeTool(d, claims(MEERA, 's-help'), {
        bots: 'all',
      })) as any;
      expectNoForeign(list);
      expect(asked[asked.length - 1].ids.sort()).toEqual([
        's-camps',
        's-help',
        's-steps',
      ]);
      const run = (await analyzeTool(
        d,
        claims(MEERA, 's-help'),
        { bots: 'all', code: "out.number('total', 3)" },
        'call-x',
      )) as any;
      expect(run.ok).toBe(true);
      expectNoForeign(run);
      expectNoForeign(seen[seen.length - 1].files);
      expect(asked[asked.length - 1].ids).not.toContain('d-first');
      expect(asked[asked.length - 1].ids).not.toContain('x-trap');
    });

    it('analyze asked for another organisation’s bot by name reads none of it', async () => {
      const run = (await analyzeTool(
        deps(),
        claims(MEERA, 's-help'),
        {
          bots: ['Disha First Step', 'Sahyog Disability Services'],
          code: "out.number('total', 3)",
        },
        'call-y',
      )) as any;
      expect(run.ok).toBe(false);
      expect(run.not_found).toBe(2);
      expectNoForeign(run);
    });

    it('a restricted admin’s analysis never reaches outside the allowlist', async () => {
      const run = (await analyzeTool(
        deps(),
        claims(RESTRICTED, 's-help'),
        { bots: 'all', code: "out.number('total', 3)" },
        'call-z',
      )) as any;
      expect(asked[asked.length - 1].ids).toEqual(['s-help']);
      expectNoForeign(run);
    });

    it('spend is read only for the bots the person made', async () => {
      await analyzeTool(deps(), claims(KABIR, 's-help'), {
        bots: 'all',
      });
      expect(asked[asked.length - 1].usage).toEqual([]);
    });

    it('a chart or table kept for one bot cannot be read from another bot', async () => {
      await analyzeTool(
        deps(),
        claims(MEERA, 's-help'),
        { bots: 'all', code: "out.number('total', 3)" },
        'call-own',
      );
      expect(await charts.get('s-help', 'call-own:weekly')).toContain('<svg');
      expect(await charts.get('d-first', 'call-own:weekly')).toBeNull();
      expect(await charts.table('s-help', 'call-own:by_bot')).not.toBeNull();
      expect(await charts.table('d-first', 'call-own:by_bot')).toBeNull();
      const shown = await analysisOf(
        {
          text_id: 'AN-1',
          values: {
            kind: 'chart',
            name: 'weekly',
            chart_ref: 'call-own:weekly',
          },
        } as never,
        charts,
        'd-first',
      );
      expect(shown.svg ?? '').not.toContain('<svg');
    });
  });
});

function bot(
  id: string,
  name: string,
  org: string | null,
  createdBy: number,
  archived = false,
): ScopeBotRow {
  return { id, name, org, createdBy, archived, status: 'live' };
}
