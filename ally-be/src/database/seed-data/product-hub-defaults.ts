import type { QueryRunner } from 'typeorm';

/**
 * Product Hub Settings defaults (chunk 01), seeded by migration 1994520000000-CreateProductHubSettings.
 * Generic process wording only: Hub content never goes in the repo (docs/product-hub/CONTEXT.md
 * rule 1).
 *
 * FROZEN once that migration has shipped: production already holds these rows, and the seed never
 * overwrites a row an editor changed. To change a default for everyone, add a migration that
 * writes a new criteria or matrix version; editing this file changes only fresh databases.
 */

const TAGS: Array<[key: string, name: string]> = [
  ['product', 'Product'],
  ['engineering_backend', 'Engineering (backend)'],
  ['engineering_web', 'Engineering (web)'],
  ['engineering_mobile', 'Engineering (mobile)'],
  ['engineering_ai', 'Engineering (AI)'],
  ['design', 'Design'],
  ['data_analytics', 'Data & analytics'],
  ['clinical_content', 'Clinical content'],
  ['partners_sales', 'Partners & sales'],
  ['strategy', 'Strategy'],
];

interface SeedPiece {
  key: string;
  name: string;
  agent: string;
  ideaOwnerAnswers: boolean;
  expertise: string[];
}

const PIECES: SeedPiece[] = [
  {
    key: 'opportunity_case',
    name: 'Opportunity case',
    agent: 'idea',
    ideaOwnerAnswers: true,
    expertise: ['product'],
  },
  {
    key: 'strategy_fit',
    name: 'Strategy fit',
    agent: 'strategy',
    ideaOwnerAnswers: true,
    expertise: ['strategy'],
  },
  {
    key: 'prd',
    name: 'PRD',
    agent: 'prd',
    ideaOwnerAnswers: false,
    expertise: ['product'],
  },
  {
    key: 'design_doc',
    name: 'Design doc',
    agent: 'design',
    ideaOwnerAnswers: false,
    expertise: ['design'],
  },
  {
    key: 'engineering_doc',
    name: 'Engineering doc',
    agent: 'engineering',
    ideaOwnerAnswers: false,
    expertise: [
      'engineering_backend',
      'engineering_web',
      'engineering_mobile',
      'engineering_ai',
    ],
  },
];

interface SeedCriterion {
  key: string;
  label: string;
  check: string;
  answeredBy: 'idea_owner' | 'expertise' | 'piece_expertise';
  /** Tag key when answeredBy = expertise. */
  tag?: string;
  evidenceRule: 'answer' | 'source' | 'answer_and_source' | 'two_sources';
  required: boolean;
}

/**
 * Version 1 of each piece's criteria. The Opportunity case's eight are the Idea agent's checks
 * (`ROADMAP_READINESS_CRITERIA` in src/product-opportunities/constants/product-roadmap.constants.ts),
 * with the same ids, copied here rather than imported because a merged migration must not move
 * when that constant changes.
 */
