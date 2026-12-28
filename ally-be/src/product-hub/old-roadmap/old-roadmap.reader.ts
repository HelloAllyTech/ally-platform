import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { LandingFacts, OldItemMaterial } from './old-roadmap.rules';

/** Runs one read. Faked in tests, which also check every statement is a SELECT. */
export type ReadQuery = (sql: string, params?: unknown[]) => Promise<any[]>;

export interface OldRoadmapRow {
  id: string;
  code: string;
  title: string;
  type: string;
  stage: string;
  planStage: string | null;
  reviewState: string | null;
  source: string | null;
  ownerUserId: number | null;
  createdBy: number;
  sessionId: string | null;
  facts: LandingFacts;
}

/**
 * The dry run's only window on the old Roadmap (chunk 03). SELECTs only, on `roadmap_*`,
 * `item_*`, `plan_*` and `builder_*` rows, by explicit column: `reporterContext` and an
 * interview note's `interviewee` and `transcript` are never selected (CONTEXT.md rule 2).
 */
@Injectable()
export class OldRoadmapReader {
  constructor(private readonly dataSource: DataSource) {}

  private get query(): ReadQuery {
    return (sql, params) => this.dataSource.query(sql, params);
  }

  /** Every non-deleted item, with the facts the landing rules need. One pass, no item text. */
  async listItems(query: ReadQuery = this.query): Promise<OldRoadmapRow[]> {
    const rows: any[] = await query(
      `SELECT o."id", o."code", o."type", o."stage", o."planStage", o."stageOverride", o."reviewState", o."source",
              o."ownerUserId", o."createdBy", o."updatedAt",
              split_part(o."description", E'\\n', 1) AS "title",
              (o."brief" IS NOT NULL) AS "hasBrief",
              (COALESCE(btrim(o."prd"), '') <> '') AS "hasPrdText",
              (o."interviewTranscript" IS NOT NULL
                 AND jsonb_typeof(o."interviewTranscript") = 'array'
                 AND jsonb_array_length(o."interviewTranscript") > 0) AS "hasTranscript",
              EXISTS (
                SELECT 1 FROM jsonb_array_elements(
                  CASE WHEN jsonb_typeof(o."brief"->'evidence') = 'array'
                       THEN o."brief"->'evidence' ELSE '[]'::jsonb END) e
                 WHERE e->>'source' = 'user_interviews' AND COALESCE(e->>'ref', '') <> ''
              ) AS "citesInterviews",
              COALESCE(o."builderSessionId", p."id") AS "sessionId",
              s."updatedAt" AS "sessionUpdatedAt",
              (d."id" IS NOT NULL) AS "hasPrdDoc",
              c."lastCommentAt"
         FROM "roadmap_opportunities" o
         LEFT JOIN LATERAL (
           SELECT b."id" FROM "builder_sessions" b
            WHERE b."kind" = 'plan' AND b."deletedAt" IS NULL
              AND b."plan"->>'opportunityId' = o."id"::text
            ORDER BY b."createdAt" DESC LIMIT 1
         ) p ON o."builderSessionId" IS NULL
         LEFT JOIN "builder_sessions" s ON s."id" = COALESCE(o."builderSessionId", p."id")
         LEFT JOIN "builder_prd_docs" d ON d."sessionId" = COALESCE(o."builderSessionId", p."id")
         LEFT JOIN LATERAL (
           SELECT max(cm."createdAt") AS "lastCommentAt" FROM "roadmap_opportunity_comments" cm
            WHERE cm."opportunityId" = o."id" AND cm."deletedAt" IS NULL
         ) c ON true
        WHERE o."deletedAt" IS NULL
        ORDER BY o."createdAt" ASC`,
    );
    return rows.map((r) => {
      const touched = [r.updatedAt, r.sessionUpdatedAt, r.lastCommentAt]
        .filter(Boolean)
        .map((d) => new Date(d).getTime());
      return {
        id: r.id,
        code: r.code,
        title: String(r.title ?? '').slice(0, 200) || r.code,
        type: r.type,
        stage: r.stage,
        planStage: r.planStage ?? null,
        reviewState: r.reviewState ?? null,
        source: r.source ?? null,
        ownerUserId: r.ownerUserId ?? null,
        createdBy: r.createdBy,
        sessionId: r.sessionId ?? null,
        facts: {
          stage: r.stage,
          planStage: r.planStage ?? null,
          stageOverride: r.stageOverride ?? null,
          reviewState: r.reviewState ?? null,
          hasBrief: !!r.hasBrief,
          hasPrd: !!r.hasPrdText || !!r.hasPrdDoc,
          hasInterviewTranscript: !!r.hasTranscript,
          hasInterviewNotes: !!r.citesInterviews,
          lastTouchedAt: new Date(Math.max(0, ...touched)),
        },
      };
    });
  }

