import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Settings › How things get decided › Definitions (12-23, owner), additive only:
 * - `product_hub_decision_rules.definitions`: what the Hub's words mean and what makes an
 *   opportunity good, saved with the page's versions. Null on versions from before this;
 * - `product_hub_ideas.rulesVersion`: the version an idea's interview started with;
 * - `product_hub_ideas.fitRemark`: how the idea doesn't fit the definitions, for the product owner.
 * Then one new version of the page, so History can bring the old one back: the starting
 * definitions, and the checks without what the definitions now say. "Leads with the goal, not the
 * build" goes (it is part of what an opportunity is not), and a check that still has its first
 * wording gets the short one. A check someone edited is left as they wrote it.
 */
const OLD_CHECK = 'goal_before_solution';

/** key → [the wording it was first saved with, the short one]. */
const SHORTER: Record<string, [string, string]> = {
  who_it_affects: [
    'Which users (counsellors, learners mid-track, admins of one organisation), not "users" in general.',
    'It says which group of users has the problem or gains from this, such as counsellors or the admins of one organisation. "Users" in general, or only who would use the feature, is not enough.',
  ],
  pain_or_gain: [
    'A hurt to remove or a win to add for someone, not an activity ("add a dashboard", "use AI here") with no stated benefit.',
    'It says what hurts them today, or what they would gain. Naming a feature is not enough.',
  ],
  clear_why: [
    'Says why this is worth doing (what it costs to leave it, or what it unlocks) sharply enough to weigh against other work. Broad is fine; a theme or a feeling with no stated reason is not.',
    'It says why this is worth doing.',
  ],
  outcome: [
    'What that group can then do, stop losing, or gain: a change in their situation or behaviour, not a feature shipping.',
    'It says what they can do, stop losing or gain, beyond the feature being there.',
  ],
  strategic_fit: [
    'Names which strategy goal or current bet it advances, and does not contradict a stated non-goal. "It would be nice" is not a fit.',
    'It names the goal or bet it serves.',
  ],
  success_signal: [
    'A signal we could actually look at (a metric, an observable behaviour, a before-to-after direction) and where we would look. "Users like it more" is not a signal.',
    'It says what we would see if it worked, and where we would look.',
  ],
  scope_boundary: [
    'What is in, and at least one thing deliberately out: enough that someone could size it.',
    'It says what is in, and at least one thing that is left out.',
  ],
};

/** Copied, not imported: a merged migration must not move when the page's starting text does. */
const DEFINITIONS = {
  words: {
    note: {
      is: 'Something a person noticed, in their own words. It can be rough or incomplete.',
      isNot:
        'A request to build something. One note alone is never an opportunity.',
    },
    theme: {
      is: 'Several notes or other signals about the same user problem.',
      isNot: 'A group of notes that only share a word, a feature or an author.',
    },
    idea: {
      is: "One person's view that something is worth changing. An interview helps make it clear.",
      isNot: 'A decision to build it.',
    },
    opportunity: {
      is: "A real problem or gain for a named group of Ally's users, clear enough for a product owner to accept or reject.",
      isNot:
        'A feature, a task or a solution looking for a problem ("add a dashboard", "use AI here"). Naming a possible solution is fine: take it away, and it must still say what we want to achieve.',
    },
    bug: {
      is: 'Something that used to work, or should work, and is broken now.',
      isNot:
        "Something that works but could be better, or that doesn't exist yet. That is an idea.",
    },
  },
  good: [
    'It matters to the people it names. It says which users (counsellors, learners partway through a track, the admins of one organisation), not "users" in general. They lose time, money, confidence or quality of care today, or would clearly gain it.',
    'We have a reason to believe it. Someone saw it happen, or our own data shows it. Our opinion alone is a guess, and should say so.',
    'It moves Ally forward. It serves a current goal or bet, and goes against nothing we decided not to do. "It would be nice" is not a fit. If it serves none, it says so plainly and explains why it is still worth doing.',
    'It is worth doing now. It is clear what we lose by waiting, or what doing it unlocks, sharply enough to weigh it against other work. A broad reason is fine. A theme or a feeling with no reason is not.',
    "Something changes for them. They can do something, stop losing something or gain something they can't today. A feature shipping is not the change.",
    'We could tell whether it worked. There is a number, a behaviour or a before and after to look at, and we know where to look. "Users like it more" is not a sign.',
    'It is one problem. One team could finish it, and it is clear enough what is in and what is out to size it.',
  ],
  tooBig:
    'It covers more than one user group or more than one problem, or its parts could ship separately and each be useful.',
  tooSmall:
    'Nobody would notice if we never did it, or it is a quick fix that needs no decision.',
  examples: [],
};

interface Check {
  key: string;
  check: string;
  required: boolean;
}

