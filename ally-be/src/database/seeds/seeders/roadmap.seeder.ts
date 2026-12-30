import { DataSource } from 'typeorm';
import { RoadmapOpportunity } from '../../../product-opportunities/entity/roadmap-opportunity.entity';
import { RoadmapOpportunityComment } from '../../../product-opportunities/entity/roadmap-opportunity-comment.entity';
import { RoadmapInterviewNote } from '../../../product-opportunities/entity/roadmap-interview-note.entity';
import {
  RoadmapOpportunityStage,
  RoadmapOpportunityType,
} from '../../../product-opportunities/enum/roadmap-opportunity.enum';
import { getRepo, log, upsert } from '../helpers';

interface OpportunityFixture {
  key: string;
  description: string;
  type: RoadmapOpportunityType;
  stage: RoadmapOpportunityStage;
  // Must match a name seeded by migration 1871000000002-SeedProductRoadmapTaxonomy —
  // both productGoal and owner are FK-by-name.
  productGoal: string;
  owner?: string;
  hasOwnerUser?: boolean;
  prd?: string;
  releasedAt?: Date;
}

const OPPORTUNITIES: OpportunityFixture[] = [
  {
    key: 'scribe-sentiment-chart',
    description:
      'Add a sentiment trend chart to Scribe session summaries so counsellors can see mood shifts across a call at a glance.',
    type: RoadmapOpportunityType.IDEA,
    stage: RoadmapOpportunityStage.NEW,
    productGoal: 'Scribe',
  },
  {
    key: 'marathi-tts-latency',
    description:
      'Voice latency spikes on Marathi TTS during peak hours, causing the roleplay actor to pause mid-sentence.',
    type: RoadmapOpportunityType.BUG,
    stage: RoadmapOpportunityStage.PRIORITISED,
    productGoal: 'Reliability & Trust',
    owner: 'Sandeep Malhotra',
    hasOwnerUser: true,
  },
  {
    key: 'actor-interrupt-break',
    description:
      'Roleplay actor breaks character when interrupted mid-sentence instead of yielding the turn gracefully.',
    type: RoadmapOpportunityType.BUG,
    stage: RoadmapOpportunityStage.PRIORITISED,
    productGoal: 'Roleplay Actor Realism',
    owner: 'Shubham Bhoite',
    hasOwnerUser: true,
    prd: 'Detect interruption via VAD during actor TTS playback; on interrupt, truncate the in-flight turn and resume from the client message instead of replaying the full script.',
  },
  {
    key: 'coaching-rubric-presets',
    description:
      'Ship coaching rubric presets for the most common competencies so managers stop hand-building the same rubric per scenario.',
    type: RoadmapOpportunityType.IDEA,
    stage: RoadmapOpportunityStage.RELEASED,
    productGoal: 'Coaching Effectiveness',
    owner: 'Gopikrishnan Sasikumar',
    releasedAt: new Date('2026-06-15T00:00:00.000Z'),
  },
  {
    key: 'tenant-onboarding-checklist',
    description:
      'Explore an automated onboarding checklist for new tenants to reduce first-week setup support tickets.',
    type: RoadmapOpportunityType.IDEA,
    stage: RoadmapOpportunityStage.NEW,
    productGoal: 'Engagement & Usability',
  },
  {
    key: 'retire-legacy-pathway-builder',
    description:
      'Retire the legacy pathway-builder experiment now that scenario paths cover the same use case natively.',
    type: RoadmapOpportunityType.IDEA,
    stage: RoadmapOpportunityStage.ARCHIVED,
    productGoal: 'Foundation & Experiments',
    owner: 'Ajey Gore',
  },
];

export async function seedRoadmap(
  ds: DataSource,
  adminUserId: number,
): Promise<void> {
  const opportunityRepo = getRepo(ds, RoadmapOpportunity);
  const commentRepo = getRepo(ds, RoadmapOpportunityComment);
  const noteRepo = getRepo(ds, RoadmapInterviewNote);

  const opportunityByKey = new Map<string, RoadmapOpportunity>();
  for (const fixture of OPPORTUNITIES) {
    const opportunity = await upsert(
      opportunityRepo,
      { description: fixture.description },
      {
        type: fixture.type,
        stage: fixture.stage,
        productGoal: fixture.productGoal,
        owner: fixture.owner ?? null,
        ownerUserId: fixture.hasOwnerUser ? adminUserId : null,
        prd: fixture.prd ?? null,
        releasedAt: fixture.releasedAt ?? null,
        createdBy: adminUserId,
        updatedBy: adminUserId,
      },
    );
    opportunityByKey.set(fixture.key, opportunity);
  }

  const latencyBug = opportunityByKey.get('marathi-tts-latency');
  if (latencyBug) {
    await upsert(
      commentRepo,
      {
        opportunityId: latencyBug.id,
        body: 'Confirmed repro on peak-hour load in staging. Escalating to Sandeep.',
      },
      { createdBy: adminUserId, updatedBy: adminUserId },
    );
  }

  await upsert(
    noteRepo,
    { title: 'User interview — enterprise tenant onboarding friction' },
    {
      interviewee: 'Ops lead, Northwind Health',
      summary:
        'Their team spent most of the first week re-creating scenarios manually because they were not aware of the pathway import feature. Suggests a guided first-run checklist.',
      createdBy: adminUserId,
      updatedBy: adminUserId,
    },
  );

  log(
    `product roadmap: ${OPPORTUNITIES.length} opportunities, 1 comment, 1 interview note`,
  );
}
