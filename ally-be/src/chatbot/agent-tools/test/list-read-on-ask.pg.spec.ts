import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { ListFieldType } from '../../enum/list.enum';
import { ListDefinitionsService } from '../../lists/list-definitions.service';
import { LIST_ENTITIES } from '../../lists/list-entities';
import { ListRecordsService } from '../../lists/list-records.service';
import type { ListActor } from '../../lists/list-types';
import type {
  ReadyMadeField,
  ReadyMadeList,
} from '../../lists/ready-made-lists';
import { listDefinition } from '../../templates/template-lists';
import { TEMPLATES } from '../../templates/templates';
import { ListConsentService } from '../list-consent.service';
import { AgentGatewayService } from '../agent-gateway.service';
import { AgentRunTokenService } from '../agent-run-token.service';
import { ListToolsService } from '../list-tools.service';
import { AgentToolRegistry } from '../tools';
import { appConfig, memoryRedis, SERVICE_KEY } from './agent-tools.fakes';

/**
 * FX15 F4 (B-C1): "what workshops are coming up?" got "there's no list". For every template
 * with a list people ask about (one the assistant only looks things up in, that holds a fee,
 * a cost, a date, a time or when), a question naming an entry reads the list, and what it
 * finds carries the entry's fee and date for the reply to give.
 */
/** The owner's own entry (a template's example entries are never found). */
const ACTOR: ListActor = { kind: 'import', userId: null };
const TITLE = 'Weekend clay intensive';
const FEE = 1750;
const STARTS = '2027-01-23T10:00:00+05:30';
const DAY = '2027-01-23';

/** A field a person asks about: what it costs and when it is. */
const asked = (f: ReadyMadeField): boolean =>
  f.type === ListFieldType.MONEY ||
  f.type === ListFieldType.DATE ||
  f.type === ListFieldType.DATETIME ||
  /^(cost|fee|price|hours|when)$/.test(f.key) ||
  /^(Cost|Fee|Price|When|Hours)$/.test(f.label);

/** Where the entry's name goes: its title, or its first text field when titled by a time. */
const nameField = (list: ReadyMadeList): string | undefined => {
  const title = list.fields.find(
    (f) => f.key === (list.settings?.title_field ?? 'name'),
  );
  return title?.type === ListFieldType.TEXT
    ? title.key
    : list.fields.find((f) => f.type === ListFieldType.TEXT)?.key;
};

const valueFor = (
  list: ReadyMadeList,
  f: ReadyMadeField,
): string | number | boolean | undefined => {
  if (f.key === nameField(list)) return TITLE;
  switch (f.type) {
    case ListFieldType.MONEY:
      return FEE;
    case ListFieldType.DATETIME:
      return STARTS;
    case ListFieldType.DATE:
      return DAY;
    case ListFieldType.NUMBER:
    case ListFieldType.DURATION:
      return 10;
    case ListFieldType.BOOLEAN:
      return true;
    case ListFieldType.PHONE:
      return '+919876500000';
    case ListFieldType.EMAIL:
      return 'hello@example.org';
    case ListFieldType.URL:
      return 'https://example.org';
    case ListFieldType.SELECT: {
      const values = (f.options as { values?: string[] })?.values;
      return values?.[0];
    }
    case ListFieldType.RELATION:
      return undefined;
    default:
      if (/cost|fee|price/i.test(`${f.key} ${f.label}`)) return `₹${FEE}`;
      if (/hours|when/i.test(`${f.key} ${f.label}`))
        return 'Saturday 23 January 2027, 10am';
      return 'Good to know';
  }
};

/** Each template's look-up-only lists that hold something a person asks the cost or time of. */
const CASES = TEMPLATES.flatMap((template) =>
  template.lists
    .filter((use) => use.find === 'do_it' && use.create === 'never')
    .map((use) => ({ template: template.id, list: listDefinition(use.key)! }))
    .filter(({ list }) => list && list.fields.some(asked))
    .map(({ template, list }) => [template, list.key, list] as const),
);

describePg('A question about a listed entry reads the list (FX15 F4)', () => {
  let ds: DataSource;
  let gateway: AgentGatewayService;
  let tokens: AgentRunTokenService;
  let run = 0;

  beforeAll(async () => {
    ds = await openTestDataSource(LIST_ENTITIES);
    const config = appConfig();
    tokens = new AgentRunTokenService(config);
    const lists = new ListToolsService(
      ds,
      new ListDefinitionsService(ds),
      new ListRecordsService(ds),
      new ListConsentService(memoryRedis() as never),
    );
    gateway = new AgentGatewayService(
      ds,
      config,
      tokens,
      new AgentToolRegistry([]),
      lists,
    );
  });
  afterAll(async () => closeTestDataSource(ds));
  beforeEach(async () => resetTables(ds));

  it('covers the templates people ask about a list in', () => {
    const lists = new Set(CASES.map(([, key]) => key));
    expect([...lists]).toEqual(
      expect.arrayContaining(['events', 'services', 'volunteer_shifts']),
    );
  });

  it.each(CASES)(
    '%s: a question about the %s entry’s cost and time finds both',
    async (_template, key, list) => {
      const bot = await seedChatbot(ds, `T${++run}`);
      const { fields } = list;
      await new ListDefinitionsService(ds).createList(bot, {
        key,
        name: list.name,
        settings: list.settings,
        agent_read: list.agent_read,
        agent_write: list.agent_write,
        fields,
      });
      const data = Object.fromEntries(
        fields
          .map((f) => [f.key, valueFor(list, f)] as const)
          .filter(([, v]) => v !== undefined),
      );
      await new ListRecordsService(ds).create(bot, key, ACTOR, data);

      const name = `find_${key}`;
      const runId = `ask-${run}`;
      const token = tokens.sign({
        chatbotId: bot,
        conversationId: `conv-${runId}`,
        runId,
        contactId: null,
        tools: [name],
        consent: null,
      });
      const named = nameField(list);
      // "How much is the clay intensive, and when is it?"
      const found = (await gateway.call(
        name,
        { apiKey: SERVICE_KEY, authorization: `Bearer ${token}` },
        {
          run_id: runId,
          step: 0,
          input: named ? { [`${named}_contains`]: 'clay' } : {},
        },
      )) as { ok: boolean; error?: string; result?: Record<string, any> };

      expect(found.error).toBeUndefined();
      expect(found.ok).toBe(true);
      expect(found.result!.total).toBe(1);
      const text = (found.result!.passages as { text: string }[])
        .map((p) => p.text)
        .join('\n');
      if (named) expect(text).toContain('clay');
      for (const f of fields.filter(asked)) {
        if (f.type === ListFieldType.MONEY || /cost|fee|price/i.test(f.key)) {
          expect(text.replace(/,/g, '')).toContain(String(FEE));
        } else {
          expect(text).toMatch(/23|Jan/);
          expect(text).toContain('2027');
        }
      }
    },
  );
});