export class AddProductHubDefinitions1996560000000 implements MigrationInterface {
  name = 'AddProductHubDefinitions1996560000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_decision_rules" ADD COLUMN IF NOT EXISTS "definitions" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_ideas" ADD COLUMN IF NOT EXISTS "rulesVersion" int`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_ideas" ADD COLUMN IF NOT EXISTS "fitRemark" text`,
    );
    await this.firstVersion(queryRunner);
  }

  private async firstVersion(queryRunner: QueryRunner): Promise<void> {
    const [row] = await queryRunner.query(
      `SELECT "id", "version", "manualSets", "manualOrder", "notesSetId", "limits", "definitions"
         FROM "product_hub_decision_rules" WHERE "isCurrent"`,
    );
    if (!row || row.definitions) return;
    const manualSets: { pieceId: string; criteriaSetId: string }[] = [];
    for (const s of row.manualSets)
      manualSets.push({
        pieceId: s.pieceId,
        criteriaSetId: await this.shorter(queryRunner, s.criteriaSetId, false),
      });
    const notesSetId = await this.shorter(queryRunner, row.notesSetId, true);
    const left: { key: string }[] = await queryRunner.query(
      `SELECT "key" FROM "product_hub_criteria" WHERE "criteriaSetId" = ANY($1::uuid[])`,
      [manualSets.map((s) => s.criteriaSetId)],
    );
    const has = new Set(left.map((c) => c.key));
    await queryRunner.query(
      `UPDATE "product_hub_decision_rules" SET "isCurrent" = false WHERE "id" = $1`,
      [row.id],
    );
    await queryRunner.query(
      `INSERT INTO "product_hub_decision_rules"
         ("version", "isCurrent", "manualSets", "manualOrder", "notesSetId", "limits", "definitions")
       VALUES ($1, true, $2::jsonb, $3::jsonb, $4, $5::jsonb, $6::jsonb)`,
      [
        row.version + 1,
        JSON.stringify(manualSets),
        JSON.stringify(row.manualOrder.filter((k: string) => has.has(k))),
        notesSetId,
        JSON.stringify(row.limits),
        JSON.stringify(DEFINITIONS),
      ],
    );
  }

  /** The set to use from now on: this one when nothing in it changes, else a new version of it. */
  private async shorter(
    queryRunner: QueryRunner,
    setId: string,
    forNotes: boolean,
  ): Promise<string> {
    const checks: Check[] = await queryRunner.query(
      `SELECT "key", "check", "required" FROM "product_hub_criteria" WHERE "criteriaSetId" = $1`,
      [setId],
    );
    // A list always keeps a required check: one whose only required check goes stays as it is.
    const drop = checks.some((c) => c.key !== OLD_CHECK && c.required);
    const reworded = checks.filter((c) => SHORTER[c.key]?.[0] === c.check);
    if (!reworded.length && !(drop && checks.some((c) => c.key === OLD_CHECK)))
      return setId;
    if (!forNotes)
      await queryRunner.query(
        `UPDATE "product_hub_criteria_sets" SET "isCurrent" = false
          WHERE "isCurrent" AND "pieceId" =
                (SELECT "pieceId" FROM "product_hub_criteria_sets" WHERE "id" = $1)`,
        [setId],
      );
    const [set]: { id: string }[] = await queryRunner.query(
      `INSERT INTO "product_hub_criteria_sets" ("pieceId", "version", "isCurrent", "forNotes")
       SELECT s."pieceId",
              (SELECT MAX(x."version") + 1 FROM "product_hub_criteria_sets" x WHERE x."pieceId" = s."pieceId"),
              $2, $3
         FROM "product_hub_criteria_sets" s WHERE s."id" = $1
       RETURNING "id"`,
      [setId, !forNotes, forNotes],
    );
    await queryRunner.query(
      `INSERT INTO "product_hub_criteria"
         ("criteriaSetId", "key", "label", "check", "who", "answeredBy", "expertiseTagId",
          "evidenceRule", "required", "position")
       SELECT $1, "key", "label", COALESCE($3::jsonb ->> "key", "check"), "who", "answeredBy",
              "expertiseTagId", "evidenceRule", "required", "position"
         FROM "product_hub_criteria"
        WHERE "criteriaSetId" = $2 AND NOT ($4 AND "key" = $5)`,
      [
        set.id,
        setId,
        JSON.stringify(
          Object.fromEntries(reworded.map((c) => [c.key, SHORTER[c.key][1]])),
        ),
        drop,
        OLD_CHECK,
      ],
    );
    return set.id;
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_ideas" DROP COLUMN IF EXISTS "fitRemark"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_ideas" DROP COLUMN IF EXISTS "rulesVersion"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_decision_rules" DROP COLUMN IF EXISTS "definitions"`,
    );
  }
}