const CRITERIA: Record<string, SeedCriterion[]> = {
  opportunity_case: [
    {
      key: 'who_it_affects',
      label: 'Names the user group it affects',
      check:
        'Which users (counsellors, learners mid-track, admins of one organisation), not "users" in general.',
      answeredBy: 'idea_owner',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'pain_or_gain',
      label: 'Names a real pain or a real gain',
      check:
        'A hurt to remove or a win to add for someone, not an activity ("add a dashboard", "use AI here") with no stated benefit.',
      answeredBy: 'idea_owner',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'clear_why',
      label: 'Clear about why it matters',
      check:
        'Says why this is worth doing (what it costs to leave it, or what it unlocks) sharply enough to weigh against other work. Broad is fine; a theme or a feeling with no stated reason is not.',
      answeredBy: 'idea_owner',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'goal_before_solution',
      label: 'Leads with the goal, not the build',
      check:
        'Naming a possible solution is fine. Strike it, and the idea must still say what we are trying to achieve.',
      answeredBy: 'idea_owner',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'outcome',
      label: 'Says what changes for them',
      check:
        'What that group can then do, stop losing, or gain: a change in their situation or behaviour, not a feature shipping.',
      answeredBy: 'idea_owner',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'strategic_fit',
      label: 'Serves a named Ally goal or bet',
      check:
        'Names which strategy goal or current bet it advances, and does not contradict a stated non-goal. "It would be nice" is not a fit.',
      answeredBy: 'idea_owner',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'success_signal',
      label: 'Says how we would know it worked',
      check:
        'A signal we could actually look at (a metric, an observable behaviour, a before-to-after direction) and where we would look. "Users like it more" is not a signal.',
      answeredBy: 'idea_owner',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'scope_boundary',
      label: 'Draws the scope line',
      check:
        'What is in, and at least one thing deliberately out: enough that someone could size it.',
      answeredBy: 'idea_owner',
      evidenceRule: 'answer',
      required: true,
    },
  ],
  strategy_fit: [
    {
      key: 'names_bet',
      label: 'Names a strategy bet, or why it is worth doing outside them',
      check:
        'Points to a bet in the current strategy, or says plainly why this is worth doing even though no bet covers it.',
      answeredBy: 'idea_owner',
      evidenceRule: 'answer_and_source',
      required: true,
    },
    {
      key: 'wont_do_check',
      label: "Checked against what Ally won't do",
      check:
        "Does not conflict with anything the strategy says Ally won't do, or names the conflict for the strategy owner to decide.",
      answeredBy: 'expertise',
      tag: 'strategy',
      evidenceRule: 'source',
      required: true,
    },
  ],
  prd: [
    {
      key: 'user_story',
      label: 'Has a user story',
      check:
        'Says who wants what and why, as a story someone on the team would recognise.',
      answeredBy: 'piece_expertise',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'acceptance_criteria',
      label: 'Acceptance criteria are testable',
      check:
        'Each says what a person does and what they see, so someone could check it without asking.',
      answeredBy: 'piece_expertise',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'non_goals',
      label: 'Names its non-goals',
      check: "Says what this deliberately won't do, so the scope can't creep.",
      answeredBy: 'piece_expertise',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'success_measure',
      label: 'Says how success is measured',
      check:
        'Names the measure, where it is read, and the direction that counts as success.',
      answeredBy: 'piece_expertise',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'independent_evidence',
      label: 'Backed by at least 2 independent sources',
      check:
        "The need is shown by at least two sources that don't depend on each other.",
      answeredBy: 'piece_expertise',
      evidenceRule: 'two_sources',
      required: true,
    },
  ],
  design_doc: [
    {
      key: 'screen_states',
      label: 'Every screen has its five states',
      check:
        'Each screen shows its ideal, empty, loading, partial and error states.',
      answeredBy: 'piece_expertise',
      evidenceRule: 'source',
      required: true,
    },
    {
      key: 'copy_checked',
      label: 'Copy checked against the UI words',
      check:
        "Every label and message uses the product's agreed words, and none uses system jargon.",
      answeredBy: 'piece_expertise',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'before_after',
      label: 'Shows before and after for changes',
      check:
        'Where a screen changes, it shows what is there now and what will be there.',
      answeredBy: 'piece_expertise',
      evidenceRule: 'source',
      required: true,
    },
  ],
  engineering_doc: [
    {
      key: 'options_considered',
      label: 'Options considered and rejected',
      check: 'Names the other approaches weighed and why each was rejected.',
      answeredBy: 'piece_expertise',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'held_paths',
      label: 'Names the paths that must not change',
      check:
        'Lists the existing behaviour, APIs and data this work must leave as they are.',
      answeredBy: 'piece_expertise',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'migrations_rollout',
      label: 'Migrations and rollout planned',
      check:
        'Says what data changes, how it rolls out, and how it is rolled back.',
      answeredBy: 'piece_expertise',
      evidenceRule: 'answer',
      required: true,
    },
    {
      key: 'effort',
      label: 'Effort estimated',
      check: 'Gives a size the team can plan with, and what it depends on.',
      answeredBy: 'piece_expertise',
      evidenceRule: 'answer',
      required: true,
    },
  ],
};

const TYPES: Array<[key: string, name: string]> = [
  ['feature', 'Feature'],
  ['improvement', 'Improvement'],
  ['bug', 'Bug'],
  ['platform_health', 'Platform health'],
  ['research', 'Research'],
];

/** Version 1 of the matrix (PRD §8.3). Cells left out are `not_used`. */
const MATRIX: Record<string, Record<string, string>> = {
  feature: {
    opportunity_case: 'required',
    strategy_fit: 'required',
    prd: 'required',
    design_doc: 'required_if_ui',
    engineering_doc: 'required',
  },
  improvement: {
    opportunity_case: 'required',
    strategy_fit: 'optional',
    prd: 'optional',
    design_doc: 'required_if_ui',
    engineering_doc: 'required',
  },
  bug: { opportunity_case: 'required', engineering_doc: 'required' },
  platform_health: {
    opportunity_case: 'required',
    strategy_fit: 'optional',
    engineering_doc: 'required',
  },
  research: { opportunity_case: 'required', strategy_fit: 'required' },
};

