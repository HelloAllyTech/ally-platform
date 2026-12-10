/**
 * TE1 phase 1 step 1 (ENGINE-SPEC §13.2): every template, and every assistant made from one, moved
 * to the blueprint format, without writing anything. It proves installs are unchanged:
 *
 * - each built-in (guided sessions off and on) and each staff version round-trips through
 *   `fromV1`/`toV1`, and plans the same install with no answers, every answer, and each recorded
 *   install's answers;
 * - for each install: the same plan with its answers, and which of its lists the owner has changed
 *   since (those keep `changed: true` in the assistant's blueprint).
 *
 *   npm run te1:blueprint-dry-run            # the report
 *   npm run te1:blueprint-dry-run -- --json  # every blueprint, for a closer look
 *   npm run te1:blueprint-dry-run -- --templates-only   # no database
 *
 * Exits 1 when anything differs. The connection is read-only (default_transaction_read_only=on).
 */
import { config as loadEnv } from 'dotenv';
loadEnv();
process.env.PGOPTIONS = [
  process.env.PGOPTIONS,
  '-c default_transaction_read_only=on',
]
  .filter(Boolean)
  .join(' ');

import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../data-source';
import {
  TEMPLATES,
  type UseCaseTemplate,
} from '../../chatbot/templates/templates';
import { withSessionTemplates } from '../../chatbot/templates/session-templates';
import type { SetupAnswers } from '../../chatbot/templates/template-plan';
import {
  dryRunText,
  proveTemplate,
  reportInstall,
  type AssistantReport,
  type InstallRow,
  type TemplateProof,
} from '../../chatbot/blueprint/blueprint-dry-run';

type Query = (sql: string, params?: unknown[]) => Promise<any[]>;

async function readInstalls(query: Query): Promise<InstallRow[]> {
  const installs = (await query(
    `SELECT i.chatbot_id AS "chatbotId", c.name AS "chatbotName", i.template_id AS "templateId",
            i.template_version AS "templateVersion", i.setup_answers AS answers, i.added
       FROM chatbot_template_installs i LEFT JOIN chatbots c ON c.id = i.chatbot_id
      ORDER BY i.installed_at`,
  )) as Omit<InstallRow, 'live'>[];
  const rows: InstallRow[] = [];
  for (const install of installs) {
    const added = (install.added ?? []) as string[];
    const lists = added.length
      ? ((await query(
          `SELECT col.key, col.settings->>'instruction' AS instruction,
                  coalesce(json_agg(json_build_object('key', f.key, 'type', f.type))
                    FILTER (WHERE f.id IS NOT NULL AND f.archived_at IS NULL), '[]') AS fields
             FROM collections col LEFT JOIN collection_fields f ON f.collection_id = col.id
            WHERE col.chatbot_id = $1 AND col.key = ANY($2) AND col.deleted_at IS NULL
            GROUP BY col.id`,
          [install.chatbotId, added],
        )) as InstallRow['live'])
      : [];
    rows.push({
      ...install,
      answers: (install.answers ?? {}) as SetupAnswers,
      added,
      live: lists,
    });
  }
  return rows;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const templatesOnly = args.includes('--templates-only');
  let query: Query | null = null;
  let dataSource: DataSource | null = null;
  if (!templatesOnly) {
    dataSource = new DataSource({
      ...dataSourceOptions,
      migrations: [],
      logging: false,
    } as typeof dataSourceOptions);
    await dataSource.initialize();
    query = (sql, params) => dataSource!.query(sql, params);
  }
  try {
    const installs = query ? await readInstalls(query) : [];
    const managed = query
      ? ((await query(
          `SELECT template_key AS key, version, status, manifest FROM assistant_templates
            WHERE status IN ('published', 'retired') ORDER BY template_key, version`,
        )) as {
          key: string;
          version: number;
          status: string;
          manifest: UseCaseTemplate;
        }[])
      : [];
    const recordedFor = (id: string, version: number | null) =>
      installs
        .filter(
          (i) =>
            i.templateId === id &&
            (version === null || i.templateVersion === version),
        )
        .map((i) => ({
          name: `install on ${i.chatbotName ?? i.chatbotId}`,
          answers: i.answers,
        }));

    const sessionsOn = withSessionTemplates(TEMPLATES);
    const proofs: TemplateProof[] = [
      ...TEMPLATES.map((t) =>
        proveTemplate(t, { source: 'code', recorded: recordedFor(t.id, null) }),
      ),
      ...sessionsOn
        .filter((t) => !TEMPLATES.includes(t))
        .map((t) =>
          proveTemplate(t, {
            source: 'code (sessions on)',
            recorded: recordedFor(t.id, null),
          }),
        ),
      ...managed.map((m) =>
        proveTemplate(
          { ...m.manifest, id: m.key },
          {
            source: 'managed',
            version: m.version,
            recorded: recordedFor(m.key, m.version),
          },
        ),
      ),
    ];

    const templateFor = (row: InstallRow): UseCaseTemplate | undefined => {
      const staff = managed.find(
        (m) => m.key === row.templateId && m.version === row.templateVersion,
      );
      if (staff) return { ...staff.manifest, id: staff.key };
      return (
        sessionsOn.find((t) => t.id === row.templateId) ??
        TEMPLATES.find((t) => t.id === row.templateId)
      );
    };
    const assistants: AssistantReport[] = installs.map((row) =>
      reportInstall(row, templateFor(row)),
    );

    // The reserved `_` prefix for the People table (PLAN-TE1-PHASE1 §3.3): no list may hold it.
    const reserved = query
      ? ((await query(
          `SELECT chatbot_id AS "chatbotId", key FROM collections
            WHERE key LIKE '\\_%' AND deleted_at IS NULL`,
        )) as { chatbotId: string; key: string }[])
      : [];

    console.log(
      args.includes('--json')
        ? JSON.stringify({ proofs, assistants }, null, 2)
        : dryRunText(proofs, assistants),
    );
    if (query) {
      console.log(
        `\nLists whose key starts with "_" (reserved for People): ${
          reserved.length
            ? reserved.map((r) => `${r.key} on ${r.chatbotId}`).join(', ')
            : 'none'
        }.`,
      );
    }
    const failed =
      proofs.some((p) => !p.roundTrip || p.differing.length) ||
      assistants.some((a) => !a.samePlan) ||
      reserved.length > 0;
    process.exitCode = failed ? 1 : 0;
  } finally {
    await dataSource?.destroy();
  }
}

main().catch((error) => {
  console.error('Dry run failed:', error);
  process.exit(1);
});