  /** What one item's pieces can draw on. Staff-written text only. */
  async material(
    row: Pick<OldRoadmapRow, 'id' | 'sessionId'>,
    query: ReadQuery = this.query,
  ): Promise<OldItemMaterial> {
    const [opp] = await query(
      `SELECT "description", "prd", "brief", "interviewTranscript"
         FROM "roadmap_opportunities" WHERE "id" = $1`,
      [row.id],
    );
    const sid = row.sessionId;
    const [session, prdDoc, checks, reviews, prs, releases] = await Promise.all(
      [
        sid
          ? query(
              `SELECT "plan"->'idea'->'gates' AS "gates", "plan"->'successMeasure' AS "successMeasure"
                 FROM "builder_sessions" WHERE "id" = $1`,
              [sid],
            )
          : Promise.resolve([]),
        sid
          ? query(
              `SELECT "draft"->'problem' AS "problem", "draft"->'usersAndContext' AS "usersAndContext",
                      "draft"->'goals' AS "goals", "draft"->'nonGoals' AS "nonGoals",
                      "draft"->'requirements' AS "requirements", "draft"->'summary' AS "summary",
                      "draft"->'existingBehaviour' AS "existingBehaviour",
                      "draft"->'assumptions' AS "assumptions",
                      "draft"->'openQuestions' AS "openQuestions",
                      "draft"->'technicalDesign' AS "technicalDesign"
                 FROM "builder_prd_docs" WHERE "sessionId" = $1`,
              [sid],
            )
          : Promise.resolve([]),
        sid
          ? query(
              `SELECT "kind", "status", jsonb_array_length(COALESCE("findings", '[]'::jsonb)) AS "findings"
                 FROM "plan_checks" WHERE "sessionId" = $1`,
              [sid],
            )
          : Promise.resolve([]),
        sid
          ? query(
              `SELECT "verdict", "observed" FROM "plan_outcome_reviews"
                WHERE "sessionId" = $1 ORDER BY "createdAt" ASC`,
              [sid],
            )
          : Promise.resolve([]),
        query(
          `SELECT "repo", "prNumber", "title", "state" FROM "item_linked_prs"
            WHERE "opportunityId" = $1 ORDER BY "createdAt" ASC`,
          [row.id],
        ),
        query(
          `SELECT "service", "tag", "state" FROM "item_releases"
            WHERE "opportunityId" = $1 ORDER BY "createdAt" ASC`,
          [row.id],
        ),
      ],
    );

    const brief = (opp?.brief ?? null) as OldItemMaterial['brief'];
    const noteTitles = (brief?.evidence ?? [])
      .filter((e) => e.source === 'user_interviews' && e.ref)
      .map((e) => String(e.ref));
    const notes = noteTitles.length
      ? await query(
          `SELECT "title", "summary" FROM "roadmap_interview_notes"
            WHERE "deletedAt" IS NULL AND "title" = ANY($1) ORDER BY "createdAt" ASC LIMIT 5`,
          [noteTitles],
        )
      : [];

    const transcript = Array.isArray(opp?.interviewTranscript)
      ? (opp.interviewTranscript as { role: string; content: string }[])
      : [];
    const doc = prdDoc[0];
    const design = doc?.technicalDesign ?? null;
    return {
      description: String(opp?.description ?? ''),
      // The filer's own turns only: the copilot's questions add nothing a criterion can quote.
      interviewTurns: transcript
        .filter((m) => m?.role === 'admin' && typeof m.content === 'string')
        .map((m) => m.content),
      ideaChecks: Array.isArray(session[0]?.gates) ? session[0].gates : [],
      brief,
      interviewNotes: notes.map((n: any) => ({
        title: String(n.title),
        summary: String(n.summary),
      })),
      prd: opp?.prd ?? null,
      planPrd: doc
        ? {
            summary: doc.summary ?? undefined,
            problem: doc.problem ?? undefined,
            existingBehaviour: doc.existingBehaviour ?? undefined,
            usersAndContext: doc.usersAndContext ?? undefined,
            goals: doc.goals ?? undefined,
            nonGoals: doc.nonGoals ?? undefined,
            requirements: Array.isArray(doc.requirements)
              ? doc.requirements
              : [],
            assumptions: Array.isArray(doc.assumptions) ? doc.assumptions : [],
            openQuestions: Array.isArray(doc.openQuestions)
              ? doc.openQuestions
              : [],
          }
        : null,
      successMeasure: session[0]?.successMeasure ?? null,
      planChecks: checks.map((c: any) => ({
        kind: String(c.kind),
        status: String(c.status),
        findings: Number(c.findings ?? 0),
      })),
      technicalDesign: design
        ? {
            designMd: design.designMd ?? '',
            compatibilityMd: design.compatibilityMd ?? '',
            openDecisions: Array.isArray(design.openDecisions)
              ? design.openDecisions
              : [],
            status: design.status ?? undefined,
          }
        : null,
      linkedPrs: prs.map((p: any) => ({
        repo: String(p.repo),
        prNumber: Number(p.prNumber),
        title: p.title ?? null,
        state: String(p.state),
      })),
      releases: releases.map((r: any) => ({
        service: String(r.service),
        tag: r.tag ?? null,
        state: String(r.state),
      })),
      outcomeReviews: reviews.map((r: any) => ({
        verdict: String(r.verdict),
        observed: String(r.observed ?? ''),
      })),
    };
  }
}