/** PRD §7.3 defaults: the first allowed role of each decision. */
const DECISIONS: Array<[key: string, role: string]> = [
  ['assign_leader', 'idea_owner'],
  ['reassign_agent_idea', 'product_owner'],
  ['drop_idea', 'idea_owner'],
  ['reopen_piece', 'idea_owner_or_piece_expertise'],
  ['merge_duplicates', 'older_idea_owner'],
  ['edit_settings', 'product_owner'],
];

/**
 * Writes the defaults. Safe to run again: every insert is keyed, and a piece's criteria and the
 * matrix are seeded only as version 1 and only when no version exists yet, so a re-run never
 * touches anything an editor has changed.
 */
export async function seedProductHubDefaults(
  queryRunner: QueryRunner,
): Promise<void> {
  await queryRunner.query(
    `INSERT INTO "product_hub_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING`,
  );

  for (const [index, [key, name]] of TAGS.entries()) {
    await queryRunner.query(
      `INSERT INTO "product_hub_expertise_tags" ("key", "name", "position") VALUES ($1, $2, $3)
       ON CONFLICT ("key") DO NOTHING`,
      [key, name, index],
    );
  }

  for (const [index, piece] of PIECES.entries()) {
    const inserted: Array<{ id: string }> = await queryRunner.query(
      `INSERT INTO "product_hub_pieces" ("key", "name", "position", "agent", "ideaOwnerAnswers")
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT ("key") DO NOTHING
       RETURNING "id"`,
      [piece.key, piece.name, index, piece.agent, piece.ideaOwnerAnswers],
    );
    // An existing piece keeps whatever an editor gave it.
    if (!inserted.length) continue;
    for (const [position, tag] of piece.expertise.entries()) {
      await queryRunner.query(
        `INSERT INTO "product_hub_piece_expertise" ("pieceId", "tagId", "position")
         SELECT $1, t."id", $3 FROM "product_hub_expertise_tags" t WHERE t."key" = $2
         ON CONFLICT DO NOTHING`,
        [inserted[0].id, tag, position],
      );
    }
  }

  for (const piece of PIECES) {
    const created: Array<{ id: string }> = await queryRunner.query(
      `INSERT INTO "product_hub_criteria_sets" ("pieceId", "version", "isCurrent")
       SELECT p."id", 1, true FROM "product_hub_pieces" p
       WHERE p."key" = $1
         AND NOT EXISTS (SELECT 1 FROM "product_hub_criteria_sets" s WHERE s."pieceId" = p."id")
       RETURNING "id"`,
      [piece.key],
    );
    if (!created.length) continue;
    for (const [position, c] of (CRITERIA[piece.key] ?? []).entries()) {
      await queryRunner.query(
        `INSERT INTO "product_hub_criteria"
           ("criteriaSetId", "key", "label", "check", "answeredBy", "expertiseTagId", "evidenceRule", "required", "position")
         VALUES ($1, $2, $3, $4, $5,
           (SELECT "id" FROM "product_hub_expertise_tags" WHERE "key" = $6), $7, $8, $9)
         ON CONFLICT ("criteriaSetId", "key") DO NOTHING`,
        [
          created[0].id,
          c.key,
          c.label,
          c.check,
          c.answeredBy,
          c.tag ?? null,
          c.evidenceRule,
          c.required,
          position,
        ],
      );
    }
  }

  for (const [index, [key, name]] of TYPES.entries()) {
    await queryRunner.query(
      `INSERT INTO "product_hub_types" ("key", "name", "position") VALUES ($1, $2, $3)
       ON CONFLICT ("key") DO NOTHING`,
      [key, name, index],
    );
  }

  const matrix: Array<{ id: string }> = await queryRunner.query(
    `INSERT INTO "product_hub_matrix_versions" ("version", "isCurrent")
     SELECT 1, true WHERE NOT EXISTS (SELECT 1 FROM "product_hub_matrix_versions")
     RETURNING "id"`,
  );
  if (matrix.length) {
    for (const [typeKey, row] of Object.entries(MATRIX)) {
      for (const [pieceKey, requirement] of Object.entries(row)) {
        await queryRunner.query(
          `INSERT INTO "product_hub_matrix_cells" ("matrixVersionId", "typeId", "pieceId", "requirement")
           SELECT $1, t."id", p."id", $4
           FROM "product_hub_types" t, "product_hub_pieces" p
           WHERE t."key" = $2 AND p."key" = $3
           ON CONFLICT DO NOTHING`,
          [matrix[0].id, typeKey, pieceKey, requirement],
        );
      }
    }
  }

  for (const [key, role] of DECISIONS) {
    await queryRunner.query(
      `INSERT INTO "product_hub_decisions" ("key", "holderKind", "holderRole") VALUES ($1, 'role', $2)
       ON CONFLICT ("key") DO NOTHING`,
      [key, role],
    );
  }
}
